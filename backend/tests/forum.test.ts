import { describe, it, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { chamar, chamarBruto, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { assinarToken } from "../src/lib/jwt";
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
  it("sem sessao: 401 em todas as rotas de escrita (a leitura e publica)", async () => {
    const uuid = await novoTopico(maria.token);
    const rotas: Array<[string, string, unknown]> = [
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
    assert.deepEqual(item.autor, { nome: "Maria S.", admin: false, tipo: "ALUNO" });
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
    assert.deepEqual(lista.corpo.itens.find((i: any) => i.uuid === a).autor, { nome: "Carlos P.", admin: true, tipo: "ADMIN" });
    assert.deepEqual(lista.corpo.itens.find((i: any) => i.uuid === o).autor, { nome: "Joao", admin: false, tipo: "ALUNO" });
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
    assert.deepEqual(Object.keys(dele.corpo.topico).sort(), ["categoria", "dtaCriacao", "fixado", "status", "titulo", "uuid"]);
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
    assert.equal((await ver()).autorUuid, null); // foto nao publica: outro aluno nao recebe o id
    await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: { fotoPublica: true } });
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

describe("forum: conta arquivada ou bloqueada nao edita nem denuncia, mas apaga o que e seu", () => {
  for (const motivo of ["arquivada", "bloqueada"]) {
    it(motivo, async () => {
      const conta = await criarConta({ nome: "Lia Prado" });
      const t = await novoTopico(conta.token);
      const meu = await inicialDe(t);
      const alheio = await respostaDe(maria.token, t);
      if (motivo === "arquivada") await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: { arquivado: true } });
      else await prisma.forumBloqueio.create({ data: { rgm: conta.rgm, bloqueadoPor: admin.usuario.uuid } });
      assert.equal((await chamar("PUT", `${M}/${meu}`, { token: conta.token, corpo: { texto: "x" } })).status, 403);
      assert.equal((await chamar("POST", `${M}/${alheio}/denunciar`, { token: conta.token })).status, 403);
      assert.equal(await prisma.forumDenuncia.count({ where: { mensagemUuid: alheio } }), 0);
      assert.equal((await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: meu } })).estado, "VISIVEL");
      // apagar a propria mensagem (direito de apagar o que escreveu) continua valendo
      assert.equal((await chamar("DELETE", `${M}/${meu}`, { token: conta.token })).status, 204);
      const apagada = await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: meu } });
      assert.equal(apagada.estado, "REMOVIDA");
      assert.equal(apagada.texto, "");
      // de outra pessoa continua 403
      assert.equal((await chamar("DELETE", `${M}/${alheio}`, { token: conta.token })).status, 403);
    });
  }
});

describe("forum: foto do autor", () => {
  const jpg = () => sharp({ create: { width: 200, height: 200, channels: 3, background: { r: 10, g: 120, b: 30 } } }).jpeg().toBuffer();
  const F = (u: string, q = "?tamanho=mini") => `/forum/autores/${u}/foto${q}`;

  it("sem sessao e sem foto publica: 404 (a rota nao exige login)", async () => {
    assert.equal((await chamarBruto("GET", F(maria.usuario.uuid))).status, 404);
  });

  it("com foto: so a miniatura WebP, com cabecalhos; foto publica: qualquer logado le", async () => {
    const conta = await criarConta({ nome: "Foto Dona" });
    assert.equal((await chamarBruto("PUT", "/usuarios/me/foto", { token: conta.token, corpo: await jpg() })).status, 200);
    await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: { fotoPublica: true } });
    const r = await chamarBruto("GET", F(conta.usuario.uuid), { token: outro.token });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "image/webp");
    assert.equal(r.headers.get("cache-control"), "private, max-age=300");
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.match(r.headers.get("vary") ?? "", /(^|,\s*)Authorization(,|$)/);
    const meta = await sharp(r.bytes).metadata();
    assert.deepEqual([meta.format, meta.width], ["webp", 96]);
    // so a miniatura: sem `tamanho` ou com tamanho=perfil, ainda e a mini (96 px)
    for (const q of ["", "?tamanho=perfil", "?tamanho=qualquer"]) {
      const p = await chamarBruto("GET", F(conta.usuario.uuid, q), { token: outro.token });
      assert.equal(p.status, 200, q);
      assert.equal((await sharp(p.bytes).metadata()).width, 96, q);
      assert.deepEqual(p.bytes, r.bytes, q);
    }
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

// ---------------------------------------------------------------------------
// Task 3: moderacao do admin, bloqueios por RGM e lacunas da Task 2
// Politica de transicoes (documentada pelos testes): repetir uma transicao que
// ja vale (ocultar a OCULTA, restaurar a VISIVEL, fechar o FECHADO...) e no-op
// com 204; mexer numa mensagem REMOVIDA e 409 e nada muda; inexistente e 404.
// ---------------------------------------------------------------------------
const A = "/forum/admin";
const OCULTA = "Mensagem ocultada pela moderacao.";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function denunciar(uuid: string, token: string) {
  assert.equal((await chamar("POST", `${M}/${uuid}/denunciar`, { token })).status, 204);
}

describe("forum admin: acesso", () => {
  it("sem sessao 401 e aluno 403 em todas as rotas de admin; nada muda", async () => {
    const t = await novoTopico(maria.token);
    const id = await inicialDe(t);
    const rotas: Array<[string, string, unknown]> = [
      ["GET", `${A}/denuncias`, undefined],
      ["POST", `${A}/mensagens/${id}/ocultar`, undefined],
      ["POST", `${A}/mensagens/${id}/restaurar`, undefined],
      ["POST", `${A}/mensagens/${id}/remover`, undefined],
      ["POST", `${A}/mensagens/${id}/bloquear-autor`, undefined],
      ["POST", `${A}/topicos/${t}/fechar`, undefined],
      ["POST", `${A}/topicos/${t}/abrir`, undefined],
      ["DELETE", `${A}/topicos/${t}`, undefined],
      ["GET", `${A}/bloqueios`, undefined],
      ["POST", `${A}/bloqueios`, { rgm: outro.rgm }],
      ["DELETE", `${A}/bloqueios/${outro.rgm}`, undefined],
    ];
    for (const [m, c, corpo] of rotas) {
      assert.equal((await chamar(m, c, { corpo })).status, 401, `${m} ${c}`);
      assert.equal((await chamar(m, c, { token: maria.token, corpo })).status, 403, `${m} ${c}`);
    }
    const topico = await prisma.forumTopico.findUniqueOrThrow({ where: { uuid: t } });
    assert.equal(topico.status, "ABERTO");
    assert.equal((await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: id } })).estado, "VISIVEL");
    assert.equal(await prisma.forumBloqueio.count({ where: { rgm: maria.rgm } }), 0);
    assert.equal(await prisma.forumBloqueio.count({ where: { rgm: outro.rgm } }), 0);
    assert.equal((await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: id } })).texto, "Texto");
  });
});

