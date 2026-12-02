import { describe, it, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { chamar, chamarBruto, criarConta, usarServidor } from "./helpers";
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

const M = "/forum/mensagens";
async function respostaDe(token: string, topico: string, texto = "resp") {
  const r = await chamar("POST", `${T}/${topico}/mensagens`, { token, corpo: { texto } });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return r.corpo.uuid as string;
}
async function inicialDe(topico: string) {
  return (await prisma.forumMensagem.findFirstOrThrow({ where: { topicoUuid: topico, ehPrimeira: true } })).uuid;
}
const ver = async (topico: string, token = outro.token) => (await chamar("GET", `${T}/${topico}`, { token })).corpo;

describe("forum: editar", () => {
  it("autor edita: texto novo, editada e dta_edicao; terceiros 403; sem sessao 401", async () => {
    const t = await novoTopico(maria.token, "T", "antes");
    const id = await inicialDe(t);
    assert.equal((await chamar("PUT", `${M}/${id}`, { corpo: { texto: "x" } })).status, 401);
    assert.equal((await chamar("PUT", `${M}/${id}`, { token: outro.token, corpo: { texto: "x" } })).status, 403);
    assert.equal((await chamar("PUT", `${M}/${id}`, { token: admin.token, corpo: { texto: "x" } })).status, 403);
    const r = await chamar("PUT", `${M}/${id}`, { token: maria.token, corpo: { texto: "  depois  " } });
    assert.equal(r.status, 204);
    const m = (await ver(t)).mensagens[0];
    assert.equal(m.texto, "depois");
    assert.equal(m.editada, true);
    assert.ok((await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: id } })).dtaEdicao);
  });

  it("texto invalido: 400; mensagem inexistente: 404; oculta/removida: 409", async () => {
    const t = await novoTopico(maria.token);
    const id = await inicialDe(t);
    assert.equal((await chamar("PUT", `${M}/${id}`, { token: maria.token, corpo: { texto: "   " } })).status, 400);
    assert.equal((await chamar("PUT", `${M}/${id}`, { token: maria.token, corpo: { texto: "a\u0000b" } })).status, 400);
    assert.equal((await chamar("PUT", `${M}/inexistente`, { token: maria.token, corpo: { texto: "x" } })).status, 404);
    await prisma.forumMensagem.update({ where: { uuid: id }, data: { estado: "OCULTA" } });
    assert.equal((await chamar("PUT", `${M}/${id}`, { token: maria.token, corpo: { texto: "x" } })).status, 409);
    await prisma.forumMensagem.update({ where: { uuid: id }, data: { estado: "REMOVIDA" } });
    assert.equal((await chamar("PUT", `${M}/${id}`, { token: maria.token, corpo: { texto: "x" } })).status, 409);
  });

  it("editar nao consome o limite de criacao", async () => {
    const t = await novoTopico(maria.token);
    const id = await inicialDe(t);
    for (let i = 0; i < 5; i++) await respostaDe(maria.token, t, `r${i}`); // 6 criacoes no total
    for (let i = 0; i < 10; i++) {
      assert.equal((await chamar("PUT", `${M}/${id}`, { token: maria.token, corpo: { texto: `e${i}` } })).status, 204);
    }
    assert.equal((await chamar("POST", `${T}/${t}/mensagens`, { token: maria.token, corpo: { texto: "x" } })).status, 429);
  });
});

