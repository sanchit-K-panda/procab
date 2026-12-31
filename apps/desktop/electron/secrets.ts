const ENC_PREFIX = "enc:v1:";

export interface SecretCipher {
  readonly encrypt: (plain: string) => string;
  readonly decrypt: (stored: string) => string;
}

export interface SafeStorageLike {
  isEncryptionAvailable: () => boolean;
  encryptString: (plainText: string) => Buffer;
  decryptString: (encrypted: Buffer) => string;
}

export function isEncryptedSecret(value: string): boolean {
  return value.startsWith(ENC_PREFIX);
}

/**
 * Wraps Electron's OS-backed safeStorage (Windows DPAPI / macOS Keychain / Linux libsecret)
 * so BYO API keys are encrypted at rest in SQLite and legacy plaintext values migrate seamlessly.
 */
export function createSafeStorageCipher(storage: SafeStorageLike | null | undefined): SecretCipher {
  return {
    encrypt(plain: string): string {
      if (!plain) return "";
      if (isEncryptedSecret(plain)) return plain;
      if (!storage) return plain;
      try {
        if (!storage.isEncryptionAvailable()) return plain;
        const encrypted = storage.encryptString(plain);
        return `${ENC_PREFIX}${encrypted.toString("base64")}`;
      } catch {
        return plain;
      }
    },
    decrypt(stored: string): string {
      if (!stored) return "";
      if (!isEncryptedSecret(stored)) return stored;
      if (!storage) return "";
      try {
        if (!storage.isEncryptionAvailable()) return "";
        const buf = Buffer.from(stored.slice(ENC_PREFIX.length), "base64");
        return storage.decryptString(buf);
      } catch {
        return "";
      }
    },
  };
}

export const PASSTHROUGH_CIPHER: SecretCipher = {
  encrypt: (plain) => plain,
  decrypt: (stored) => (isEncryptedSecret(stored) ? "" : stored),
};
