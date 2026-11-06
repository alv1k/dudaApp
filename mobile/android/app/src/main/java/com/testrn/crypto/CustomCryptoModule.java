package com.testrn.crypto;

import android.util.Base64;
import androidx.annotation.NonNull;
import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableMap;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;

public class CustomCryptoModule extends ReactContextBaseJavaModule {
    private static final String MODULE_NAME = "CustomCryptoModule";
    private static final String ENVELOPE_PREFIX = "ENC:v1:";
    private static final int GCM_IV_LENGTH_BYTES = 12;
    private static final int GCM_TAG_LENGTH_BITS = 128;
    private final SecureRandom secureRandom = new SecureRandom();

    public CustomCryptoModule(ReactApplicationContext reactContext) {
        super(reactContext);
    }

    @NonNull
    @Override
    public String getName() {
        return MODULE_NAME;
    }

    /**
     * Деривация ключей из логина и пароля пользователя:
     * - salt = SHA-256("duda_e2ee_v1:" + username.toLowerCase().trim())
     * - PBKDF2WithHmacSHA256 (100 000 итераций) генерирует 64 байта
     * - dataKey (первые 32 байта) -> Base64 (для AES-256-GCM шифрования заметок и задач)
     * - authKey (вторые 32 байта) -> Hex (для проверки учетной записи на сервере)
     */
    @ReactMethod
    public void deriveAccountKeys(String username, String password, Promise promise) {
        try {
            if (username == null || password == null) {
                promise.reject("INVALID_INPUT", "Username and password cannot be null");
                return;
            }

            String cleanUser = username.trim().toLowerCase();
            MessageDigest sha256 = MessageDigest.getInstance("SHA-256");
            byte[] salt = sha256.digest(("duda_e2ee_v1:" + cleanUser).getBytes(StandardCharsets.UTF_8));

            SecretKeyFactory factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
            PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, 100000, 64 * 8);
            SecretKey secret = factory.generateSecret(spec);
            byte[] derivedBytes = secret.getEncoded();

            byte[] dataKeyBytes = new byte[32];
            byte[] authKeyBytes = new byte[32];
            System.arraycopy(derivedBytes, 0, dataKeyBytes, 0, 32);
            System.arraycopy(derivedBytes, 32, authKeyBytes, 0, 32);

            String dataKeyBase64 = Base64.encodeToString(dataKeyBytes, Base64.NO_WRAP);
            
            StringBuilder hexAuth = new StringBuilder(64);
            for (byte b : authKeyBytes) {
                hexAuth.append(String.format("%02x", b));
            }

            WritableMap map = Arguments.createMap();
            map.putString("dataKey", dataKeyBase64);
            map.putString("authKey", hexAuth.toString());
            promise.resolve(map);
        } catch (Exception e) {
            promise.reject("DERIVE_KEY_ERROR", e.getMessage(), e);
        }
    }

    /**
     * Шифрует строку алгоритмом AES-256-GCM.
     * Возвращает конверт формата: ENC:v1:<base64(iv)>:<base64(cipher+tag)>
     */
    @ReactMethod
    public void encryptAesGcm(String plaintext, String keyBase64, Promise promise) {
        try {
            if (plaintext == null) {
                promise.resolve(null);
                return;
            }
            if (keyBase64 == null || keyBase64.isEmpty()) {
                promise.reject("KEY_REQUIRED", "Encryption key is required");
                return;
            }

            // Не шифруем повторно, если это уже зашифрованный конверт
            if (plaintext.startsWith(ENVELOPE_PREFIX)) {
                promise.resolve(plaintext);
                return;
            }

            byte[] keyBytes = Base64.decode(keyBase64, Base64.NO_WRAP);
            byte[] iv = new byte[GCM_IV_LENGTH_BYTES];
            secureRandom.nextBytes(iv);

            SecretKeySpec keySpec = new SecretKeySpec(keyBytes, "AES");
            GCMParameterSpec gcmSpec = new GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv);

            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, keySpec, gcmSpec);

            byte[] ciphertextWithTag = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));

            String ivBase64 = Base64.encodeToString(iv, Base64.NO_WRAP);
            String cipherBase64 = Base64.encodeToString(ciphertextWithTag, Base64.NO_WRAP);

            String envelope = ENVELOPE_PREFIX + ivBase64 + ":" + cipherBase64;
            promise.resolve(envelope);
        } catch (Exception e) {
            promise.reject("ENCRYPT_ERROR", e.getMessage(), e);
        }
    }

    /**
     * Расшифровывает строку алгоритмом AES-256-GCM.
     * Если строка не имеет префикса ENC:v1:, возвращает её как есть (обратная совместимость).
     */
    @ReactMethod
    public void decryptAesGcm(String envelopeOrPlaintext, String keyBase64, Promise promise) {
        try {
            if (envelopeOrPlaintext == null) {
                promise.resolve(null);
                return;
            }
            if (!envelopeOrPlaintext.startsWith(ENVELOPE_PREFIX)) {
                // Legacy открытый текст
                promise.resolve(envelopeOrPlaintext);
                return;
            }
            if (keyBase64 == null || keyBase64.isEmpty()) {
                // Нет ключа (например, гость смотрит чужой зашифрованный дамп) — отдаем как есть
                promise.resolve(envelopeOrPlaintext);
                return;
            }

            String payload = envelopeOrPlaintext.substring(ENVELOPE_PREFIX.length());
            String[] parts = payload.split(":");
            if (parts.length != 2) {
                promise.resolve(envelopeOrPlaintext);
                return;
            }

            byte[] iv = Base64.decode(parts[0], Base64.NO_WRAP);
            byte[] ciphertextWithTag = Base64.decode(parts[1], Base64.NO_WRAP);
            byte[] keyBytes = Base64.decode(keyBase64, Base64.NO_WRAP);

            SecretKeySpec keySpec = new SecretKeySpec(keyBytes, "AES");
            GCMParameterSpec gcmSpec = new GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv);

            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, keySpec, gcmSpec);

            byte[] decrypted = cipher.doFinal(ciphertextWithTag);
            promise.resolve(new String(decrypted, StandardCharsets.UTF_8));
        } catch (Exception e) {
            // В случае ошибки расшифровки (неверный ключ или повреждение) возвращаем исходный текст без падения
            promise.resolve(envelopeOrPlaintext);
        }
    }

    /**
     * Вычисление SHA-256 хэша
     */
    @ReactMethod
    public void sha256(String text, Promise promise) {
        try {
            if (text == null) {
                promise.resolve("");
                return;
            }
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(text.getBytes(StandardCharsets.UTF_8));
            StringBuilder hexString = new StringBuilder();
            for (byte b : hash) {
                String hex = Integer.toHexString(0xff & b);
                if (hex.length() == 1) hexString.append('0');
                hexString.append(hex);
            }
            promise.resolve(hexString.toString());
        } catch (Exception e) {
            promise.reject("SHA256_ERROR", e.getMessage(), e);
        }
    }
}

