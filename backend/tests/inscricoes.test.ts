import { describe, it, before, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { env } from "../src/config/env";
import {
  limparDecididasAntigas,
  limitesInscricao,
  reiniciarLimitadorInscricoes,
  consumirEnvio,
  verificarEnvio,
  ganchosAprovacao,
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

  it("31o envio valido na hora do mesmo IP -> 429", async () => {
    for (let i = 0; i < 30; i++) assert.equal((await chamar("POST", P, { corpo: corpo() })).status, 201);
    assert.equal((await chamar("POST", P, { corpo: corpo() })).status, 429);
  });

  it("envios invalidos nao contam no limite", async () => {
    for (let i = 0; i < 15; i++) {
      assert.equal((await chamar("POST", P, { corpo: { ...corpo(), email: "x" } })).status, 400);
    }
    for (let i = 0; i < 30; i++) assert.equal((await chamar("POST", P, { corpo: corpo() })).status, 201);
    assert.equal((await chamar("POST", P, { corpo: corpo() })).status, 429);
  });

  it("IPs distintos tem contadores separados", () => {
    for (let i = 0; i < 30; i++) consumirEnvio("1.1.1.1");
    assert.throws(() => verificarEnvio("1.1.1.1"), { status: 429 });
    assert.doesNotThrow(() => verificarEnvio("2.2.2.2"));
    assert.doesNotThrow(() => consumirEnvio("2.2.2.2"));
  });

  it("X-Forwarded-For nao zera o contador com trust proxy 0", async () => {
    for (let i = 0; i < 30; i++) {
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
      { interesseRobotica: true, horarioRoboticaPedido: "H14" },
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
    const ok = await chamar("POST", P, { corpo: corpo({ interesseRobotica: true, horarioRoboticaPedido: "H15" }) });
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

describe("aprovacao em lote", () => {
  const AP = `${A}/aprovar`;
  const aprovar = (uuids: string[], token: string | null = admin) =>
    chamar("POST", AP, { token: token ?? undefined, corpo: { uuids } });
  let n = 0;
  const rg = () => `T3${Date.now()}${++n}`;
  const limparContas = () => prisma.usuario.deleteMany({ where: { rgm: { startsWith: "T3" } } });

  /** Ocupa `qtd` vagas de aula com contas ativas. */
  async function ocupar(dia: "SEGUNDA" | "TERCA" | "QUARTA" | "QUINTA" | "SEXTA", qtd: number) {
    await prisma.usuario.createMany({
      data: Array.from({ length: qtd }, () => ({ nome: "Ocupa", rgm: rg(), senha: "x", diaAula: dia })),
    });
  }
  async function ocuparRobotica(h: "H13" | "H14" | "H15" | "H16", qtd: number) {
    await prisma.usuario.createMany({
      data: Array.from({ length: qtd }, () => ({ nome: "Ocupa", rgm: rg(), senha: "x", horarioRobotica: h })),
    });
  }
  const lotar = async (exceto: Record<string, number> = {}) => {
    for (const d of ["SEGUNDA", "TERCA", "QUARTA", "QUINTA", "SEXTA"] as const) {
      await ocupar(d, env.capacidadeMaximaPorDia - (exceto[d] ?? 0));
    }
  };

  beforeEach(async () => {
    ganchosAprovacao.antesDeCriarConta = undefined;
    await limparContas();
  });
  afterEach(() => {
    ganchosAprovacao.antesDeCriarConta = undefined;
  });

  it("so admin; sem token 401; validacao 400 (vazio e mais de 200)", async () => {
    assert.equal((await aprovar([], admin)).status, 400);
    assert.equal((await aprovar(Array.from({ length: 201 }, (_, i) => `u${i}`), admin)).status, 400);
    assert.equal((await aprovar(["x"], aluno)).status, 403);
    assert.equal((await aprovar(["x"], null)).status, 401);
  });

  it("cria conta com senha temporaria que faz login, copia dados e marca a inscricao", async () => {
    const rgm = rg();
    const i = await nova(rgm, {
      nome: "Ana Nova",
      telefone: "(83) 9 1111-2222",
      email: "ana@x.com",
      curso: "ADS",
      periodo: "2",
      diaPedido1: "QUARTA",
      diaPedido2: "QUINTA",
      interesseRobotica: true,
      horarioRoboticaPedido: "H15",
    });
    const r = await aprovar([i.uuid]);
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.deepEqual(r.corpo.ignoradas, []);
    assert.equal(r.corpo.aprovadas.length, 1);
    const a = r.corpo.aprovadas[0];
    assert.equal(a.uuid, i.uuid);
    assert.equal(a.tipo, "criada");
    assert.equal(a.nome, "Ana Nova");
    assert.equal(a.rgm, rgm);
    assert.equal(a.telefone, "(83) 9 1111-2222");
    assert.equal(a.diaAula, "QUARTA");
    assert.equal(a.horarioRobotica, "H15");
    assert.equal(a.avisoRobotica, undefined);
    assert.equal(typeof a.senhaTemporaria, "string");

    const u = await prisma.usuario.findUniqueOrThrow({ where: { rgm } });
    assert.equal(u.senhaAlterada, false);
    assert.equal(u.eAdmin, false);
    assert.equal(u.telefone, "(83) 9 1111-2222");
    assert.equal(u.email, "ana@x.com");
    assert.equal(u.curso, "ADS");
    assert.equal(u.periodo, "2");
    assert.equal(u.diaAula, "QUARTA");
    assert.equal(u.horarioRobotica, "H15");
    assert.equal(u.interesseRobotica, true);
    const login = await chamar("POST", "/auth/login", { corpo: { rgm, senha: a.senhaTemporaria, confirmacao: "83 91111-2222" } });
    assert.equal(login.status, 200);

    const dep = await prisma.inscricao.findUniqueOrThrow({ where: { uuid: i.uuid } });
    assert.equal(dep.status, "APROVADA");
    assert.equal(dep.usuarioUuid, u.uuid);
    assert.ok(dep.dtaDecisao);
  });

  it("contatos opcionais vazios da inscricao viram null no usuario", async () => {
    const rgm = rg();
    const i = await nova(rgm, { telefone: "(83) 9 1111-2222" });
    const r = await aprovar([i.uuid]);
    assert.equal(r.status, 200);
    const u = await prisma.usuario.findUniqueOrThrow({ where: { rgm } });
    assert.equal(u.email, null);
    assert.equal(u.curso, null);
    assert.equal(u.periodo, null);
    assert.equal(u.interesseRobotica, false);
    assert.equal(u.horarioRobotica, null);
  });

  it("a senha temporaria so existe na resposta da aprovacao", async () => {
    const i = await nova(rg());
    const r = await aprovar([i.uuid]);
    const senha = r.corpo.aprovadas[0].senhaTemporaria as string;
    for (const status of ["APROVADA", "PENDENTE"]) {
      const l = await chamar("GET", `${A}?status=${status}`, { token: admin });
      assert.ok(!JSON.stringify(l.corpo).includes(senha));
    }
    const dep = await prisma.inscricao.findUniqueOrThrow({ where: { uuid: i.uuid } });
    assert.ok(!JSON.stringify(dep).includes(senha));
  });

  it("dia pedido cheio e 1a e 2a cheias: realoca para dia com vaga", async () => {
    await ocupar("SEGUNDA", env.capacidadeMaximaPorDia);
    await ocupar("TERCA", env.capacidadeMaximaPorDia);
    const a = await nova(rg(), { diaPedido1: "SEGUNDA", diaPedido2: "TERCA" });
    const r = await aprovar([a.uuid]);
    assert.equal(r.status, 200);
    assert.ok(["QUARTA", "QUINTA", "SEXTA"].includes(r.corpo.aprovadas[0].diaAula));
    const u = await prisma.usuario.findUniqueOrThrow({ where: { rgm: a.rgm } });
    assert.equal(u.origemDiaAula, "REALOCADO");
  });

  it("2a opcao quando a 1a esta cheia", async () => {
    await ocupar("SEGUNDA", env.capacidadeMaximaPorDia);
    const a = await nova(rg(), { diaPedido1: "SEGUNDA", diaPedido2: "TERCA" });
    const r = await aprovar([a.uuid]);
    assert.equal(r.corpo.aprovadas[0].diaAula, "TERCA");
  });

  it("arquivadas nao ocupam vaga; aprovadas do mesmo lote contam para as seguintes", async () => {
    await ocupar("SEGUNDA", env.capacidadeMaximaPorDia - 1);
    await prisma.usuario.createMany({
      data: Array.from({ length: 5 }, () => ({
        nome: "Arq",
        rgm: rg(),
        senha: "x",
        diaAula: "SEGUNDA" as const,
        arquivado: true,
      })),
    });
    const a = await nova(rg(), { diaPedido1: "SEGUNDA", diaPedido2: "TERCA", dtaCriacao: new Date(Date.now() - 2000) });
    const b = await nova(rg(), { diaPedido1: "SEGUNDA", diaPedido2: "TERCA", dtaCriacao: new Date(Date.now() - 1000) });
    const r = await aprovar([a.uuid, b.uuid]);
    assert.equal(r.corpo.aprovadas[0].diaAula, "SEGUNDA");
    assert.equal(r.corpo.aprovadas[1].diaAula, "TERCA");
  });

  it("lote maior que as vagas: excedente fica PENDENTE 'sem vaga' e a capacidade nunca estoura", async () => {
    await lotar({ SEGUNDA: 2 });
    const is = [];
    for (let k = 0; k < 3; k++) is.push(await nova(rg(), { dtaCriacao: new Date(Date.now() - 3000 + k) }));
    const r = await aprovar(is.map((i) => i.uuid));
    assert.equal(r.status, 200);
    assert.equal(r.corpo.aprovadas.length, 2);
    assert.deepEqual(r.corpo.ignoradas, [{ uuid: is[2].uuid, motivo: "sem vaga" }]);
    const dep = await prisma.inscricao.findUniqueOrThrow({ where: { uuid: is[2].uuid } });
    assert.equal(dep.status, "PENDENTE");
    assert.equal(dep.dtaDecisao, null);
    assert.equal(await prisma.usuario.count({ where: { rgm: dep.rgm } }), 0);
    for (const d of ["SEGUNDA", "TERCA", "QUARTA", "QUINTA", "SEXTA"] as const) {
      assert.ok((await prisma.usuario.count({ where: { diaAula: d, arquivado: false } })) <= env.capacidadeMaximaPorDia);
    }
  });

  it("respeita a ordem de chegada, nao a ordem do corpo", async () => {
    await lotar({ SEGUNDA: 1 });
    const velha = await nova(rg(), { dtaCriacao: new Date(Date.now() - 5000) });
    const recente = await nova(rg(), { dtaCriacao: new Date(Date.now() - 1000) });
    const r = await aprovar([recente.uuid, velha.uuid]);
    assert.deepEqual(r.corpo.aprovadas.map((a: any) => a.uuid), [velha.uuid]);
    assert.deepEqual(r.corpo.ignoradas, [{ uuid: recente.uuid, motivo: "sem vaga" }]);
  });

  it("conta ativa: ignorada, inscricao continua PENDENTE e a conta nao muda", async () => {
    const conta = await criarConta({ nome: "Original" });
    const antes = await prisma.usuario.findUniqueOrThrow({ where: { uuid: conta.usuario.uuid } });
    const i = await nova(conta.rgm, { nome: "Outro Nome", telefone: "999" });
    const r = await aprovar([i.uuid]);
    assert.deepEqual(r.corpo, { aprovadas: [], ignoradas: [{ uuid: i.uuid, motivo: "conta ativa" }] });
    assert.equal((await prisma.inscricao.findUniqueOrThrow({ where: { uuid: i.uuid } })).status, "PENDENTE");
    const depois = await prisma.usuario.findUniqueOrThrow({ where: { uuid: conta.usuario.uuid } });
    assert.deepEqual(depois, antes);
  });

  it("conta arquivada: reativada, senha anterior vale, sem senhaTemporaria, dia redistribuido", async () => {
    const conta = await criarConta({ nome: "Antiga", senha: "minha-senha-antiga-9" });
    await prisma.usuario.update({
      where: { uuid: conta.usuario.uuid },
      data: { arquivado: true, arquivadoEm: new Date(), telefone: "111", email: null, frequencia: 7 },
    });
    const i = await nova(conta.rgm, {
      nome: "Nome Novo",
      telefone: "222",
      email: "volta@x.com",
      curso: "",
      diaPedido1: "QUINTA",
      diaPedido2: "QUARTA",
      interesseRobotica: true,
      horarioRoboticaPedido: "H16",
    });
    const r = await aprovar([i.uuid]);
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    const a = r.corpo.aprovadas[0];
    assert.equal(a.tipo, "reativada");
    assert.equal(a.senhaTemporaria, undefined);
    assert.equal(a.diaAula, "QUINTA");
    // Inscricao antiga com outro horario: so ha turma as 15h.
    assert.equal(a.horarioRobotica, "H15");
    assert.equal(a.telefone, "222");
    const u = await prisma.usuario.findUniqueOrThrow({ where: { uuid: conta.usuario.uuid } });
    assert.equal(u.arquivado, false);
    assert.equal(u.arquivadoEm, null);
    assert.ok(u.faltasDesde);
    assert.equal(u.nome, "Antiga");
    assert.equal(u.telefone, "111"); // ja preenchido: prevalece
    assert.equal(u.email, "volta@x.com"); // vazio: preenchido
    assert.equal(u.curso, null); // '' nao vira texto vazio
    assert.equal(u.frequencia, 7);
    assert.equal(u.diaAula, "QUINTA");
    assert.equal(u.origemHorarioRobotica, "REALOCADO");
    assert.equal(
      (await chamar("POST", "/auth/login", { corpo: { rgm: conta.rgm, senha: "minha-senha-antiga-9" } })).status,
      200,
    );
    const dep = await prisma.inscricao.findUniqueOrThrow({ where: { uuid: i.uuid } });
    assert.equal(dep.status, "APROVADA");
    assert.equal(dep.usuarioUuid, conta.usuario.uuid);
  });

  it("conta de administrador (mesmo arquivada) e ignorada como conta ativa", async () => {
    const conta = await criarConta({ eAdmin: true });
    await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: { arquivado: true, arquivadoEm: new Date() } });
    const i = await nova(conta.rgm, {});
    const r = await aprovar([i.uuid]);
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.deepEqual(r.corpo.aprovadas, []);
    assert.deepEqual(r.corpo.ignoradas, [{ uuid: i.uuid, motivo: "conta ativa" }]);
    const u = await prisma.usuario.findUniqueOrThrow({ where: { uuid: conta.usuario.uuid } });
    assert.equal(u.arquivado, true);
    assert.equal((await prisma.inscricao.findUniqueOrThrow({ where: { uuid: i.uuid } })).status, "PENDENTE");
  });

  it("conta arquivada sem vaga em nenhum dia continua arquivada e pendente", async () => {
    await lotar();
    const conta = await criarConta();
    await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: { arquivado: true, arquivadoEm: new Date() } });
    const i = await nova(conta.rgm);
    const r = await aprovar([i.uuid]);
    assert.deepEqual(r.corpo.ignoradas, [{ uuid: i.uuid, motivo: "sem vaga" }]);
    assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { uuid: conta.usuario.uuid } })).arquivado, true);
    assert.equal((await prisma.inscricao.findUniqueOrThrow({ where: { uuid: i.uuid } })).status, "PENDENTE");
  });

  it("robotica sem vaga: aprova sem robotica e avisa", async () => {
    await ocuparRobotica("H15", env.capacidadeMaximaRobotica);
    const i = await nova(rg(), { interesseRobotica: true, horarioRoboticaPedido: "H15" });
    const r = await aprovar([i.uuid]);
    assert.equal(r.status, 200);
    const a = r.corpo.aprovadas[0];
    assert.equal(a.horarioRobotica, null);
    assert.equal(typeof a.avisoRobotica, "string");
    assert.ok(a.avisoRobotica.length > 0);
    const u = await prisma.usuario.findUniqueOrThrow({ where: { rgm: a.rgm } });
    assert.equal(u.horarioRobotica, null);
    assert.equal(u.interesseRobotica, false);
  });

  it("uuid inexistente e ja decidida sao ignorados", async () => {
    const aprov = await nova(rg(), { status: "APROVADA", dtaDecisao: new Date() });
    const rec = await nova(rg(), { status: "RECUSADA", dtaDecisao: new Date() });
    const r = await aprovar(["nao-existe", aprov.uuid, rec.uuid]);
    assert.deepEqual(r.corpo.aprovadas, []);
    const por = new Map(r.corpo.ignoradas.map((x: any) => [x.uuid, x.motivo]));
    assert.equal(por.get("nao-existe"), "nao encontrada");
    assert.equal(por.get(aprov.uuid), "ja decidida");
    assert.equal(por.get(rec.uuid), "ja decidida");
    assert.equal(await prisma.usuario.count({ where: { rgm: { in: [aprov.rgm, rec.rgm] } } }), 0);
  });

  it("uuids repetidos no corpo processam uma vez", async () => {
    const i = await nova(rg());
    const r = await aprovar([i.uuid, i.uuid]);
    assert.equal(r.corpo.aprovadas.length, 1);
    assert.deepEqual(r.corpo.ignoradas, []);
  });

  it("duas aprovacoes simultaneas da mesma inscricao criam uma conta so, sem 500", async () => {
    const i = await nova(rg());
    const rs = await Promise.all([aprovar([i.uuid]), aprovar([i.uuid]), aprovar([i.uuid])]);
    for (const r of rs) assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.equal(rs.flatMap((r) => r.corpo.aprovadas).length, 1);
    for (const r of rs.filter((x) => x.corpo.aprovadas.length === 0)) {
      assert.deepEqual(r.corpo.ignoradas, [{ uuid: i.uuid, motivo: "ja decidida" }]);
    }
    assert.equal(await prisma.usuario.count({ where: { rgm: i.rgm } }), 1);
  });

  it("lotes simultaneos nao estouram a capacidade", async () => {
    await lotar({ SEGUNDA: 3 });
    const is = [];
    for (let k = 0; k < 6; k++) is.push(await nova(rg(), { dtaCriacao: new Date(Date.now() - 9000 + k) }));
    const rs = await Promise.all([aprovar(is.slice(0, 3).map((x) => x.uuid)), aprovar(is.slice(3).map((x) => x.uuid))]);
    for (const r of rs) assert.equal(r.status, 200);
    assert.equal(rs.flatMap((r) => r.corpo.aprovadas).length, 3);
    assert.ok((await prisma.usuario.count({ where: { diaAula: "SEGUNDA", arquivado: false } })) <= env.capacidadeMaximaPorDia);
  });

  it("falha no meio desfaz tudo (nada fica pela metade)", async () => {
    const a = await nova(rg(), { dtaCriacao: new Date(Date.now() - 2000) });
    const b = await nova(rg(), { dtaCriacao: new Date(Date.now() - 1000) });
    ganchosAprovacao.antesDeCriarConta = async (rgm) => {
      if (rgm === b.rgm) throw new Error("falha simulada");
    };
    const r = await aprovar([a.uuid, b.uuid]);
    assert.equal(r.status, 500);
    assert.equal(await prisma.usuario.count({ where: { rgm: { in: [a.rgm, b.rgm] } } }), 0);
    for (const x of [a, b]) {
      const dep = await prisma.inscricao.findUniqueOrThrow({ where: { uuid: x.uuid } });
      assert.equal(dep.status, "PENDENTE");
      assert.equal(dep.usuarioUuid, null);
      assert.equal(dep.dtaDecisao, null);
    }
  });

  it("RGM criado por outra via no meio da corrida: sem 500, vira 'conta ativa' e o resto e aprovado", async () => {
    const a = await nova(rg(), { dtaCriacao: new Date(Date.now() - 2000) });
    const b = await nova(rg(), { dtaCriacao: new Date(Date.now() - 1000) });
    let uma = true;
    ganchosAprovacao.antesDeCriarConta = async (rgm) => {
      if (rgm === b.rgm && uma) {
        uma = false;
        await prisma.usuario.create({ data: { nome: "Corrida", rgm: b.rgm, senha: "x" } });
      }
    };
    const r = await aprovar([a.uuid, b.uuid]);
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.deepEqual(r.corpo.aprovadas.map((x: any) => x.uuid), [a.uuid]);
    assert.deepEqual(r.corpo.ignoradas, [{ uuid: b.uuid, motivo: "conta ativa" }]);
    assert.equal(await prisma.usuario.count({ where: { rgm: { in: [a.rgm, b.rgm] } } }), 2);
    assert.equal((await prisma.inscricao.findUniqueOrThrow({ where: { uuid: a.uuid } })).status, "APROVADA");
  });

  it("usuarioUuid pendurado (conta apagada depois) nao atrapalha novas decisoes", async () => {
    const rgm = rg();
    const i = await nova(rgm);
    const r1 = await aprovar([i.uuid]);
    assert.equal(r1.corpo.aprovadas.length, 1);
    await prisma.usuario.delete({ where: { rgm } });
    const r2 = await aprovar([i.uuid]);
    assert.deepEqual(r2.corpo.ignoradas, [{ uuid: i.uuid, motivo: "ja decidida" }]);
    const j = await nova(rgm);
    const r3 = await aprovar([j.uuid]);
    assert.equal(r3.status, 200);
    assert.equal(r3.corpo.aprovadas[0].tipo, "criada");
    assert.equal((await chamar("GET", `${A}?status=APROVADA`, { token: admin })).status, 200);
  });
});