describe("forum admin: denuncias", () => {
  // a fila e global: parte sempre de uma tabela de denuncias vazia
  beforeEach(async () => {
    await prisma.forumDenuncia.deleteMany();
  });

  it("agrupa por mensagem, mais denunciada primeiro, so com os campos do desenho", async () => {
    const contas = await Promise.all([1, 2, 3, 4].map((i) => criarConta({ nome: `Denunciante ${i}` })));
    const t = await novoTopico(maria.token, "Titulo da denuncia", "inicial");
    const a = await respostaDe(maria.token, t, "alvo-a");
    const b = await respostaDe(maria.token, t, "alvo-b");
    const c = await respostaDe(maria.token, t, "alvo-c");
    await denunciar(a, contas[0].token); // a: 1
    for (const k of [0, 1, 2]) await denunciar(b, contas[k].token); // b: 3
    await denunciar(c, contas[0].token);
    await denunciar(c, contas[1].token); // c: 2
    const r = await chamar("GET", `${A}/denuncias`, { token: admin.token });
    assert.equal(r.status, 200);
    const itens = r.corpo as any[];
    assert.deepEqual(itens.map((i) => i.mensagemUuid), [b, c, a]);
    assert.deepEqual(itens.map((i) => i.denuncias), [3, 2, 1]);
    for (const item of itens) {
      assert.deepEqual(Object.keys(item).sort(), [
        "autor", "denuncias", "estado", "mensagemUuid", "primeiraEm", "texto", "topicoTitulo", "topicoUuid",
      ]);
      assert.deepEqual(item.autor, { nome: "Maria S.", admin: false, tipo: "ALUNO" });
      assert.equal(item.topicoUuid, t);
      assert.equal(item.topicoTitulo, "Titulo da denuncia");
      assert.equal(item.estado, "VISIVEL");
      assert.equal(typeof item.primeiraEm, "string");
      assert.ok(!Number.isNaN(Date.parse(item.primeiraEm)));
    }
    assert.equal(itens.find((i) => i.mensagemUuid === a).texto, "alvo-a");
    const json = JSON.stringify(r.corpo);
    for (const proibido of [maria.rgm, outro.rgm, admin.rgm, "telefone", "email", "curso", "periodo"]) {
      assert.equal(json.includes(proibido), false, proibido);
    }
  });

  it("lista vazia; resolvidas e REMOVIDAS ficam fora; OCULTA com denuncia aberta mostra o original", async () => {
    const t = await novoTopico(maria.token);
    const rem = await respostaDe(maria.token, t, "vai-sumir");
    const res = await respostaDe(maria.token, t, "resolvida");
    const oc = await respostaDe(maria.token, t, "original-oculto");
    await denunciar(rem, outro.token);
    await denunciar(res, outro.token);
    await denunciar(oc, outro.token);
    await prisma.forumDenuncia.updateMany({ where: { mensagemUuid: res }, data: { resolvida: true } });
    await prisma.forumMensagem.update({ where: { uuid: oc }, data: { estado: "OCULTA" } });
    // REMOVIDA com denuncia ainda aberta (estado forcado de proposito): a fila nao lista
    await prisma.forumMensagem.update({ where: { uuid: rem }, data: { estado: "REMOVIDA", texto: "" } });
    const itens = ((await chamar("GET", `${A}/denuncias`, { token: admin.token })).corpo as any[]).filter((i) => i.topicoUuid === t);
    assert.deepEqual(itens.map((i) => i.mensagemUuid), [oc]);
    assert.equal(itens[0].estado, "OCULTA");
    assert.equal(itens[0].texto, "original-oculto");
  });

  it("o autor apagar resolve as denuncias na mesma transacao e some da fila; o texto some de verdade", async () => {
    const t = await novoTopico(maria.token);
    const r = await respostaDe(outro.token, t, "texto-que-sera-apagado");
    await denunciar(r, maria.token);
    await denunciar(r, admin.token);
    const daFila = async () =>
      ((await chamar("GET", `${A}/denuncias`, { token: admin.token })).corpo as any[]).filter((i) => i.mensagemUuid === r);
    assert.equal((await daFila()).length, 1);
    assert.equal((await chamar("DELETE", `${M}/${r}`, { token: outro.token })).status, 204);
    assert.deepEqual(await daFila(), []);
    const ds = await prisma.forumDenuncia.findMany({ where: { mensagemUuid: r } });
    assert.equal(ds.length, 2);
    assert.ok(ds.every((d) => d.resolvida));
    const linha = await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: r } });
    assert.equal(linha.texto, "");
    assert.equal(linha.estado, "REMOVIDA");
  });
});

