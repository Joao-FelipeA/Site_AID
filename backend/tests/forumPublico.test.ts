import { describe, it, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { env } from "../src/config/env";
import { assinarToken } from "../src/lib/jwt";
import { reiniciarLimitadorForum } from "../src/modules/forum/forum.service";

// Forum publico: leitura sem conta, escrita do visitante e moderacao de visitantes.
usarServidor();

let admin: Awaited<ReturnType<typeof criarConta>>;
let maria: Awaited<ReturnType<typeof criarConta>>;
let outro: Awaited<ReturnType<typeof criarConta>>;

before(async () => {
  admin = await criarConta({ eAdmin: true, nome: "Carlos Admin Pereira" });
  maria = await criarConta({ nome: "Maria Souza" });
  outro = await criarConta({ nome: "Joao" });
});
beforeEach(() => reiniciarLimitadorForum());

const T = "/forum/topicos";
const M = "/forum/mensagens";
const A = "/forum/admin";
const SM = "/forum/sitemap.xml";

async function novoTopico(token: string, titulo = "Titulo", texto = "Texto") {
  const r = await chamar("POST", T, { token, corpo: { titulo, texto } });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return r.corpo.uuid as string;
}
async function respostaDe(token: string, topico: string, texto = "resp") {
  const r = await chamar("POST", `${T}/${topico}/mensagens`, { token, corpo: { texto } });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return r.corpo.uuid as string;
}
async function inicialDe(topico: string) {
  return (await prisma.forumMensagem.findFirstOrThrow({ where: { topicoUuid: topico, ehPrimeira: true } })).uuid;
}
async function criarVisitante(nome = "Vera Visitante", extra: { bloqueado?: boolean; email?: string } = {}) {
  const visitante = await prisma.visitante.create({
    data: {
      googleSub: `sub-${Math.random().toString(36).slice(2)}`,
      email: extra.email ?? `${Math.random().toString(36).slice(2)}@gmail.com`,
      nome,
      aceitouRegrasEm: new Date(),
      bloqueado: extra.bloqueado ?? false,
    },
  });
  return { visitante, uuid: visitante.uuid, token: assinarToken({ sub: visitante.uuid, eAdmin: false, tipo: "visitante" }, "8h") };
}
async function topicoDoVisitante(token: string, titulo = "t", texto = "x") {
  const r = await chamar("POST", T, { token, corpo: { titulo, texto } });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return r.corpo.uuid as string;
}

describe("forum publico: leitura anonima", () => {
  it("lista e topico sem sessao: 200, sem minha, textoOriginal, RGM ou e-mail", async () => {
    const v = await criarVisitante("Vera", { email: "vera.secreta@gmail.com" });
    const t = await novoTopico(maria.token, "Publico", "ola");
    await respostaDe(v.token, t, "resposta da visitante");
    const oculta = await respostaDe(outro.token, t, "segredo da oculta");
    assert.equal((await chamar("POST", `${A}/mensagens/${oculta}/ocultar`, { token: admin.token })).status, 204);

    const lista = await chamar("GET", T);
    assert.equal(lista.status, 200);
    const item = lista.corpo.itens.find((i: any) => i.uuid === t);
    assert.deepEqual(item.autor, { nome: "Maria S.", admin: false, tipo: "ALUNO" });
    const det = await chamar("GET", `${T}/${t}`);
    assert.equal(det.status, 200);
    assert.equal(det.corpo.mensagens.length, 3);
    for (const m of det.corpo.mensagens) {
      assert.equal("minha" in m, false);
      assert.equal("textoOriginal" in m, false);
      assert.deepEqual(Object.keys(m).sort(), ["autor", "autorUuid", "dtaCriacao", "editada", "estado", "texto", "uuid"]);
    }
    assert.equal(det.corpo.mensagens[2].texto, "Mensagem ocultada pela moderacao.");
    for (const r of [lista, det]) {
      const bruto = JSON.stringify(r.corpo);
      for (const segredo of [maria.rgm, outro.rgm, admin.rgm, "@gmail.com", "vera.secreta", "segredo da oculta", v.visitante.googleSub, v.uuid]) {
        assert.equal(bruto.includes(segredo), false, segredo);
      }
    }
  });

  it("sessao invalida (lixo, expirada, conta apagada, senha padrao, visitante fantasma) e tratada como anonima", async () => {
    const t = await novoTopico(maria.token, "T", "x");
    const apagada = await criarConta();
    await prisma.usuario.delete({ where: { uuid: apagada.usuario.uuid } });
    const padrao = await criarConta({ senhaAlterada: false });
    const fantasma = assinarToken({ sub: "nao-existe", eAdmin: false, tipo: "visitante" }, "1h");
    const expirado = assinarToken({ sub: maria.usuario.uuid, eAdmin: false }, "-10s");
    for (const token of ["lixo", expirado, apagada.token, padrao.token, fantasma]) {
      for (const caminho of [T, `${T}/${t}`]) {
        const r = await chamar("GET", caminho, { token });
        assert.equal(r.status, 200, `${caminho} ${token.slice(0, 8)}`);
        assert.equal("minha" in (r.corpo.mensagens?.[0] ?? {}), false);
      }
    }
  });

  it("topico inexistente continua 404 e pagina invalida vira 1, sem sessao", async () => {
    assert.equal((await chamar("GET", `${T}/nao-existe`)).status, 404);
    assert.equal((await chamar("GET", `${T}/${"x".repeat(100)}`)).status, 404);
    assert.equal((await chamar("GET", `${T}?pagina=abc`)).corpo.pagina, 1);
  });

  it("Cache-Control: publico (60 s) so para anonimos; com token, privado e sem cache", async () => {
    const t = await novoTopico(maria.token);
    const v = await criarVisitante();
    for (const caminho of [T, `${T}/${t}`]) {
      const anonimo = await chamar("GET", caminho);
      assert.equal(anonimo.headers.get("cache-control"), "public, max-age=60");
      assert.match(anonimo.headers.get("vary") ?? "", /Authorization/i);
      for (const token of [maria.token, admin.token, v.token, "lixo"]) {
        const r = await chamar("GET", caminho, { token });
        assert.equal(r.headers.get("cache-control"), "private, no-store", caminho);
        assert.match(r.headers.get("vary") ?? "", /Authorization/i);
      }
    }
  });

  it("anonimo: 300 leituras por minuto por IP; a 301a e 429 em todas as rotas publicas, inclusive com token invalido", async () => {
    const t = await novoTopico(maria.token);
    const v = await criarVisitante();
    for (let i = 0; i < 100; i++) assert.equal((await chamar("GET", T)).status, 200);
    for (let i = 0; i < 100; i++) assert.equal((await chamar("GET", `${T}/${t}`, { token: "lixo" })).status, 200);
    for (let i = 0; i < 100; i++) assert.equal((await chamar("GET", SM)).status, 200);
    const fantasma = assinarToken({ sub: "nao-existe", eAdmin: false, tipo: "visitante" }, "1h");
    const semTroca = await criarConta({ senhaAlterada: false });
    for (const [caminho, token] of [[T, undefined], [`${T}/${t}`, "lixo"], [T, fantasma], [T, semTroca.token], [SM, undefined]] as const) {
      assert.equal((await chamar("GET", caminho, { token })).status, 429, caminho);
    }
    // quem tem sessao valida (turma atras do mesmo IP) nao e barrado pelo limite por IP
    for (const token of [maria.token, admin.token, v.token]) {
      assert.equal((await chamar("GET", T, { token })).status, 200);
      assert.equal((await chamar("GET", `${T}/${t}`, { token })).status, 200);
    }
    // escrever nao e barrado pelo limite de leitura
    assert.equal((await chamar("POST", T, { token: maria.token, corpo: { titulo: "a", texto: "b" } })).status, 201);
    reiniciarLimitadorForum();
    assert.equal((await chamar("GET", T)).status, 200);
  });

  it("leituras com sessao valida nao gastam o limite do IP", async () => {
    for (let i = 0; i < 320; i++) assert.equal((await chamar("GET", T, { token: maria.token })).status, 200);
    assert.equal((await chamar("GET", T)).status, 200);
  });

  it("leituras 404 tambem contam no limite", async () => {
    for (let i = 0; i < 300; i++) await chamar("GET", `${T}/nao-existe`);
    assert.equal((await chamar("GET", T)).status, 429);
  });

  it("escrever, editar, apagar, denunciar, foto e admin continuam exigindo sessao", async () => {
    const t = await novoTopico(maria.token);
    const id = await inicialDe(t);
    assert.equal((await chamar("POST", T, { corpo: { titulo: "a", texto: "b" } })).status, 401);
    assert.equal((await chamar("POST", `${T}/${t}/mensagens`, { corpo: { texto: "b" } })).status, 401);
    assert.equal((await chamar("PUT", `${M}/${id}`, { corpo: { texto: "b" } })).status, 401);
    assert.equal((await chamar("DELETE", `${M}/${id}`)).status, 401);
    assert.equal((await chamar("POST", `${M}/${id}/denunciar`)).status, 401);
    assert.equal((await chamar("GET", `${A}/visitantes`)).status, 401);
  });
});

describe("forum publico: sitemap", () => {
  it("urlset com loc e lastmod por topico, mais recentes primeiro, sem topicos apagados", async () => {
    await prisma.forumTopico.deleteMany();
    const a = await prisma.forumTopico.create({ data: { titulo: "A & <B>", dtaUltimaAtividade: new Date("2026-01-01T10:00:00Z") } });
    const b = await prisma.forumTopico.create({ data: { titulo: "B", dtaUltimaAtividade: new Date("2026-03-05T12:30:00Z") } });
    const c = await prisma.forumTopico.create({ data: { titulo: "C", dtaUltimaAtividade: new Date("2026-02-01T00:00:00Z") } });
    await prisma.forumTopico.delete({ where: { uuid: c.uuid } });
    const r = await chamar("GET", SM);
    const xml = r.corpo as string;
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type") ?? "", /^application\/xml/);
    assert.equal(r.headers.get("cache-control"), "public, max-age=300");
    assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\s*<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    assert.deepEqual(locs, [`${env.frontendUrl}/forum`, `${env.frontendUrl}/forum/${b.uuid}`, `${env.frontendUrl}/forum/${a.uuid}`]);
    assert.deepEqual([...xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]), [
      "2026-03-05T12:30:00.000Z",
      "2026-01-01T10:00:00.000Z",
    ]);
    assert.equal(xml.includes(c.uuid), false);
    assert.equal(xml.includes("A &"), false); // titulos nunca entram
  });

  it("sem topicos: so a pagina /forum; no maximo 1000 topicos; sem sessao nem dado pessoal", async () => {
    await prisma.forumTopico.deleteMany();
    const vazio = await chamar("GET", SM);
    assert.equal(vazio.status, 200);
    assert.deepEqual(
      [...(vazio.corpo as string).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]),
      [`${env.frontendUrl}/forum`],
    );
    await prisma.forumTopico.createMany({
      data: Array.from({ length: 1005 }, (_, i) => ({ titulo: `T${i}`, dtaUltimaAtividade: new Date(Date.UTC(2026, 0, 1) + i * 1000) })),
    });
    const xml = (await chamar("GET", SM)).corpo as string;
    assert.equal([...xml.matchAll(/<url>/g)].length, 1001); // /forum + 1000 topicos
    const maisAntigo = await prisma.forumTopico.findFirstOrThrow({ orderBy: { dtaUltimaAtividade: "asc" } });
    assert.equal(xml.includes(maisAntigo.uuid), false);
    await prisma.forumTopico.deleteMany();
  });

  it("escapa XML na URL base", async () => {
    const original = env.frontendUrl;
    (env as { frontendUrl: string }).frontendUrl = "https://exemplo.com/a?x=1&y=<2>";
    try {
      await prisma.forumTopico.deleteMany();
      const t = await prisma.forumTopico.create({ data: { titulo: "x" } });
      const xml = (await chamar("GET", SM)).corpo as string;
      assert.ok(xml.includes(`<loc>https://exemplo.com/a?x=1&amp;y=&lt;2&gt;/forum/${t.uuid}</loc>`), xml);
      assert.ok(xml.includes("<loc>https://exemplo.com/a?x=1&amp;y=&lt;2&gt;/forum</loc>"), xml);
    } finally {
      (env as { frontendUrl: string }).frontendUrl = original;
    }
  });
});

