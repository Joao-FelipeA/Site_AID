import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, enviarBytes, usarServidor } from "./helpers";
import { lerArquivo, salvarArquivo } from "../src/modules/planejamento/armazenamento";
import { prisma } from "../src/lib/prisma";

usarServidor();

let admin = "";
let aluno = "";
before(async () => {
  admin = (await criarConta({ eAdmin: true })).token;
  aluno = (await criarConta()).token;
});

const A = "/admin-noticias";
async function criar(corpo: Record<string, unknown>) {
  const r = await chamar("POST", A, { token: admin, corpo });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return r.corpo;
}
const publicar = (id: number, publicada: boolean) =>
  chamar("PUT", `${A}/${id}`, { token: admin, corpo: { publicada } });

describe("noticias", () => {
  it("so admin gerencia", async () => {
    assert.equal((await chamar("GET", A)).status, 401);
    assert.equal((await chamar("POST", A, { token: aluno, corpo: { titulo: "t", texto: "x" } })).status, 403);
    assert.equal((await chamar("GET", A, { token: aluno })).status, 403);
    assert.equal((await chamar("PUT", `${A}/1`, { token: aluno, corpo: { publicada: true } })).status, 403);
    assert.equal((await chamar("DELETE", `${A}/1`, { token: aluno })).status, 403);
  });

  it("rascunho nao aparece; publicada aparece; despublicada some", async () => {
    const n = await criar({ titulo: "T", texto: "<b>x</b>" });
    assert.equal(n.publicada, false);
    assert.equal(n.publicadaEm, null);
    assert.equal((await chamar("GET", `/noticias/${n.id}`)).status, 404);
    assert.deepEqual((await chamar("GET", "/noticias")).corpo.itens, []);
    await publicar(n.id, true);
    const publica = await chamar("GET", `/noticias/${n.id}`);
    assert.equal(publica.corpo.texto, "<b>x</b>");
    assert.equal("imagemChave" in publica.corpo, false);
    assert.deepEqual(Object.keys(publica.corpo).sort(), [
      "id", "imagemDescricao", "publicadaEm", "resumo", "temImagem", "texto", "titulo", "trecho",
    ]);
    const [resumo] = (await chamar("GET", "/noticias")).corpo.itens;
    assert.deepEqual(Object.keys(resumo).sort(), [
      "id", "imagemDescricao", "publicadaEm", "resumo", "temImagem", "titulo", "trecho",
    ]);
    assert.equal(resumo.temImagem, false);
    await publicar(n.id, false);
    assert.equal((await chamar("GET", `/noticias/${n.id}`)).status, 404);
    assert.deepEqual((await chamar("GET", "/noticias")).corpo.itens, []);
  });

  it("admin lista, edita e exclui", async () => {
    const n = await criar({ titulo: "  Com espacos  ", resumo: " r ", texto: " x ", imagemDescricao: " d " });
    assert.deepEqual([n.titulo, n.resumo, n.texto, n.imagemDescricao], ["Com espacos", "r", "x", "d"]);
    const lista = (await chamar("GET", A, { token: admin })).corpo;
    assert.ok(lista.some((i: any) => i.id === n.id && i.texto === "x"));
    const editada = await chamar("PUT", `${A}/${n.id}`, { token: admin, corpo: { titulo: "Novo" } });
    assert.equal(editada.status, 200);
    assert.deepEqual([editada.corpo.titulo, editada.corpo.resumo, editada.corpo.texto], ["Novo", "r", "x"]);
    const removida = await chamar("DELETE", `${A}/${n.id}`, { token: admin });
    assert.deepEqual(removida.corpo, { removidas: 1 });
    assert.equal((await chamar("DELETE", `${A}/${n.id}`, { token: admin })).status, 404);
    assert.equal((await publicar(n.id, true)).status, 404);
    assert.equal((await chamar("DELETE", `${A}/abc`, { token: admin })).status, 404);
  });

  it("republicar mantem a data da primeira publicacao", async () => {
    const n = await criar({ titulo: "R", texto: "x", publicada: true });
    assert.ok(n.publicadaEm);
    await publicar(n.id, false);
    const outra = (await publicar(n.id, true)).corpo;
    assert.equal(outra.publicada, true);
    assert.equal(outra.publicadaEm, n.publicadaEm);
  });

  it("10 por vez, da mais nova para a mais antiga", async () => {
    await prisma.noticia.deleteMany();
    await prisma.noticia.createMany({
      data: Array.from({ length: 11 }, (_, i) => ({
        titulo: `N${i + 1}`,
        texto: "x",
        publicada: true,
        publicadaEm: new Date(Date.UTC(2026, 0, i + 1)),
      })),
    });
    const um = (await chamar("GET", "/noticias")).corpo;
    assert.equal(um.pagina, 1);
    assert.equal(um.totalPaginas, 2);
    assert.deepEqual(
      um.itens.map((i: any) => i.titulo),
      ["N11", "N10", "N9", "N8", "N7", "N6", "N5", "N4", "N3", "N2"],
    );
    const dois = (await chamar("GET", "/noticias?pagina=2")).corpo;
    assert.equal(dois.pagina, 2);
    assert.equal(dois.totalPaginas, 2);
    assert.deepEqual(dois.itens.map((i: any) => i.titulo), ["N1"]);
  });

  it("entrada invalida nao derruba", async () => {
    for (const c of ["/noticias/abc", "/noticias/999999999999", "/noticias/0"]) {
      assert.equal((await chamar("GET", c)).status, 404, c);
    }
    for (const p of ["-1", "0", "abc", "1.5"]) {
      assert.equal((await chamar("GET", `/noticias?pagina=${p}`)).corpo.pagina, 1, p);
    }
    for (const q of ["pagina=1e300", "pagina[toString]=x", "pagina=2&pagina=3"]) {
      const r = await chamar("GET", `/noticias?${q}`);
      assert.equal(r.status, 200, q);
      assert.equal(r.corpo.pagina, 1, q);
    }
  });

  it("exige titulo e texto, inclusive so com espacos", async () => {
    const invalidos = [
      {},
      { titulo: "  ", texto: "x" },
      { titulo: "t", texto: "  " },
      { titulo: "a".repeat(151), texto: "x" },
      { titulo: "t", texto: "a".repeat(10_001) },
      { titulo: "t", texto: "x", resumo: "a".repeat(301) },
      { titulo: "t", texto: "x", imagemDescricao: "a".repeat(201) },
    ];
    for (const corpo of invalidos) {
      const r = await chamar("POST", A, { token: admin, corpo });
      assert.equal(r.status, 400, JSON.stringify(corpo).slice(0, 80));
    }
    const n = await criar({ titulo: "a".repeat(150), texto: "a".repeat(10_000) });
    const r = await chamar("PUT", `${A}/${n.id}`, { token: admin, corpo: { titulo: "  " } });
    assert.equal(r.status, 400);
  });

  it("caractere nulo no texto e recusado com 400, nao 500", async () => {
    for (const campo of ["titulo", "resumo", "texto", "imagemDescricao"]) {
      const corpo = { titulo: "t", texto: "x", [campo]: "a\u0000b" };
      const r = await chamar("POST", A, { token: admin, corpo });
      assert.equal(r.status, 400, campo);
    }
    const n = await criar({ titulo: "t", texto: "x" });
    assert.equal((await chamar("PUT", `${A}/${n.id}`, { token: admin, corpo: { texto: "\u0000" } })).status, 400);
  });

  it("mesma data de publicacao: a de id maior vem primeiro", async () => {
    await prisma.noticia.deleteMany();
    const data = new Date(Date.UTC(2026, 5, 1));
    const a = await prisma.noticia.create({ data: { titulo: "A", texto: "x", publicada: true, publicadaEm: data } });
    const b = await prisma.noticia.create({ data: { titulo: "B", texto: "x", publicada: true, publicadaEm: data } });
    const { itens } = (await chamar("GET", "/noticias")).corpo;
    assert.deepEqual(itens.map((i: any) => i.id), [b.id, a.id]);
  });
});

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const ENVIO = `${A}/imagens`;

