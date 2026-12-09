import { describe, it, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { env } from "../src/config/env";
import { assinarToken, verificarToken } from "../src/lib/jwt";
import { verificadorGoogle, verificarComCliente } from "../src/lib/google";
import { reiniciarLimitadorGoogle } from "../src/modules/visitantes/visitantes.service";

usarServidor();

const GOOGLE = "/auth/google";
const ME = "/visitante/me";
const CLIENT_ID_ORIGINAL = env.googleClientId;
const verificarOriginal = verificadorGoogle.verificar;

type Identidade = { sub: string; email: string; nome: string };
let identidade: Identidade;
let chamadasAoGoogle = 0;
let admin: Awaited<ReturnType<typeof criarConta>>;
let aluno: Awaited<ReturnType<typeof criarConta>>;

before(async () => {
  admin = await criarConta({ eAdmin: true });
  aluno = await criarConta();
  env.googleClientId = "cliente-de-teste.apps.googleusercontent.com";
  // Ponto de substituicao documentado em lib/google.ts: a suite nunca chama o Google.
  verificadorGoogle.verificar = async (credential: string) => {
    chamadasAoGoogle += 1;
    if (credential === "invalido") throw new Error("token invalido");
    return identidade;
  };
});
after(() => {
  env.googleClientId = CLIENT_ID_ORIGINAL;
  verificadorGoogle.verificar = verificarOriginal;
});
beforeEach(() => {
  reiniciarLimitadorGoogle();
  chamadasAoGoogle = 0;
  identidade = { sub: `sub-${Math.random().toString(36).slice(2)}`, email: "ana@gmail.com", nome: "Ana Paula Souza" };
});

async function entrar(extra: Record<string, unknown> = { aceitoRegras: true }) {
  return chamar("POST", GOOGLE, { corpo: { credential: "credencial-valida", ...extra } });
}

describe("POST /auth/google", () => {
  it("primeiro login cria o visitante e devolve o token", async () => {
    const r = await entrar();
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.equal(r.corpo.visitante.nome, "Ana");
    assert.ok(r.corpo.visitante.uuid);
    assert.deepEqual(Object.keys(r.corpo).sort(), ["token", "visitante"]);
    assert.deepEqual(Object.keys(r.corpo.visitante).sort(), ["nome", "uuid"]);
    const payload = verificarToken(r.corpo.token);
    assert.equal(payload.sub, r.corpo.visitante.uuid);
    assert.equal(payload.tipo, "visitante");
    assert.equal(payload.eAdmin, false);
    const linha = await prisma.visitante.findUniqueOrThrow({ where: { googleSub: identidade.sub } });
    assert.equal(linha.email, "ana@gmail.com");
    assert.equal(linha.bloqueado, false);
    assert.ok(linha.aceitouRegrasEm);
    assert.ok(!JSON.stringify(r.corpo).includes(identidade.sub));
  });

  it("o token do visitante dura 8 horas", async () => {
    const r = await entrar();
    const { exp, iat } = verificarToken(r.corpo.token) as unknown as { exp: number; iat: number };
    assert.equal(exp - iat, 8 * 60 * 60);
  });

  it("segundo login do mesmo sub nao duplica, nao exige aceite e atualiza o ultimo acesso", async () => {
    const primeiro = await entrar();
    const antes = await prisma.visitante.findUniqueOrThrow({ where: { googleSub: identidade.sub } });
    await new Promise((ok) => setTimeout(ok, 15));
    const segundo = await entrar({});
    assert.equal(segundo.status, 200);
    assert.equal(segundo.corpo.visitante.uuid, primeiro.corpo.visitante.uuid);
    assert.equal(await prisma.visitante.count({ where: { googleSub: identidade.sub } }), 1);
    const depois = await prisma.visitante.findUniqueOrThrow({ where: { googleSub: identidade.sub } });
    assert.ok(depois.dtaUltimoAcesso.getTime() > antes.dtaUltimoAcesso.getTime());
    assert.equal(depois.aceitouRegrasEm?.getTime(), antes.aceitouRegrasEm?.getTime());
  });

  it("login de quem ja tem conta nao sobrescreve o apelido escolhido", async () => {
    const primeiro = await entrar();
    await chamar("PUT", ME, { token: primeiro.corpo.token, corpo: { nome: "Apelido Meu" } });
    const segundo = await entrar({});
    assert.equal(segundo.corpo.visitante.nome, "Apelido Meu");
  });

  it("duas chamadas simultaneas do mesmo sub criam um visitante so", async () => {
    const [a, b, c] = await Promise.all([entrar(), entrar(), entrar()]);
    assert.deepEqual([a.status, b.status, c.status], [200, 200, 200]);
    assert.equal(new Set([a.corpo.visitante.uuid, b.corpo.visitante.uuid, c.corpo.visitante.uuid]).size, 1);
    assert.equal(await prisma.visitante.count({ where: { googleSub: identidade.sub } }), 1);
  });

  it("primeiro login sem aceitoRegras (ausente ou falso) -> 400 e nao cria a conta", async () => {
    for (const extra of [{}, { aceitoRegras: false }, { aceitoRegras: "true" }]) {
      const r = await entrar(extra);
      assert.equal(r.status, 400, JSON.stringify(extra));
    }
    assert.equal(await prisma.visitante.count({ where: { googleSub: identidade.sub } }), 0);
  });

  it("corpo sem credential ou com tipo errado -> 400 sem chamar o Google", async () => {
    for (const corpo of [{}, { credential: 5 }, { credential: "" }, { credential: "x".repeat(10_000) }]) {
      const r = await chamar("POST", GOOGLE, { corpo });
      assert.equal(r.status, 400, JSON.stringify(corpo).slice(0, 40));
    }
    assert.equal(chamadasAoGoogle, 0);
  });

  it("ID token invalido ou expirado -> 401", async () => {
    const r = await chamar("POST", GOOGLE, { corpo: { credential: "invalido", aceitoRegras: true } });
    assert.equal(r.status, 401);
    assert.equal(r.corpo.erro, "Token do Google invalido.");
  });

  it("sub vazio devolvido pelo verificador -> 401", async () => {
    identidade = { sub: "", email: "x@gmail.com", nome: "X" };
    const r = await entrar();
    assert.equal(r.status, 401);
    assert.equal(await prisma.visitante.count({ where: { googleSub: "" } }), 0);
  });

  it("sem GOOGLE_CLIENT_ID -> 503 sem chamar o Google", async () => {
    env.googleClientId = "";
    try {
      const r = await entrar();
      assert.equal(r.status, 503);
      assert.equal(r.corpo.erro, "Login com Google indisponivel.");
      assert.equal(chamadasAoGoogle, 0);
    } finally {
      env.googleClientId = "cliente-de-teste.apps.googleusercontent.com";
    }
  });

  it("visitante bloqueado -> 403 no login", async () => {
    await entrar();
    await prisma.visitante.update({ where: { googleSub: identidade.sub }, data: { bloqueado: true } });
    const r = await entrar({});
    assert.equal(r.status, 403);
    assert.equal(r.corpo.erro, "Conta de visitante bloqueada.");
  });

  it("bloqueado que apaga a conta nao volta: o login com o mesmo Google responde 403", async () => {
    const primeiro = await entrar();
    await prisma.visitante.update({ where: { googleSub: identidade.sub }, data: { bloqueado: true } });
    assert.equal((await chamar("DELETE", ME, { token: primeiro.corpo.token })).status, 204);
    for (const extra of [{}, { aceitoRegras: true }]) {
      const r = await entrar(extra);
      assert.equal(r.status, 403);
      assert.equal(r.corpo.erro, "Conta de visitante bloqueada.");
    }
    const linha = await prisma.visitante.findUniqueOrThrow({ where: { googleSub: identidade.sub } });
    assert.deepEqual([linha.email, linha.nome], ["", "Visitante removido"]);
  });

  it("apelido inicial: primeiro nome, cortado em 40, minimo 2 (senao 'Visitante')", async () => {
    const casos: Array<[string, string]> = [
      ["  Joao   Pedro  ", "Joao"],
      ["A".repeat(60) + " Silva", "A".repeat(40)],
      ["J", "Visitante"],
      ["", "Visitante"],
      ["   ", "Visitante"],
      ["Jo\u0000ao Silva", "Joao"],
      ["\u202EJo\u200Bao Silva", "Joao"],
      ["\u200B\u200B Silva", "Silva"],
    ];
    for (const [nome, esperado] of casos) {
      identidade = { sub: `sub-${Math.random()}`, email: "a@gmail.com", nome };
      const r = await entrar();
      assert.equal(r.status, 200, nome);
      assert.equal(r.corpo.visitante.nome, esperado, JSON.stringify(nome));
    }
  });

  it("limite de 20 por hora por IP: o 21o -> 429; requisicoes invalidas nao contam", async () => {
    for (let i = 0; i < 30; i++) {
      const r = await chamar("POST", GOOGLE, { corpo: {} });
      assert.equal(r.status, 400);
    }
    for (let i = 0; i < 20; i++) {
      const r = await entrar();
      assert.equal(r.status, 200, `tentativa ${i + 1}`);
    }
    const r = await entrar();
    assert.equal(r.status, 429);
  });
});

describe("verificarComCliente (verificador real, cliente simulado)", () => {
  const cliente = (payload: unknown) =>
    ({
      verifyIdToken: async (opcoes: { idToken: string; audience: string }) => {
        assert.equal(opcoes.audience, "meu-cliente");
        return { getPayload: () => payload };
      },
    }) as never;

  it("aceita payload completo", async () => {
    const r = await verificarComCliente(
      cliente({ sub: "123", email: "a@b.com", email_verified: true, name: "Ana Souza" }),
      "tok",
      "meu-cliente",
    );
    assert.deepEqual(r, { sub: "123", email: "a@b.com", nome: "Ana Souza", foto: null });
  });

  it("recusa e-mail nao verificado, sem sub, sem e-mail ou sem payload", async () => {
    for (const payload of [
      { sub: "1", email: "a@b.com", email_verified: false },
      { sub: "1", email: "a@b.com" },
      { email: "a@b.com", email_verified: true },
      { sub: "1", email_verified: true },
      undefined,
    ]) {
      await assert.rejects(verificarComCliente(cliente(payload), "tok", "meu-cliente"), undefined, JSON.stringify(payload));
    }
  });

  it("propaga a falha do cliente (assinatura ruim, expirado, audiencia errada)", async () => {
    const quebrado = {
      verifyIdToken: async () => {
        throw new Error("Wrong recipient");
      },
    } as never;
    await assert.rejects(verificarComCliente(quebrado, "tok", "meu-cliente"));
  });
});

describe("/visitante/me", () => {
  let token = "";
  let uuid = "";
  beforeEach(async () => {
    const r = await entrar();
    token = r.corpo.token;
    uuid = r.corpo.visitante.uuid;
  });

  it("GET devolve uuid, nome e email (nunca o sub)", async () => {
    const r = await chamar("GET", ME, { token });
    assert.equal(r.status, 200);
    assert.deepEqual(r.corpo, { uuid, nome: "Ana", email: "ana@gmail.com", temFotoGoogle: false, fotoPublica: false });
  });

  it("sem token -> 401; token de aluno e de admin -> 401", async () => {
    assert.equal((await chamar("GET", ME)).status, 401);
    assert.equal((await chamar("GET", ME, { token: aluno.token })).status, 401);
    assert.equal((await chamar("GET", ME, { token: admin.token })).status, 401);
    assert.equal((await chamar("PUT", ME, { token: aluno.token, corpo: { nome: "Zeca" } })).status, 401);
    assert.equal((await chamar("DELETE", ME, { token: aluno.token })).status, 401);
  });

  it("token de visitante que ja foi apagado -> 401", async () => {
    await prisma.visitante.delete({ where: { uuid } });
    assert.equal((await chamar("GET", ME, { token })).status, 401);
  });

  it("PUT troca o apelido (aparado) e a resposta tem o mesmo formato", async () => {
    const r = await chamar("PUT", ME, { token, corpo: { nome: "  Zeca da Silva  " } });
    assert.equal(r.status, 200);
    assert.deepEqual(r.corpo, { uuid, nome: "Zeca da Silva", email: "ana@gmail.com", temFotoGoogle: false, fotoPublica: false });
    assert.equal((await prisma.visitante.findUniqueOrThrow({ where: { uuid } })).nome, "Zeca da Silva");
  });

  it("PUT valida o apelido: 2 a 40, sem NUL, nao vazio, tipo string", async () => {
    for (const nome of ["", "   ", "a", " b ", "x".repeat(41), "ab\u0000cd", "\u200B\u200B", "Ma\u200Bria", "\u202Eanairam", "ab\ncd", 5, null]) {
      const r = await chamar("PUT", ME, { token, corpo: { nome } });
      assert.equal(r.status, 400, JSON.stringify(nome));
    }
    assert.equal((await chamar("PUT", ME, { token, corpo: {} })).status, 400);
    assert.equal((await chamar("PUT", ME, { token, corpo: { nome: "ab" } })).status, 200);
    assert.equal((await chamar("PUT", ME, { token, corpo: { nome: "x".repeat(40) } })).status, 200);
  });

  it("visitante bloqueado ainda consegue ler a conta e apagar", async () => {
    await prisma.visitante.update({ where: { uuid }, data: { bloqueado: true } });
    assert.equal((await chamar("GET", ME, { token })).status, 200);
    assert.equal((await chamar("DELETE", ME, { token })).status, 204);
  });

  it("DELETE apaga a conta, apaga o texto das mensagens e o token deixa de valer", async () => {
    const topico = await prisma.forumTopico.create({ data: { titulo: "T" } });
    const msg = await prisma.forumMensagem.create({
      data: {
        topicoUuid: topico.uuid,
        autorVisitanteUuid: uuid,
        autorTipo: "VISITANTE",
        autorNome: "Ana",
        texto: "oi",
        ehPrimeira: true,
      },
    });
    const r = await chamar("DELETE", ME, { token });
    assert.equal(r.status, 204);
    assert.equal(await prisma.visitante.count({ where: { uuid } }), 0);
    // topico so com a mensagem do visitante: excluido junto
    assert.equal(await prisma.forumMensagem.count({ where: { uuid: msg.uuid } }), 0);
    assert.equal(await prisma.forumTopico.count({ where: { uuid: topico.uuid } }), 0);
    assert.equal((await chamar("GET", ME, { token })).status, 401);
  });
});

describe("token de visitante fora do forum", () => {
  let token = "";
  before(async () => {
    identidade = { sub: "sub-rotas", email: "r@gmail.com", nome: "Rita" };
    reiniciarLimitadorGoogle();
    token = (await entrar()).corpo.token;
  });

  const rotas: Array<[string, string]> = [
    ["GET", "/usuarios/me"],
    ["GET", "/usuarios"],
    ["GET", "/aulas"],
    ["GET", "/aulas-robotica"],
    ["GET", "/admin-inscricoes"],
    ["GET", "/planejamento/estado"],
    ["GET", "/doacoes"],
    ["GET", "/exportacao/semestre.xlsx"],
    ["GET", "/admin-noticias"],
    ["GET", "/admin-noticias-externas"],
    ["GET", "/forum/admin/denuncias"],
    ["GET", "/forum/admin/visitantes"],
    ["POST", "/forum/admin/visitantes/x/bloquear"],
    ["DELETE", "/forum/admin/visitantes/x"],
  ];
  for (const [metodo, caminho] of rotas) {
    it(`${metodo} ${caminho} -> 401`, async () => {
      const r = await chamar(metodo, caminho, { token, corpo: metodo === "POST" ? {} : undefined });
      assert.equal(r.status, 401);
    });
  }

  it("mesmo com eAdmin forjado no payload e o uuid de um admin real, o tipo visitante vale: 401", async () => {
    const forjado = assinarToken({ sub: admin.usuario.uuid, eAdmin: true, tipo: "visitante" });
    assert.equal((await chamar("GET", "/usuarios/me", { token: forjado })).status, 401);
    assert.equal((await chamar("GET", "/admin-inscricoes", { token: forjado })).status, 401);
  });

  it("token de aluno e de admin continuam valendo", async () => {
    assert.equal((await chamar("GET", "/usuarios/me", { token: aluno.token })).status, 200);
    assert.equal((await chamar("GET", "/admin-inscricoes", { token: admin.token })).status, 200);
  });
});

describe("autenticarForum e autenticarOpcional", () => {
  // Rotas de teste montadas so aqui, num app a parte, para exercitar os middlewares isolados.
  let servidor: import("http").Server;
  let base = "";
  before(async () => {
    const express = (await import("express")).default;
    const { autenticarForum, autenticarOpcional } = await import("../src/middlewares/auth");
    const { errorHandler } = await import("../src/middlewares/errorHandler");
    const mini = express();
    mini.get("/forum-x", autenticarForum, (req, res) => {
      res.json({ usuario: req.usuario ?? null, visitante: req.visitante ?? null });
    });
    mini.get("/opcional-x", autenticarOpcional, (req, res) => {
      res.json({ usuario: req.usuario ?? null, visitante: req.visitante ?? null });
    });
    mini.use(errorHandler);
    servidor = mini.listen(0, "127.0.0.1");
    await new Promise((ok) => servidor.once("listening", ok));
    base = `http://127.0.0.1:${(servidor.address() as import("net").AddressInfo).port}`;
  });
  after(() => {
    servidor.close();
  });

  async function get(caminho: string, token?: string) {
    const r = await fetch(base + caminho, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: r.status, corpo: (await r.json().catch(() => null)) as any };
  }

  it("autenticarForum: aluno e admin viram req.usuario; visitante vira req.visitante", async () => {
    const a = await get("/forum-x", aluno.token);
    assert.equal(a.status, 200);
    assert.equal(a.corpo.usuario.sub, aluno.usuario.uuid);
    assert.equal(a.corpo.visitante, null);
    const ad = await get("/forum-x", admin.token);
    assert.equal(ad.corpo.usuario.eAdmin, true);

    identidade = { sub: "sub-mw", email: "m@gmail.com", nome: "Marta" };
    const { corpo } = await entrar();
    const v = await get("/forum-x", corpo.token);
    assert.equal(v.status, 200);
    assert.deepEqual(v.corpo, { usuario: null, visitante: { uuid: corpo.visitante.uuid } });
  });

  it("autenticarForum: sem token, token ruim e visitante apagado -> 401", async () => {
    assert.equal((await get("/forum-x")).status, 401);
    assert.equal((await get("/forum-x", "lixo")).status, 401);
    identidade = { sub: "sub-mw2", email: "m2@gmail.com", nome: "Mara" };
    const { corpo } = await entrar();
    await prisma.visitante.delete({ where: { uuid: corpo.visitante.uuid } });
    assert.equal((await get("/forum-x", corpo.token)).status, 401);
  });

  it("autenticarForum: aluno com senha padrao continua barrado (403) fora das rotas liberadas", async () => {
    const novo = await criarConta({ senhaAlterada: false });
    assert.equal((await get("/forum-x", novo.token)).status, 403);
  });

  it("autenticarForum: token de aluno cuja conta foi excluida -> 401", async () => {
    const x = await criarConta();
    await prisma.usuario.delete({ where: { uuid: x.usuario.uuid } });
    assert.equal((await get("/forum-x", x.token)).status, 401);
  });

  it("autenticarOpcional: sem token e com token invalido/expirado/apagado -> anonimo, sem erro", async () => {
    const anonimo = { usuario: null, visitante: null };
    assert.deepEqual((await get("/opcional-x")).corpo, anonimo);
    assert.deepEqual((await get("/opcional-x", "lixo")).corpo, anonimo);
    const x = await criarConta();
    await prisma.usuario.delete({ where: { uuid: x.usuario.uuid } });
    assert.deepEqual((await get("/opcional-x", x.token)).corpo, anonimo);
    const novo = await criarConta({ senhaAlterada: false });
    assert.deepEqual((await get("/opcional-x", novo.token)).corpo, anonimo);
    const expirado = assinarToken({ sub: aluno.usuario.uuid, eAdmin: false }, "-10s");
    assert.deepEqual((await get("/opcional-x", expirado)).corpo, anonimo);
    const visitanteFantasma = assinarToken({ sub: "nao-existe", eAdmin: false, tipo: "visitante" });
    assert.deepEqual((await get("/opcional-x", visitanteFantasma)).corpo, anonimo);
  });

  it("autenticarOpcional: token valido preenche usuario ou visitante", async () => {
    assert.equal((await get("/opcional-x", aluno.token)).corpo.usuario.sub, aluno.usuario.uuid);
    identidade = { sub: "sub-mw3", email: "m3@gmail.com", nome: "Mia" };
    const { corpo } = await entrar();
    assert.deepEqual((await get("/opcional-x", corpo.token)).corpo, {
      usuario: null,
      visitante: { uuid: corpo.visitante.uuid },
    });
  });
});

describe("migracao forum_publico", () => {
  const sql = readFileSync(join(__dirname, "..", "prisma", "migrations", "20261209000000_forum_publico", "migration.sql"), "utf8");

  it("e aditiva: nenhum DROP de tabela/coluna nem DELETE/TRUNCATE", () => {
    assert.ok(!/DROP\s+(TABLE|COLUMN|TYPE)/i.test(sql));
    assert.ok(!/\b(DELETE\s+FROM|TRUNCATE)\b/i.test(sql));
  });

  it("mensagens antigas ganham autor_tipo: ADMIN onde autor_admin, ALUNO nas demais", async () => {
    const topico = await prisma.forumTopico.create({ data: { titulo: "Antigo" } });
    // Simula linhas de antes da migracao: autor_tipo no padrao (ALUNO) e autor_admin verdadeiro.
    const velha = await prisma.forumMensagem.create({
      data: { topicoUuid: topico.uuid, autorRgm: "1", autorNome: "Admin", autorAdmin: true, texto: "a", ehPrimeira: true },
    });
    const aluna = await prisma.forumMensagem.create({
      data: { topicoUuid: topico.uuid, autorRgm: "2", autorNome: "Aluna", texto: "b" },
    });
    const correcao = sql.split(";").map((s) => s.trim()).filter((s) => /^UPDATE\s+"forum_mensagem"/i.test(s.replace(/--.*$/gm, "").trim()));
    assert.equal(correcao.length, 1, "a migracao precisa ter um UPDATE da correcao de dados");
    // Escopo so nas linhas deste teste: arquivos de teste nao interferem entre si.
    const escopada = `${correcao[0].replace(/--.*$/gm, "").trim()} AND "uuid" IN ('${velha.uuid}', '${aluna.uuid}')`;
    await prisma.$executeRawUnsafe(escopada);
    assert.equal((await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: velha.uuid } })).autorTipo, "ADMIN");
    assert.equal((await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: aluna.uuid } })).autorTipo, "ALUNO");
  });

  it("autor_rgm aceita nulo, usuario ganha foto_publica=false e nome_exibicao nulo", async () => {
    const cols = await prisma.$queryRaw<{ column_name: string; is_nullable: string; column_default: string | null }[]>`
      SELECT column_name::text, is_nullable::text, column_default::text FROM information_schema.columns
      WHERE table_schema='public' AND ((table_name='forum_mensagem' AND column_name IN ('autor_rgm','autor_tipo'))
        OR (table_name='usuario' AND column_name IN ('foto_publica','nome_exibicao')))`;
    const por = Object.fromEntries(cols.map((c) => [c.column_name, c]));
    assert.equal(por.autor_rgm.is_nullable, "YES");
    assert.equal(por.nome_exibicao.is_nullable, "YES");
    assert.equal(por.foto_publica.column_default, "false");
    assert.match(por.autor_tipo.column_default ?? "", /ALUNO/);
    const u = (await criarConta()).usuario;
    assert.equal(u.fotoPublica, false);
    assert.equal(u.nomeExibicao, null);
  });
});