describe("forum: apagar", () => {
  it("mensagem comum vira REMOVIDA e o texto some (inclusive do banco e do admin)", async () => {
    const t = await novoTopico(maria.token);
    const r = await respostaDe(outro.token, t, "texto-secreto-apagado");
    assert.equal((await chamar("DELETE", `${M}/${r}`, { token: maria.token })).status, 403);
    assert.equal((await chamar("DELETE", `${M}/${r}`, { token: outro.token })).status, 204);
    for (const tk of [outro.token, maria.token, admin.token]) {
      const c = await ver(t, tk);
      assert.equal(JSON.stringify(c).includes("texto-secreto-apagado"), false);
      const m = c.mensagens.find((x: any) => x.uuid === r);
      assert.equal(m.estado, "REMOVIDA");
      assert.equal(m.texto, "Mensagem removida.");
      assert.equal(m.textoOriginal, undefined);
    }
    const linha = await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: r } });
    assert.equal(linha.texto, "");
  });

  it("inicial com respostas: vira REMOVIDA, respostas ficam, nome do autor segue na lista e no topico", async () => {
    const t = await novoTopico(maria.token, "Duvida", "pergunta-original");
    await respostaDe(outro.token, t, "resposta1");
    assert.equal((await chamar("DELETE", `${M}/${await inicialDe(t)}`, { token: maria.token })).status, 204);
    const c = await ver(t);
    assert.equal(c.mensagens.length, 2);
    assert.equal(c.mensagens[0].texto, "Mensagem removida.");
    assert.equal(c.mensagens[0].autor.nome, "Maria S.");
    assert.equal(c.mensagens[1].texto, "resposta1");
    assert.equal(JSON.stringify(c).includes("pergunta-original"), false);
    const item = (await chamar("GET", T, { token: outro.token })).corpo.itens.find((i: any) => i.uuid === t);
    assert.equal(item.autor.nome, "Maria S.");
    assert.equal(item.respostas, 1);
  });

  it("inicial sem respostas: exclui o topico inteiro", async () => {
    const t = await novoTopico(maria.token);
    const id = await inicialDe(t);
    assert.equal((await chamar("DELETE", `${M}/${id}`, { token: maria.token })).status, 204);
    assert.equal((await chamar("GET", `${T}/${t}`, { token: outro.token })).status, 404);
    assert.equal((await chamar("GET", T, { token: outro.token })).corpo.itens.some((i: any) => i.uuid === t), false);
    assert.equal(await prisma.forumMensagem.count({ where: { topicoUuid: t } }), 0);
  });

  it("apagar duas vezes e editar depois de apagar: 409 ou 404, nunca 500", async () => {
    const t = await novoTopico(maria.token);
    const r = await respostaDe(maria.token, t);
    assert.equal((await chamar("DELETE", `${M}/${r}`, { token: maria.token })).status, 204);
    assert.equal((await chamar("DELETE", `${M}/${r}`, { token: maria.token })).status, 409);
    assert.equal((await chamar("PUT", `${M}/${r}`, { token: maria.token, corpo: { texto: "x" } })).status, 409);
    // a resposta REMOVIDA ainda conta como resposta: a inicial vira REMOVIDA e o topico fica
    const id = await inicialDe(t);
    assert.equal((await chamar("DELETE", `${M}/${id}`, { token: maria.token })).status, 204);
    assert.equal((await chamar("DELETE", `${M}/${id}`, { token: maria.token })).status, 409);
    const sozinho = await novoTopico(maria.token);
    const sid = await inicialDe(sozinho);
    assert.equal((await chamar("DELETE", `${M}/${sid}`, { token: maria.token })).status, 204);
    assert.equal((await chamar("DELETE", `${M}/${sid}`, { token: maria.token })).status, 404);
    assert.equal((await chamar("PUT", `${M}/${sid}`, { token: maria.token, corpo: { texto: "x" } })).status, 404);
  });

  it("apagar nao consome o limite de criacao", async () => {
    const t = await novoTopico(maria.token);
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push(await respostaDe(maria.token, t, `r${i}`));
    for (const id of ids) assert.equal((await chamar("DELETE", `${M}/${id}`, { token: maria.token })).status, 204);
    assert.equal((await chamar("POST", `${T}/${t}/mensagens`, { token: maria.token, corpo: { texto: "x" } })).status, 429);
  });

  it("corrida: responder enquanto o autor apaga a inicial sem respostas nao deixa orfa", async () => {
    for (let i = 0; i < 8; i++) {
      reiniciarLimitadorForum();
      const t = await novoTopico(maria.token);
      const id = await inicialDe(t);
      const [d, r] = await Promise.all([
        chamar("DELETE", `${M}/${id}`, { token: maria.token }),
        chamar("POST", `${T}/${t}/mensagens`, { token: outro.token, corpo: { texto: "corrida" } }),
      ]);
      assert.equal(d.status, 204);
      assert.ok([201, 404].includes(r.status), `resposta ${r.status}`);
      const topico = await prisma.forumTopico.findUnique({ where: { uuid: t } });
      const n = await prisma.forumMensagem.count({ where: { topicoUuid: t } });
      if (r.status === 201) {
        // a resposta entrou antes: o topico fica, com a inicial removida e a resposta
        assert.ok(topico);
        assert.equal(n, 2);
      } else {
        assert.equal(topico, null);
        assert.equal(n, 0);
      }
    }
    const orfas = await prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT count(*) AS n FROM forum_mensagem m LEFT JOIN forum_topico t ON t.uuid = m.topico_uuid WHERE t.uuid IS NULL`;
    assert.equal(Number(orfas[0].n), 0);
  });
});

describe("forum: denunciar", () => {
  it("cria uma denuncia por pessoa; repetir da 204 e mantem uma so", async () => {
    const t = await novoTopico(maria.token);
    const id = await inicialDe(t);
    assert.equal((await chamar("POST", `${M}/${id}/denunciar`)).status, 401);
    for (let i = 0; i < 3; i++) assert.equal((await chamar("POST", `${M}/${id}/denunciar`, { token: outro.token })).status, 204);
    assert.equal(await prisma.forumDenuncia.count({ where: { mensagemUuid: id } }), 1);
    assert.equal((await chamar("POST", `${M}/${id}/denunciar`, { token: admin.token })).status, 204);
    assert.equal(await prisma.forumDenuncia.count({ where: { mensagemUuid: id } }), 2);
  });

  it("denunciar em paralelo (mesma pessoa) nao da 500", async () => {
    const t = await novoTopico(maria.token);
    const id = await inicialDe(t);
    const rs = await Promise.all([1, 2, 3, 4].map(() => chamar("POST", `${M}/${id}/denunciar`, { token: outro.token })));
    assert.deepEqual(rs.map((r) => r.status), [204, 204, 204, 204]);
    assert.equal(await prisma.forumDenuncia.count({ where: { mensagemUuid: id } }), 1);
  });

  it("a propria mensagem: 400; inexistente: 404", async () => {
    const t = await novoTopico(maria.token);
    const id = await inicialDe(t);
    const r = await chamar("POST", `${M}/${id}/denunciar`, { token: maria.token });
    assert.equal(r.status, 400);
    assert.equal(r.corpo.erro, "Voce nao pode denunciar a propria mensagem.");
    assert.equal((await chamar("POST", `${M}/nao-existe/denunciar`, { token: maria.token })).status, 404);
    assert.equal(await prisma.forumDenuncia.count({ where: { mensagemUuid: id } }), 0);
  });

  it("denunciar nao consome o limite de criacao", async () => {
    const t = await novoTopico(maria.token);
    const id = await inicialDe(t);
    for (let i = 0; i < 5; i++) await respostaDe(outro.token, t, `o${i}`);
    for (let i = 0; i < 3; i++) await chamar("POST", `${M}/${id}/denunciar`, { token: outro.token });
    assert.equal((await chamar("POST", `${T}/${t}/mensagens`, { token: outro.token, corpo: { texto: "x" } })).status, 201);
  });
});

describe("forum: conta arquivada ou bloqueada nao edita, apaga nem denuncia", () => {
  for (const motivo of ["arquivada", "bloqueada"]) {
    it(motivo, async () => {
      const conta = await criarConta({ nome: "Lia Prado" });
      const t = await novoTopico(conta.token);
      const meu = await inicialDe(t);
      const alheio = await respostaDe(maria.token, t);
      if (motivo === "arquivada") await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: { arquivado: true } });
      else await prisma.forumBloqueio.create({ data: { rgm: conta.rgm, bloqueadoPor: admin.usuario.uuid } });
      assert.equal((await chamar("PUT", `${M}/${meu}`, { token: conta.token, corpo: { texto: "x" } })).status, 403);
      assert.equal((await chamar("DELETE", `${M}/${meu}`, { token: conta.token })).status, 403);
      assert.equal((await chamar("POST", `${M}/${alheio}/denunciar`, { token: conta.token })).status, 403);
      assert.equal(await prisma.forumDenuncia.count({ where: { mensagemUuid: alheio } }), 0);
      assert.equal((await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: meu } })).estado, "VISIVEL");
    });
  }
});

describe("forum: foto do autor", () => {
  const jpg = () => sharp({ create: { width: 200, height: 200, channels: 3, background: { r: 10, g: 120, b: 30 } } }).jpeg().toBuffer();
  const F = (u: string, q = "?tamanho=mini") => `/forum/autores/${u}/foto${q}`;

  it("sem sessao: 401", async () => {
    assert.equal((await chamarBruto("GET", F(maria.usuario.uuid))).status, 401);
  });

  it("com foto: WebP mini/perfil com cabecalhos; qualquer logado le", async () => {
    const conta = await criarConta({ nome: "Foto Dona" });
    assert.equal((await chamarBruto("PUT", "/usuarios/me/foto", { token: conta.token, corpo: await jpg() })).status, 200);
    const r = await chamarBruto("GET", F(conta.usuario.uuid), { token: outro.token });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "image/webp");
    assert.equal(r.headers.get("cache-control"), "private, max-age=300");
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.match(r.headers.get("vary") ?? "", /(^|,\s*)Authorization(,|$)/);
    const meta = await sharp(r.bytes).metadata();
    assert.deepEqual([meta.format, meta.width], ["webp", 96]);
    const p = await chamarBruto("GET", F(conta.usuario.uuid, ""), { token: outro.token });
    assert.equal((await sharp(p.bytes).metadata()).width, 512);
  });

  it("sem foto, arquivada, excluida e uuid inexistente: 404 identico", async () => {
    const semFoto = await criarConta({ nome: "Sem Foto" });
    const arq = await criarConta({ nome: "Arq Uivada" });
    await chamarBruto("PUT", "/usuarios/me/foto", { token: arq.token, corpo: await jpg() });
    await prisma.usuario.update({ where: { uuid: arq.usuario.uuid }, data: { arquivado: true } });
    const exc = await criarConta({ nome: "Exc Luida" });
    await chamarBruto("PUT", "/usuarios/me/foto", { token: exc.token, corpo: await jpg() });
    await prisma.usuario.delete({ where: { uuid: exc.usuario.uuid } });
    const ids = [semFoto.usuario.uuid, arq.usuario.uuid, exc.usuario.uuid, "00000000-0000-0000-0000-000000000000", "x".repeat(100)];
    const corpos = new Set<string>();
    for (const id of ids) {
      const r = await chamarBruto("GET", F(id), { token: outro.token });
      assert.equal(r.status, 404, id);
      corpos.add(JSON.stringify(r.corpo));
    }
    assert.equal(corpos.size, 1);
  });
});