describe("forum publico: visitante escreve", () => {
  it("cria topico e responde: selo VISITANTE, autorUuid nulo, snapshot sem RGM", async () => {
    const v = await criarVisitante("Vera V", { email: "vera@gmail.com" });
    const c = await chamar("POST", T, { token: v.token, corpo: { titulo: "  Duvida  ", texto: " Como entro? " } });
    assert.equal(c.status, 201, JSON.stringify(c.corpo));
    const t = c.corpo.uuid as string;
    assert.equal((await chamar("POST", `${T}/${t}/mensagens`, { token: v.token, corpo: { texto: "mais uma" } })).status, 201);
    const linhas = await prisma.forumMensagem.findMany({ where: { topicoUuid: t }, orderBy: { dtaCriacao: "asc" } });
    assert.equal(linhas.length, 2);
    for (const l of linhas) {
      assert.equal(l.autorTipo, "VISITANTE");
      assert.equal(l.autorVisitanteUuid, v.uuid);
      assert.equal(l.autorUuid, null);
      assert.equal(l.autorRgm, null);
      assert.equal(l.autorAdmin, false);
      assert.equal(l.autorNome, "Vera V");
    }
    assert.equal(linhas[0].ehPrimeira, true);
    assert.equal(linhas[0].texto, "Como entro?");
    assert.equal((await prisma.forumTopico.findUniqueOrThrow({ where: { uuid: t } })).titulo, "Duvida");

    const lista = await chamar("GET", T, { token: maria.token });
    const item = lista.corpo.itens.find((i: any) => i.uuid === t);
    assert.deepEqual(item.autor, { nome: "Vera V", admin: false, tipo: "VISITANTE" });
    assert.equal(item.autorUuid, null);
    const det = await chamar("GET", `${T}/${t}`);
    for (const m of det.corpo.mensagens) {
      assert.deepEqual(m.autor, { nome: "Vera V", admin: false, tipo: "VISITANTE" });
      assert.equal(m.autorUuid, null);
    }
    for (const r2 of [lista, det]) {
      const bruto = JSON.stringify(r2.corpo);
      assert.equal(bruto.includes("vera@gmail.com"), false);
      assert.equal(bruto.includes(v.uuid), false);
      assert.equal(bruto.includes(v.visitante.googleSub), false);
    }
  });

  it("minha funciona para o visitante e so para ele", async () => {
    const v = await criarVisitante();
    const outroV = await criarVisitante("Outra Pessoa");
    const t = await topicoDoVisitante(v.token);
    await respostaDe(maria.token, t, "da maria");
    const minha = (token?: string) => chamar("GET", `${T}/${t}`, { token }).then((x) => x.corpo.mensagens.map((m: any) => m.minha));
    assert.deepEqual(await minha(v.token), [true, false]);
    assert.deepEqual(await minha(outroV.token), [false, false]);
    assert.deepEqual(await minha(maria.token), [false, true]);
  });

  it("edita e apaga so o que e seu; ninguem mexe na mensagem do visitante nem ele na dos outros", async () => {
    const v = await criarVisitante();
    const outroV = await criarVisitante("Outro V");
    const t = await novoTopico(maria.token, "T", "da maria");
    const dela = await inicialDe(t);
    const minha = await respostaDe(v.token, t, "minha");
    assert.equal((await chamar("PUT", `${M}/${minha}`, { token: v.token, corpo: { texto: "editada" } })).status, 204);
    const linha = await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: minha } });
    assert.equal(linha.texto, "editada");
    assert.ok(linha.dtaEdicao);
    assert.equal((await chamar("PUT", `${M}/${dela}`, { token: v.token, corpo: { texto: "invadida" } })).status, 403);
    assert.equal((await chamar("DELETE", `${M}/${dela}`, { token: v.token })).status, 403);
    assert.equal((await chamar("PUT", `${M}/${minha}`, { token: outroV.token, corpo: { texto: "x" } })).status, 403);
    assert.equal((await chamar("DELETE", `${M}/${minha}`, { token: outroV.token })).status, 403);
    assert.equal((await chamar("PUT", `${M}/${minha}`, { token: maria.token, corpo: { texto: "x" } })).status, 403);
    assert.equal((await chamar("DELETE", `${M}/${minha}`, { token: maria.token })).status, 403);
    assert.equal((await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: dela } })).texto, "da maria");
    assert.equal((await chamar("DELETE", `${M}/${minha}`, { token: v.token })).status, 204);
    const apagada = await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: minha } });
    assert.equal(apagada.estado, "REMOVIDA");
    assert.equal(apagada.texto, "");
    assert.equal((await chamar("DELETE", `${M}/${minha}`, { token: v.token })).status, 409);
  });

  it("apagar a inicial sem respostas exclui o topico do visitante", async () => {
    const v = await criarVisitante();
    const t = await topicoDoVisitante(v.token);
    assert.equal((await chamar("DELETE", `${M}/${await inicialDe(t)}`, { token: v.token })).status, 204);
    assert.equal(await prisma.forumTopico.count({ where: { uuid: t } }), 0);
  });

  it("denuncia a mensagem de outra pessoa (repetir e silencioso); a propria 400; inexistente 404", async () => {
    const v = await criarVisitante();
    const t = await novoTopico(maria.token);
    const dela = await inicialDe(t);
    assert.equal((await chamar("POST", `${M}/${dela}/denunciar`, { token: v.token })).status, 204);
    assert.equal((await chamar("POST", `${M}/${dela}/denunciar`, { token: v.token })).status, 204);
    const ds = await prisma.forumDenuncia.findMany({ where: { mensagemUuid: dela } });
    assert.equal(ds.length, 1);
    assert.equal(ds[0].denuncianteUuid, v.uuid);
    const minha = await respostaDe(v.token, t, "m");
    const propria = await chamar("POST", `${M}/${minha}/denunciar`, { token: v.token });
    assert.equal(propria.status, 400);
    assert.equal(propria.corpo.erro, "Voce nao pode denunciar a propria mensagem.");
    assert.equal(await prisma.forumDenuncia.count({ where: { mensagemUuid: minha } }), 0);
    assert.equal((await chamar("POST", `${M}/nao-existe/denunciar`, { token: v.token })).status, 404);
  });

  it("mensagem de visitante denunciada aparece na fila do admin com o selo do autor", async () => {
    await prisma.forumDenuncia.deleteMany();
    const v = await criarVisitante("Vera Fila");
    const t = await topicoDoVisitante(v.token);
    await chamar("POST", `${M}/${await inicialDe(t)}/denunciar`, { token: maria.token });
    const fila = await chamar("GET", `${A}/denuncias`, { token: admin.token });
    assert.deepEqual(fila.corpo[0].autor, { nome: "Vera Fila", admin: false, tipo: "VISITANTE" });
    await prisma.forumDenuncia.deleteMany();
  });

  it("validacao: titulo/texto vazios ou com NUL -> 400; topico fechado 409; inexistente 404", async () => {
    const v = await criarVisitante();
    assert.equal((await chamar("POST", T, { token: v.token, corpo: { titulo: "", texto: "x" } })).status, 400);
    assert.equal((await chamar("POST", T, { token: v.token, corpo: { titulo: "a", texto: "x\u0000" } })).status, 400);
    const t = await novoTopico(maria.token);
    await prisma.forumTopico.update({ where: { uuid: t }, data: { status: "FECHADO" } });
    assert.equal((await chamar("POST", `${T}/${t}/mensagens`, { token: v.token, corpo: { texto: "x" } })).status, 409);
    assert.equal((await chamar("POST", `${T}/nao-existe/mensagens`, { token: v.token, corpo: { texto: "x" } })).status, 404);
  });

  it("visitante bloqueado le, mas nao cria, responde, edita nem denuncia (403); apaga as proprias mensagens e a conta", async () => {
    const v = await criarVisitante("Bloqueada");
    const t = await topicoDoVisitante(v.token);
    const minha = await respostaDe(v.token, t, "r");
    const alheia = await respostaDe(maria.token, t, "dela");
    await prisma.visitante.update({ where: { uuid: v.uuid }, data: { bloqueado: true } });
    assert.equal((await chamar("GET", T, { token: v.token })).status, 200);
    assert.equal((await chamar("GET", `${T}/${t}`, { token: v.token })).status, 200);
    const tentativas = await Promise.all([
      chamar("POST", T, { token: v.token, corpo: { titulo: "a", texto: "b" } }),
      chamar("POST", `${T}/${t}/mensagens`, { token: v.token, corpo: { texto: "b" } }),
      chamar("PUT", `${M}/${minha}`, { token: v.token, corpo: { texto: "b" } }),
      chamar("POST", `${M}/${alheia}/denunciar`, { token: v.token }),
    ]);
    for (const r of tentativas) {
      assert.equal(r.status, 403);
      assert.equal(r.corpo.erro, "Voce nao pode escrever no forum.");
    }
    assert.equal(await prisma.forumDenuncia.count({ where: { mensagemUuid: alheia } }), 0);
    assert.equal((await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: minha } })).texto, "r");
    assert.equal((await chamar("DELETE", `${M}/${minha}`, { token: v.token })).status, 204);
    assert.equal((await chamar("DELETE", "/visitante/me", { token: v.token })).status, 204);
    const lapide = await prisma.visitante.findUniqueOrThrow({ where: { uuid: v.uuid } });
    assert.deepEqual([lapide.email, lapide.nome, lapide.bloqueado], ["", "Visitante removido", true]);
  });

  it("limite: 4 criacoes a cada 5 minutos por visitante; corpo invalido nao conta; 403 nao gasta ficha", async () => {
    const v = await criarVisitante();
    const outroV = await criarVisitante("Outro V");
    for (let i = 0; i < 3; i++) {
      assert.equal((await chamar("POST", T, { token: v.token, corpo: { titulo: "", texto: "x" } })).status, 400);
    }
    const t = await novoTopico(maria.token);
    for (let i = 0; i < 4; i++) {
      const r = await chamar("POST", i % 2 === 0 ? T : `${T}/${t}/mensagens`, {
        token: v.token,
        corpo: i % 2 === 0 ? { titulo: `t${i}`, texto: "x" } : { texto: "x" },
      });
      assert.equal(r.status, 201, `${i}: ${JSON.stringify(r.corpo)}`);
    }
    assert.equal((await chamar("POST", T, { token: v.token, corpo: { titulo: "a", texto: "b" } })).status, 429);
    assert.equal((await chamar("POST", `${T}/${t}/mensagens`, { token: v.token, corpo: { texto: "b" } })).status, 429);
    // outro visitante, aluno e admin nao sao afetados
    assert.equal((await chamar("POST", T, { token: outroV.token, corpo: { titulo: "a", texto: "b" } })).status, 201);
    assert.equal((await chamar("POST", T, { token: maria.token, corpo: { titulo: "a", texto: "b" } })).status, 201);
    // editar, apagar e denunciar nao contam
    const minha = await prisma.forumMensagem.findFirstOrThrow({ where: { autorVisitanteUuid: v.uuid } });
    assert.equal((await chamar("PUT", `${M}/${minha.uuid}`, { token: v.token, corpo: { texto: "ok" } })).status, 204);
    assert.equal((await chamar("POST", `${M}/${await inicialDe(t)}/denunciar`, { token: v.token })).status, 204);
    // bloqueado: 403 antes de gastar ficha
    const w = await criarVisitante("W W", { bloqueado: true });
    for (let i = 0; i < 6; i++) assert.equal((await chamar("POST", T, { token: w.token, corpo: { titulo: "a", texto: "b" } })).status, 403);
    await prisma.visitante.update({ where: { uuid: w.uuid }, data: { bloqueado: false } });
    assert.equal((await chamar("POST", T, { token: w.token, corpo: { titulo: "a", texto: "b" } })).status, 201);
  });

  it("limite: 20 criacoes por dia por visitante, mesmo respeitando as janelas de 5 minutos", async () => {
    const v = await criarVisitante();
    const outroV = await criarVisitante("Outro V");
    const real = Date.now;
    let avanco = 0;
    Date.now = () => real() + avanco;
    try {
      for (let lote = 0; lote < 5; lote++) {
        for (let i = 0; i < 4; i++) {
          const r = await chamar("POST", T, { token: v.token, corpo: { titulo: `l${lote}-${i}`, texto: "x" } });
          assert.equal(r.status, 201, `${lote}/${i}`);
        }
        avanco += 6 * 60 * 1000;
      }
      assert.equal((await chamar("POST", T, { token: v.token, corpo: { titulo: "21", texto: "x" } })).status, 429);
      // outro visitante segue livre
      assert.equal((await chamar("POST", T, { token: outroV.token, corpo: { titulo: "ok", texto: "x" } })).status, 201);
      avanco += 24 * 60 * 60 * 1000;
      // o token de 8 h tambem "envelheceu" com o relogio simulado: entra de novo
      const novoToken = assinarToken({ sub: v.uuid, eAdmin: false, tipo: "visitante" }, "8h");
      assert.equal((await chamar("POST", T, { token: novoToken, corpo: { titulo: "amanha", texto: "x" } })).status, 201);
    } finally {
      Date.now = real;
    }
  });

  it("aluno e admin seguem com 6 criacoes a cada 5 minutos", async () => {
    for (const quem of [maria, admin]) {
      for (let i = 0; i < 6; i++) assert.equal((await chamar("POST", T, { token: quem.token, corpo: { titulo: "a", texto: "b" } })).status, 201);
      assert.equal((await chamar("POST", T, { token: quem.token, corpo: { titulo: "a", texto: "b" } })).status, 429);
    }
  });

  it("visitante apagado com o token ainda na mao: 401 ao escrever", async () => {
    const v = await criarVisitante();
    await prisma.visitante.delete({ where: { uuid: v.uuid } });
    assert.equal((await chamar("POST", T, { token: v.token, corpo: { titulo: "a", texto: "b" } })).status, 401);
  });

  it("token de visitante forjado com o uuid de um aluno nao escreve como aluno", async () => {
    const forjado = assinarToken({ sub: maria.usuario.uuid, eAdmin: false, tipo: "visitante" }, "1h");
    assert.equal((await chamar("POST", T, { token: forjado, corpo: { titulo: "a", texto: "b" } })).status, 401);
  });
});

