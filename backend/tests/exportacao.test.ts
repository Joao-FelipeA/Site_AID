import { describe, it, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { baixarBytes, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";

usarServidor();

const DIA = 86_400_000;
const URL = "/exportacao/semestre.xlsx";
let admin = "";
let aluno = "";
before(async () => {
  admin = (await criarConta({ eAdmin: true })).token;
  aluno = (await criarConta()).token;
});

async function ler(caminho = URL, token = admin) {
  const r = await baixarBytes(caminho, token);
  assert.equal(r.status, 200);
  const livro = new ExcelJS.Workbook();
  await livro.xlsx.load(r.bytes);
  return { livro, r };
}

const linhas = (planilha: ExcelJS.Worksheet) =>
  planilha.getSheetValues().slice(1).map((l) => (Array.isArray(l) ? l.slice(1) : l));

let n = 0;
async function terca(dias: number) {
  n += 1;
  return prisma.aula.create({
    data: { dataAula: new Date(Date.UTC(2027, 2, 2 + dias * 7, 15)), diaAula: "TERCA", qrCodePresenca: `qr-exp-${Date.now()}-${n}`, finalizada: true },
  });
}

describe("exportacao do semestre", () => {
  beforeEach(async () => {
    await prisma.presenca.deleteMany();
    await prisma.aula.deleteMany();
    await prisma.aulaRobotica.deleteMany();
    await prisma.usuario.deleteMany({ where: { eAdmin: false, nome: { startsWith: "Aluno Exp" } } });
  });

  it("so admin baixa", async () => {
    assert.equal((await baixarBytes(URL)).status, 401);
    assert.equal((await baixarBytes(URL, aluno)).status, 403);
  });

  it("devolve um .xlsx anexado, com as quatro planilhas", async () => {
    const { livro, r } = await ler();
    assert.equal(r.headers.get("content-type"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    assert.match(r.headers.get("content-disposition") ?? "", /^attachment; filename="aid-semestre-\d{4}-\d{2}-\d{2}\.xlsx"/);
    assert.deepEqual(livro.worksheets.map((p) => p.name), ["Frequência", "Alunos", "Aulas", "Robótica"]);
  });

  it("frequencia: presenca, falta e total por aluno; admin fica de fora", async () => {
    const a = await criarConta({ nome: "Aluno Exp A" });
    const b = await criarConta({ nome: "Aluno Exp B" });
    for (const c of [a, b]) await prisma.usuario.update({ where: { uuid: c.usuario.uuid }, data: { diaAula: "TERCA", dtaCriacao: new Date(Date.UTC(2027, 0, 1)) } });
    const aulas = [await terca(0), await terca(1), await terca(2)];
    await prisma.presenca.createMany({
      data: [
        { aulaUuid: aulas[0].uuid, usuarioUuid: a.usuario.uuid },
        { aulaUuid: aulas[1].uuid, usuarioUuid: a.usuario.uuid },
      ],
    });

    const { livro } = await ler();
    const freq = livro.getWorksheet("Frequência")!;
    const cab = freq.getRow(1).values as any[];
    assert.deepEqual(cab.slice(1, 4), ["RGM", "Nome", "Dia"]);
    assert.deepEqual(cab.slice(-2), ["Presenças", "Faltas"]);
    assert.equal(cab.length - 1, 3 + 3 + 2); // 3 aulas
    assert.deepEqual(cab.slice(4, 7), ["02/03/2027", "09/03/2027", "16/03/2027"]);

    const porNome = Object.fromEntries(
      freq.getRows(2, freq.rowCount - 1)!.map((l) => [String((l.values as any[])[2]), l.values as any[]]),
    );
    assert.deepEqual(porNome["Aluno Exp A"].slice(4), ["P", "P", "F", 2, 1]);
    assert.deepEqual(porNome["Aluno Exp B"].slice(4), ["F", "F", "F", 0, 3]);
    assert.equal(freq.getRows(2, freq.rowCount - 1)!.every((l) => (l.values as any[])[2] !== "Administrador"), true);
  });

  it("aba Alunos traz a situacao de faltas", async () => {
    const b = await criarConta({ nome: "Aluno Exp C" });
    await prisma.usuario.update({ where: { uuid: b.usuario.uuid }, data: { diaAula: "TERCA", dtaCriacao: new Date(Date.UTC(2027, 0, 1)) } });
    for (let i = 0; i < 3; i++) await terca(i);

    const { livro } = await ler();
    const alunos = livro.getWorksheet("Alunos")!;
    const cab = alunos.getRow(1).values as any[];
    const colSituacao = cab.indexOf("Situação de faltas");
    assert.ok(colSituacao > 0);
    const linha = alunos.getRows(2, alunos.rowCount - 1)!.map((l) => l.values as any[]).find((v) => v[2] === "Aluno Exp C")!;
    assert.equal(linha[colSituacao], "No limite");
  });

  it("periodo: so as aulas entre de e ate", async () => {
    const b = await criarConta({ nome: "Aluno Exp D" });
    await prisma.usuario.update({ where: { uuid: b.usuario.uuid }, data: { diaAula: "TERCA", dtaCriacao: new Date(Date.UTC(2027, 0, 1)) } });
    for (let i = 0; i < 3; i++) await terca(i);
    const { livro } = await ler(`${URL}?de=2027-03-08&ate=2027-03-10`);
    const cab = livro.getWorksheet("Frequência")!.getRow(1).values as any[];
    assert.deepEqual(cab.slice(4, -2), ["09/03/2027"]);
  });

  it("data invalida responde 400", async () => {
    for (const q of ["de=ontem", "ate=2027-13-40", "de=2027-03-10&ate=2027-03-01"]) {
      assert.equal((await baixarBytes(`${URL}?${q}`, admin)).status, 400, q);
    }
  });

  it("sem aulas as planilhas existem so com cabecalho", async () => {
    const { livro } = await ler();
    for (const nome of ["Frequência", "Alunos", "Aulas", "Robótica"]) {
      assert.ok(livro.getWorksheet(nome), nome);
      assert.ok(livro.getWorksheet(nome)!.getRow(1).getCell(1).value, nome);
    }
  });
});