describe("forum admin: ocultar e restaurar", () => {
  beforeEach(async () => {
    await prisma.forumDenuncia.deleteMany();
  });

  it("ocultar: todos veem o aviso, so o admin recebe textoOriginal; resolve denuncias; restaurar volta ao normal", async () => {
    const t = await novoTopico(maria.token);
    const r = await respostaDe(outro.token, t, "conteudo-ofensivo");
    await denunciar(r, maria.token);
    await denunciar(r, admin.token);
    assert.equal((await chamar("POST", `${A}/mensagens/${r}/ocultar`, { token: admin.token })).status, 204);
    assert.equal((await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: r } })).estado, "OCULTA");
    assert.ok((await prisma.forumDenuncia.findMany({ where: { mensagemUuid: r } })).every((d) => d.resolvida));
    const fila = ((await chamar("GET", `${A}/denuncias`, { token: admin.token })).corpo as any[]).filter((i) => i.mensagemUuid === r);
    assert.deepEqual(fila, []);
    for (const tk of [maria.token, outro.token]) {
      const c = await ver(t, tk);
      const m = c.mensagens.find((x: any) => x.uuid === r);
      assert.equal(m.texto, OCULTA);
      assert.equal(m.estado, "OCULTA");
      assert.equal(m.textoOriginal, undefined);
      assert.equal(JSON.stringify(c).includes("conteudo-ofensivo"), false);
    }
    const adm = (await ver(t, admin.token)).mensagens.find((x: any) => x.uuid === r);
    assert.equal(adm.texto, OCULTA);
    assert.equal(adm.textoOriginal, "conteudo-ofensivo");
    assert.equal((await chamar("POST", `${A}/mensagens/${r}/restaurar`, { token: admin.token })).status, 204);
    const volta = (await ver(t, outro.token)).mensagens.find((x: any) => x.uuid === r);
    assert.equal(volta.texto, "conteudo-ofensivo");
    assert.equal(volta.estado, "VISIVEL");
    assert.equal(volta.textoOriginal, undefined);
  });

  it("transicoes: repetir e no-op (204); REMOVIDA nunca muda (409); inexistente 404", async () => {
    const t = await novoTopico(maria.token);
    const r = await respostaDe(outro.token, t, "x1");
    assert.equal((await chamar("POST", `${A}/mensagens/${r}/restaurar`, { token: admin.token })).status, 204);
    assert.equal((await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: r } })).estado, "VISIVEL");
    for (let i = 0; i < 2; i++) assert.equal((await chamar("POST", `${A}/mensagens/${r}/ocultar`, { token: admin.token })).status, 204);
    const oc = await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: r } });
    assert.equal(oc.estado, "OCULTA");
    assert.equal(oc.texto, "x1");
    const rem = await respostaDe(outro.token, t, "x2");
    assert.equal((await chamar("DELETE", `${M}/${rem}`, { token: outro.token })).status, 204);
    for (const acao of ["ocultar", "restaurar"]) {
      assert.equal((await chamar("POST", `${A}/mensagens/${rem}/${acao}`, { token: admin.token })).status, 409, acao);
    }
    const linha = await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: rem } });
    assert.equal(linha.estado, "REMOVIDA");
    assert.equal(linha.texto, "");
    for (const acao of ["ocultar", "restaurar"]) {
      assert.equal((await chamar("POST", `${A}/mensagens/nao-existe/${acao}`, { token: admin.token })).status, 404);
      assert.equal((await chamar("POST", `${A}/mensagens/${"x".repeat(100)}/${acao}`, { token: admin.token })).status, 404);
    }
  });

  it("restaurar numa VISIVEL descarta as denuncias (continua VISIVEL); ocultar numa OCULTA limpa denuncia antiga", async () => {
    const t = await novoTopico(maria.token);
    const falsa = await respostaDe(outro.token, t, "mensagem-normal");
    await denunciar(falsa, maria.token);
    const daFila = async (id: string) =>
      ((await chamar("GET", `${A}/denuncias`, { token: admin.token })).corpo as any[]).filter((i) => i.mensagemUuid === id);
    assert.equal((await daFila(falsa)).length, 1);
    assert.equal((await chamar("POST", `${A}/mensagens/${falsa}/restaurar`, { token: admin.token })).status, 204);
    assert.deepEqual(await daFila(falsa), []);
    const linha = await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: falsa } });
    assert.equal(linha.estado, "VISIVEL");
    assert.equal(linha.texto, "mensagem-normal");
    assert.ok((await prisma.forumDenuncia.findMany({ where: { mensagemUuid: falsa } })).every((d) => d.resolvida));
    // OCULTA com denuncia antiga aberta (estado forcado)
    const velha = await respostaDe(outro.token, t, "ja-oculta");
    await denunciar(velha, maria.token);
    await prisma.forumMensagem.update({ where: { uuid: velha }, data: { estado: "OCULTA" } });
    assert.equal((await daFila(velha)).length, 1);
    assert.equal((await chamar("POST", `${A}/mensagens/${velha}/ocultar`, { token: admin.token })).status, 204);
    assert.deepEqual(await daFila(velha), []);
    assert.equal((await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: velha } })).estado, "OCULTA");
    // REMOVIDA continua 409 e nao toca nas denuncias
    const rem = await respostaDe(outro.token, t, "removida");
    await denunciar(rem, maria.token);
    await prisma.forumMensagem.update({ where: { uuid: rem }, data: { estado: "REMOVIDA", texto: "" } });
    for (const acao of ["ocultar", "restaurar"]) {
      assert.equal((await chamar("POST", `${A}/mensagens/${rem}/${acao}`, { token: admin.token })).status, 409);
    }
    assert.ok((await prisma.forumDenuncia.findMany({ where: { mensagemUuid: rem } })).every((d) => !d.resolvida));
  });

  it("ocultar enquanto o autor apaga: nunca 500 e o estado final e coerente", async () => {
    for (let i = 0; i < 8; i++) {
      reiniciarLimitadorForum();
      const t = await novoTopico(maria.token);
      const r = await respostaDe(outro.token, t, "corrida-moderacao");
      await denunciar(r, maria.token);
      const [o, d] = await Promise.all([
        chamar("POST", `${A}/mensagens/${r}/ocultar`, { token: admin.token }),
        chamar("DELETE", `${M}/${r}`, { token: outro.token }),
      ]);
      assert.ok([204, 409].includes(o.status), `ocultar ${o.status}`);
      assert.ok([204, 409].includes(d.status), `apagar ${d.status}`);
      const linha = await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: r } });
      if (d.status === 204) {
        assert.equal(linha.estado, "REMOVIDA");
        assert.equal(linha.texto, "");
      } else {
        assert.equal(o.status, 204);
        assert.equal(linha.estado, "OCULTA");
      }
      const fila = (await chamar("GET", `${A}/denuncias`, { token: admin.token })).corpo as any[];
      assert.equal(fila.some((x) => x.mensagemUuid === r), false);
    }
  });
});