describe("forum publico: selos e nome exibido", () => {
  it("mensagens antigas aparecem com o selo ALUNO ou ADMIN", async () => {
    const t = await prisma.forumTopico.create({ data: { titulo: "Antigo" } });
    // sem informar autorTipo: padrao ALUNO, como as linhas antigas depois da migracao
    await prisma.forumMensagem.create({ data: { topicoUuid: t.uuid, autorRgm: "1", autorNome: "Antiga A.", texto: "a", ehPrimeira: true, dtaCriacao: new Date("2026-01-01T10:00:00Z") } });
    await prisma.forumMensagem.create({
      data: { topicoUuid: t.uuid, autorRgm: "2", autorNome: "Chefe", autorAdmin: true, autorTipo: "ADMIN", texto: "b", dtaCriacao: new Date("2026-01-01T11:00:00Z") },
    });
    const det = await chamar("GET", `${T}/${t.uuid}`);
    assert.deepEqual(det.corpo.mensagens.map((m: any) => m.autor), [
      { nome: "Antiga A.", admin: false, tipo: "ALUNO" },
      { nome: "Chefe", admin: true, tipo: "ADMIN" },
    ]);
  });

  it("nome_exibicao do aluno vale nas mensagens novas; as antigas guardam o nome da epoca", async () => {
    const conta = await criarConta({ nome: "Paula Mendes Rocha" });
    const antes = await novoTopico(conta.token, "antes", "x");
    await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: { nomeExibicao: "Paulinha" } });
    const depois = await novoTopico(conta.token, "depois", "y");
    await respostaDe(conta.token, antes, "resposta nova");
    const lista = await chamar("GET", T);
    assert.equal(lista.corpo.itens.find((i: any) => i.uuid === antes).autor.nome, "Paula R.");
    assert.equal(lista.corpo.itens.find((i: any) => i.uuid === depois).autor.nome, "Paulinha");
    const det = await chamar("GET", `${T}/${antes}`);
    assert.deepEqual(det.corpo.mensagens.map((m: any) => m.autor.nome), ["Paula R.", "Paulinha"]);
    // nome_exibicao em branco cai no nome formatado
    await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: { nomeExibicao: "   " } });
    const t3 = await novoTopico(conta.token, "branco", "z");
    assert.equal((await chamar("GET", `${T}/${t3}`)).corpo.mensagens[0].autor.nome, "Paula R.");
  });

  it("autorUuid segue a visibilidade da foto: publica para todos; senao so autor e admin; mensagem de visitante nunca", async () => {
    const conta = await criarConta({ nome: "Foto Dona" });
    const t = await novoTopico(conta.token, "foto", "x");
    await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: { fotoChave: "foto/x" } });
    const uuidAutor = async (token?: string) => (await chamar("GET", `${T}/${t}`, { token })).corpo.mensagens[0].autorUuid;
    const naLista = async (token?: string) =>
      (await chamar("GET", T, { token })).corpo.itens.find((i: any) => i.uuid === t).autorUuid;
    for (const ver of [uuidAutor, naLista]) {
      assert.equal(await ver(), null);
      assert.equal(await ver(maria.token), null);
      assert.equal(await ver(conta.token), conta.usuario.uuid);
      assert.equal(await ver(admin.token), conta.usuario.uuid);
    }
    await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: { fotoPublica: true } });
    assert.equal(await uuidAutor(), conta.usuario.uuid);
    assert.equal(await uuidAutor(maria.token), conta.usuario.uuid);
    const lista = await chamar("GET", T);
    assert.equal(lista.corpo.itens.find((i: any) => i.uuid === t).autorUuid, conta.usuario.uuid);
    const v = await criarVisitante();
    const tv = await topicoDoVisitante(v.token);
    assert.equal((await chamar("GET", `${T}/${tv}`, { token: maria.token })).corpo.mensagens[0].autorUuid, null);
  });
});

