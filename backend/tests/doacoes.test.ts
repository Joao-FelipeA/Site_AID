import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";

usarServidor();

let admin = "";
let aluno = "";
before(async () => {
  admin = (await criarConta({ eAdmin: true })).token;
  aluno = (await criarConta()).token;
});

describe("doacoes: formulario de doadores", () => {
  it("doacao nova guarda telefone e e-mail e copia o telefone para contato", async () => {
    const r = await chamar("POST", "/doacoes", {
      corpo: { nome: "Maria Doadora", telefone: "(11) 98888-7777", email: "maria@exemplo.com", materiais: ["Cabo USB"] },
    });
    assert.equal(r.status, 201, JSON.stringify(r.corpo));
    const salva = await prisma.doacao.findFirstOrThrow({ where: { nome: "Maria Doadora" }, include: { materiais: true } });
    assert.equal(salva.telefone, "(11) 98888-7777");
    assert.equal(salva.email, "maria@exemplo.com");
    assert.equal(salva.contato, "(11) 98888-7777");
    assert.equal(salva.materiais.length, 1);
  });

  it("e-mail e opcional", async () => {
    const r = await chamar("POST", "/doacoes", { corpo: { nome: "Sem Email", telefone: "11 90000-0000" } });
    assert.equal(r.status, 201, JSON.stringify(r.corpo));
    const salva = await prisma.doacao.findFirstOrThrow({ where: { nome: "Sem Email" } });
    assert.equal(salva.email, null);
  });

  it("sem telefone e sem contato -> 400", async () => {
    const r = await chamar("POST", "/doacoes", { corpo: { nome: "Fulano" } });
    assert.equal(r.status, 400);
  });

  it("e-mail invalido -> 400", async () => {
    const r = await chamar("POST", "/doacoes", { corpo: { nome: "Fulano", telefone: "119", email: "nao-e-email" } });
    assert.equal(r.status, 400);
  });

  it("telefone vazio e e-mail ruim -> 400 com os dois erros juntos", async () => {
    const r = await chamar("POST", "/doacoes", {
      corpo: { nome: "X", telefone: "", email: "email-ruim", materiais: ["a"] },
    });
    assert.equal(r.status, 400);
    const campos = r.corpo.detalhes?.fieldErrors ?? {};
    assert.ok(campos.telefone?.length, JSON.stringify(r.corpo));
    assert.ok(campos.email?.length, JSON.stringify(r.corpo));
  });

  it("a forma antiga { nome, contato } ainda cria", async () => {
    const r = await chamar("POST", "/doacoes", { corpo: { nome: "Antigo", contato: "antigo@x.com" } });
    assert.equal(r.status, 201, JSON.stringify(r.corpo));
    const salva = await prisma.doacao.findFirstOrThrow({ where: { nome: "Antigo" } });
    assert.equal(salva.contato, "antigo@x.com");
    assert.equal(salva.telefone, null);
  });

  it("doacoes antigas (sem telefone) ainda listam para o admin", async () => {
    await prisma.doacao.create({ data: { nome: "Legado", contato: "legado" } });
    const r = await chamar("GET", "/doacoes", { token: admin });
    assert.equal(r.status, 200);
    const legado = r.corpo.find((d: any) => d.nome === "Legado");
    assert.ok(legado);
    assert.equal(legado.telefone, null);
  });

  it("listar: aluno 403, sem sessao 401", async () => {
    assert.equal((await chamar("GET", "/doacoes", { token: aluno })).status, 403);
    assert.equal((await chamar("GET", "/doacoes")).status, 401);
  });

  it("a resposta publica do POST nao devolve contato de ninguem", async () => {
    await prisma.doacao.create({ data: { nome: "Outro", contato: "5511977776666", telefone: "5511977776666", email: "outro@x.com" } });
    const r = await chamar("POST", "/doacoes", {
      corpo: { nome: "Novo", telefone: "5511955554444", email: "novo@x.com" },
    });
    assert.equal(r.status, 201);
    const texto = JSON.stringify(r.corpo);
    for (const proibido of ["5511977776666", "outro@x.com", "5511955554444", "novo@x.com"]) {
      assert.ok(!texto.includes(proibido), `vazou ${proibido}`);
    }
  });
});
