import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

// env.ts le o ambiente ao ser importado: cada caso roda num processo proprio.
function carregar(extra: Record<string, string>) {
  return spawnSync(
    process.execPath,
    ["--import", "tsx", "-e", 'import("./src/config/env.ts").then((m) => { const e = (m.env ?? m.default.env); console.log(JSON.stringify(e.origensPermitidas) + "|" + e.trustProxy); })'],
    { env: { ...process.env, ...extra }, encoding: "utf8" },
  );
}

describe("variaveis de ambiente", () => {
  it("aceita origens completas e TRUST_PROXY inteiro", () => {
    const r = carregar({ CORS_ORIGINS: "https://a.com, http://localhost:5500/", TRUST_PROXY: "1" });
    assert.equal(r.status, 0, r.stderr);
    // FRONTEND_URL dos testes (http://localhost:5500) vem primeiro.
    assert.equal(r.stdout.trim(), '["http://localhost:5500","https://a.com","http://localhost:5500"]|1');
  });

  for (const ruim of ["localhost:5500", "meusite.com", "ftp://a.com", "javascript:alert(1)"]) {
    it(`CORS_ORIGINS sem http(s) derruba o start: ${ruim}`, () => {
      const r = carregar({ CORS_ORIGINS: ruim });
      assert.notEqual(r.status, 0);
      assert.match(r.stderr, /CORS_ORIGINS invalido/);
    });
  }

  for (const ruim of ["abc", "-1", "1.5", "true"]) {
    it(`TRUST_PROXY invalido derruba o start: ${ruim}`, () => {
      const r = carregar({ TRUST_PROXY: ruim });
      assert.notEqual(r.status, 0);
      assert.match(r.stderr, /TRUST_PROXY invalido/);
    });
  }

  it("PRESENCA_SECRET curto derruba o start; vazio e ok", () => {
    const curto = carregar({ PRESENCA_SECRET: "curto" });
    assert.notEqual(curto.status, 0);
    assert.match(curto.stderr, /PRESENCA_SECRET invalido.*32/);
    assert.equal(carregar({ PRESENCA_SECRET: "   " }).status, 0);
    assert.equal(carregar({ PRESENCA_SECRET: "k".repeat(32) }).status, 0);
  });

  it("PRESENCA_SECRET igual ao JWT_SECRET derruba o start", () => {
    const igual = "j".repeat(40);
    const r = carregar({ JWT_SECRET: igual, PRESENCA_SECRET: igual });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /PRESENCA_SECRET invalido.*JWT_SECRET/);
  });
});