describe("revisao 1", () => {
  it("mensagens novas de admin e aluno no forum gravam autor_tipo ADMIN / ALUNO", async () => {
    const t = await chamar("POST", "/forum/topicos", { token: admin.token, corpo: { titulo: "T admin", texto: "a" } });
    assert.equal(t.status, 201, JSON.stringify(t.corpo));
    const r = await chamar("POST", `/forum/topicos/${t.corpo.uuid}/mensagens`, { token: admin.token, corpo: { texto: "b" } });
    assert.equal(r.status, 201, JSON.stringify(r.corpo));
    const a = await chamar("POST", `/forum/topicos/${t.corpo.uuid}/mensagens`, { token: aluno.token, corpo: { texto: "c" } });
    assert.equal(a.status, 201, JSON.stringify(a.corpo));
    const t2 = await chamar("POST", "/forum/topicos", { token: aluno.token, corpo: { titulo: "T aluno", texto: "d" } });
    const msgs = await prisma.forumMensagem.findMany({
      where: { topicoUuid: { in: [t.corpo.uuid, t2.corpo.uuid] } },
      orderBy: { dtaCriacao: "asc" },
    });
    assert.deepEqual(msgs.map((m) => m.texto + ":" + m.autorTipo), ["a:ADMIN", "b:ADMIN", "c:ALUNO", "d:ALUNO"]);
  });

  describe("token forjado com uuid real e tipo visitante", () => {
    const rotas: Array<[string, string]> = [
      ["GET", "/usuarios/me"],
      ["GET", "/usuarios"],
      ["GET", "/aulas"],
      ["GET", "/aulas-robotica"],
      ["GET", "/doacoes"],
      ["GET", "/planejamento/estado"],
      ["GET", "/planejamento/exportar"],
      ["GET", "/exportacao/semestre.xlsx"],
      ["GET", "/admin-inscricoes"],
      ["GET", "/admin-noticias"],
      ["GET", "/forum/admin/denuncias"],
      ["GET", "/forum/admin/visitantes"],
    ];
    for (const [quem, rotulo] of [["aluno", "aluno real"], ["admin", "admin real"]] as const) {
      for (const [metodo, caminho] of rotas) {
        it(`${rotulo}: ${metodo} ${caminho} -> 401`, async () => {
          const conta = quem === "admin" ? admin : aluno;
          const forjado = assinarToken({ sub: conta.usuario.uuid, eAdmin: conta.usuario.eAdmin, tipo: "visitante" });
          assert.equal((await chamar(metodo, caminho, { token: forjado })).status, 401);
        });
      }
    }
    it("o mesmo uuid sem o tipo continua valendo (so o tipo barrou)", async () => {
      assert.equal((await chamar("GET", "/admin-inscricoes", { token: admin.token })).status, 200);
      assert.equal((await chamar("GET", "/usuarios/me", { token: aluno.token })).status, 200);
    });
  });

  it("apelido: emoji e acentos contam por pontos de codigo, igual no login e no PUT", async () => {
    identidade = { sub: "sub-emoji", email: "e@gmail.com", nome: "\u{1F600}".repeat(40) + " Silva" };
    const r = await entrar();
    assert.equal(Array.from(r.corpo.visitante.nome).length, 40);
    const volta = await chamar("PUT", ME, { token: r.corpo.token, corpo: { nome: r.corpo.visitante.nome } });
    assert.equal(volta.status, 200, JSON.stringify(volta.corpo));
    assert.equal(volta.corpo.nome, r.corpo.visitante.nome);
    assert.equal((await chamar("PUT", ME, { token: r.corpo.token, corpo: { nome: "\u{1F600}".repeat(41) } })).status, 400);
    assert.equal((await chamar("PUT", ME, { token: r.corpo.token, corpo: { nome: "\u{1F600}" } })).status, 400);
    assert.equal((await chamar("PUT", ME, { token: r.corpo.token, corpo: { nome: "\u{1F600}\u{1F600}" } })).status, 200);
    assert.equal((await chamar("PUT", ME, { token: r.corpo.token, corpo: { nome: "Jos\u00e9 \u00c2ngela" } })).status, 200);
  });

  it("falha de rede ao falar com o Google -> 503 e nao gasta tentativa do limite", async () => {
    const { ErroGoogleIndisponivel } = await import("../src/lib/google");
    const antes = verificadorGoogle.verificar;
    verificadorGoogle.verificar = async () => {
      throw new ErroGoogleIndisponivel();
    };
    try {
      for (let i = 0; i < 25; i++) {
        const r = await entrar();
        assert.equal(r.status, 503);
        assert.equal(r.corpo.erro, "Login com Google indisponivel.");
      }
    } finally {
      verificadorGoogle.verificar = antes;
    }
    for (let i = 0; i < 20; i++) assert.equal((await entrar()).status, 200, `tentativa ${i + 1}`);
    assert.equal((await entrar()).status, 429);
  });

  it("verificarComCliente: falha de rede/chaves -> ErroGoogleIndisponivel; token ruim continua erro comum", async () => {
    const { ErroGoogleIndisponivel } = await import("../src/lib/google");
    const falha = (e: Error) => ({ verifyIdToken: async () => { throw e; } }) as never;
    const rede = Object.assign(new Error("getaddrinfo ENOTFOUND www.googleapis.com"), { code: "ENOTFOUND" });
    await assert.rejects(verificarComCliente(falha(rede), "t", "c"), ErroGoogleIndisponivel);
    const gax = Object.assign(new Error("x"), { name: "GaxiosError" });
    await assert.rejects(verificarComCliente(falha(gax), "t", "c"), ErroGoogleIndisponivel);
    await assert.rejects(verificarComCliente(falha(new Error("Failed to retrieve verification certificates: boom")), "t", "c"), ErroGoogleIndisponivel);
    for (const msg of ["Wrong recipient, payload audience != requiredAudience", "Token used too late, 1 > 0", "Invalid token signature: x", "No pem found for envelope"]) {
      await assert.rejects(verificarComCliente(falha(new Error(msg)), "t", "c"), (e: unknown) => !(e instanceof ErroGoogleIndisponivel), msg);
    }
  });

  it("verificador real sem GOOGLE_CLIENT_ID lanca 503 (defesa extra)", async () => {
    env.googleClientId = "";
    try {
      await assert.rejects(verificarOriginal("qualquer"), (e: any) => e.status === 503);
    } finally {
      env.googleClientId = "cliente-de-teste.apps.googleusercontent.com";
    }
  });
});