describe("forum admin: ocultas nunca expoem o original a nao-admin", () => {
  it("autor da oculta, edicao, denuncia e paginacao", async () => {
    const t = await novoTopico(maria.token, "T", "inicial");
    const alvo = await respostaDe(outro.token, t, "original-secreto");
    await chamar("POST", `${A}/mensagens/${alvo}/ocultar`, { token: admin.token });
    const doAutor = await ver(t, outro.token);
    assert.equal(JSON.stringify(doAutor).includes("original-secreto"), false);
    assert.equal(doAutor.mensagens.find((x: any) => x.uuid === alvo).minha, true);
    const e = await chamar("PUT", `${M}/${alvo}`, { token: outro.token, corpo: { texto: "novo" } });
    assert.equal(e.status, 409);
    assert.equal(JSON.stringify(e.corpo).includes("original-secreto"), false);
    assert.equal((await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: alvo } })).texto, "original-secreto");
    const d = await chamar("POST", `${M}/${alvo}/denunciar`, { token: maria.token });
    assert.equal(d.status, 204);
    assert.equal(await prisma.forumDenuncia.count({ where: { mensagemUuid: alvo } }), 0);
    // paginacao: uma oculta na pagina 2 (50 por pagina)
    await prisma.forumMensagem.createMany({
      data: Array.from({ length: 55 }, (_, i) => ({
        topicoUuid: t, autorRgm: "x", autorNome: "X", texto: `preenchimento-${i}`, dtaCriacao: new Date(Date.now() - 100000 + i),
      })),
    });
    const outroAlvo = await prisma.forumMensagem.create({
      data: { topicoUuid: t, autorRgm: "x", autorNome: "X", texto: "original-pag2", estado: "OCULTA", dtaCriacao: new Date(Date.now() + 5000) },
    });
    for (const tk of [maria.token, outro.token]) {
      const p2 = (await chamar("GET", `${T}/${t}?pagina=2`, { token: tk })).corpo;
      assert.equal(p2.mensagens.find((x: any) => x.uuid === outroAlvo.uuid).texto, OCULTA);
      assert.equal(JSON.stringify(p2).includes("original-pag2"), false);
      assert.equal(JSON.stringify(p2).includes("original-secreto"), false);
    }
    const p2adm = (await chamar("GET", `${T}/${t}?pagina=2`, { token: admin.token })).corpo;
    assert.equal(p2adm.mensagens.find((x: any) => x.uuid === outroAlvo.uuid).textoOriginal, "original-pag2");
  });

  it("denunciar OCULTA ou REMOVIDA: 204 e nenhuma linha", async () => {
    const t = await novoTopico(maria.token);
    const oc = await respostaDe(maria.token, t, "o");
    const rem = await respostaDe(maria.token, t, "r");
    await chamar("POST", `${A}/mensagens/${oc}/ocultar`, { token: admin.token });
    await chamar("DELETE", `${M}/${rem}`, { token: maria.token });
    for (const id of [oc, rem]) {
      assert.equal((await chamar("POST", `${M}/${id}/denunciar`, { token: outro.token })).status, 204);
      assert.equal(await prisma.forumDenuncia.count({ where: { mensagemUuid: id } }), 0);
    }
  });

  it("autor apagando a inicial OCULTA: 409 e o topico fica", async () => {
    const t = await novoTopico(maria.token, "T", "inicial-oculta");
    const id = await inicialDe(t);
    await chamar("POST", `${A}/mensagens/${id}/ocultar`, { token: admin.token });
    assert.equal((await chamar("DELETE", `${M}/${id}`, { token: maria.token })).status, 409);
    assert.ok(await prisma.forumTopico.findUnique({ where: { uuid: t } }));
    const linha = await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: id } });
    assert.equal(linha.estado, "OCULTA");
    assert.equal(linha.texto, "inicial-oculta");
  });

  it("P2003 (mensagem apagada no meio da denuncia): 404, nao 500", async () => {
    const t = await novoTopico(maria.token);
    const r = await respostaDe(maria.token, t, "some-no-meio");
    let soltar!: () => void;
    const liberar = new Promise<void>((res) => (soltar = res));
    let seguro!: () => void;
    const segurando = new Promise<void>((res) => (seguro = res));
    // Exclusao ainda nao confirmada: a leitura da denuncia ainda ve a mensagem, mas o INSERT da
    // denuncia espera a linha e, quando a exclusao confirma, falha na FK (P2003).
    const tx = prisma.$transaction(async (db) => {
      await db.forumMensagem.delete({ where: { uuid: r } });
      seguro();
      await liberar;
    });
    await segurando;
    let terminou = false;
    const req = chamar("POST", `${M}/${r}/denunciar`, { token: outro.token }).then((x) => {
      terminou = true;
      return x;
    });
    try {
      await sleep(250);
      assert.equal(terminou, false, "a denuncia devia estar esperando a exclusao");
    } finally {
      soltar();
      await tx;
    }
    assert.equal((await req).status, 404);
    assert.equal(await prisma.forumDenuncia.count({ where: { mensagemUuid: r } }), 0);
  });
});

