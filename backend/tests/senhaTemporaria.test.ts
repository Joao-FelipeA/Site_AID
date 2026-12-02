import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { gerarSenhaTemporaria } from "../src/lib/senha";

usarServidor();

let admin = "";
before(async () => {
  admin = (await criarConta({ eAdmin: true })).token;
});

const PERMITIDOS = /^[ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789]{10}$/;

describe("senha temporaria aleatoria", () => {
  it("gerarSenhaTemporaria: 10 caracteres sem ambiguos e variada", () => {
    const valores = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const s = gerarSenhaTemporaria();
      assert.equal(s.length, 10);
      assert.match(s, PERMITIDOS);
      valores.add(s);
    }
    assert.ok(valores.size > 190);
  });

  it("criar sem senha devolve temporaria que faz login e exige troca", async () => {
    const r = await chamar("POST", "/usuarios", { token: admin, corpo: { nome: "Maria Souza", rgm: "7770001" } });
    assert.equal(r.status, 201);
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.match(r.corpo.senhaTemporaria, PERMITIDOS);
    assert.equal(r.corpo.senhaPlana, undefined);
    assert.equal(r.corpo.senhaAlterada, false);

    const login = await chamar("POST", "/auth/login", { corpo: { rgm: "7770001", senha: r.corpo.senhaTemporaria } });
    assert.equal(login.status, 200);

    const lista = await chamar("GET", "/usuarios", { token: admin });
    const texto = JSON.stringify(lista.corpo);
    assert.ok(!texto.includes(r.corpo.senhaTemporaria));
    const hash = (await prisma.usuario.findUniqueOrThrow({ where: { rgm: "7770001" } })).senha;
    assert.ok(!texto.includes(hash));
  });

  it("criar com senha escolhida pelo admin", async () => {
    const r = await chamar("POST", "/usuarios", {
      token: admin,
      corpo: { nome: "Joao Lima", rgm: "7770002", senha: "escolhida-1" },
    });
    assert.equal(r.status, 201);
    assert.equal(r.corpo.senhaTemporaria, undefined);
    assert.equal(r.corpo.senhaAlterada, false);
  });

  it("resetar devolve temporaria diferente a cada vez e zera o pedido de reset", async () => {
    const conta = await criarConta({ senha: "antiga-senha-1" });
    await prisma.usuario.update({
      where: { uuid: conta.usuario.uuid },
      data: { resetSenhaSolicitado: true, resetSenhaSolicitadoEm: new Date() },
    });
    const a = await chamar("POST", `/usuarios/${conta.usuario.uuid}/resetar-senha`, { token: admin });
    const b = await chamar("POST", `/usuarios/${conta.usuario.uuid}/resetar-senha`, { token: admin });
    assert.equal(a.status, 200);
    assert.equal(a.headers.get("cache-control"), "no-store");
    assert.match(a.corpo.senhaTemporaria, PERMITIDOS);
    assert.notEqual(a.corpo.senhaTemporaria, b.corpo.senhaTemporaria);
    assert.equal(a.corpo.senhaPlana, undefined);
    const atual = await prisma.usuario.findUniqueOrThrow({ where: { uuid: conta.usuario.uuid } });
    assert.equal(atual.resetSenhaSolicitado, false);
    assert.equal(atual.senhaAlterada, false);
    const velha = await chamar("POST", "/auth/login", { corpo: { rgm: conta.rgm, senha: "antiga-senha-1" } });
    assert.equal(velha.status, 401);
    const nova = await chamar("POST", "/auth/login", { corpo: { rgm: conta.rgm, senha: b.corpo.senhaTemporaria } });
    assert.equal(nova.status, 200);
  });
});
