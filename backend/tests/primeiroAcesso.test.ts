import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";

usarServidor();

const SENHA = "pri@1234";

async function aluno(contato: { telefone?: string; email?: string }, extra: { eAdmin?: boolean; senhaAlterada?: boolean } = {}) {
  const conta = await criarConta({ senha: SENHA, senhaAlterada: extra.senhaAlterada ?? false, eAdmin: extra.eAdmin });
  await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: contato });
  return conta.rgm;
}
const entrar = (rgm: string, confirmacao?: string, senha = SENHA) =>
  chamar("POST", "/auth/login", { corpo: { rgm, senha, ...(confirmacao === undefined ? {} : { confirmacao }) } });

describe("primeiro acesso: confirmacao do contato", () => {
  it("pede o telefone; so o certo entra, com ou sem formatacao e DDD", async () => {
    const rgm = await aluno({ telefone: "(83) 9 8888-7777", email: "a@exemplo.com" });
    const sem = await entrar(rgm);
    assert.equal(sem.status, 403);
    assert.equal(sem.corpo.pedirConfirmacao, "telefone");
    assert.equal(sem.corpo.token, undefined);
    const errado = await entrar(rgm, "83988880000");
    assert.equal(errado.status, 401);
    assert.equal(errado.corpo.token, undefined);
    assert.equal((await entrar(rgm, "7777")).status, 401);
    assert.equal((await entrar(rgm, "988887777")).status, 200);
  });

  it("sem telefone confirma o e-mail, sem diferenciar maiusculas", async () => {
    const rgm = await aluno({ email: "Maria@Exemplo.com" });
    assert.equal((await entrar(rgm)).corpo.pedirConfirmacao, "email");
    assert.equal((await entrar(rgm, "outra@exemplo.com")).status, 401);
    assert.equal((await entrar(rgm, " maria@exemplo.COM ")).status, 200);
  });

  it("senha errada nao revela que ha confirmacao", async () => {
    const rgm = await aluno({ telefone: "83988887777" });
    const r = await entrar(rgm, undefined, "errada-123");
    assert.equal(r.status, 401);
    assert.equal(r.corpo.pedirConfirmacao, undefined);
  });

  it("nao pede para admin, para quem ja trocou a senha nem para conta sem contato", async () => {
    assert.equal((await entrar(await aluno({ telefone: "83988887777" }, { eAdmin: true }))).status, 200);
    assert.equal((await entrar(await aluno({ telefone: "83988887777" }, { senhaAlterada: true }))).status, 200);
    assert.equal((await entrar(await aluno({}))).status, 200);
  });
});