describe("forum admin: topicos", () => {
  it("fechar bloqueia respostas (409), abrir libera; repetir e no-op; inexistente 404", async () => {
    const t = await novoTopico(maria.token);
    assert.equal((await chamar("POST", `${A}/topicos/${t}/fechar`, { token: admin.token })).status, 204);
    assert.equal((await chamar("POST", `${A}/topicos/${t}/fechar`, { token: admin.token })).status, 204);
    const r = await chamar("POST", `${T}/${t}/mensagens`, { token: outro.token, corpo: { texto: "x" } });
    assert.equal(r.status, 409);
    assert.equal(r.corpo.erro, "Topico fechado.");
    assert.equal((await ver(t)).topico.status, "FECHADO");
    assert.equal((await chamar("POST", `${A}/topicos/${t}/abrir`, { token: admin.token })).status, 204);
    assert.equal((await chamar("POST", `${A}/topicos/${t}/abrir`, { token: admin.token })).status, 204);
    assert.equal((await chamar("POST", `${T}/${t}/mensagens`, { token: outro.token, corpo: { texto: "x" } })).status, 201);
    for (const acao of ["fechar", "abrir"]) {
      assert.equal((await chamar("POST", `${A}/topicos/nao-existe/${acao}`, { token: admin.token })).status, 404);
      assert.equal((await chamar("POST", `${A}/topicos/${"x".repeat(100)}/${acao}`, { token: admin.token })).status, 404);
    }
  });

  it("excluir apaga mensagens e denuncias (204); repetir 404", async () => {
    const t = await novoTopico(maria.token);
    const r = await respostaDe(outro.token, t);
    await denunciar(r, maria.token);
    const preservado = await novoTopico(maria.token);
    assert.equal((await chamar("DELETE", `${A}/topicos/${t}`, { token: admin.token })).status, 204);
    assert.equal(await prisma.forumTopico.count({ where: { uuid: t } }), 0);
    assert.equal(await prisma.forumMensagem.count({ where: { topicoUuid: t } }), 0);
    assert.equal(await prisma.forumDenuncia.count({ where: { mensagemUuid: r } }), 0);
    assert.equal((await chamar("GET", `${T}/${t}`, { token: outro.token })).status, 404);
    assert.equal((await chamar("DELETE", `${A}/topicos/${t}`, { token: admin.token })).status, 404);
    assert.ok(await prisma.forumTopico.findUnique({ where: { uuid: preservado } }));
  });
});