describe("forum admin: visitantes", () => {
  const V = `${A}/visitantes`;

  it("lista so para admin, com e-mail e contagem de mensagens; visitante, aluno e anonimo barrados", async () => {
    await prisma.forumTopico.deleteMany();
    await prisma.visitante.deleteMany();
    const v1 = await criarVisitante("Ana V", { email: "ana.v@gmail.com" });
    const v2 = await criarVisitante("Bia V", { email: "bia.v@gmail.com", bloqueado: true });
    const t = await topicoDoVisitante(v1.token);
    await respostaDe(v1.token, t, "y");
    assert.equal((await chamar("GET", V)).status, 401);
    assert.equal((await chamar("GET", V, { token: maria.token })).status, 403);
    assert.equal((await chamar("GET", V, { token: v1.token })).status, 401);
    const r = await chamar("GET", V, { token: admin.token });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("cache-control"), "private, no-store");
    assert.equal(r.corpo.length, 2);
    for (const item of r.corpo) {
      assert.deepEqual(Object.keys(item).sort(), ["bloqueado", "dtaCriacao", "email", "mensagens", "nome", "uuid"]);
    }
    const a = r.corpo.find((x: any) => x.uuid === v1.uuid);
    const b = r.corpo.find((x: any) => x.uuid === v2.uuid);
    assert.deepEqual([a.nome, a.email, a.bloqueado, a.mensagens], ["Ana V", "ana.v@gmail.com", false, 2]);
    assert.deepEqual([b.nome, b.email, b.bloqueado, b.mensagens], ["Bia V", "bia.v@gmail.com", true, 0]);
    assert.ok(!Number.isNaN(Date.parse(a.dtaCriacao)));
    assert.equal(JSON.stringify(r.corpo).includes(v1.visitante.googleSub), false);
    // e-mail nunca em rota publica
    for (const caminho of [T, `${T}/${t}`, SM]) {
      const pub = await chamar("GET", caminho);
      assert.equal(JSON.stringify(pub.corpo).includes("@gmail.com"), false, caminho);
    }
  });

  it("bloquear e desbloquear: 204, idempotentes, 404 se nao existe; bloqueado nao escreve e desbloqueado volta", async () => {
    const v = await criarVisitante();
    assert.equal((await chamar("POST", `${V}/${v.uuid}/bloquear`, { token: maria.token })).status, 403);
    assert.equal((await chamar("POST", `${V}/${v.uuid}/bloquear`, { token: v.token })).status, 401);
    assert.equal((await chamar("POST", `${V}/${v.uuid}/bloquear`)).status, 401);
    for (let i = 0; i < 2; i++) assert.equal((await chamar("POST", `${V}/${v.uuid}/bloquear`, { token: admin.token })).status, 204);
    assert.equal((await prisma.visitante.findUniqueOrThrow({ where: { uuid: v.uuid } })).bloqueado, true);
    assert.equal((await chamar("POST", T, { token: v.token, corpo: { titulo: "a", texto: "b" } })).status, 403);
    for (let i = 0; i < 2; i++) assert.equal((await chamar("POST", `${V}/${v.uuid}/desbloquear`, { token: admin.token })).status, 204);
    assert.equal((await chamar("POST", T, { token: v.token, corpo: { titulo: "a", texto: "b" } })).status, 201);
    assert.equal((await chamar("POST", `${V}/nao-existe/bloquear`, { token: admin.token })).status, 404);
    assert.equal((await chamar("POST", `${V}/${"x".repeat(100)}/desbloquear`, { token: admin.token })).status, 404);
    assert.equal((await chamar("DELETE", `${V}/nao-existe`, { token: admin.token })).status, 404);
  });

  it("bloquear-autor numa mensagem de visitante bloqueia a conta (idempotente) sem tocar em forum_bloqueio", async () => {
    const antes = await prisma.forumBloqueio.count();
    const v = await criarVisitante("Vera Ofensa");
    const t = await novoTopico(maria.token);
    const r = await respostaDe(v.token, t, "ofensa");
    for (let i = 0; i < 2; i++) assert.equal((await chamar("POST", `${A}/mensagens/${r}/bloquear-autor`, { token: admin.token })).status, 204);
    assert.equal((await prisma.visitante.findUniqueOrThrow({ where: { uuid: v.uuid } })).bloqueado, true);
    assert.equal(await prisma.forumBloqueio.count(), antes);
    assert.equal((await chamar("POST", `${T}/${t}/mensagens`, { token: v.token, corpo: { texto: "x" } })).status, 403);
    // conta apagada: a mensagem ficou anonima e nao ha quem bloquear
    await chamar("DELETE", "/visitante/me", { token: v.token });
    assert.equal((await chamar("POST", `${A}/mensagens/${r}/bloquear-autor`, { token: admin.token })).status, 409);
  });

  it("bloquear-autor continua recusando administrador (400) e funcionando para aluno", async () => {
    const doAdmin = await novoTopico(admin.token);
    assert.equal((await chamar("POST", `${A}/mensagens/${await inicialDe(doAdmin)}/bloquear-autor`, { token: admin.token })).status, 400);
    const conta = await criarConta({ nome: "Aluna Ofensa" });
    const t = await novoTopico(maria.token);
    const r = await respostaDe(conta.token, t, "x");
    assert.equal((await chamar("POST", `${A}/mensagens/${r}/bloquear-autor`, { token: admin.token })).status, 204);
    assert.equal(await prisma.forumBloqueio.count({ where: { rgm: conta.rgm } }), 1);
  });
});

