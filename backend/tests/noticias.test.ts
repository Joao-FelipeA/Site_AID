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
      "id", "imagemDescricao", "publicadaEm", "resumo", "temImagem", "texto", "titulo",
    ]);
    const [resumo] = (await chamar("GET", "/noticias")).corpo.itens;
    assert.deepEqual(Object.keys(resumo).sort(), [
      "id", "imagemDescricao", "publicadaEm", "resumo", "temImagem", "titulo",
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
});