describe("forum admin: bloqueios por RGM", () => {
  it("bloquear: o aluno le e leva 403 ao escrever; desbloquear libera", async () => {
    const conta = await criarConta({ nome: "Caio Bloqueado" });
    const t = await novoTopico(maria.token);
    const bl = await chamar("POST", `${A}/bloqueios`, { token: admin.token, corpo: { rgm: conta.rgm } });
    assert.equal(bl.status, 200);
    assert.deepEqual(bl.corpo, { contaExiste: true });
    const linha = await prisma.forumBloqueio.findUniqueOrThrow({ where: { rgm: conta.rgm } });
    assert.equal(linha.bloqueadoPor, admin.usuario.uuid);
    assert.equal((await chamar("GET", `${T}/${t}`, { token: conta.token })).status, 200);
    const w = await chamar("POST", T, { token: conta.token, corpo: { titulo: "a", texto: "b" } });
    assert.equal(w.status, 403);
    assert.equal(w.corpo.erro, "Voce nao pode escrever no forum.");
    assert.equal((await chamar("POST", `${T}/${t}/mensagens`, { token: conta.token, corpo: { texto: "b" } })).status, 403);
    const lista = await chamar("GET", `${A}/bloqueios`, { token: admin.token });
    assert.equal(lista.status, 200);
    const item = (lista.corpo as any[]).find((i) => i.rgm === conta.rgm);
    assert.deepEqual(Object.keys(item).sort(), ["dtaCriacao", "rgm"]);
    assert.equal((await chamar("DELETE", `${A}/bloqueios/${conta.rgm}`, { token: admin.token })).status, 204);
    assert.equal((await chamar("POST", T, { token: conta.token, corpo: { titulo: "a", texto: "b" } })).status, 201);
    const depois = (await chamar("GET", `${A}/bloqueios`, { token: admin.token })).corpo as any[];
    assert.equal(depois.some((i) => i.rgm === conta.rgm), false);
  });

  it("vale pelo RGM: excluir e recriar a conta mantem o bloqueio", async () => {
    const conta = await criarConta({ nome: "Dani Recriada" });
    assert.equal((await chamar("POST", `${A}/bloqueios`, { token: admin.token, corpo: { rgm: conta.rgm } })).status, 200);
    await prisma.usuario.delete({ where: { uuid: conta.usuario.uuid } });
    const nova = await prisma.usuario.create({ data: { nome: "Dani Recriada", rgm: conta.rgm, senha: "x", senhaAlterada: true } });
    const token = assinarToken({ sub: nova.uuid, eAdmin: false });
    const w = await chamar("POST", T, { token, corpo: { titulo: "a", texto: "b" } });
    assert.equal(w.status, 403);
    assert.equal(w.corpo.erro, "Voce nao pode escrever no forum.");
  });

  it("conta bloqueada e depois promovida a admin consegue escrever", async () => {
    const conta = await criarConta({ nome: "Heitor Promovido" });
    await prisma.forumBloqueio.create({ data: { rgm: conta.rgm, bloqueadoPor: admin.usuario.uuid } });
    assert.equal((await chamar("POST", T, { token: conta.token, corpo: { titulo: "a", texto: "b" } })).status, 403);
    await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: { eAdmin: true } });
    const token = assinarToken({ sub: conta.usuario.uuid, eAdmin: true });
    assert.equal((await chamar("POST", T, { token, corpo: { titulo: "a", texto: "b" } })).status, 201);
    // e continua sendo recusado bloquear um admin
    assert.equal((await chamar("POST", `${A}/bloqueios`, { token: admin.token, corpo: { rgm: conta.rgm } })).status, 400);
  });

  it("RGM aparado e validado; admin nao pode ser bloqueado (400); repetir e idempotente", async () => {
    const conta = await criarConta({ nome: "Eva Aparada" });
    assert.equal((await chamar("POST", `${A}/bloqueios`, { token: admin.token, corpo: { rgm: `  ${conta.rgm}  ` } })).status, 200);
    assert.equal((await chamar("POST", `${A}/bloqueios`, { token: admin.token, corpo: { rgm: conta.rgm } })).status, 200);
    assert.equal(await prisma.forumBloqueio.count({ where: { rgm: conta.rgm } }), 1);
    const antes = await prisma.forumBloqueio.count();
    for (const corpo of [{}, { rgm: "" }, { rgm: "   " }, { rgm: 123 }, { rgm: "x".repeat(41) }, { rgm: "a\u0000b" }, undefined]) {
      assert.equal((await chamar("POST", `${A}/bloqueios`, { token: admin.token, corpo })).status, 400, JSON.stringify(corpo));
    }
    assert.equal((await chamar("POST", `${A}/bloqueios`, { token: admin.token, corpo: { rgm: admin.rgm } })).status, 400);
    assert.equal((await chamar("POST", `${A}/bloqueios`, { token: admin.token, corpo: { rgm: ` ${admin.rgm} ` } })).status, 400);
    assert.equal(await prisma.forumBloqueio.count(), antes);
    // RGM ainda sem conta pode ser bloqueado de antemao
    const sem = await chamar("POST", `${A}/bloqueios`, { token: admin.token, corpo: { rgm: "ainda-sem-conta" } });
    assert.equal(sem.status, 200);
    assert.deepEqual(sem.corpo, { contaExiste: false });
    assert.equal(await prisma.forumBloqueio.count({ where: { rgm: "ainda-sem-conta" } }), 1);
    for (let i = 0; i < 2; i++) assert.equal((await chamar("DELETE", `${A}/bloqueios/${conta.rgm}`, { token: admin.token })).status, 204);
    assert.equal((await chamar("DELETE", `${A}/bloqueios/nunca-existiu`, { token: admin.token })).status, 204);
    assert.equal((await chamar("DELETE", `${A}/bloqueios/${"x".repeat(100)}`, { token: admin.token })).status, 204);
  });

  it("bloqueios em paralelo (mesmo RGM) nao dao 500", async () => {
    const conta = await criarConta({ nome: "Fabi Paralela" });
    const rs = await Promise.all([1, 2, 3, 4].map(() => chamar("POST", `${A}/bloqueios`, { token: admin.token, corpo: { rgm: conta.rgm } })));
    assert.deepEqual(rs.map((r) => r.status), [200, 200, 200, 200]);
    assert.equal(await prisma.forumBloqueio.count({ where: { rgm: conta.rgm } }), 1);
  });

  it("privacidade: nenhuma resposta de admin traz telefone, e-mail, curso ou periodo", async () => {
    const gil = await criarConta({ nome: "Gil Privado" });
    await prisma.usuario.update({
      where: { uuid: gil.usuario.uuid },
      data: { telefone: "11987654321", email: "gil.privado@exemplo.com", curso: "Curso-Secreto", periodo: "Periodo-Secreto" },
    });
    const t = await novoTopico(gil.token);
    const r = await respostaDe(gil.token, t);
    await denunciar(r, outro.token);
    await chamar("POST", `${A}/bloqueios`, { token: admin.token, corpo: { rgm: gil.rgm } });
    const respostas = [
      await chamar("GET", `${A}/denuncias`, { token: admin.token }),
      await chamar("GET", `${A}/bloqueios`, { token: admin.token }),
      await chamar("POST", `${A}/mensagens/${r}/ocultar`, { token: admin.token }),
      await chamar("GET", `${T}/${t}`, { token: admin.token }),
    ];
    assert.ok(JSON.stringify(respostas[0].corpo).includes("Gil P."));
    for (const x of respostas) {
      const json = JSON.stringify(x.corpo ?? "");
      for (const proibido of ["11987654321", "gil.privado", "Curso-Secreto", "Periodo-Secreto"]) {
        assert.equal(json.includes(proibido), false, proibido);
      }
    }
    // o RGM so aparece na lista de bloqueios (que o admin pediu), nunca nas demais
    for (const x of [respostas[0], respostas[2], respostas[3]]) assert.equal(JSON.stringify(x.corpo ?? "").includes(gil.rgm), false);
  });
});

describe("forum: trava da exclusao da inicial (deterministico)", () => {
  it("DELETE da inicial espera a transacao que segura o topico; resposta inserida la dentro mantem o topico", async () => {
    const t = await novoTopico(maria.token, "Trava", "inicial");
    const id = await inicialDe(t);
    let soltar!: () => void;
    const liberar = new Promise<void>((res) => (soltar = res));
    let seguro!: () => void;
    const segurando = new Promise<void>((res) => (seguro = res));
    const tx = prisma.$transaction(async (db) => {
      await db.$queryRaw`SELECT uuid FROM forum_topico WHERE uuid = ${t} FOR UPDATE`;
      seguro();
      await liberar;
      await db.forumMensagem.create({
        data: { topicoUuid: t, autorRgm: outro.rgm, autorNome: "Joao", texto: "resposta-na-trava" },
      });
    });
    await segurando;
    let terminou = false;
    const del = chamar("DELETE", `${M}/${id}`, { token: maria.token }).then((r) => {
      terminou = true;
      return r;
    });
    try {
      await sleep(250);
      assert.equal(terminou, false, "o DELETE devia estar esperando a trava do topico");
    } finally {
      soltar();
      await tx;
    }
    const r = await del;
    assert.equal(r.status, 204);
    assert.ok(await prisma.forumTopico.findUnique({ where: { uuid: t } }));
    assert.equal((await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: id } })).estado, "REMOVIDA");
    const c = await ver(t);
    assert.ok(c.mensagens.some((m: any) => m.texto === "resposta-na-trava"));
    assert.equal(c.mensagens[0].texto, "Mensagem removida.");
  });
});

