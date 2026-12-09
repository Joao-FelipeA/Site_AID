import { describe, it, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { LETRAS_COM_ACENTO, LETRAS_SEM_ACENTO, reiniciarLimitadorForum } from "../src/modules/forum/forum.service";

usarServidor();

let admin: Awaited<ReturnType<typeof criarConta>>;
let maria: Awaited<ReturnType<typeof criarConta>>;

before(async () => {
  admin = await criarConta({ eAdmin: true, nome: "Carlos Admin" });
  maria = await criarConta({ nome: "Maria Souza" });
});
beforeEach(async () => {
  reiniciarLimitadorForum();
  await prisma.forumTopico.deleteMany();
});

const T = "/forum/topicos";
const A = "/forum/admin/topicos";
async function novo(titulo: string, extra: Record<string, unknown> = {}) {
  reiniciarLimitadorForum();
  const r = await chamar("POST", T, { token: maria.token, corpo: { titulo, texto: "Texto", ...extra } });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return r.corpo.uuid as string;
}
const titulos = async (consulta = "") => {
  const r = await chamar("GET", `${T}${consulta}`);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  return r.corpo.itens.map((t: { titulo: string }) => t.titulo) as string[];
};

describe("forum: categorias", () => {
  it("sem escolher fica em GERAL; a lista filtra pela categoria", async () => {
    await novo("Sem categoria");
    const uuid = await novo("Sobre fonte", { categoria: "HARDWARE" });
    assert.deepEqual(await titulos("?categoria=HARDWARE"), ["Sobre fonte"]);
    assert.deepEqual(await titulos("?categoria=GERAL"), ["Sem categoria"]);
    assert.equal((await titulos()).length, 2);
    const detalhe = await chamar("GET", `${T}/${uuid}`);
    assert.equal(detalhe.corpo.topico.categoria, "HARDWARE");
    assert.equal(detalhe.corpo.topico.fixado, false);
  });

  it("categoria desconhecida: 400 ao criar e ignorada ao listar", async () => {
    const r = await chamar("POST", T, { token: maria.token, corpo: { titulo: "x", texto: "y", categoria: "OUTRA" } });
    assert.equal(r.status, 400);
    await novo("Um");
    assert.deepEqual(await titulos("?categoria=OUTRA"), ["Um"]);
  });

  it("so o admin move de categoria", async () => {
    const uuid = await novo("Mover");
    const corpo = { categoria: "ROBOTICA" };
    assert.equal((await chamar("PUT", `${A}/${uuid}/categoria`, { token: maria.token, corpo })).status, 403);
    assert.equal((await chamar("PUT", `${A}/${uuid}/categoria`, { token: admin.token, corpo })).status, 204);
    assert.deepEqual(await titulos("?categoria=ROBOTICA"), ["Mover"]);
    assert.equal((await chamar("PUT", `${A}/nao-existe/categoria`, { token: admin.token, corpo })).status, 404);
  });
});

describe("forum: fixados", () => {
  it("so o admin fixa; o fixado vai ao topo e volta ao desafixar", async () => {
    const antigo = await novo("Antigo");
    await novo("Recente");
    assert.equal((await chamar("POST", `${A}/${antigo}/fixar`, { token: maria.token })).status, 403);
    assert.equal((await chamar("POST", `${A}/${antigo}/fixar`, { token: admin.token })).status, 204);
    assert.deepEqual(await titulos(), ["Antigo", "Recente"]);
    const r = await chamar("GET", T);
    assert.equal(r.corpo.itens[0].fixado, true);
    assert.equal((await chamar("POST", `${A}/${antigo}/desafixar`, { token: admin.token })).status, 204);
    assert.deepEqual(await titulos(), ["Recente", "Antigo"]);
  });
});

describe("forum: busca", () => {
  it("acha no titulo e em resposta, sem diferenciar maiusculas", async () => {
    await novo("Placa de video queimada");
    const uuid = await novo("Outro assunto");
    await chamar("POST", `${T}/${uuid}/mensagens`, { token: maria.token, corpo: { texto: "Troquei a MEMORIA ram" } });
    assert.deepEqual(await titulos("?busca=PLACA"), ["Placa de video queimada"]);
    assert.deepEqual(await titulos("?busca=memoria"), ["Outro assunto"]);
    assert.deepEqual(await titulos("?busca=inexistente"), []);
  });

  it("ignora acento e maiuscula, no titulo e na resposta, nos dois sentidos", async () => {
    await novo("Aviso: aula de ROBÓTICA");
    const uuid = await novo("Outro assunto");
    await chamar("POST", `${T}/${uuid}/mensagens`, { token: maria.token, corpo: { texto: "A memória ficou ÚTIL" } });
    for (const termo of ["robotica", "ROBOTICA", "robótica", "ROBÓTICA", "Robótica"]) {
      assert.deepEqual(await titulos(`?busca=${encodeURIComponent(termo)}`), ["Aviso: aula de ROBÓTICA"], termo);
    }
    for (const termo of ["memoria", "MEMÓRIA", "util", "útil"]) {
      assert.deepEqual(await titulos(`?busca=${encodeURIComponent(termo)}`), ["Outro assunto"], termo);
    }
    assert.deepEqual(await titulos("?busca=aviso%20aula"), []);
  });

  it("a lista de letras com acento e a de letras simples tem o mesmo tamanho", () => {
    assert.equal(Array.from(LETRAS_COM_ACENTO).length, Array.from(LETRAS_SEM_ACENTO).length);
  });

  it("mensagem ocultada nao aparece na busca; % e _ sao texto comum", async () => {
    const uuid = await novo("Topico qualquer");
    const r = await chamar("POST", `${T}/${uuid}/mensagens`, { token: maria.token, corpo: { texto: "segredo escondido" } });
    await chamar("POST", `/forum/admin/mensagens/${r.corpo.uuid}/ocultar`, { token: admin.token });
    assert.deepEqual(await titulos("?busca=segredo"), []);
    assert.deepEqual(await titulos("?busca=%25%25"), []);
    assert.deepEqual(await titulos("?busca=__"), []);
  });

  it("busca curta demais ou vazia lista tudo; combina com categoria", async () => {
    await novo("Robo seguidor", { categoria: "ROBOTICA" });
    await novo("Robo aspirador");
    assert.equal((await titulos("?busca=r")).length, 2);
    assert.equal((await titulos("?busca=%20")).length, 2);
    assert.deepEqual(await titulos("?busca=robo&categoria=ROBOTICA"), ["Robo seguidor"]);
  });
});
