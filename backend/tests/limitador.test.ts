import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";
import { criarLimitador } from "../src/lib/limitador";
import { limitadores } from "../src/modules/usuarios/usuarios.controller";

usarServidor();

describe("limitador", () => {
  it("verificar nao conta nem cria entrada", () => {
    const l = criarLimitador(2);
    for (let i = 0; i < 10; i++) l.verificar("a");
    assert.equal(l.tamanho(), 0);
    l.consumir("a");
    l.consumir("a");
    assert.equal(l.tamanho(), 1);
    assert.throws(() => l.verificar("a"), /Muitas tentativas/);
    assert.equal(l.tamanho(), 1);
  });
});

describe("ordem dos limites", () => {
  it("pedido barrado pelo IP nao cria nem gasta entrada da conta", async () => {
    // Esgota o limite por IP do reset com contas diferentes (sem bcrypt, rapido).
    for (let i = 0; i < 40; i++) {
      assert.equal((await chamar("POST", "/auth/esqueci-senha", { corpo: { rgm: `ip-${i}` } })).status, 200);
    }
    const antes = limitadores.resetPorConta.tamanho();
    for (let i = 0; i < 8; i++) {
      assert.equal((await chamar("POST", "/auth/esqueci-senha", { corpo: { rgm: "alvo" } })).status, 429);
    }
    assert.equal(limitadores.resetPorConta.tamanho(), antes);
  });

  it("login barrado pelo IP tambem nao toca a conta", async () => {
    const { rgm } = await criarConta();
    for (let i = 0; i < 100; i++) limitadores.loginPorIp.consumir("127.0.0.1");
    const ip = limitadores.loginPorConta.tamanho();
    // O IP de teste pode aparecer como ::ffff:127.0.0.1; esgota os dois.
    for (let i = 0; i < 100; i++) limitadores.loginPorIp.consumir("::ffff:127.0.0.1");
    for (let i = 0; i < 8; i++) {
      assert.equal((await chamar("POST", "/auth/login", { corpo: { rgm, senha: "errada" } })).status, 429);
    }
    assert.equal(limitadores.loginPorConta.tamanho(), ip);
  });

  it("RGM gigante e recusado", async () => {
    const r = await chamar("POST", "/auth/login", { corpo: { rgm: "9".repeat(41), senha: "x" } });
    assert.equal(r.status, 400);
    const e = await chamar("POST", "/auth/esqueci-senha", { corpo: { rgm: "9".repeat(41) } });
    assert.equal(e.status, 400);
  });
});