describe("forum: foto do autor, cabecalhos do 404", () => {
  it("todas as variantes de 404 tem os mesmos cabecalhos e corpo", async () => {
    const F2 = (u: string) => `/forum/autores/${u}/foto?tamanho=mini`;
    const semFoto = await criarConta({ nome: "Sem Foto2" });
    const arq = await criarConta({ nome: "Arq Uivada2" });
    await prisma.usuario.update({ where: { uuid: arq.usuario.uuid }, data: { arquivado: true, fotoChave: "foto/x" } });
    const faltando = await criarConta({ nome: "Arquivo Faltando" });
    await prisma.usuario.update({ where: { uuid: faltando.usuario.uuid }, data: { fotoChave: "foto/inexistente-no-disco" } });
    const ids = [semFoto.usuario.uuid, arq.usuario.uuid, faltando.usuario.uuid, "00000000-0000-0000-0000-000000000000", "x".repeat(100)];
    const vistos = new Set<string>();
    for (const id of ids) {
      const r = await chamarBruto("GET", F2(id), { token: outro.token });
      assert.equal(r.status, 404, id);
      const h = ["content-type", "cache-control", "vary", "x-content-type-options", "content-length"].map((n) => `${n}=${r.headers.get(n)}`);
      vistos.add(JSON.stringify([h, r.bytes.toString("utf8")]));
    }
    assert.equal(vistos.size, 1, [...vistos].join("\n"));
  });
});

describe("forum: denuncia reaberta", () => {
  beforeEach(async () => {
    await prisma.forumDenuncia.deleteMany();
  });

  it("a mesma pessoa denuncia de novo depois de resolvida: volta para a fila; ainda aberta, segue no-op", async () => {
    const t = await novoTopico(maria.token);
    const r = await respostaDe(maria.token, t, "mantida");
    const daFila = async () =>
      ((await chamar("GET", `${A}/denuncias`, { token: admin.token })).corpo as any[]).filter((i) => i.mensagemUuid === r);
    await denunciar(r, outro.token);
    const antes = await prisma.forumDenuncia.findFirstOrThrow({ where: { mensagemUuid: r } });
    await denunciar(r, outro.token); // ainda aberta: no-op, sem mexer na data
    const igual = await prisma.forumDenuncia.findFirstOrThrow({ where: { mensagemUuid: r } });
    assert.equal(igual.dtaCriacao.getTime(), antes.dtaCriacao.getTime());
    assert.equal((await daFila())[0].denuncias, 1);
    // admin mantem (restaurar numa VISIVEL descarta)
    assert.equal((await chamar("POST", `${A}/mensagens/${r}/restaurar`, { token: admin.token })).status, 204);
    assert.deepEqual(await daFila(), []);
    await sleep(5);
    await denunciar(r, outro.token);
    const fila = await daFila();
    assert.equal(fila.length, 1);
    assert.equal(fila[0].denuncias, 1);
    const depois = await prisma.forumDenuncia.findMany({ where: { mensagemUuid: r } });
    assert.equal(depois.length, 1); // reaberta, nao duplicada
    assert.equal(depois[0].resolvida, false);
    assert.ok(depois[0].dtaCriacao.getTime() > antes.dtaCriacao.getTime());
  });

  it("reabrir em paralelo nao da 500 e deixa uma so linha aberta", async () => {
    const t = await novoTopico(maria.token);
    const r = await respostaDe(maria.token, t, "x");
    await denunciar(r, outro.token);
    await chamar("POST", `${A}/mensagens/${r}/restaurar`, { token: admin.token });
    const rs = await Promise.all([1, 2, 3].map(() => chamar("POST", `${M}/${r}/denunciar`, { token: outro.token })));
    assert.deepEqual(rs.map((x) => x.status), [204, 204, 204]);
    const ds = await prisma.forumDenuncia.findMany({ where: { mensagemUuid: r } });
    assert.equal(ds.length, 1);
    assert.equal(ds[0].resolvida, false);
  });
});

describe("forum admin: bloquear o autor de uma mensagem", () => {
  it("bloqueia pelo RGM guardado, sem devolve-lo; idempotente; 404; admin 400", async () => {
    const conta = await criarConta({ nome: "Iara Autora" });
    const t = await novoTopico(maria.token);
    const r = await respostaDe(conta.token, t, "ofensa");
    const b = await chamar("POST", `${A}/mensagens/${r}/bloquear-autor`, { token: admin.token });
    assert.equal(b.status, 204);
    assert.equal(JSON.stringify(b.corpo ?? ""), '""');
    const linha = await prisma.forumBloqueio.findUniqueOrThrow({ where: { rgm: conta.rgm } });
    assert.equal(linha.bloqueadoPor, admin.usuario.uuid);
    assert.equal((await chamar("POST", `${T}/${t}/mensagens`, { token: conta.token, corpo: { texto: "x" } })).status, 403);
    assert.equal((await chamar("POST", `${A}/mensagens/${r}/bloquear-autor`, { token: admin.token })).status, 204);
    assert.equal(await prisma.forumBloqueio.count({ where: { rgm: conta.rgm } }), 1);
    // o RGM nao aparece em nenhuma resposta da mensagem ou do topico
    assert.equal(JSON.stringify((await ver(t, admin.token))).includes(conta.rgm), false);
    assert.equal((await chamar("POST", `${A}/mensagens/nao-existe/bloquear-autor`, { token: admin.token })).status, 404);
    assert.equal((await chamar("POST", `${A}/mensagens/${"x".repeat(100)}/bloquear-autor`, { token: admin.token })).status, 404);
    const doAdmin = await novoTopico(admin.token);
    const rid = await inicialDe(doAdmin);
    const a = await chamar("POST", `${A}/mensagens/${rid}/bloquear-autor`, { token: admin.token });
    assert.equal(a.status, 400);
    assert.equal(a.corpo.erro, "Nao e possivel bloquear um administrador.");
    assert.equal(await prisma.forumBloqueio.count({ where: { rgm: admin.rgm } }), 0);
  });

  it("funciona pelo instantaneo do RGM mesmo com a conta do autor excluida", async () => {
    const conta = await criarConta({ nome: "Jade Excluida" });
    const t = await novoTopico(maria.token);
    const r = await respostaDe(conta.token, t, "x");
    await prisma.usuario.delete({ where: { uuid: conta.usuario.uuid } });
    assert.equal((await chamar("POST", `${A}/mensagens/${r}/bloquear-autor`, { token: admin.token })).status, 204);
    assert.equal(await prisma.forumBloqueio.count({ where: { rgm: conta.rgm } }), 1);
  });
});

