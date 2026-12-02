import { describe, it, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { reiniciarLimitadorForum } from "../src/modules/forum/forum.service";
import { nomeParaExibicao } from "../src/modules/forum/autor";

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
async function novoTopico(token: string, titulo = "Titulo", texto = "Texto") {
  const r = await chamar("POST", T, { token, corpo: { titulo, texto } });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return r.corpo.uuid as string;
}

describe("nomeParaExibicao", () => {
  it("formata primeiro nome e inicial do ultimo sobrenome", () => {
    assert.equal(nomeParaExibicao("Maria Souza"), "Maria S.");
    assert.equal(nomeParaExibicao("Joao"), "Joao");
    assert.equal(nomeParaExibicao("  Ana  Maria   da Silva Costa "), "Ana C.");
    assert.equal(nomeParaExibicao("maria souza"), "maria s.");
  });
});

describe("forum: acesso", () => {
  it("sem sessao: 401 em todas as rotas", async () => {
    const uuid = await novoTopico(maria.token);
    const rotas: Array<[string, string, unknown]> = [
      ["GET", T, undefined],
      ["GET", `${T}/${uuid}`, undefined],
      ["POST", T, { titulo: "a", texto: "b" }],
      ["POST", `${T}/${uuid}/mensagens`, { texto: "b" }],
    ];
    for (const [m, c, corpo] of rotas) {
      const r = await chamar(m, c, { corpo });
      assert.equal(r.status, 401, `${m} ${c}`);
      assert.equal(JSON.stringify(r.corpo).includes("Titulo"), false);
    }
  });

  it("arquivado le (200) e leva 403 ao escrever", async () => {
    const conta = await criarConta({ nome: "Ana Lima" });
    const uuid = await novoTopico(maria.token);
    await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: { arquivado: true } });
    assert.equal((await chamar("GET", T, { token: conta.token })).status, 200);
    assert.equal((await chamar("GET", `${T}/${uuid}`, { token: conta.token })).status, 200);
    const a = await chamar("POST", T, { token: conta.token, corpo: { titulo: "x", texto: "y" } });
    assert.equal(a.status, 403);
    assert.equal(a.corpo.erro, "Conta arquivada: nao pode escrever no forum.");
    const b = await chamar("POST", `${T}/${uuid}/mensagens`, { token: conta.token, corpo: { texto: "y" } });
    assert.equal(b.status, 403);
    assert.equal(b.corpo.erro, "Conta arquivada: nao pode escrever no forum.");
  });

  it("bloqueado (por RGM) le e leva 403 ao escrever", async () => {
    const conta = await criarConta({ nome: "Bia Lima" });
    const uuid = await novoTopico(maria.token);
    await prisma.forumBloqueio.create({ data: { rgm: conta.rgm, bloqueadoPor: admin.usuario.uuid } });
    assert.equal((await chamar("GET", T, { token: conta.token })).status, 200);
    assert.equal((await chamar("GET", `${T}/${uuid}`, { token: conta.token })).status, 200);
    const a = await chamar("POST", T, { token: conta.token, corpo: { titulo: "x", texto: "y" } });
    assert.equal(a.status, 403);
    assert.equal(a.corpo.erro, "Voce nao pode escrever no forum.");
    const b = await chamar("POST", `${T}/${uuid}/mensagens`, { token: conta.token, corpo: { texto: "y" } });
    assert.equal(b.status, 403);
    assert.equal(b.corpo.erro, "Voce nao pode escrever no forum.");
  });
});

