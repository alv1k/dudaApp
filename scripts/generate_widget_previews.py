import os
from PIL import Image, ImageDraw, ImageFont

OUT_DIR = "mobile/android/app/src/main/res/drawable-nodpi"
os.makedirs(OUT_DIR, exist_ok=True)

def get_font(size):
    # Пытаемся найти системный sans-serif шрифт
    for font_path in [
        "C:/Windows/Fonts/segoeui.ttf",
        "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/calibri.ttf",
    ]:
        if os.path.exists(font_path):
            try:
                return ImageFont.truetype(font_path, size)
            except Exception:
                pass
    return ImageFont.load_default()

def get_bold_font(size):
    for font_path in [
        "C:/Windows/Fonts/segoeuib.ttf",
        "C:/Windows/Fonts/arialbd.ttf",
        "C:/Windows/Fonts/calibrib.ttf",
    ]:
        if os.path.exists(font_path):
            try:
                return ImageFont.truetype(font_path, size)
            except Exception:
                pass
    return get_font(size)

# 1. Быстрый ввод (Quick Capture) 2x1 -> 360 x 140 px
def generate_quick_capture():
    w, h = 360, 140
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Внешняя карточка
    draw.rounded_rectangle([10, 10, w - 10, h - 10], radius=16, fill="#0F172A", outline="#334155", width=2)

    # 1-я кнопка: Текст (карандаш)
    cell_w = (w - 20 - 24) // 2
    draw.rounded_rectangle([20, 20, 20 + cell_w, h - 20], radius=12, fill="#1E293B")
    
    # Иконка карандаша (схематично)
    cx, cy = 20 + cell_w // 2, h // 2
    draw.line([cx - 14, cy + 14, cx - 18, cy + 18], fill="#94A3B8", width=3)
    draw.polygon([
        (cx - 10, cy + 10),
        (cx + 12, cy - 12),
        (cx + 18, cy - 6),
        (cx - 4, cy + 16)
    ], fill="#E2E8F0")

    # 2-я кнопка: Микрофон (голос)
    x2 = 20 + cell_w + 8
    draw.rounded_rectangle([x2, 20, x2 + cell_w, h - 20], radius=12, fill="#2563EB")
    
    # Иконка микрофона
    cx2 = x2 + cell_w // 2
    draw.rounded_rectangle([cx2 - 8, cy - 16, cx2 + 8, cy + 6], radius=7, fill="#FFFFFF")
    draw.arc([cx2 - 14, cy - 8, cx2 + 14, cy + 12], start=0, end=180, fill="#FFFFFF", width=3)
    draw.line([cx2, cy + 12, cx2, cy + 20], fill="#FFFFFF", width=3)
    draw.line([cx2 - 8, cy + 20, cx2 + 8, cy + 20], fill="#FFFFFF", width=3)

    img.save(os.path.join(OUT_DIR, "widget_preview_quick_capture.png"))
    print("Generated widget_preview_quick_capture.png")