describe("forum admin: remover mensagem", () => {
  beforeEach(async () => {
    await prisma.forumDenuncia.deleteMany();
  });

  it("VISIVEL e OCULTA viram REMOVIDA com texto vazio, nome mantido e denuncias resolvidas; repetir e no-op", async () => {
    const t = await novoTopico(maria.token);
    const vis = await respostaDe(outro.token, t, "texto-visivel-secreto");
    const oc = await respostaDe(outro.token, t, "texto-oculto-secreto");
    await denunciar(vis, maria.token);
    await chamar("POST", `${A}/mensagens/${oc}/ocultar`, { token: admin.token });
    for (const id of [vis, oc]) {
      assert.equal((await chamar("POST", `${A}/mensagens/${id}/remover`, { token: admin.token })).status, 204);
      const linha = await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: id } });
      assert.equal(linha.estado, "REMOVIDA");
      assert.equal(linha.texto, "");
      assert.equal(linha.autorNome, "Joao");
      assert.ok((await prisma.forumDenuncia.findMany({ where: { mensagemUuid: id } })).every((d) => d.resolvida));
      // idempotente: segundo pedido e 204 e nada muda
      assert.equal((await chamar("POST", `${A}/mensagens/${id}/remover`, { token: admin.token })).status, 204);
    }
    for (const tk of [outro.token, admin.token]) {
      const c = await ver(t, tk);
      assert.equal(JSON.stringify(c).includes("secreto"), false);
      assert.equal(c.mensagens.find((x: any) => x.uuid === vis).texto, "Mensagem removida.");
      assert.equal(c.mensagens.find((x: any) => x.uuid === oc).textoOriginal, undefined);
    }
    const fila = ((await chamar("GET", `${A}/denuncias`, { token: admin.token })).corpo as any[]).filter((i) => i.topicoUuid === t);
    assert.deepEqual(fila, []);
    assert.equal((await chamar("POST", `${A}/mensagens/nao-existe/remover`, { token: admin.token })).status, 404);
    assert.equal((await chamar("POST", `${A}/mensagens/${"x".repeat(100)}/remover`, { token: admin.token })).status, 404);
  });

  it("inicial: com respostas vira REMOVIDA; sem respostas exclui o topico", async () => {
    const com = await novoTopico(maria.token, "Com", "inicial-com");
    await respostaDe(outro.token, com, "r");
    const idCom = await inicialDe(com);
    assert.equal((await chamar("POST", `${A}/mensagens/${idCom}/remover`, { token: admin.token })).status, 204);
    const c = await ver(com);
    assert.equal(c.mensagens[0].texto, "Mensagem removida.");
    assert.equal(c.mensagens[0].autor.nome, "Maria S.");
    assert.equal(c.mensagens.length, 2);
    const sem = await novoTopico(maria.token, "Sem", "inicial-sem");
    const idSem = await inicialDe(sem);
    assert.equal((await chamar("POST", `${A}/mensagens/${idSem}/remover`, { token: admin.token })).status, 204);
    assert.equal(await prisma.forumTopico.count({ where: { uuid: sem } }), 0);
    assert.equal(await prisma.forumMensagem.count({ where: { topicoUuid: sem } }), 0);
    assert.equal((await chamar("POST", `${A}/mensagens/${idSem}/remover`, { token: admin.token })).status, 404);
  });

  it("corrida: responder enquanto o admin remove a inicial sem respostas nao deixa orfa nem da 500", async () => {
    for (let i = 0; i < 8; i++) {
      reiniciarLimitadorForum();
      const t = await novoTopico(maria.token);
      const id = await inicialDe(t);
      const [d, r] = await Promise.all([
        chamar("POST", `${A}/mensagens/${id}/remover`, { token: admin.token }),
        chamar("POST", `${T}/${t}/mensagens`, { token: outro.token, corpo: { texto: "corrida" } }),
      ]);
      assert.equal(d.status, 204);
      assert.ok([201, 404].includes(r.status), `resposta ${r.status}`);
      const topico = await prisma.forumTopico.findUnique({ where: { uuid: t } });
      const n = await prisma.forumMensagem.count({ where: { topicoUuid: t } });
      if (r.status === 201) {
        assert.ok(topico);
        assert.equal(n, 2);
      } else {
        assert.equal(topico, null);
        assert.equal(n, 0);
      }
    }
  });

  it("DELETE do autor e remocao do admin ao mesmo tempo: sempre 204 e nunca 500", async () => {
    for (let i = 0; i < 6; i++) {
      reiniciarLimitadorForum();
      const t = await novoTopico(maria.token);
      const r = await respostaDe(outro.token, t, "dupla");
      const [a, d] = await Promise.all([
        chamar("POST", `${A}/mensagens/${r}/remover`, { token: admin.token }),
        chamar("DELETE", `${M}/${r}`, { token: outro.token }),
      ]);
      assert.equal(a.status, 204);
      assert.ok([204, 409].includes(d.status), `autor ${d.status}`);
      const linha = await prisma.forumMensagem.findUniqueOrThrow({ where: { uuid: r } });
      assert.equal(linha.estado, "REMOVIDA");
      assert.equal(linha.texto, "");
    }
  });
});

describe("forum: indices", () => {
  it("forum_mensagem tem indice em autor_uuid", async () => {
    const r = await prisma.$queryRaw<Array<{ indexdef: string }>>`
      SELECT indexdef FROM pg_indexes WHERE tablename = 'forum_mensagem' AND indexname = 'forum_mensagem_autor_uuid_idx'`;
    assert.equal(r.length, 1);
  });
});