describe("forum: criar e ler", () => {
  it("cria topico com mensagem inicial eh_primeira e mostra nome exibido, sem RGM", async () => {
    const uuid = await novoTopico(maria.token, "  Ola  ", "  Primeira mensagem  ");
    const msgs = await prisma.forumMensagem.findMany({ where: { topicoUuid: uuid } });
    assert.equal(msgs.length, 1);
    assert.equal(msgs[0].ehPrimeira, true);
    assert.equal(msgs[0].texto, "Primeira mensagem");
    assert.equal(msgs[0].autorNome, "Maria S.");
    assert.equal(msgs[0].autorRgm, maria.rgm);
    const topico = await prisma.forumTopico.findUniqueOrThrow({ where: { uuid } });
    assert.equal(topico.titulo, "Ola");

    const lista = await chamar("GET", T, { token: maria.token });
    const item = lista.corpo.itens.find((i: any) => i.uuid === uuid);
    assert.deepEqual(item.autor, { nome: "Maria S.", admin: false });
    assert.equal(item.respostas, 0);
    assert.equal(item.status, "ABERTO");
    const detalhe = await chamar("GET", `${T}/${uuid}`, { token: outro.token });
    assert.equal(detalhe.status, 200);
    for (const r of [lista, detalhe]) {
      for (const rgm of [maria.rgm, admin.rgm, outro.rgm]) assert.equal(JSON.stringify(r.corpo).includes(rgm), false);
    }
    assert.equal(detalhe.corpo.mensagens[0].autor.nome, "Maria S.");
  });

  it("selo de admin e nome de uma palavra", async () => {
    const a = await novoTopico(admin.token);
    const o = await novoTopico(outro.token);
    const lista = await chamar("GET", T, { token: maria.token });
    assert.deepEqual(lista.corpo.itens.find((i: any) => i.uuid === a).autor, { nome: "Carlos P.", admin: true });
    assert.deepEqual(lista.corpo.itens.find((i: any) => i.uuid === o).autor, { nome: "Joao", admin: false });
  });

  it("minha so para o autor; texto com <script> volta como texto", async () => {
    const uuid = await novoTopico(maria.token, "T", "<script>alert(1)</script>");
    const dela = await chamar("GET", `${T}/${uuid}`, { token: maria.token });
    const dele = await chamar("GET", `${T}/${uuid}`, { token: outro.token });
    assert.equal(dela.corpo.mensagens[0].minha, true);
    assert.equal(dele.corpo.mensagens[0].minha, false);
    assert.equal(dele.corpo.mensagens[0].texto, "<script>alert(1)</script>");
    assert.equal(dele.corpo.mensagens[0].editada, false);
    assert.equal(dele.corpo.mensagens[0].estado, "VISIVEL");
    assert.equal(dele.corpo.mensagens[0].textoOriginal, undefined);
    assert.deepEqual(Object.keys(dele.corpo.topico).sort(), ["dtaCriacao", "status", "titulo", "uuid"]);
  });

  it("lista por atividade recente, 20 por pagina, e responder sobe o topico", async () => {
    await prisma.forumTopico.deleteMany();
    const base = Date.now() - 10_000_000;
    const uuids: string[] = [];
    for (let i = 0; i < 25; i++) {
      const t = await prisma.forumTopico.create({
        data: { titulo: `T${i}`, dtaUltimaAtividade: new Date(base + i * 1000) },
      });
      await prisma.forumMensagem.create({
        data: { topicoUuid: t.uuid, autorRgm: "x", autorNome: "X", texto: "m", ehPrimeira: true },
      });
      uuids.push(t.uuid);
    }
    const p1 = await chamar("GET", T, { token: maria.token });
    assert.equal(p1.corpo.itens.length, 20);
    assert.equal(p1.corpo.pagina, 1);
    assert.equal(p1.corpo.totalPaginas, 2);
    assert.equal(p1.corpo.itens[0].titulo, "T24");
    const p2 = await chamar("GET", `${T}?pagina=2`, { token: maria.token });
    assert.equal(p2.corpo.itens.length, 5);
    assert.equal(p2.corpo.itens[4].titulo, "T0");
    assert.equal((await chamar("GET", `${T}?pagina=abc`, { token: maria.token })).corpo.pagina, 1);

    const r = await chamar("POST", `${T}/${uuids[0]}/mensagens`, { token: outro.token, corpo: { texto: "resposta" } });
    assert.equal(r.status, 201);
    assert.ok(r.corpo.uuid);
    const depois = await chamar("GET", T, { token: maria.token });
    assert.equal(depois.corpo.itens[0].uuid, uuids[0]);
    assert.equal(depois.corpo.itens[0].respostas, 1);
    assert.equal(depois.corpo.itens[1].respostas, 0);
  });

  it("mensagens do topico paginadas em 50, em ordem", async () => {
    const t = await prisma.forumTopico.create({ data: { titulo: "Longo" } });
    const base = Date.now() - 1_000_000;
    for (let i = 0; i < 55; i++) {
      await prisma.forumMensagem.create({
        data: {
          topicoUuid: t.uuid,
          autorRgm: "x",
          autorNome: "X",
          texto: `m${i}`,
          ehPrimeira: i === 0,
          dtaCriacao: new Date(base + i * 1000),
        },
      });
    }
    const p1 = await chamar("GET", `${T}/${t.uuid}`, { token: maria.token });
    assert.equal(p1.corpo.mensagens.length, 50);
    assert.equal(p1.corpo.mensagens[0].texto, "m0");
    assert.equal(p1.corpo.totalPaginas, 2);
    const p2 = await chamar("GET", `${T}/${t.uuid}?pagina=2`, { token: maria.token });
    assert.equal(p2.corpo.mensagens.length, 5);
    assert.equal(p2.corpo.mensagens[4].texto, "m54");
  });

  it("topico inexistente: 404 na leitura e ao responder", async () => {
    const falso = "00000000-0000-0000-0000-000000000000";
    assert.equal((await chamar("GET", `${T}/${falso}`, { token: maria.token })).status, 404);
    const r = await chamar("POST", `${T}/${falso}/mensagens`, { token: maria.token, corpo: { texto: "x" } });
    assert.equal(r.status, 404);
  });

  it("topico fechado: 409 'Topico fechado.'", async () => {
    const uuid = await novoTopico(maria.token);
    await prisma.forumTopico.update({ where: { uuid }, data: { status: "FECHADO" } });
    const r = await chamar("POST", `${T}/${uuid}/mensagens`, { token: outro.token, corpo: { texto: "x" } });
    assert.equal(r.status, 409);
    assert.equal(r.corpo.erro, "Topico fechado.");
    assert.equal(await prisma.forumMensagem.count({ where: { topicoUuid: uuid } }), 1);
  });

  it("mensagens ocultas/removidas devolvem aviso; so admin ve o original das ocultas", async () => {
    const uuid = await novoTopico(maria.token);
    const oculta = await prisma.forumMensagem.create({
      data: { topicoUuid: uuid, autorRgm: "x", autorNome: "X", texto: "segredo", estado: "OCULTA" },
    });
    await prisma.forumMensagem.create({
      data: { topicoUuid: uuid, autorRgm: "x", autorNome: "X", texto: "apagada", estado: "REMOVIDA" },
    });
    const aluno = await chamar("GET", `${T}/${uuid}`, { token: outro.token });
    const adm = await chamar("GET", `${T}/${uuid}`, { token: admin.token });
    const textos = (r: any) => r.corpo.mensagens.map((m: any) => m.texto);
    assert.ok(textos(aluno).includes("Mensagem ocultada pela moderacao."));
    assert.ok(textos(aluno).includes("Mensagem removida."));
    assert.equal(JSON.stringify(aluno.corpo).includes("segredo"), false);
    assert.equal(JSON.stringify(aluno.corpo).includes("apagada"), false);
    assert.equal(JSON.stringify(adm.corpo).includes("apagada"), false);
    const m = adm.corpo.mensagens.find((x: any) => x.uuid === oculta.uuid);
    assert.equal(m.texto, "Mensagem ocultada pela moderacao.");
    assert.equal(m.textoOriginal, "segredo");
  });

  it("autorUuid so com conta ativa e foto; depois de excluir a conta a mensagem sobrevive", async () => {
    const conta = await criarConta({ nome: "Paula Mendes Rocha" });
    const uuid = await novoTopico(conta.token, "Meu", "Oi");
    const ver = async () => (await chamar("GET", `${T}/${uuid}`, { token: maria.token })).corpo.mensagens[0];
    assert.equal((await ver()).autorUuid, null); // sem foto
    await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: { fotoChave: "foto/x" } });
    assert.equal((await ver()).autorUuid, conta.usuario.uuid);
    const lista = await chamar("GET", T, { token: maria.token });
    assert.equal(lista.corpo.itens.find((i: any) => i.uuid === uuid).autorUuid, conta.usuario.uuid);
    await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: { arquivado: true } });
    assert.equal((await ver()).autorUuid, null); // arquivada
    await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: { arquivado: false } });
    await prisma.usuario.delete({ where: { uuid: conta.usuario.uuid } });
    const m = await ver();
    assert.equal(m.autor.nome, "Paula R.");
    assert.equal(m.texto, "Oi");
    assert.equal(m.autorUuid, null);
    assert.equal(m.minha, false);
    const item = (await chamar("GET", T, { token: maria.token })).corpo.itens.find((i: any) => i.uuid === uuid);
    assert.equal(item.autor.nome, "Paula R.");
    assert.equal(item.autorUuid, null);
    // a linha segue no banco, com autor_uuid nulo (FK ON DELETE SET NULL)
    const linha = await prisma.forumMensagem.findFirstOrThrow({ where: { topicoUuid: uuid } });
    assert.equal(linha.autorUuid, null);
  });
});