# 2. Компактный виджет задач (2x3) -> 380 x 480 px
def generate_today_compact():
    w, h = 380, 480
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    font_title = get_bold_font(18)
    font_sec = get_bold_font(13)
    font_text = get_font(14)
    font_badge = get_bold_font(13)

    # Внешняя карточка
    draw.rounded_rectangle([8, 8, w - 8, h - 8], radius=18, fill="#0B0F19", outline="#334155", width=2)

    # Верхний бар с табами
    y = 22
    # Таб 1: Сегодня (синий)
    draw.rounded_rectangle([20, y, 75, y + 26], radius=6, fill="#1E3A8A")
    draw.text((42, y + 4), "3", fill="#60A5FA", font=font_badge)

    # Таб 2: Буфер (янтарный)
    draw.rounded_rectangle([82, y, 137, y + 26], radius=6, fill="#78350F")
    draw.text((104, y + 4), "2", fill="#FBBF24", font=font_badge)

    # Таб 3: Покупки (зеленый)
    draw.rounded_rectangle([144, y, 199, y + 26], radius=6, fill="#064E3B")
    draw.text((166, y + 4), "4", fill="#34D399", font=font_badge)

    # Логотип "Duda"
    draw.text((w - 75, y + 3), "Duda", fill="#F8FAFC", font=font_title)

    # Разделитель
    draw.line([20, y + 36, w - 20, y + 36], fill="#1E293B", width=1)

    # Секция 1: СЕГОДНЯ
    y += 48
    draw.text((20, y), "СЕГОДНЯ (3)", fill="#60A5FA", font=font_sec)
    
    y += 24
    # Задача 1
    draw.rounded_rectangle([20, y, w - 20, y + 32], radius=6, fill="#1E293B")
    draw.rounded_rectangle([28, y + 8, 44, y + 24], radius=4, fill="#0F172A", outline="#475569", width=1)
    draw.text((54, y + 6), "Забрать посылку в пункте", fill="#F1F5F9", font=font_text)

    y += 36
    # Задача 2 (выполнена)
    draw.rounded_rectangle([20, y, w - 20, y + 32], radius=6, fill="#1E293B")
    draw.rounded_rectangle([28, y + 8, 44, y + 24], radius=4, fill="#064E3B", outline="#10B981", width=1)
    draw.line([32, y + 16, 36, y + 20], fill="#34D399", width=2)
    draw.line([36, y + 20, 42, y + 12], fill="#34D399", width=2)
    draw.text((54, y + 6), "Заплатить за квартиру", fill="#64748B", font=font_text)

    # Секция 2: БУФЕР
    y += 48
    draw.text((20, y), "БУФЕР (2)", fill="#FBBF24", font=font_sec)

    y += 24
    draw.rounded_rectangle([20, y, w - 20, y + 32], radius=6, fill="#1E293B")
    draw.rounded_rectangle([28, y + 8, 44, y + 24], radius=4, fill="#78350F")
    draw.text((54, y + 6), "Поменять фильтры для воды", fill="#FEF08A", font=font_text)

    y += 36
    draw.rounded_rectangle([20, y, w - 20, y + 32], radius=6, fill="#1E293B")
    draw.rounded_rectangle([28, y + 8, 44, y + 24], radius=4, fill="#78350F")
    draw.text((54, y + 6), "Заказать зимнюю резину", fill="#FEF08A", font=font_text)

    # Секция 3: ПОКУПКИ
    y += 48
    draw.text((20, y), "ПОКУПКИ (4)", fill="#34D399", font=font_sec)

    y += 24
    draw.rounded_rectangle([20, y, w - 20, y + 32], radius=6, fill="#1E293B")
    draw.rounded_rectangle([28, y + 8, 44, y + 24], radius=4, fill="#0F172A", outline="#475569", width=1)
    draw.text((54, y + 6), "Молоко 3.2% (2 л)", fill="#F1F5F9", font=font_text)

    img.save(os.path.join(OUT_DIR, "widget_preview_today_compact.png"))
    print("Generated widget_preview_today_compact.png")

# 3. Средний виджет задач (3x4) -> 480 x 580 px
def generate_today_medium():
    w, h = 480, 580
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    font_title = get_bold_font(20)
    font_sec = get_bold_font(15)
    font_text = get_font(15)
    font_badge = get_bold_font(14)

    draw.rounded_rectangle([8, 8, w - 8, h - 8], radius=20, fill="#0B0F19", outline="#334155", width=2)

    y = 24
    draw.rounded_rectangle([24, y, 94, y + 30], radius=6, fill="#1E3A8A")
    draw.text((52, y + 5), "4", fill="#60A5FA", font=font_badge)

    draw.rounded_rectangle([104, y, 174, y + 30], radius=6, fill="#78350F")
    draw.text((132, y + 5), "3", fill="#FBBF24", font=font_badge)

    draw.rounded_rectangle([184, y, 254, y + 30], radius=6, fill="#064E3B")
    draw.text((212, y + 5), "5", fill="#34D399", font=font_badge)

    draw.text((w - 95, y + 4), "Duda", fill="#F8FAFC", font=font_title)
    draw.line([24, y + 42, w - 24, y + 42], fill="#1E293B", width=1)

    # СЕГОДНЯ
    y += 56
    draw.text((24, y), "СЕГОДНЯ (4)", fill="#60A5FA", font=font_sec)
    
    tasks = [
        ("Забрать заказ в Ozon", False),
        ("Купить свежие овощи и мясо на ужин", True),
        ("Пройти плановое ТО автомобиля", False),
    ]
    for title, done in tasks:
        y += 28
        draw.rounded_rectangle([24, y, w - 24, y + 34], radius=6, fill="#1E293B")
        if done:
            draw.rounded_rectangle([34, y + 8, 52, y + 26], radius=4, fill="#064E3B", outline="#10B981", width=1)
            draw.line([38, y + 17, 43, y + 22], fill="#34D399", width=2)
            draw.line([43, y + 22, 49, y + 12], fill="#34D399", width=2)
            draw.text((64, y + 7), title, fill="#64748B", font=font_text)
        else:
            draw.rounded_rectangle([34, y + 8, 52, y + 26], radius=4, fill="#0F172A", outline="#475569", width=1)
            draw.text((64, y + 7), title, fill="#F1F5F9", font=font_text)

    # БУФЕР
    y += 50
    draw.text((24, y), "БУФЕР (3)", fill="#FBBF24", font=font_sec)
    inbox = ["Поменять фильтры для воды", "Узнать расписание бассейна"]
    for title in inbox:
        y += 28
        draw.rounded_rectangle([24, y, w - 24, y + 34], radius=6, fill="#1E293B")
        draw.rounded_rectangle([34, y + 8, 52, y + 26], radius=4, fill="#78350F")
        draw.text((64, y + 7), title, fill="#FEF08A", font=font_text)

    # ПОКУПКИ
    y += 50
    draw.text((24, y), "ПОКУПКИ (5)", fill="#34D399", font=font_sec)
    shops = ["Молоко 3.2% (2 л)", "Фарш говяжий (800 г)"]
    for title in shops:
        y += 28
        draw.rounded_rectangle([24, y, w - 24, y + 34], radius=6, fill="#1E293B")
        draw.rounded_rectangle([34, y + 8, 52, y + 26], radius=4, fill="#0F172A", outline="#475569", width=1)
        draw.text((64, y + 7), title, fill="#F1F5F9", font=font_text)

    img.save(os.path.join(OUT_DIR, "widget_preview_today_medium.png"))
    print("Generated widget_preview_today_medium.png")