describe("apagar conta de visitante (DELETE /visitante/me e admin)", () => {
  type Como = "propria" | "admin";
  const apagar = (como: Como, v: { uuid: string; token: string }) =>
    como === "propria"
      ? chamar("DELETE", "/visitante/me", { token: v.token })
      : chamar("DELETE", `${A}/visitantes/${v.uuid}`, { token: admin.token });

  for (const como of ["propria", "admin"] as const) {
    it(`${como}: apaga o texto, anonimiza, resolve denuncias, exclui topicos sem outras mensagens e remove a conta`, async () => {
      const v = await criarVisitante("Vera Sai");
      const outroV = await criarVisitante("Fica Aqui");
      // A: so mensagens do visitante (inicial + resposta propria) -> excluido
      const a = await topicoDoVisitante(v.token, "A", "a1");
      await respostaDe(v.token, a, "a2");
      // B: inicial do visitante com resposta da maria -> fica, com a inicial apagada
      const b = await topicoDoVisitante(v.token, "B", "texto-que-some-b1");
      const respB = await respostaDe(maria.token, b, "resposta da maria");
      // C: topico da maria com resposta do visitante (oculta) e de outro visitante
      const c = await novoTopico(maria.token, "C", "c0");
      const respC = await respostaDe(v.token, c, "c1");
      const fica = await respostaDe(outroV.token, c, "do outro");
      await chamar("POST", `${M}/${respC}/denunciar`, { token: maria.token });
      await chamar("POST", `${M}/${await inicialDe(b)}/denunciar`, { token: maria.token });
      await chamar("POST", `${M}/${fica}/denunciar`, { token: maria.token });
      await prisma.forumMensagem.update({ where: { uuid: respC }, data: { estado: "OCULTA" } });

      const r = await apagar(como, v);
      assert.equal(r.status, 204);
      assert.equal(await prisma.visitante.count({ where: { uuid: v.uuid } }), 0);
      assert.equal(await prisma.forumTopico.count({ where: { uuid: a } }), 0);
      assert.equal(await prisma.forumMensagem.count({ where: { topicoUuid: a } }), 0);
      assert.equal(await prisma.forumTopico.count({ where: { uuid: b } }), 1);
      // titulo escrito pelo visitante some; o de topico criado por outra pessoa fica
      assert.equal((await prisma.forumTopico.findUniqueOrThrow({ where: { uuid: b } })).titulo, "Tópico de visitante removido");
      assert.equal((await prisma.forumTopico.findUniqueOrThrow({ where: { uuid: c } })).titulo, "C");
      const inicialB = await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: await inicialDe(b) } });
      const mc = await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: respC } });
      for (const m of [inicialB, mc]) {
        assert.equal(m.estado, "REMOVIDA");
        assert.equal(m.texto, "");
        assert.equal(m.autorNome, "Visitante removido");
        assert.equal(m.autorVisitanteUuid, null);
        assert.equal(m.autorRgm, null);
      }
      // denuncias das mensagens apagadas resolvidas; a da mensagem de outra pessoa continua aberta
      assert.equal(await prisma.forumDenuncia.count({ where: { mensagemUuid: { in: [inicialB.uuid, respC] }, resolvida: false } }), 0);
      assert.equal(await prisma.forumDenuncia.count({ where: { mensagemUuid: fica, resolvida: false } }), 1);
      // mensagens dos outros intactas
      assert.equal((await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: respB } })).texto, "resposta da maria");
      const intacta = await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: fica } });
      assert.equal(intacta.texto, "do outro");
      assert.equal(intacta.autorVisitanteUuid, outroV.uuid);
      // a leitura publica nao mostra mais nada do visitante
      const pub = await chamar("GET", `${T}/${b}`);
      assert.equal(pub.corpo.mensagens[0].texto, "Mensagem removida.");
      assert.equal(pub.corpo.mensagens[0].autor.nome, "Visitante removido");
      assert.equal(JSON.stringify(pub.corpo).includes("texto-que-some"), false);
      assert.equal((await chamar("GET", "/visitante/me", { token: v.token })).status, 401);
      assert.equal((await chamar("POST", T, { token: v.token, corpo: { titulo: "a", texto: "b" } })).status, 401);
    });
  }

  it("visitante sem mensagens: so a conta sai; bloqueado tambem apaga; admin: 404 se nao existe e 403 para aluno", async () => {
    const v = await criarVisitante("Sem Msg", { bloqueado: true });
    assert.equal((await apagar("admin", v)).status, 204);
    assert.equal(await prisma.visitante.count({ where: { uuid: v.uuid } }), 0);
    const w = await criarVisitante("Sem Msg 2");
    assert.equal((await chamar("DELETE", `${A}/visitantes/${w.uuid}`, { token: maria.token })).status, 403);
    assert.equal((await chamar("DELETE", `${A}/visitantes/${w.uuid}`)).status, 401);
    assert.equal((await apagar("admin", w)).status, 204);
    assert.equal((await chamar("DELETE", `${A}/visitantes/${w.uuid}`, { token: admin.token })).status, 404);
    assert.equal((await chamar("DELETE", `${A}/visitantes/${maria.usuario.uuid}`, { token: admin.token })).status, 404);
    assert.equal(await prisma.usuario.count({ where: { uuid: maria.usuario.uuid } }), 1);
  });

  it("topico fechado com outras mensagens permanece; aluno de mesmo nome nao e tocado", async () => {
    const v = await criarVisitante("Maria S.");
    const t = await topicoDoVisitante(v.token, "F", "x");
    await respostaDe(maria.token, t, "r");
    await prisma.forumTopico.update({ where: { uuid: t }, data: { status: "FECHADO" } });
    assert.equal((await apagar("propria", v)).status, 204);
    assert.equal(await prisma.forumTopico.count({ where: { uuid: t } }), 1);
    assert.equal(await prisma.forumMensagem.count({ where: { autorUuid: maria.usuario.uuid, texto: "r" } }), 1);
  });

  it("corrida com resposta nova de outra pessoa: sem 500, sem topico orfao, sem mensagem esquecida", async () => {
    for (let i = 0; i < 10; i++) {
      reiniciarLimitadorForum();
      const v = await criarVisitante(`Corrida ${i}`);
      const t = await topicoDoVisitante(v.token, "corrida", "unica");
      const [d, r1, r2] = await Promise.all([
        apagar(i % 2 === 0 ? "propria" : "admin", v),
        chamar("POST", `${T}/${t}/mensagens`, { token: outro.token, corpo: { texto: "resp 1" } }),
        chamar("POST", `${T}/${t}/mensagens`, { token: maria.token, corpo: { texto: "resp 2" } }),
      ]);
      assert.equal(d.status, 204, JSON.stringify(d.corpo));
      for (const r of [r1, r2]) assert.ok([201, 404].includes(r.status), `resposta ${r.status}`);
      const topico = await prisma.forumTopico.findUnique({ where: { uuid: t } });
      const msgs = await prisma.forumMensagem.findMany({ where: { topicoUuid: t } });
      const aceitas = [r1.status, r2.status].filter((s) => s === 201).length;
      if (!topico) {
        assert.equal(msgs.length, 0);
        // resposta aceita (201) nunca pode ter sumido junto com o topico sem ser a unica a ver o apagamento
        // (a resposta que ganhou a corrida mantem o topico vivo)
        assert.equal(aceitas, 0, "resposta aceita num topico excluido");
      } else {
        assert.equal(msgs.length, 1 + aceitas);
        const inicial = msgs.find((m) => m.ehPrimeira)!;
        assert.equal(inicial.texto, "");
        assert.equal(inicial.autorNome, "Visitante removido");
      }
    }
  });

  it("corrida com o proprio visitante escrevendo: sem 500 e nenhum texto dele sobrevive", async () => {
    for (let i = 0; i < 10; i++) {
      reiniciarLimitadorForum();
      const v = await criarVisitante(`Escreve ${i}`);
      const t0 = await novoTopico(maria.token, "base", "base");
      const [d, a, b, c] = await Promise.all([
        apagar(i % 2 === 0 ? "propria" : "admin", v),
        chamar("POST", `${T}/${t0}/mensagens`, { token: v.token, corpo: { texto: `tardia ${i}` } }),
        chamar("POST", T, { token: v.token, corpo: { titulo: "tardio", texto: `tardio ${i}` } }),
        chamar("POST", `${T}/${t0}/mensagens`, { token: v.token, corpo: { texto: `tardia b ${i}` } }),
      ]);
      assert.equal(d.status, 204, JSON.stringify(d.corpo));
      for (const r of [a, b, c]) assert.ok([201, 401].includes(r.status), `escrita ${r.status} ${JSON.stringify(r.corpo)}`);
      assert.equal(await prisma.forumMensagem.count({ where: { autorVisitanteUuid: v.uuid } }), 0);
      const sobras = await prisma.forumMensagem.findMany({ where: { autorNome: `Escreve ${i}` } });
      assert.deepEqual(sobras, [], "mensagem do visitante apagado sobreviveu com o nome dele");
    }
  });
});

