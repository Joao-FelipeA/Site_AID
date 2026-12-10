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

describe("senha inicial", () => {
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
    assert.equal(r.corpo.senhaTemporaria, "mar@0001");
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

  it("admin novo continua com senha sorteada", async () => {
    const r = await chamar("POST", "/usuarios", { token: admin, corpo: { nome: "Chefe", rgm: "7770003", eAdmin: true } });
    assert.equal(r.status, 201);
    assert.match(r.corpo.senhaTemporaria, PERMITIDOS);
  });

  it("resetar volta para a senha padrao do aluno e zera o pedido de reset", async () => {
    const conta = await criarConta({ nome: "Pedro Alves", senha: "antiga-senha-1" });
    await prisma.usuario.update({
      where: { uuid: conta.usuario.uuid },
      data: { resetSenhaSolicitado: true, resetSenhaSolicitadoEm: new Date() },
    });
    const r = await chamar("POST", `/usuarios/${conta.usuario.uuid}/resetar-senha`, { token: admin });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.equal(r.corpo.senhaTemporaria, `ped@${conta.rgm.slice(-4)}`);
    const atual = await prisma.usuario.findUniqueOrThrow({ where: { uuid: conta.usuario.uuid } });
    assert.equal(atual.resetSenhaSolicitado, false);
    assert.equal(atual.senhaAlterada, false);
    const velha = await chamar("POST", "/auth/login", { corpo: { rgm: conta.rgm, senha: "antiga-senha-1" } });
    assert.equal(velha.status, 401);
  });
});