# 4. Большой виджет задач (4x5) -> 580 x 700 px
def generate_today_large():
    w, h = 580, 700
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    font_title = get_bold_font(22)
    font_sec = get_bold_font(16)
    font_text = get_font(16)
    font_badge = get_bold_font(15)

    draw.rounded_rectangle([8, 8, w - 8, h - 8], radius=22, fill="#0B0F19", outline="#334155", width=2)

    y = 28
    draw.rounded_rectangle([28, y, 108, y + 34], radius=8, fill="#1E3A8A")
    draw.text((62, y + 6), "5", fill="#60A5FA", font=font_badge)

    draw.rounded_rectangle([118, y, 198, y + 34], radius=8, fill="#78350F")
    draw.text((152, y + 6), "4", fill="#FBBF24", font=font_badge)

    draw.rounded_rectangle([208, y, 288, y + 34], radius=8, fill="#064E3B")
    draw.text((242, y + 6), "6", fill="#34D399", font=font_badge)

    draw.text((w - 150, y + 5), "Duda Tasks", fill="#F8FAFC", font=font_title)
    draw.line([28, y + 48, w - 28, y + 48], fill="#1E293B", width=1)

    # СЕГОДНЯ
    y += 64
    draw.text((28, y), "СЕГОДНЯ (5)", fill="#60A5FA", font=font_sec)
    tasks = [
        ("Забрать заказ в Ozon", False),
        ("Купить свежие овощи и мясо на ужин", True),
        ("Заплатить за коммунальные услуги", False),
        ("Пройти плановое ТО автомобиля", False),
    ]
    for title, done in tasks:
        y += 32
        draw.rounded_rectangle([28, y, w - 28, y + 36], radius=6, fill="#1E293B")
        if done:
            draw.rounded_rectangle([38, y + 8, 58, y + 28], radius=4, fill="#064E3B", outline="#10B981", width=1)
            draw.line([43, y + 18, 48, y + 23], fill="#34D399", width=2)
            draw.line([48, y + 23, 54, y + 13], fill="#34D399", width=2)
            draw.text((70, y + 7), title, fill="#64748B", font=font_text)
        else:
            draw.rounded_rectangle([38, y + 8, 58, y + 28], radius=4, fill="#0F172A", outline="#475569", width=1)
            draw.text((70, y + 7), title, fill="#F1F5F9", font=font_text)

    # БУФЕР
    y += 54
    draw.text((28, y), "БУФЕР (4)", fill="#FBBF24", font=font_sec)
    inbox = [
        "Поменять лампочку в прихожей",
        "Купить новые фильтры для очистки воды",
        "Позвонить в страховую компанию",
    ]
    for title in inbox:
        y += 32
        draw.rounded_rectangle([28, y, w - 28, y + 36], radius=6, fill="#1E293B")
        draw.rounded_rectangle([38, y + 8, 58, y + 28], radius=4, fill="#78350F")
        draw.text((70, y + 7), title, fill="#FEF08A", font=font_text)

    # ПОКУПКИ
    y += 54
    draw.text((28, y), "ПОКУПКИ (6)", fill="#34D399", font=font_sec)
    shops = [
        "Молоко 3.2% (2 л)",
        "Фарш домашний (800 г)",
        "Гречневая крупа (1 пачка)",
    ]
    for title in shops:
        y += 32
        draw.rounded_rectangle([28, y, w - 28, y + 36], radius=6, fill="#1E293B")
        draw.rounded_rectangle([38, y + 8, 58, y + 28], radius=4, fill="#0F172A", outline="#475569", width=1)
        draw.text((70, y + 7), title, fill="#F1F5F9", font=font_text)

    img.save(os.path.join(OUT_DIR, "widget_preview_today_large.png"))
    print("Generated widget_preview_today_large.png")

if __name__ == "__main__":
    generate_quick_capture()
    generate_today_compact()
    generate_today_medium()
    generate_today_large()
    print("All widget previews generated successfully!")