describe("forum: validacao e limite", () => {
  it("titulo e texto vazios, longos ou com NUL: 400 sem gravar", async () => {
    const antes = await prisma.forumTopico.count();
    const maus: unknown[] = [
      { titulo: "", texto: "x" },
      { titulo: "   ", texto: "x" },
      { titulo: "x", texto: "" },
      { titulo: "x", texto: "   " },
      { titulo: "a".repeat(151), texto: "x" },
      { titulo: "x", texto: "a".repeat(5001) },
      { titulo: "a\u0000b", texto: "x" },
      { titulo: "x", texto: "a\u0000b" },
      { titulo: 5, texto: "x" },
      {},
    ];
    for (const corpo of maus) {
      const r = await chamar("POST", T, { token: maria.token, corpo });
      assert.equal(r.status, 400, JSON.stringify(corpo).slice(0, 60));
    }
    assert.equal(await prisma.forumTopico.count(), antes);
    const ok = await chamar("POST", T, {
      token: maria.token,
      corpo: { titulo: "a".repeat(150), texto: "b".repeat(5000) },
    });
    assert.equal(ok.status, 201);
    const uuid = await novoTopico(maria.token);
    const total = await prisma.forumMensagem.count();
    for (const texto of ["", "  ", "a".repeat(5001), "a\u0000", undefined]) {
      const r = await chamar("POST", `${T}/${uuid}/mensagens`, { token: maria.token, corpo: { texto } });
      assert.equal(r.status, 400);
    }
    assert.equal(await prisma.forumMensagem.count(), total);
  });

  it("6 criacoes a cada 5 minutos; o 7o leva 429; invalida nao consome", async () => {
    const conta = await criarConta({ nome: "Rita Alves" });
    for (let i = 0; i < 3; i++) {
      assert.equal((await chamar("POST", T, { token: conta.token, corpo: { titulo: "", texto: "" } })).status, 400);
    }
    const uuid = await novoTopico(conta.token);
    for (let i = 0; i < 5; i++) {
      const r = await chamar("POST", `${T}/${uuid}/mensagens`, { token: conta.token, corpo: { texto: `m${i}` } });
      assert.equal(r.status, 201);
    }
    const setima = await chamar("POST", `${T}/${uuid}/mensagens`, { token: conta.token, corpo: { texto: "x" } });
    assert.equal(setima.status, 429);
    assert.equal((await chamar("POST", T, { token: conta.token, corpo: { titulo: "a", texto: "b" } })).status, 429);
    // leitura e outras contas seguem livres
    assert.equal((await chamar("GET", T, { token: conta.token })).status, 200);
    assert.equal((await chamar("POST", T, { token: maria.token, corpo: { titulo: "a", texto: "b" } })).status, 201);
  });

  it("conta arquivada nao consome o limite (403 antes de consumir)", async () => {
    const conta = await criarConta({ nome: "Sara Dias" });
    await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: { arquivado: true } });
    for (let i = 0; i < 8; i++) {
      const r = await chamar("POST", T, { token: conta.token, corpo: { titulo: "a", texto: "b" } });
      assert.equal(r.status, 403);
    }
  });
});