describe("forum publico: cache so em resposta que deu certo", () => {
  const semCachePublico = (r: { headers: Headers }) => assert.equal(r.headers.get("cache-control")?.includes("public") ?? false, false);

  it("404 de topico nao sai com Cache-Control publico", async () => {
    const r = await chamar("GET", `${T}/nao-existe`);
    assert.equal(r.status, 404);
    semCachePublico(r);
  });

  it("500 na lista, no topico e no sitemap nao sai com Cache-Control publico", async () => {
    const t = await novoTopico(maria.token);
    // O delegate do Prisma e um proxy: troca a funcao na mao e devolve a original depois.
    const delegate = prisma.forumTopico as any;
    const originais = { findMany: delegate.findMany, findUnique: delegate.findUnique };
    const falhar = async () => {
      throw new Error("banco fora (teste)");
    };
    const log = console.error;
    console.error = () => {};
    delegate.findMany = falhar;
    delegate.findUnique = falhar;
    try {
      for (const caminho of [T, `${T}/${t}`, SM]) {
        const r = await chamar("GET", caminho);
        assert.equal(r.status, 500, caminho);
        semCachePublico(r);
      }
    } finally {
      Object.assign(delegate, originais);
      console.error = log;
    }
  });
});

describe("forum publico: visitante le como anonimo quanto a foto", () => {
  it("autorUuid para visitante so quando a foto e publica", async () => {
    const dona = await criarConta({ nome: "Dona Da Foto" });
    await prisma.usuario.update({ where: { uuid: dona.usuario.uuid }, data: { fotoChave: "foto/x" } });
    const v = await criarVisitante();
    const t = await novoTopico(dona.token);
    const ver = async () => [
      (await chamar("GET", `${T}/${t}`, { token: v.token })).corpo.mensagens[0].autorUuid,
      (await chamar("GET", T, { token: v.token })).corpo.itens.find((i: any) => i.uuid === t).autorUuid,
    ];
    assert.deepEqual(await ver(), [null, null]);
    await prisma.usuario.update({ where: { uuid: dona.usuario.uuid }, data: { fotoPublica: true } });
    assert.deepEqual(await ver(), [dona.usuario.uuid, dona.usuario.uuid]);
  });
});

