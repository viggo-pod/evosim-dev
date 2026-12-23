import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { listRegistry, openKey, passphraseOk, putRegistry, sealKey } from "./byok.ts";

const PASSWORD = "correct-horse-1";
const API_KEY = "sk-live-roundtrip-key";

describe("byok credential store", () => {
  it("rejects a short password and the sealed object has no apiKey field", async () => {
    assert.equal(passphraseOk("short1"), false);
    assert.equal(passphraseOk("aaaaaaaaaaaa"), false);
    const sealed = await sealKey({
      tenant: "tenant-a",
      provider: "openai",
      apiKey: API_KEY,
      password: "short1",
    });
    assert.equal(sealed.ok, false);
    if (sealed.ok) return;
    assert.equal(sealed.error, "口令太弱");
    assert.equal("apiKey" in sealed, false);
    assert.equal(JSON.stringify(sealed).includes(API_KEY), false);
  });

  it("roundtrip decrypts the same apiKey", { timeout: 180_000 }, async () => {
    assert.equal(passphraseOk(PASSWORD), true);
    const sealed = await sealKey({
      tenant: "tenant-a",
      provider: "openai",
      apiKey: API_KEY,
      password: PASSWORD,
    });
    assert.equal(sealed.ok, true);
    if (!sealed.ok) return;
    assert.equal("apiKey" in sealed, false);
    assert.equal(sealed.tenant, "tenant-a");
    assert.equal(sealed.provider, "openai");
    assert.ok(sealed.bytes.length >= 16 + 12 + 16);
    const opened = await openKey(sealed.bytes, PASSWORD, sealed.tenant);
    assert.equal(opened.ok, true);
    if (!opened.ok) return;
    assert.equal(opened.apiKey, API_KEY);
    assert.equal(opened.tenant, "tenant-a");
  });

  it("wrong password fails closed", { timeout: 180_000 }, async () => {
    const sealed = await sealKey({
      tenant: "tenant-a",
      provider: "anthropic",
      apiKey: API_KEY,
      password: PASSWORD,
    });
    assert.equal(sealed.ok, true);
    if (!sealed.ok) return;
    const opened = await openKey(sealed.bytes, "wrong-password-9", "tenant-a");
    assert.deepEqual(opened, { ok: false, error: "无法解密" });
    const truncated = await openKey(sealed.bytes.slice(0, 20), PASSWORD, "tenant-a");
    assert.deepEqual(truncated, { ok: false, error: "无法解密" });
  });

  it("two tenants keep separate model lists", () => {
    putRegistry("tenant-a", [{ id: "m1", provider: "openai" }]);
    putRegistry("tenant-b", [
      { id: "m2", provider: "anthropic" },
      { id: "m3", provider: "google" },
    ]);
    assert.deepEqual(listRegistry("tenant-a"), [{ id: "m1", provider: "openai" }]);
    assert.deepEqual(listRegistry("tenant-b"), [
      { id: "m2", provider: "anthropic" },
      { id: "m3", provider: "google" },
    ]);
    putRegistry("tenant-a", [{ id: "m9", provider: "openai" }]);
    assert.deepEqual(listRegistry("tenant-b"), [
      { id: "m2", provider: "anthropic" },
      { id: "m3", provider: "google" },
    ]);
    assert.deepEqual(listRegistry("unknown-tenant"), []);
  });

  it("source text of byok.ts does not include tagspacespro", () => {
    const src = fileURLToPath(new URL("./byok.ts", import.meta.url));
    const text = fs.readFileSync(src, "utf8");
    assert.equal(text.includes("tagspacespro"), false);
  });
});