async function enviarImagem(bytes: Buffer = PNG): Promise<string> {
  const r = await enviarBytes(ENVIO, bytes, admin);
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return r.corpo.chave;
}
const editar = (id: number, corpo: Record<string, unknown>) =>
  chamar("PUT", `${A}/${id}`, { token: admin, corpo });
const imagemPublica = (id: number) => chamar("GET", `/noticias/${id}/imagem`);

describe("imagem da noticia", () => {
  it("so admin envia", async () => {
    assert.equal((await enviarBytes(ENVIO, PNG, aluno)).status, 403);
    assert.equal((await enviarBytes(ENVIO, PNG)).status, 401);
    assert.match(await enviarImagem(), /^noticia-.*\.png$/);
  });

  it("o tipo vem dos bytes iniciais", async () => {
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
    const webp = Buffer.from("RIFF0000WEBPVP8 ", "latin1");
    assert.match(await enviarImagem(jpg), /\.jpg$/);
    assert.match(await enviarImagem(webp), /\.webp$/);
  });

  it("recusa o que nao e imagem e o que passa de 5 MB", async () => {
    assert.equal((await enviarBytes(ENVIO, Buffer.from("<script>alert(1)</script>"), admin)).status, 400);
    assert.equal((await enviarBytes(ENVIO, Buffer.alloc(0), admin)).status, 400);
    const grande = Buffer.alloc(5 * 1024 * 1024 + 1);
    PNG.copy(grande);
    assert.equal((await enviarBytes(ENVIO, grande, admin)).status, 413);
  });

  it("aceita uma imagem de exatamente 5 MB", async () => {
    const limite = Buffer.alloc(5 * 1024 * 1024);
    PNG.copy(limite);
    assert.match(await enviarImagem(limite), /^noticia-.*\.png$/);
  });

  it("imagem de rascunho so para o admin", async () => {
    const n = await criar({ titulo: "I", texto: "x", imagemChave: await enviarImagem() });
    assert.equal((await imagemPublica(n.id)).status, 404);
    const r = await chamar("GET", `${A}/${n.id}/imagem`, { token: admin });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.equal((await chamar("GET", `${A}/${n.id}/imagem`, { token: aluno })).status, 403);
    assert.equal((await chamar("GET", `${A}/${n.id}/imagem`)).status, 401);
  });

  it("imagem de publicada e publica", async () => {
    const n = await criar({ titulo: "I", texto: "x", publicada: true, imagemChave: await enviarImagem() });
    const r = await imagemPublica(n.id);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "image/png");
    // O navegador guarda por 5 minutos: despublicar ou trocar a imagem leva ate isso para valer.
    assert.equal(r.headers.get("cache-control"), "public, max-age=300");
    assert.equal((await chamar("GET", `/noticias/${n.id}`)).corpo.temImagem, true);
  });

  it("resposta de imagem inexistente ou de rascunho nunca fica em cache publico", async () => {
    const rascunho = await criar({ titulo: "R", texto: "x", imagemChave: await enviarImagem() });
    for (const id of [rascunho.id, 999999]) {
      const r = await imagemPublica(id);
      assert.equal(r.status, 404);
      assert.doesNotMatch(r.headers.get("cache-control") ?? "", /public|max-age/);
    }
  });

  it("trocar e remover apagam o arquivo antigo", async () => {
    const antiga = await enviarImagem();
    const n = await criar({ titulo: "I", texto: "x", publicada: true, imagemChave: antiga });
    // Editar sem falar da imagem, ou repetir a mesma chave, nao apaga o arquivo.
    assert.equal((await editar(n.id, { titulo: "J" })).status, 200);
    assert.equal((await editar(n.id, { imagemChave: antiga })).status, 200);
    assert.deepEqual(await lerArquivo(antiga), PNG);
    const nova = await enviarImagem();
    assert.equal((await editar(n.id, { imagemChave: nova })).status, 200);
    await assert.rejects(lerArquivo(antiga));
    assert.equal((await editar(n.id, { imagemChave: null })).corpo.imagemChave, null);
    await assert.rejects(lerArquivo(nova));
    assert.equal((await imagemPublica(n.id)).status, 404);
  });

  it("excluir a noticia apaga o arquivo", async () => {
    const chave = await enviarImagem();
    const n = await criar({ titulo: "I", texto: "x", imagemChave: chave });
    assert.equal((await chamar("DELETE", `${A}/${n.id}`, { token: admin })).status, 200);
    await assert.rejects(lerArquivo(chave));
  });

  it("nao aceita chave de material nem caminho", async () => {
    const n = await criar({ titulo: "I", texto: "x" });
    for (const imagemChave of ["3f2b8c1e-9d4a-4e6b-8f1a-2c3d4e5f6a7b.png", "../../.env"]) {
      const novo = await chamar("POST", A, { token: admin, corpo: { titulo: "I", texto: "x", imagemChave } });
      assert.equal(novo.status, 400, imagemChave);
      assert.equal((await editar(n.id, { imagemChave })).status, 400, imagemChave);
    }
  });

  it("nao serve nem apaga arquivo que nao e imagem de noticia, mesmo gravado no banco", async () => {
    const chave = "3f2b8c1e-9d4a-4e6b-8f1a-2c3d4e5f6a7b.png";
    await salvarArquivo(chave, PNG);
    const n = await prisma.noticia.create({
      data: { titulo: "I", texto: "x", publicada: true, imagemChave: chave },
    });
    assert.equal((await imagemPublica(n.id)).status, 404);
    assert.equal((await chamar("GET", `${A}/${n.id}/imagem`, { token: admin })).status, 404);
    assert.equal((await chamar("DELETE", `${A}/${n.id}`, { token: admin })).status, 200);
    assert.deepEqual(await lerArquivo(chave), PNG);
  });

  it("a mesma chave nao serve duas noticias", async () => {
    const chave = await enviarImagem();
    await criar({ titulo: "I", texto: "x", imagemChave: chave });
    const r = await chamar("POST", A, { token: admin, corpo: { titulo: "I", texto: "x", imagemChave: chave } });
    assert.equal(r.status, 409);
    const outra = await criar({ titulo: "I", texto: "x" });
    assert.equal((await editar(outra.id, { imagemChave: chave })).status, 409);
    assert.deepEqual(await lerArquivo(chave), PNG);
  });
});
