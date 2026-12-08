import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";

usarServidor();

let admin = "";
let aluno = "";
const LINK = "https://chat.whatsapp.com/AbCdEf123456";
const A = "/admin-turma/checkin";

before(async () => {
  admin = (await criarConta({ eAdmin: true })).token;
  aluno = (await criarConta()).token;
});

beforeEach(async () => {
  await prisma.turmaSelecao.deleteMany();
  await prisma.turmaSelecao.create({
    data: {
      candidatos: {
        create: [
          { ordem: 1, nome: "Maria da Silva Souza", rgm: "0012345", telefone: "83999990000" },
          { ordem: 2, nome: "Joao", rgm: "777" },
        ],
      },
    },
  });
});

const abrir = (linkGrupo = LINK, token = admin) => chamar("POST", `${A}/abrir`, { token, corpo: { linkGrupo } });
const publico = (rota: string, corpo: unknown) => chamar("POST", `/imersao/${rota}`, { corpo });

async function codigoDoTelao() {
  const r = await chamar("GET", `${A}/codigo`, { token: admin });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  return new URL(r.corpo.url).searchParams.get("c")!;
}

async function passeNovo() {
  const r = await publico("entrar", { codigo: await codigoDoTelao() });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  return r.corpo.passe as string;
}

const escolhas = { diaPedido1: "SEGUNDA", diaPedido2: "QUARTA", robotica: true };
const candidato = (rgm: string) => prisma.turmaCandidato.findFirstOrThrow({ where: { rgm } });

describe("check-in da imersao: equipe", () => {
  it("so admin abre, e so com link de grupo do WhatsApp", async () => {
    assert.equal((await abrir(LINK, aluno)).status, 403);
    for (const ruim of ["", "http://chat.whatsapp.com/abc123", "https://exemplo.test/x", "https://chat.whatsapp.com/"]) {
      assert.equal((await abrir(ruim)).status, 400, ruim);
    }
    assert.equal((await abrir()).status, 200);
    const r = await chamar("GET", "/admin-turma", { token: admin });
    assert.equal(r.corpo.selecao.checkinAberto, true);
    assert.equal(r.corpo.selecao.linkGrupo, LINK);
    // Libera o passo de presenca e dias sem a planilha da reuniao.
    assert.equal(r.corpo.selecao.reuniaoEnviada, true);
  });

  it("nao deixa confirmar a turma com o check-in aberto", async () => {
    await abrir();
    const r = await chamar("POST", "/admin-turma/confirmar", { token: admin });
    assert.equal(r.status, 409);
    assert.match(r.corpo.erro, /Encerre o check-in/);
  });

  it("sem selecao nao abre; encerrado nao tem codigo", async () => {
    assert.equal((await chamar("GET", `${A}/codigo`, { token: admin })).status, 409);
    await prisma.turmaSelecao.deleteMany();
    assert.equal((await abrir()).status, 404);
  });
});

