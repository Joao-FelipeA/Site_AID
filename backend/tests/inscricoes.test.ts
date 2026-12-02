import { describe, it, before, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import {
  limparDecididasAntigas,
  limitesInscricao,
  reiniciarLimitadorInscricoes,
  consumirEnvio,
  verificarEnvio,
} from "../src/modules/inscricoes/inscricoes.service";

usarServidor();

let admin = "";
let aluno = "";
before(async () => {
  admin = (await criarConta({ eAdmin: true })).token;
  aluno = (await criarConta()).token;
});

const P = "/inscricoes";
const A = "/admin-inscricoes";

let seq = 0;
function corpo(extra: Record<string, unknown> = {}) {
  seq += 1;
  return {
    nome: "Maria Teste",
    rgm: `9${Date.now()}${seq}`,
    telefone: "(83) 9 8655-9853",
    email: "maria@exemplo.com",
    curso: "Engenharia",
    periodo: "3",
    diaPedido1: "SEGUNDA",
    diaPedido2: "TERCA",
    interesseRobotica: false,
    ...extra,
  };
}
const abrir = (aberta: boolean) => prisma.configuracaoInscricao.update({ where: { id: 1 }, data: { aberta } });
const total = () => prisma.inscricao.count();

function nova(rgm: string, extra: Record<string, unknown> = {}) {
  return prisma.inscricao.create({
    data: {
      nome: "N",
      rgm,
      telefone: "1",
      email: "",
      curso: "",
      periodo: "",
      diaPedido1: "SEGUNDA",
      diaPedido2: "TERCA",
      ...extra,
    },
  });
}

beforeEach(async () => {
  reiniciarLimitadorInscricoes();
  await prisma.inscricao.deleteMany();
  await abrir(true);
});
afterEach(() => {
  limitesInscricao.maxPendentes = 500;
});

describe("inscricoes publicas", () => {
  it("status aberto e fechado", async () => {
    assert.deepEqual((await chamar("GET", `${P}/status`)).corpo, { aberta: true });
    await abrir(false);
    assert.deepEqual((await chamar("GET", `${P}/status`)).corpo, { aberta: false });
  });

  it("fechado responde 409", async () => {
    await abrir(false);
    const r = await chamar("POST", P, { corpo: corpo() });
    assert.equal(r.status, 409);
    assert.equal(r.corpo.erro, "As inscricoes estao fechadas.");
    assert.equal(await total(), 0);
  });

  it("aberto cria PENDENTE com rgm aparado e zeros preservados", async () => {
    const r = await chamar("POST", P, { corpo: corpo({ rgm: "  00123  " }) });
    assert.equal(r.status, 201);
    assert.deepEqual(r.corpo, { recebida: true });
    const linha = await prisma.inscricao.findFirstOrThrow();
    assert.equal(linha.rgm, "00123");
    assert.equal(linha.status, "PENDENTE");
    assert.equal(linha.telefone, "(83) 9 8655-9853");
  });

  it("duplicata pendente, conta ativa, arquivada e isca respondem igual sem criar", async () => {
    const ok = await chamar("POST", P, { corpo: corpo({ rgm: "111" }) });
    const dup = await chamar("POST", P, { corpo: corpo({ rgm: "111" }) });
    assert.equal(await total(), 1);
    const ativa = await criarConta();
    const arq = await criarConta();
    await prisma.usuario.update({ where: { uuid: arq.usuario.uuid }, data: { arquivado: true, arquivadoEm: new Date() } });
    const rAtiva = await chamar("POST", P, { corpo: corpo({ rgm: ativa.rgm }) });
    const rArq = await chamar("POST", P, { corpo: corpo({ rgm: arq.rgm }) });
    const rIsca = await chamar("POST", P, { corpo: corpo({ site: "http://spam" }) });
    for (const r of [ok, dup, rAtiva, rArq, rIsca]) {
      assert.equal(r.status, 201);
      assert.deepEqual(r.corpo, { recebida: true });
    }
    assert.equal(await total(), 1);
  });

  it("corrida do mesmo RGM nao da 500", async () => {
    const c = corpo({ rgm: "777" });
    const rs = await Promise.all([1, 2, 3].map(() => chamar("POST", P, { corpo: c })));
    for (const r of rs) {
      assert.equal(r.status, 201, JSON.stringify(r.corpo));
      assert.deepEqual(r.corpo, { recebida: true });
    }
    assert.equal(await total(), 1);
  });

  it("11o envio valido na hora do mesmo IP -> 429", async () => {
    for (let i = 0; i < 10; i++) assert.equal((await chamar("POST", P, { corpo: corpo() })).status, 201);
    assert.equal((await chamar("POST", P, { corpo: corpo() })).status, 429);
  });

  it("envios invalidos nao contam no limite", async () => {
    for (let i = 0; i < 15; i++) {
      assert.equal((await chamar("POST", P, { corpo: { ...corpo(), email: "x" } })).status, 400);
    }
    for (let i = 0; i < 10; i++) assert.equal((await chamar("POST", P, { corpo: corpo() })).status, 201);
    assert.equal((await chamar("POST", P, { corpo: corpo() })).status, 429);
  });

  it("IPs distintos tem contadores separados", () => {
    for (let i = 0; i < 10; i++) consumirEnvio("1.1.1.1");
    assert.throws(() => verificarEnvio("1.1.1.1"), { status: 429 });
    assert.doesNotThrow(() => verificarEnvio("2.2.2.2"));
    assert.doesNotThrow(() => consumirEnvio("2.2.2.2"));
  });

  it("X-Forwarded-For nao zera o contador com trust proxy 0", async () => {
    for (let i = 0; i < 10; i++) {
      const r = await chamar("POST", P, { corpo: corpo(), headers: { "X-Forwarded-For": `10.0.0.${i}` } });
      assert.equal(r.status, 201);
    }
    const r = await chamar("POST", P, { corpo: corpo(), headers: { "X-Forwarded-For": "10.9.9.9" } });
    assert.equal(r.status, 429);
  });

  it("caractere nulo em campo -> 400 sem gravar", async () => {
    for (const campo of ["nome", "rgm", "telefone", "email", "curso", "periodo"]) {
      const r = await chamar("POST", P, { corpo: { ...corpo(), [campo]: "a\u0000b" } });
      assert.equal(r.status, 400, campo);
    }
    assert.equal(await total(), 0);
  });

  it("campo extra (status, usuarioUuid) nao e gravado", async () => {
    const r = await chamar("POST", P, { corpo: corpo({ rgm: "extra1", status: "APROVADA", dtaDecisao: "2020-01-01" }) });
    assert.equal(r.status, 201);
    const linha = await prisma.inscricao.findFirstOrThrow({ where: { rgm: "extra1" } });
    assert.equal(linha.status, "PENDENTE");
    assert.equal(linha.dtaDecisao, null);
  });

  it("isca com valor nao textual tambem finge sucesso sem gravar", async () => {
    for (const site of [1, true, { a: 1 }, ["x"], "bot"]) {
      const r = await chamar("POST", P, { corpo: corpo({ site }) });
      assert.equal(r.status, 201, JSON.stringify(site));
      assert.deepEqual(r.corpo, { recebida: true });
    }
    assert.equal(await total(), 0);
  });

  it("GET status e POST nao escrevem na configuracao", async () => {
    const antes = await prisma.configuracaoInscricao.findUniqueOrThrow({ where: { id: 1 } });
    await chamar("GET", `${P}/status`);
    await chamar("POST", P, { corpo: corpo() });
    const depois = await prisma.configuracaoInscricao.findUniqueOrThrow({ where: { id: 1 } });
    assert.equal(depois.dtaAtualizacao.getTime(), antes.dtaAtualizacao.getTime());
  });

  it("teto de pendentes -> 503", async () => {
    limitesInscricao.maxPendentes = 2;
    assert.equal((await chamar("POST", P, { corpo: corpo() })).status, 201);
    assert.equal((await chamar("POST", P, { corpo: corpo() })).status, 201);
    const r = await chamar("POST", P, { corpo: corpo() });
    assert.equal(r.status, 503);
    assert.equal(r.corpo.erro, "Inscricoes temporariamente indisponiveis.");
    assert.equal(await total(), 2);
  });

  it("validacoes -> 400 sem gravar", async () => {
    const ruins: Record<string, unknown>[] = [
      { email: "nao-e-email" },
      { telefone: undefined },
      { telefone: "   " },
      { diaPedido2: "SEGUNDA" },
      { diaPedido1: "SEXTA" },
      { interesseRobotica: true },
      { nome: "n".repeat(121) },
      { rgm: "1".repeat(41) },
      { rgm: "   " },
      { nome: "" },
    ];
    for (const ruim of ruins) {
      const r = await chamar("POST", P, { corpo: { ...corpo(), ...ruim } });
      assert.equal(r.status, 400, JSON.stringify(ruim));
    }
    assert.equal(await total(), 0);
    const ok = await chamar("POST", P, { corpo: corpo({ interesseRobotica: true, horarioRoboticaPedido: "H14" }) });
    assert.equal(ok.status, 201, JSON.stringify(ok.corpo));
  });

  it("nenhuma rota publica devolve dados de inscricao", async () => {
    await chamar("POST", P, { corpo: corpo({ rgm: "5551", telefone: "83999990000" }) });
    for (const caminho of [`${P}/status`, `${P}`, "/doacoes"]) {
      const r = await chamar("GET", caminho, { token: aluno });
      assert.ok(!JSON.stringify(r.corpo).includes("83999990000"), caminho);
    }
  });
});

describe("inscricoes admin", () => {
  it("so admin acessa todas as rotas", async () => {
    const rotas: [string, string, unknown?][] = [
      ["GET", A],
      ["GET", `${A}/config`],
      ["PUT", `${A}/config`, { aberta: true }],
      ["POST", `${A}/recusar`, { uuids: ["x"] }],
      ["DELETE", `${A}/x`],
    ];
    for (const [m, c, b] of rotas) {
      assert.equal((await chamar(m, c, { corpo: b })).status, 401, `${m} ${c}`);
      assert.equal((await chamar(m, c, { token: aluno, corpo: b })).status, 403, `${m} ${c}`);
    }
  });

  it("lista por chegada com contaExistente em lote", async () => {
    const ativa = await criarConta();
    const arq = await criarConta();
    await prisma.usuario.update({ where: { uuid: arq.usuario.uuid }, data: { arquivado: true, arquivadoEm: new Date() } });
    const base = Date.now();
    await nova(arq.rgm, { dtaCriacao: new Date(base + 3000) });
    await nova("livre-1", { dtaCriacao: new Date(base + 1000) });
    await nova(ativa.rgm, { dtaCriacao: new Date(base + 2000) });
    const r = await chamar("GET", A, { token: admin });
    assert.equal(r.status, 200);
    assert.deepEqual(
      r.corpo.map((i: any) => [i.rgm, i.contaExistente]),
      [
        ["livre-1", null],
        [ativa.rgm, "ativa"],
        [arq.rgm, "arquivada"],
      ],
    );
    assert.equal(r.corpo[0].telefone, "1");
    assert.equal((await chamar("GET", `${A}?status=XYZ`, { token: admin })).status, 400);
  });

  it("config abre e fecha", async () => {
    assert.deepEqual((await chamar("GET", `${A}/config`, { token: admin })).corpo, { aberta: true });
    const r = await chamar("PUT", `${A}/config`, { token: admin, corpo: { aberta: false } });
    assert.deepEqual(r.corpo, { aberta: false });
    assert.deepEqual((await chamar("GET", `${P}/status`)).corpo, { aberta: false });
    assert.equal((await chamar("PUT", `${A}/config`, { token: admin, corpo: { aberta: "sim" } })).status, 400);
  });

  it("recusar so atua em pendentes e grava dta_decisao", async () => {
    const a = await nova("r1");
    const b = await nova("r2", { status: "APROVADA" });
    const r = await chamar("POST", `${A}/recusar`, { token: admin, corpo: { uuids: [a.uuid, b.uuid] } });
    assert.equal(r.status, 200);
    const a2 = await prisma.inscricao.findUniqueOrThrow({ where: { uuid: a.uuid } });
    const b2 = await prisma.inscricao.findUniqueOrThrow({ where: { uuid: b.uuid } });
    assert.equal(a2.status, "RECUSADA");
    assert.ok(a2.dtaDecisao);
    assert.equal(b2.status, "APROVADA");
    assert.equal((await chamar("POST", `${A}/recusar`, { token: admin, corpo: { uuids: [] } })).status, 400);
  });

  it("excluir remove", async () => {
    const i = await nova("d1");
    assert.equal((await chamar("DELETE", `${A}/${i.uuid}`, { token: admin })).status, 204);
    assert.equal(await total(), 0);
    assert.equal((await chamar("DELETE", `${A}/${i.uuid}`, { token: admin })).status, 404);
  });

  it("limpeza apaga decididas > 90 dias e mantem recentes e pendentes", async () => {
    const dia = 86_400_000;
    const agora = new Date();
    const atras = (d: number) => new Date(agora.getTime() - d * dia);
    await nova("velha-a", { status: "APROVADA", dtaDecisao: atras(91) });
    await nova("velha-r", { status: "RECUSADA", dtaDecisao: atras(120) });
    await nova("nova-a", { status: "APROVADA", dtaDecisao: atras(89) });
    await nova("pend");
    assert.equal(await limparDecididasAntigas(agora), 2);
    const restam = (await prisma.inscricao.findMany({ orderBy: { rgm: "asc" } })).map((i) => i.rgm);
    assert.deepEqual(restam, ["nova-a", "pend"]);
    // a listagem tambem limpa
    await nova("velha2", { status: "RECUSADA", dtaDecisao: atras(200) });
    await chamar("GET", `${A}?status=RECUSADA`, { token: admin });
    assert.equal(await prisma.inscricao.count({ where: { rgm: "velha2" } }), 0);
  });
});
