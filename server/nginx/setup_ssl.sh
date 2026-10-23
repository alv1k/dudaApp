#!/usr/bin/env bash
set -e

# Скрипт автоматического выпуска Let's Encrypt SSL сертификата для Duda API
# Использование: sudo bash setup_ssl.sh <ваш_домен> <ваш_email>
# Пример: sudo bash setup_ssl.sh api.duda.ru admin@duda.ru

DOMAIN="$1"
EMAIL="$2"

if [ -z "$DOMAIN" ] || [ -z "$EMAIL" ]; then
    echo "Ошибка: Укажите домен и email."
    echo "Пример: sudo bash setup_ssl.sh api.duda.ru admin@duda.ru"
    exit 1
fi

echo "==> 1. Установка Certbot и Nginx..."
apt-get update
apt-get install -y certbot python3-certbot-nginx nginx

echo "==> 2. Создание конфигурации Nginx..."
CONFIG_FILE="/etc/nginx/sites-available/duda.conf"

cat > "$CONFIG_FILE" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;

    location / {
        proxy_pass http://127.0.0.1:8022;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF

ln -sf "$CONFIG_FILE" /etc/nginx/sites-enabled/duda.conf
nginx -t
systemctl reload nginx

echo "==> 3. Выпуск SSL-сертификата Let's Encrypt..."
certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" --redirect

echo "==> 4. Тестирование Nginx и автопродления сертификатов..."
nginx -t
systemctl reload nginx
certbot renew --dry-run

echo "==> Готово! Сервер Duda API защищен HTTPS: https://$DOMAIN"
