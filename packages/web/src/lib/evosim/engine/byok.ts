const PBKDF2_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const GCM_TAG_BYTES = 16;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export type RegistryModel = {
  id: string;
  provider: string;
};

export type SealInput = {
  tenant: string;
  provider: string;
  apiKey: string;
  password: string;
};

export type SealResult =
  | { ok: true; tenant: string; provider: string; bytes: number[] }
  | { ok: false; error: "口令太弱" };

export type OpenResult =
  | { ok: true; apiKey: string; tenant: string }
  | { ok: false; error: "无法解密" };

const registries = new Map<string, RegistryModel[]>();

export function passphraseOk(password: string): boolean {
  if (typeof password !== "string") return false;
  if (password.length < 12) return false;
  if (!/\p{L}/u.test(password)) return false;
  if (!/[0-9]/.test(password)) return false;
  if (isSingleRepeatedCharacter(password)) return false;
  return true;
}

function isSingleRepeatedCharacter(password: string): boolean {
  const chars = Array.from(password);
  if (chars.length === 0) return false;
  const first = chars[0];
  for (const ch of chars) {
    if (ch !== first) return false;
  }
  return true;
}

export async function sealKey(input: SealInput): Promise<SealResult> {
  if (input == null || !passphraseOk(input.password)) {
    return { ok: false, error: "口令太弱" };
  }
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(input.password, salt, ["encrypt"]);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, textEncoder.encode(input.apiKey)),
  );
  const packed = new Uint8Array(SALT_BYTES + IV_BYTES + ciphertext.length);
  packed.set(salt, 0);
  packed.set(iv, SALT_BYTES);
  packed.set(ciphertext, SALT_BYTES + IV_BYTES);
  return {
    ok: true,
    tenant: input.tenant,
    provider: input.provider,
    bytes: Array.from(packed),
  };
}

export async function openKey(bytes: number[], password: string, tenant: string): Promise<OpenResult> {
  try {
    if (!Array.isArray(bytes) || typeof password !== "string" || typeof tenant !== "string") {
      return { ok: false, error: "无法解密" };
    }
    if (bytes.length < SALT_BYTES + IV_BYTES + GCM_TAG_BYTES) {
      return { ok: false, error: "无法解密" };
    }
    const raw = Uint8Array.from(bytes);
    const salt = raw.slice(0, SALT_BYTES);
    const iv = raw.slice(SALT_BYTES, SALT_BYTES + IV_BYTES);
    const ciphertext = raw.slice(SALT_BYTES + IV_BYTES);
    const key = await deriveKey(password, salt, ["decrypt"]);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    return { ok: true, apiKey: textDecoder.decode(plain), tenant };
  } catch {
    return { ok: false, error: "无法解密" };
  }
}

async function deriveKey(password: string, salt: Uint8Array, usages: KeyUsage[]): Promise<CryptoKey> {
  const saltBytes = salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer;
  const material = await crypto.subtle.importKey("raw", textEncoder.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    usages,
  );
}

export function putRegistry(tenant: string, models: RegistryModel[]): void {
  registries.set(
    tenant,
    models.map((model) => ({ id: model.id, provider: model.provider })),
  );
}

export function listRegistry(tenant: string): RegistryModel[] {
  const models = registries.get(tenant);
  if (!models) return [];
  return models.map((model) => ({ id: model.id, provider: model.provider }));
}
