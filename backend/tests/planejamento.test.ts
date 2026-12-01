import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, enviarArquivo, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";

usarServidor();

let admin = "";
let aluno = "";
before(async () => {
  admin = (await criarConta({ eAdmin: true })).token;
  aluno = (await criarConta()).token;
});

const P = "/planejamento";
const estado = async () => (await chamar("GET", `${P}/estado`, { token: admin })).corpo;
async function criar(caminho: string, corpo: unknown) {
  const r = await chamar("POST", P + caminho, { token: admin, corpo });
  assert.equal(r.status, 201, `${caminho}: ${JSON.stringify(r.corpo)}`);
  return r.corpo;
}

describe("acesso", () => {
  it("todo o planejamento e restrito a admin", async () => {
    assert.equal((await chamar("GET", `${P}/estado`)).status, 401);
    assert.equal((await chamar("GET", `${P}/estado`, { token: aluno })).status, 403);
    assert.equal((await chamar("GET", `${P}/exportar`, { token: aluno })).status, 403);
    assert.equal((await chamar("POST", `${P}/modulos`, { token: aluno, corpo: { nome: "x" } })).status, 403);
  });
});

describe("semestre com calendario automatico", () => {
  it("gera, reorganiza, edita pelo plano e preserva o historico", async () => {
    const turma = await criar("/horarios", { diaSemana: 2, inicio: "14:00", fim: "16:00", rotulo: "Tarde" });
    const sem = await criar("/semestres", { ano: 2026, periodo: 1, inicio: "2026-03-01" });
    const curso = await criar("/cursos", { semestreId: sem.id, nome: "Imersao", horarioIds: [turma.id] });
    await criar(`/cursos/${curso.id}/itens`, { itens: [{ titulo: "Um" }, { titulo: "Dois" }] });

    let e = await estado();
    assert.deepEqual(e.aulas.map((a: any) => [a.titulo, a.data]), [["Um", "2026-03-03"], ["Dois", "2026-03-10"]]);

    const r = await chamar("PUT", `${P}/datas-sem-aula`, {
      token: admin, corpo: { datas: [{ data: "2026-03-03", motivo: "Feriado" }] },
    });
    assert.equal(r.status, 200);
    e = await estado();
    assert.deepEqual(e.aulas.map((a: any) => a.data), ["2026-03-10", "2026-03-17"]);

    const [um, dois] = e.aulas;
    await chamar("PUT", `${P}/aulas/${um.id}`, { token: admin, corpo: { status: "realizada", titulo: "Um revisto" } });
    e = await estado();
    assert.equal(e.itens[0].titulo, "Um revisto");

    assert.equal((await chamar("DELETE", `${P}/aulas/${dois.id}`, { token: admin })).status, 409);

    assert.equal((await chamar("DELETE", `${P}/semestres/${sem.id}`, { token: admin })).status, 200);
    e = await estado();
    assert.deepEqual(e.aulas.map((a: any) => a.titulo), ["Um revisto"]);
  });

  it("nao aceita semestre repetido nem periodo invalido", async () => {
    await criar("/semestres", { ano: 2027, periodo: 1 });
    for (const corpo of [{ ano: 2027, periodo: 1 }, { ano: 2027, periodo: 3 }]) {
      assert.equal((await chamar("POST", `${P}/semestres`, { token: admin, corpo })).status, 400);
    }
  });
});