describe("check-in da imersao: candidato", () => {
  it("confirma uma vez, recebe o link e o recibo mostra de novo", async () => {
    await abrir();
    const passe = await passeNovo();
    const achado = await publico("buscar", { passe, rgm: "12345" });
    assert.equal(achado.status, 200, JSON.stringify(achado.corpo));
    assert.deepEqual(achado.corpo, { nome: "Maria S.", pedirTelefone: false });

    const ok = await publico("confirmar", { passe, rgm: "12345", ...escolhas, telefone: "83000000000" });
    assert.equal(ok.status, 200, JSON.stringify(ok.corpo));
    assert.equal(ok.corpo.linkGrupo, LINK);
    const salvo = await candidato("0012345");
    assert.equal(salvo.presente, true);
    assert.ok(salvo.checkinEm);
    assert.deepEqual([salvo.diaPedido1, salvo.diaPedido2, salvo.robotica], ["SEGUNDA", "QUARTA", true]);
    assert.equal(salvo.telefone, "83999990000", "telefone da planilha nao e trocado");

    const outra = await publico("confirmar", { passe: await passeNovo(), rgm: "12345", ...escolhas });
    assert.equal(outra.status, 409);
    assert.doesNotMatch(JSON.stringify(outra.corpo), /whatsapp/);
    assert.equal((await publico("buscar", { passe: await passeNovo(), rgm: "12345" })).status, 409);

    const denovo = await publico("recibo", { recibo: ok.corpo.recibo });
    assert.deepEqual(denovo.corpo, { nome: "Maria S.", linkGrupo: LINK });
    assert.equal((await publico("recibo", { recibo: `${ok.corpo.recibo}x` })).status, 404);
  });

  it("pede telefone so de quem nao tem e valida os dias", async () => {
    await abrir();
    const passe = await passeNovo();
    assert.equal((await publico("buscar", { passe, rgm: "777" })).corpo.pedirTelefone, true);
    for (const dias of [{ diaPedido1: "SEGUNDA", diaPedido2: "SEGUNDA" }, { diaPedido1: "SEXTA", diaPedido2: "SEGUNDA" }]) {
      assert.equal((await publico("confirmar", { passe, rgm: "777", ...dias, robotica: false })).status, 400);
    }
    const ok = await publico("confirmar", { passe, rgm: "777", ...escolhas, telefone: "(83) 98888-7777" });
    assert.equal(ok.status, 200);
    assert.equal((await candidato("777")).telefone, "(83) 98888-7777");
  });

  it("RGM fora da planilha manda procurar a equipe", async () => {
    await abrir();
    const r = await publico("buscar", { passe: await passeNovo(), rgm: "999999" });
    assert.equal(r.status, 404);
    assert.match(r.corpo.erro, /equipe/);
  });

  it("envios simultaneos do mesmo RGM: so um vale", async () => {
    await abrir();
    const passes = [await passeNovo(), await passeNovo(), await passeNovo()];
    const respostas = await Promise.all(passes.map((passe) => publico("confirmar", { passe, rgm: "777", ...escolhas })));
    assert.deepEqual(respostas.map((r) => r.status).sort(), [200, 409, 409]);
  });

  it("recusa QR invalido, passe adulterado ou de login, e tudo depois de encerrar", async () => {
    await abrir();
    const codigo = await codigoDoTelao();
    assert.equal((await publico("entrar", { codigo: "qualquer" })).status, 400);
    const passe = await passeNovo();
    for (const falso of ["", "abc", `${passe}x`, admin]) {
      assert.equal((await publico("buscar", { passe: falso, rgm: "777" })).status, 403, falso.slice(0, 12));
    }
    assert.equal((await chamar("GET", "/usuarios/me", { token: passe })).status, 401);
    assert.equal((await chamar("POST", `${A}/encerrar`, { token: admin })).status, 200);
    assert.equal((await publico("entrar", { codigo })).status, 409);
    assert.equal((await publico("buscar", { passe, rgm: "777" })).status, 409);
    assert.equal((await publico("confirmar", { passe, rgm: "777", ...escolhas })).status, 409);
  });

  it("passe de outra selecao nao vale, e descartar apaga o recibo", async () => {
    await abrir();
    const passe = await passeNovo();
    const ok = await publico("confirmar", { passe, rgm: "777", ...escolhas });
    await chamar("DELETE", "/admin-turma", { token: admin });
    assert.equal((await publico("recibo", { recibo: ok.corpo.recibo })).status, 404);
    await prisma.turmaSelecao.create({ data: { candidatos: { create: [{ ordem: 1, nome: "Ana", rgm: "777" }] } } });
    await abrir();
    assert.equal((await publico("buscar", { passe, rgm: "777" })).status, 403);
  });

  it("limita as tentativas de RGM por leitura do QR", async () => {
    await abrir();
    const passe = await passeNovo();
    let ultimo = 0;
    for (let i = 0; i < 9; i++) ultimo = (await publico("buscar", { passe, rgm: `5000${i}` })).status;
    assert.equal(ultimo, 429);
  });
});