describe("visitante bloqueado que apaga a conta: o bloqueio fica", () => {
  const V = `${A}/visitantes`;

  async function lapideDe() {
    const v = await criarVisitante("Ofensora Silva", { email: "ofensora@gmail.com" });
    const t = await topicoDoVisitante(v.token, "titulo ofensivo", "texto ofensivo");
    await respostaDe(maria.token, t, "r");
    await prisma.visitante.update({ where: { uuid: v.uuid }, data: { bloqueado: true } });
    assert.equal((await chamar("DELETE", "/visitante/me", { token: v.token })).status, 204);
    return { v, t };
  }

  it("apaga dados e mensagens, guarda google_sub e bloqueio, e o token morre", async () => {
    const { v, t } = await lapideDe();
    const linha = await prisma.visitante.findUniqueOrThrow({ where: { uuid: v.uuid } });
    assert.deepEqual(
      [linha.googleSub, linha.email, linha.nome, linha.bloqueado],
      [v.visitante.googleSub, "", "Visitante removido", true],
    );
    assert.equal(await prisma.forumMensagem.count({ where: { autorVisitanteUuid: v.uuid } }), 0);
    assert.equal((await prisma.forumTopico.findUniqueOrThrow({ where: { uuid: t } })).titulo, "Tópico de visitante removido");
    for (const [metodo, caminho, corpo] of [
      ["GET", "/visitante/me", undefined],
      ["PUT", "/visitante/me", { nome: "Voltei" }],
      ["DELETE", "/visitante/me", undefined],
      ["POST", T, { titulo: "a", texto: "b" }],
      ["POST", `${T}/${t}/mensagens`, { texto: "b" }],
    ] as const) {
      assert.equal((await chamar(metodo, caminho, { token: v.token, corpo })).status, 401, `${metodo} ${caminho}`);
    }
    // leitura publica segue, como anonimo
    const lido = await chamar("GET", `${T}/${t}`, { token: v.token });
    assert.equal(lido.status, 200);
    assert.equal("minha" in lido.corpo.mensagens[0], false);
  });

  it("admin ve a conta sem dado pessoal; excluir pelo admin remove de vez", async () => {
    const { v } = await lapideDe();
    const lista = await chamar("GET", V, { token: admin.token });
    const item = lista.corpo.find((x: any) => x.uuid === v.uuid);
    assert.deepEqual([item.nome, item.email, item.bloqueado, item.mensagens], ["Visitante removido", "", true, 0]);
    assert.equal(JSON.stringify(item).includes("ofensora"), false);
    assert.equal(JSON.stringify(item).includes(v.visitante.googleSub), false);
    assert.equal((await chamar("DELETE", `${V}/${v.uuid}`, { token: admin.token })).status, 204);
    assert.equal(await prisma.visitante.count({ where: { uuid: v.uuid } }), 0);
  });

  it("desbloquear uma conta ja apagada descarta o registro (o proximo login e um primeiro acesso)", async () => {
    const { v } = await lapideDe();
    assert.equal((await chamar("POST", `${V}/${v.uuid}/desbloquear`, { token: admin.token })).status, 204);
    assert.equal(await prisma.visitante.count({ where: { uuid: v.uuid } }), 0);
    assert.equal((await chamar("GET", "/visitante/me", { token: v.token })).status, 401);
  });
});