describe("aulas, modulos, atividades e compromissos", () => {
  it("cria sequencia recorrente e aplica edicao nas seguintes", async () => {
    const modulo = await criar("/modulos", { nome: "Hardware" });
    const conteudo = await criar("/conteudos", { moduloId: modulo.id, titulo: "Fontes" });
    const serie = await criar("/aulas", {
      titulo: "Serie", data: "2026-08-03", moduloId: modulo.id, conteudoIds: [conteudo.id],
      recorrencia: { frequencia: "semanal", quantidade: 3 },
    });
    assert.equal(serie.ids.length, 3);

    await chamar("PUT", `${P}/aulas/${serie.ids[1]}`, { token: admin, corpo: { titulo: "Nova", escopo: "seguintes" } });
    const aulas = (await estado()).aulas.filter((a: any) => serie.ids.includes(a.id));
    assert.deepEqual(aulas.map((a: any) => a.titulo), ["Serie", "Nova", "Nova"]);
    assert.deepEqual(aulas[0].conteudoIds, [conteudo.id]);

    const atividade = await criar("/atividades", { nome: "Medir tensoes", aulaId: serie.id });
    await chamar("PUT", `${P}/atividades/${atividade.id}`, { token: admin, corpo: { status: "concluida" } });
    const e = await estado();
    assert.ok(e.atividades.find((a: any) => a.id === atividade.id).concluidaEm);
    assert.ok(e.registros.length > 0);

    await criar("/compromissos", { titulo: "Reuniao", data: "2026-08-04", tipo: "reuniao" });
    assert.equal((await chamar("DELETE", `${P}/modulos/${modulo.id}`, { token: admin })).status, 200);
  });

  it("valida os campos", async () => {
    for (const [caminho, corpo] of [
      ["/aulas", { titulo: "x", data: "03/03/2026" }],
      ["/aulas", { titulo: "x", data: "2026-02-31" }],
      ["/aulas", { titulo: "x", data: "2026-03-03", status: "inventado" }],
      ["/modulos", {}],
      ["/horarios", { diaSemana: 9 }],
    ] as const) {
      assert.equal((await chamar("POST", P + caminho, { token: admin, corpo })).status, 400, JSON.stringify(corpo));
    }
  });

  it("registro inexistente responde 404", async () => {
    assert.equal((await chamar("PUT", `${P}/modulos/999999`, { token: admin, corpo: { nome: "x" } })).status, 404);
    assert.equal((await chamar("DELETE", `${P}/aulas/abc`, { token: admin })).status, 404);
  });
});

describe("ligacao com a presenca", () => {
  it("abre uma unica aula de presenca por data e liga a aula do plano", async () => {
    const a = await criar("/aulas", { titulo: "A", data: "2026-09-01" });
    const b = await criar("/aulas", { titulo: "B", data: "2026-09-01" });
    const r1 = await chamar("POST", `${P}/aulas/${a.id}/presenca`, { token: admin });
    const r2 = await chamar("POST", `${P}/aulas/${b.id}/presenca`, { token: admin });
    assert.equal(r1.status, 200);
    assert.equal(r1.corpo.aulaPresencaUuid, r2.corpo.aulaPresencaUuid);
    assert.equal(await prisma.aula.count(), 1);
  });

  it("sexta-feira nao abre presenca normal", async () => {
    const a = await criar("/aulas", { titulo: "Sexta", data: "2026-09-04" });
    assert.equal((await chamar("POST", `${P}/aulas/${a.id}/presenca`, { token: admin })).status, 400);
  });
});

describe("materiais e arquivos", () => {
  it("so admin envia e baixa arquivos", async () => {
    assert.equal((await enviarArquivo("a.txt", "oi", aluno)).status, 403);
    assert.equal((await enviarArquivo("a.txt", "oi")).status, 401);
  });

  it("HTML nunca e exibido no navegador, so baixado", async () => {
    const envio = await enviarArquivo("pagina.html", "<script>alert(1)</script>", admin);
    assert.equal(envio.status, 201);
    const material = await criar("/materiais", { nome: "Pagina", arquivo: envio.corpo });
    const r = await chamar("GET", `${P}/materiais/${material.id}/arquivo`, { token: admin });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "application/octet-stream");
    assert.match(r.headers.get("content-disposition") ?? "", /^attachment/);
    assert.equal(r.corpo, "<script>alert(1)</script>");
  });

  it("PDF pode ser visto e baixado; excluir remove o arquivo", async () => {
    const envio = await enviarArquivo("guia.pdf", "%PDF-teste", admin);
    const material = await criar("/materiais", { nome: "Guia", arquivo: envio.corpo });
    const url = `${P}/materiais/${material.id}/arquivo`;
    const ver = await chamar("GET", url, { token: admin });
    assert.equal(ver.headers.get("content-type"), "application/pdf");
    assert.match(ver.headers.get("content-disposition") ?? "", /^inline/);
    const baixar = await chamar("GET", `${url}?baixar=1`, { token: admin });
    assert.match(baixar.headers.get("content-disposition") ?? "", /^attachment/);
    await chamar("DELETE", `${P}/materiais/${material.id}`, { token: admin });
    assert.equal((await chamar("GET", url, { token: admin })).status, 404);
  });

  it("recusa chave de arquivo forjada", async () => {
    const r = await chamar("POST", `${P}/materiais`, {
      token: admin, corpo: { nome: "x", arquivo: { chave: "../../.env", nome: "env", tamanho: 1 } },
    });
    assert.equal(r.status, 400);
  });
});
