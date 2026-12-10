import { describe, it, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { env } from "../src/config/env";
import { verificadorGoogle } from "../src/lib/google";
import { reiniciarLimitadorContaGoogle } from "../src/modules/usuarios/contaGoogle";

usarServidor();

const SENHA = "senha-de-teste-1";
let admin: Awaited<ReturnType<typeof criarConta>>;
before(async () => {
  (env as { googleClientId?: string }).googleClientId = "cliente-de-teste";
  // Nos testes, a "credencial" e o proprio identificador da conta Google.
  verificadorGoogle.verificar = async (credential) => {
    if (credential === "ruim") throw new Error("token invalido");
    return { sub: credential, email: `${credential}@exemplo.com`, nome: "Pessoa" };
  };
  admin = await criarConta({ eAdmin: true });
});
beforeEach(() => reiniciarLimitadorContaGoogle());

const vincular = (token: string, credential: string, senhaAtual = SENHA) =>
  chamar("PUT", "/usuarios/me/google", { token, corpo: { credential, senhaAtual } });
const redefinir = (credential: string, novaSenha = "outra-senha-9") =>
  chamar("POST", "/auth/redefinir-com-google", { corpo: { credential, novaSenha } });

describe("recuperacao de senha pelo Google", () => {
  it("vincula com a senha atual e depois redefine a senha com a mesma conta Google", async () => {
    const aluno = await criarConta();
    assert.equal((await chamar("GET", "/usuarios/me/google", { token: aluno.token })).corpo.email, null);
    assert.equal((await vincular(aluno.token, "g-ana")).status, 200);
    assert.equal((await chamar("GET", "/usuarios/me/google", { token: aluno.token })).corpo.email, "g-ana@exemplo.com");
    await prisma.usuario.update({ where: { uuid: aluno.usuario.uuid }, data: { resetSenhaSolicitado: true } });

    const r = await redefinir("g-ana");
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.equal(r.corpo.rgm, aluno.rgm);
    const login = await chamar("POST", "/auth/login", { corpo: { rgm: aluno.rgm, senha: "outra-senha-9" } });
    assert.equal(login.status, 200);
    assert.equal(login.corpo.usuario.resetSenhaSolicitado, false);
    assert.ok(!JSON.stringify(login.corpo).includes("g-ana"));
  });

  it("senha atual errada ou credencial ruim nao vinculam (400, sem encerrar a sessao)", async () => {
    const aluno = await criarConta();
    assert.equal((await vincular(aluno.token, "g-bia", "errada-123")).status, 400);
    assert.equal((await vincular(aluno.token, "ruim")).status, 400);
    assert.equal(await prisma.contaGoogle.count({ where: { usuarioUuid: aluno.usuario.uuid } }), 0);
  });

  it("uma conta Google vale para um aluno so; sem login nao vincula", async () => {
    const um = await criarConta();
    const dois = await criarConta();
    assert.equal((await vincular(um.token, "g-repetida")).status, 200);
    assert.equal((await vincular(dois.token, "g-repetida")).status, 409);
    assert.equal((await chamar("PUT", "/usuarios/me/google", { corpo: { credential: "x", senhaAtual: SENHA } })).status, 401);
  });

  it("conta Google nao vinculada, desvinculada, arquivada ou de admin nao redefine", async () => {
    assert.equal((await redefinir("g-ninguem")).status, 404);
    assert.equal((await vincular(admin.token, "g-admin")).status, 403);

    const aluno = await criarConta();
    await vincular(aluno.token, "g-caio");
    await prisma.usuario.update({ where: { uuid: aluno.usuario.uuid }, data: { arquivado: true } });
    assert.equal((await redefinir("g-caio")).status, 404);
    await prisma.usuario.update({ where: { uuid: aluno.usuario.uuid }, data: { arquivado: false, eAdmin: true } });
    assert.equal((await redefinir("g-caio")).status, 404);
    await prisma.usuario.update({ where: { uuid: aluno.usuario.uuid }, data: { eAdmin: false } });
    assert.equal((await chamar("DELETE", "/usuarios/me/google", { token: aluno.token })).status, 204);
    assert.equal((await redefinir("g-caio")).status, 404);
  });

  it("senha curta e recusada; reset pelo admin desfaz o vinculo", async () => {
    const aluno = await criarConta();
    await vincular(aluno.token, "g-duda");
    assert.equal((await redefinir("g-duda", "curta")).status, 400);
    const r = await chamar("POST", `/usuarios/${aluno.usuario.uuid}/resetar-senha`, { token: admin.token });
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.equal((await redefinir("g-duda")).status, 404);
  });

  it("11a tentativa na hora do mesmo IP -> 429", async () => {
    for (let i = 0; i < 10; i++) assert.equal((await redefinir("g-ninguem")).status, 404);
    assert.equal((await redefinir("g-ninguem")).status, 429);
  });
});
