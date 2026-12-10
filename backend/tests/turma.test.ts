import { describe, it, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { chamar, chamarBruto, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { lerPlanilha } from "../src/modules/turma/excel";
import { ganchosConfirmacao } from "../src/modules/turma/turma.service";
import { aplicarImportacao } from "../src/modules/usuarios/usuarios.service";
import { env } from "../src/config/env";
import { hashSenha } from "../src/lib/senha";

usarServidor();

let admin = "";
let aluno = "";
before(async () => {
  admin = (await criarConta({ eAdmin: true })).token;
  aluno = (await criarConta()).token;
});

const A = "/admin-turma";
const CABECALHO = ["Nome", "RGM", "Telefone", "Email", "Curso", "Periodo"];
const INVALIDO = "Envie um arquivo Excel (.xlsx) valido.";

async function xlsx(linhas: unknown[][], preparar?: (p: ExcelJS.Worksheet) => void): Promise<Buffer> {
  const livro = new ExcelJS.Workbook();
  const planilha = livro.addWorksheet("Lista");
  for (const linha of linhas) planilha.addRow(linha);
  preparar?.(planilha);
  return Buffer.from(await livro.xlsx.writeBuffer());
}

const enviar = (rota: string, corpo: Buffer, token = admin) => chamarBruto("POST", `${A}/${rota}`, { token, corpo });
const ver = async () => (await chamar("GET", A, { token: admin })).corpo;
const porRgm = async (rgm: string) => (await ver()).candidatos.find((c: any) => c.rgm === rgm);

const basica = () =>
  xlsx([CABECALHO, ["Ana Lima", "001", "(83) 9 8655-9853", "ana@exemplo.com", "ADS", "3"], ["Bruno Sá", "002"]]);

/** Altera um XML dentro de um .xlsx valido. */
async function adulterar(base: Buffer, arquivo: string, antes: string, trecho: string): Promise<Buffer> {
  const zip = await JSZip.loadAsync(base);
  const xml = await zip.file(arquivo)!.async("string");
  assert.ok(xml.includes(antes));
  zip.file(arquivo, xml.replace(antes, trecho + antes));
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

/** Le num processo separado com pouca memoria: um estouro derruba o filho, nao os testes. */
function lerComPoucaMemoria(bytes: Buffer): { linhas?: number; status?: number; erro?: string } {
  const pasta = mkdtempSync(join(tmpdir(), "turma-"));
  try {
    const arquivo = join(pasta, "lista.xlsx");
    writeFileSync(arquivo, bytes);
    const codigo = `
      const { lerPlanilha } = await import("./src/modules/turma/excel.ts").then((m) => m.default ?? m);
      const { readFileSync } = await import("node:fs");
      try {
        const r = await lerPlanilha(readFileSync(process.argv[1]));
        console.log(JSON.stringify({ linhas: r.linhas.length }));
      } catch (e) {
        console.log(JSON.stringify({ status: e.status, erro: e.message }));
      }`;
    const r = spawnSync(
      process.execPath,
      ["--max-old-space-size=96", "--import", "tsx", "--input-type=module", "-e", codigo, arquivo],
      { encoding: "utf8", timeout: 30_000 },
    );
    assert.equal(r.status, 0, r.stderr.slice(0, 600));
    return JSON.parse(r.stdout.trim());
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
}

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

/** .xlsx escrito a mao: so as partes que o leitor usa. `abas` na ordem do workbook. */
async function montar(abas: { alvo: string; arquivo: string; linhas: string }[], textos?: string): Promise<Buffer> {
  const zip = new JSZip();
  const folhas = abas.map((_, i) => `<sheet name="A${i}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("");
  zip.file("xl/workbook.xml", `<workbook ${NS}><sheets>${folhas}</sheets></workbook>`);
  const relacoes = abas.map((a, i) => `<Relationship Id="rId${i + 1}" Target="${a.alvo}"/>`).reverse().join("");
  zip.file("xl/_rels/workbook.xml.rels", `<Relationships>${relacoes}</Relationships>`);
  for (const a of abas) zip.file(a.arquivo, `<worksheet ${NS}><sheetData>${a.linhas}</sheetData></worksheet>`);
  if (textos) zip.file("xl/sharedStrings.xml", `<sst ${NS}>${textos}</sst>`);
  return zip.generateAsync({ type: "nodebuffer" });
}

const celula = (ref: string, texto: string) => `<c r="${ref}" t="inlineStr"><is><t>${texto}</t></is></c>`;
const linhasSimples = (nome: string, rgm: string) =>
  `<row r="1">${celula("A1", "Nome")}${celula("B1", "RGM")}</row><row r="2">${celula("A2", nome)}${celula("B2", rgm)}</row>`;
const umaAba = (linhas: string, textos?: string) =>
  montar([{ alvo: "worksheets/sheet1.xml", arquivo: "xl/worksheets/sheet1.xml", linhas }], textos);

/** Zip montado byte a byte: um cabecalho local de nome enorme e muitos registros centrais apontando para ele. */
function zipComRegistrosRepetidos(registros: number): Buffer {
  const nome = Buffer.alloc(65_535, "a/");
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(nome.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  const diretorio = Buffer.concat(Array(registros).fill(central));
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  // A contagem declarada mente de proposito: o leitor nao pode confiar nela.
  fim.writeUInt16LE(1, 8);
  fim.writeUInt16LE(1, 10);
  fim.writeUInt32LE(diretorio.length, 12);
  fim.writeUInt32LE(local.length + nome.length, 16);
  return Buffer.concat([local, nome, diretorio, fim]);
}

/** Acrescenta os registros zip64 a um zip comum e marca o registro final para usa-los. */
function comoZip64(zip: Buffer): Buffer {
  const posicao = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const fim = Buffer.from(zip.subarray(posicao));
  const registro = Buffer.alloc(56);
  registro.writeUInt32LE(0x06064b50, 0);
  registro.writeBigUInt64LE(44n, 4);
  registro.writeBigUInt64LE(BigInt(fim.readUInt16LE(8)), 24);
  registro.writeBigUInt64LE(BigInt(fim.readUInt16LE(10)), 32);
  registro.writeBigUInt64LE(BigInt(fim.readUInt32LE(12)), 40);
  registro.writeBigUInt64LE(BigInt(fim.readUInt32LE(16)), 48);
  const localizador = Buffer.alloc(20);
  localizador.writeUInt32LE(0x07064b50, 0);
  localizador.writeBigUInt64LE(BigInt(posicao), 8);
  localizador.writeUInt32LE(1, 16);
  fim.writeUInt16LE(0xffff, 8);
  fim.writeUInt16LE(0xffff, 10);
  return Buffer.concat([zip.subarray(0, posicao), registro, localizador, fim]);
}

describe("lerPlanilha: estrutura do zip", () => {
  it("muitos registros apontando para um nome enorme sao recusados sem estourar a memoria", { timeout: 60_000 }, () => {
    const bytes = zipComRegistrosRepetidos(20_000);
    assert.ok(bytes.length < 1024 * 1024);
    assert.equal(lerComPoucaMemoria(bytes).status, 400);
  });

  it("no teto de registros, o pior caso cabe em pouca memoria", { timeout: 60_000 }, () => {
    assert.deepEqual(lerComPoucaMemoria(zipComRegistrosRepetidos(500)), { status: 400, erro: INVALIDO });
  });

  it("aceita ate 500 partes e recusa mais", async () => {
    const com = async (extras: number) => {
      const zip = await JSZip.loadAsync(await umaAba(linhasSimples("Ana", "1")));
      for (let i = 0; i < extras; i++) zip.file(`extra/${i}`, "", { createFolders: false });
      return zip.generateAsync({ type: "nodebuffer" });
    };
    // 3 partes usadas pela planilha minima.
    assert.equal((await lerPlanilha(await com(490))).linhas.length, 1);
    await assert.rejects(lerPlanilha(await com(501)), { status: 400, message: /grande demais/ });
  });

  it("recusa zip64 (planilha de ate 5 MB nao precisa)", async () => {
    const bytes = comoZip64(await basica());
    // O jszip aceita o arquivo: a recusa e nossa.
    assert.ok((await JSZip.loadAsync(bytes)).file("xl/workbook.xml"));
    await assert.rejects(lerPlanilha(bytes), { status: 400, message: INVALIDO });
  });
});

describe("lerPlanilha: formato do arquivo", () => {
  it("elemento emendado dentro de outro e XML invalido, sem estourar a memoria", { timeout: 60_000 }, async () => {
    for (const trecho of [
      '<co<picture/>ls><col min="1" max="20000000" width="9"/></co<picture/>ls>',
      '<merge<picture/>Cells><mergeCell ref="C1:XFD1048576"/></merge<picture/>Cells>',
    ]) {
      const bytes = await adulterar(await basica(), "xl/worksheets/sheet1.xml", "<sheetData", trecho);
      assert.deepEqual(lerComPoucaMemoria(bytes), { status: 400, erro: INVALIDO });
    }
  });

  it("intervalos gigantes nao custam memoria", { timeout: 60_000 }, async () => {
    const bytes = await adulterar(
      await basica(),
      "xl/worksheets/sheet1.xml",
      "<sheetData",
      '<cols><col min="1" max="2000000000" width="9"/></cols>',
    );
    assert.deepEqual(lerComPoucaMemoria(bytes), { linhas: 2 });
  });

  it("muitas abas com a ultima coluna preenchida: so a primeira e lida", { timeout: 60_000 }, async () => {
    const abas = Array.from({ length: 489 }, (_, i) => ({
      alvo: `worksheets/sheet${i + 1}.xml`,
      arquivo: `xl/worksheets/sheet${i + 1}.xml`,
      linhas: i === 0 ? linhasSimples("Ana", "1") : `<row r="1">${celula("XFD1", "x")}</row>`,
    }));
    assert.deepEqual(lerComPoucaMemoria(await montar(abas)), { linhas: 1 });
  });

  it("segue a ordem do workbook e o alvo das relacoes, qualquer que seja o nome do arquivo", async () => {
    for (const alvo of ["worksheets/alunos.xml", "/xl/worksheets/alunos.xml", "./worksheets/alunos.xml"]) {
      const bytes = await montar([
        { alvo, arquivo: "xl/worksheets/alunos.xml", linhas: linhasSimples("Primeira", "1") },
        { alvo: "worksheets/sheet1.xml", arquivo: "xl/worksheets/sheet1.xml", linhas: linhasSimples("Segunda", "2") },
      ]);
      assert.deepEqual((await lerPlanilha(bytes)).linhas.map((l) => l.nome), ["Primeira"], alvo);
    }
  });

  it("pula abas ocultas e usa a primeira visivel", async () => {
    const abas = ["Oculta", "Muito oculta", "Visivel", "Outra"].map((nome, i) => ({
      alvo: `worksheets/sheet${i + 1}.xml`,
      arquivo: `xl/worksheets/sheet${i + 1}.xml`,
      linhas: linhasSimples(nome, `${i + 1}`),
    }));
    let bytes = await montar(abas);
    bytes = await adulterar(bytes, "xl/workbook.xml", ' r:id="rId1"', ' state="hidden"');
    bytes = await adulterar(bytes, "xl/workbook.xml", ' r:id="rId2"', ' state="veryHidden"');
    assert.deepEqual((await lerPlanilha(bytes)).linhas.map((l) => l.nome), ["Visivel"]);

    const todas = await adulterar(await montar(abas.slice(0, 1)), "xl/workbook.xml", ' r:id="rId1"', ' state="hidden"');
    await assert.rejects(lerPlanilha(todas), { status: 400, message: INVALIDO });
  });

  it("datas contadas de 1904 continuam valendo com o workbookPr de extensao", async () => {
    const linhas =
      `<row r="1">${celula("A1", "Nome")}${celula("B1", "RGM")}${celula("C1", "Periodo")}</row>` +
      `<row r="2">${celula("A2", "Ana")}${celula("B2", "1")}<c r="C2" s="0"><v>44561</v></c></row>`;
    let bytes = await umaAba(linhas);
    bytes = await adulterar(bytes, "xl/workbook.xml", "<sheets>", '<workbookPr date1904="1"/>');
    bytes = await adulterar(
      bytes,
      "xl/workbook.xml",
      "</workbook>",
      '<extLst><ext><x15:workbookPr xmlns:x15="urn:x15" chartTrackingRefBase="1"/></ext></extLst>',
    );
    const zip = await JSZip.loadAsync(bytes);
    zip.file("xl/styles.xml", `<styleSheet ${NS}><cellXfs><xf numFmtId="14"/></cellXfs></styleSheet>`);
    const r = await lerPlanilha(await zip.generateAsync({ type: "nodebuffer" }));
    assert.equal(r.linhas[0].periodo, "2026-01-01");
  });

  it("le textos compartilhados com formatacao e textos na propria celula, sem a fonetica", async () => {
    const textos =
      "<si><t>Nome</t></si><si><t>RGM</t></si>" +
      '<si><r><t>Ana </t></r><r><rPr><b/></rPr><t xml:space="preserve">Lima</t></r><rPh sb="0" eb="1"><t>FONETICA</t></rPh></si>';
    const linhas =
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
      '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>77</v></c></row>' +
      '<row r="3"><c r="A3" t="inlineStr"><is><r><t>Bia </t></r><r><t>Sá</t></r></is></c><c r="B3" t="str"><f>X</f><v>0088</v></c></row>' +
      // Sem r na linha e nas celulas; erro e booleano.
      '<row><c t="inlineStr"><is><t><![CDATA[Caio]]></t></is></c><c><v>99</v></c></row>' +
      '<row r="9"><c r="A9" t="e"><v>#N/A</v></c><c r="B9" t="b"><v>1</v></c></row>' +
      '<row r="10"/><row r="11"><c r="A11" s="0"/></row>';
    const r = await lerPlanilha(await umaAba(linhas, textos));
    assert.deepEqual(r.linhas.map((l) => [l.linha, l.nome, l.rgm]), [[2, "Ana Lima", "77"], [3, "Bia Sá", "0088"], [4, "Caio", "99"]]);
    assert.deepEqual(r.problemas, [{ linha: 9, motivo: "Sem nome." }]);
  });

  it("le arquivo com prefixos de namespace", async () => {
    const ns = 'xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
    const zip = new JSZip();
    zip.file(
      "xl/workbook.xml",
      `<x:workbook ${ns} xmlns:d="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><x:sheets><x:sheet name="A" sheetId="7" d:id="a"/></x:sheets></x:workbook>`,
    );
    zip.file("xl/_rels/workbook.xml.rels", '<p:Relationships><p:Relationship Id="a" Target="worksheets/s.xml"/></p:Relationships>');
    const c = (ref: string, v: string) => `<x:c r="${ref}" t="inlineStr"><x:is><x:t>${v}</x:t></x:is></x:c>`;
    zip.file(
      "xl/worksheets/s.xml",
      `<x:worksheet ${ns}><x:sheetData><x:row r="1">${c("A1", "Nome")}${c("B1", "RGM")}</x:row><x:row r="2">${c("A2", "Ana")}${c("B2", "5")}</x:row></x:sheetData></x:worksheet>`,
    );
    const r = await lerPlanilha(await zip.generateAsync({ type: "nodebuffer" }));
    assert.deepEqual(r.linhas.map((l) => [l.nome, l.rgm]), [["Ana", "5"]]);
  });

  it("so olha as 50 primeiras colunas", async () => {
    const linhas = `<row r="1">${celula("A1", "Nome")}${celula("AX1", "RGM")}</row><row r="2">${celula("A2", "Ana")}${celula("AX2", "1")}</row>`;
    assert.equal((await lerPlanilha(await umaAba(linhas))).linhas.length, 1);
    await assert.rejects(lerPlanilha(await umaAba(linhas.replace(/AX/g, "AY"))), { status: 400, message: /colunas Nome e RGM/ });
  });

  it("recusa DOCTYPE, aninhamento sem fim e marca com atributos demais", async () => {
    const base = await umaAba(linhasSimples("Ana", "1"));
    for (const trecho of [
      "<a>".repeat(100_000) + "</a>".repeat(100_000),
      `<a ${Array.from({ length: 1000 }, (_, i) => `a${i}="1"`).join(" ")}/>`,
    ]) {
      const bytes = await adulterar(base, "xl/worksheets/sheet1.xml", "<sheetData", trecho);
      await assert.rejects(lerPlanilha(bytes), { status: 400, message: INVALIDO });
    }
    const comDoctype = await adulterar(base, "xl/worksheets/sheet1.xml", "<worksheet", '<!DOCTYPE w [<!ENTITY a "b">]>');
    await assert.rejects(lerPlanilha(comDoctype), { status: 400, message: INVALIDO });
  });

  it("texto enorme repetido em muitas celulas nao trava", { timeout: 20_000 }, async () => {
    const textos = `<si><t>Nome</t></si><si><t>RGM</t></si><si><t>${"x".repeat(3 * 1024 * 1024)}</t></si>`;
    const linhas =
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
      Array.from({ length: 1000 }, () => '<row><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>2</v></c></row>').join("");
    const inicio = Date.now();
    const r = await lerPlanilha(await umaAba(linhas, textos));
    assert.equal(r.problemas.length, 1000);
    assert.ok(Date.now() - inicio < 3000);
  });

  it("o teto de 8 MB vale para a soma das partes lidas", async () => {
    const metade = " ".repeat(5 * 1024 * 1024);
    const bytes = await montar(
      [{ alvo: "worksheets/sheet1.xml", arquivo: "xl/worksheets/sheet1.xml", linhas: metade + linhasSimples("Ana", "1") }],
      `<si><t>${metade}</t></si>`,
    );
    await assert.rejects(lerPlanilha(bytes), { status: 400, message: /grande demais/ });
  });
});

describe("lerPlanilha", () => {
  it("reconhece cabecalhos com acento, maiusculas e sinonimos, em qualquer ordem", async () => {
    const r = await lerPlanilha(
      await xlsx([
        [" Matrícula ", "NOME COMPLETO", "WhatsApp", "E-mail", "CURSO", "Período", "Outra coluna"],
        ["007", "  Ana Lima ", "83999990000", "ana@exemplo.com", "ADS", "3º", "x"],
      ]),
    );
    assert.deepEqual(r.problemas, []);
    assert.deepEqual(r.linhas, [
      { linha: 2, nome: "Ana Lima", rgm: "007", telefone: "83999990000", email: "ana@exemplo.com", curso: "ADS", periodo: "3º" },
    ]);
  });

  it("mantem zeros do RGM e le numero, formula, texto rico e hiperlink pelo valor", async () => {
    const r = await lerPlanilha(
      await xlsx(
        [
          ["Aluno", "RGM", "Contato", "Email"],
          ["Numero", 38123456789],
          [{ richText: [{ text: "Texto " }, { text: "Rico" }] }, "000123", 83999990000, { text: "r@exemplo.com", hyperlink: "mailto:r@exemplo.com" }],
          [{ formula: 'CONCATENATE("Com ","Formula")', result: "Com Formula" }, { formula: "1+1", result: 4567 }],
          ["Formatado", 42],
        ],
        (p) => {
          p.getCell("B5").numFmt = "00000000";
        },
      ),
    );
    assert.deepEqual(r.problemas, []);
    assert.deepEqual(r.linhas.map((l) => [l.nome, l.rgm]), [
      ["Numero", "38123456789"],
      ["Texto Rico", "000123"],
      ["Com Formula", "4567"],
      ["Formatado", "00000042"],
    ]);
    assert.equal(r.linhas[1].telefone, "83999990000");
    assert.equal(r.linhas[1].email, "r@exemplo.com");
  });

  it("linhas ruins viram problema; contato invalido vira vazio; linha em branco e ignorada", async () => {
    const r = await lerPlanilha(
      await xlsx([
        CABECALHO,
        ["", "1"],
        ["Sem RGM", ""],
        [],
        ["Ok", "2", "9".repeat(30), "nao-e-email", "c".repeat(100), "3"],
        ["Repetido", "2"],
        ["Data", new Date("2026-01-01")],
        ["Quebrado", 12.5],
        ["Gigante", 1e22],
        ["n".repeat(121), "3"],
        ["Longo", "r".repeat(41)],
        ["Nu\nlo", "4"],
      ]),
    );
    assert.deepEqual(r.problemas.map((p) => p.linha), [2, 3, 6, 7, 8, 9, 10, 11]);
    assert.match(r.problemas[2].motivo, /repetido/i);
    assert.deepEqual(r.linhas[0], { linha: 5, nome: "Ok", rgm: "2", telefone: null, email: null, curso: null, periodo: "3" });
    assert.equal(r.linhas.length, 2);
    assert.equal(r.linhas[1].nome, "Nu lo");
  });

  it("exige as colunas Nome e RGM na primeira linha", async () => {
    await assert.rejects(lerPlanilha(await xlsx([["Nome", "Curso"], ["Ana", "ADS"]])), { status: 400 });
    await assert.rejects(lerPlanilha(await xlsx([])), { status: 400 });
  });

  it("recusa o que nao e Excel, inclusive zip qualquer e xlsx quebrado", async () => {
    const outroZip = await new JSZip().file("a.txt", "oi").generateAsync({ type: "nodebuffer" });
    const quebrado = await JSZip.loadAsync(await basica());
    quebrado.file("xl/workbook.xml", "<workbook><sheets>");
    for (const bytes of [
      Buffer.alloc(0),
      Buffer.from("nome,rgm\nAna,1"),
      Buffer.from("PK\u0003\u0004lixo"),
      outroZip,
      await quebrado.generateAsync({ type: "nodebuffer" }),
      (await basica()).subarray(0, 500),
    ]) {
      await assert.rejects(lerPlanilha(bytes), { status: 400, message: INVALIDO });
    }
  });

  it("recusa zip que infla alem de 8 MB sem ler tudo", async () => {
    const zip = await JSZip.loadAsync(await basica());
    const xml = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
    zip.file("xl/worksheets/sheet1.xml", xml.replace("<sheetData", " ".repeat(9 * 1024 * 1024) + "<sheetData"));
    const bomba = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    assert.ok(bomba.length < 1024 * 1024);
    await assert.rejects(lerPlanilha(bomba), { status: 400, message: /grande demais/ });
  });

  it("ignora mesclagens, validacoes e nomes definidos com intervalos gigantes (nada e expandido)", async () => {
    let bytes = await adulterar(
      await basica(),
      "xl/worksheets/sheet1.xml",
      "<pageMargins",
      '<mergeCells count="1"><mergeCell ref="H1:XFD1048576"/></mergeCells>' +
        '<dataValidations count="1"><dataValidation type="list" sqref="A1:XFD1048576"><formula1>"a"</formula1></dataValidation></dataValidations>',
    );
    bytes = await adulterar(
      bytes,
      "xl/workbook.xml",
      "<calcPr",
      "<definedNames><definedName name=\"tudo\">Lista!$A$1:$XFD$1048576</definedName></definedNames>",
    );
    const r = await lerPlanilha(bytes);
    assert.deepEqual(r.linhas.map((l) => l.rgm), ["001", "002"]);
  });

  it("ignora <cols> gigante", { timeout: 20_000 }, async () => {
    const base = await xlsx([["Nome", "RGM"], ["Ana", "001"]]);
    const bytes = await adulterar(base, "xl/worksheets/sheet1.xml", "<sheetData", '<cols><col min="1" max="20000000" width="9"/></cols>');
    const inicio = Date.now();
    assert.equal((await lerPlanilha(bytes)).linhas.length, 1);
    assert.ok(Date.now() - inicio < 3000);
  });

  it("le so a aba apontada pelo workbook, nao arquivos de nome parecido", { timeout: 20_000 }, async () => {
    const zip = await JSZip.loadAsync(await basica());
    const xml = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
    const ruim = xml.replace("<sheetData", '<cols><col min="1" max="20000000" width="9"/></cols><sheetData').replace(/Ana Lima/g, "x");
    for (const nome of ["xl/worksheets/sheet1.xmlx", "a/xl/worksheets/sheet1.xml"]) zip.file(nome, ruim);
    const inicio = Date.now();
    const r = await lerPlanilha(await zip.generateAsync({ type: "nodebuffer" }));
    assert.deepEqual(r.linhas.map((l) => l.rgm), ["001", "002"]);
    assert.ok(Date.now() - inicio < 3000);
  });

  it("le a parte gravada com barra no comeco do nome", { timeout: 20_000 }, async () => {
    const zip = await JSZip.loadAsync(await basica());
    const xml = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
    zip.remove("xl/worksheets/sheet1.xml");
    zip.file("/xl/worksheets/sheet1.xml", xml.replace("<sheetData", '<cols><col min="1" max="20000000" width="9"/></cols><sheetData'));
    const inicio = Date.now();
    assert.equal((await lerPlanilha(await zip.generateAsync({ type: "nodebuffer" }))).linhas.length, 2);
    assert.ok(Date.now() - inicio < 3000);
  });

  it("le planilha com link, imagem, tabela, comentario e largura de coluna", async () => {
    const livro = new ExcelJS.Workbook();
    const p = livro.addWorksheet("Lista");
    p.columns = [{ width: 30 }, { width: 12 }, { width: 30 }];
    p.addTable({
      name: "T",
      ref: "A1",
      columns: [{ name: "Nome" }, { name: "RGM" }, { name: "Email" }],
      rows: [["Ana", "001", "a@exemplo.com"]],
    });
    p.getCell("C2").value = { text: "a@exemplo.com", hyperlink: "mailto:a@exemplo.com" };
    p.getCell("A2").note = "obs";
    const imagem = livro.addImage({ base64: "iVBORw0KGgo=", extension: "png" });
    p.addImage(imagem, "E1:F3");
    const r = await lerPlanilha(Buffer.from(await livro.xlsx.writeBuffer()));
    assert.deepEqual(r.linhas.map((l) => [l.nome, l.rgm, l.email]), [["Ana", "001", "a@exemplo.com"]]);
  });

  it("recusa linha numerada alem de 20000, sem travar", { timeout: 20_000 }, async () => {
    for (const numero of ["20001", "1000000000"]) {
      const bytes = await adulterar(
        await basica(),
        "xl/worksheets/sheet1.xml",
        "</sheetData>",
        `<row r="${numero}"><c r="A${numero}" t="str"><v>Longe</v></c></row>`,
      );
      const inicio = Date.now();
      await assert.rejects(lerPlanilha(bytes), { status: 400, message: /20000/ });
      assert.ok(Date.now() - inicio < 3000, numero);
    }
  });

  it("RGM em texto com cara de numero convertido e invalido", async () => {
    const r = await lerPlanilha(
      await xlsx([["Nome", "RGM"], ["A", "3,8E+10"], ["B", "3.81e10"], ["C", "123.0"], ["D", "123,00"], ["E", "12.345-6"]]),
    );
    assert.deepEqual(r.problemas.map((p) => [p.linha, p.motivo]), [2, 3, 4, 5].map((n) => [n, "RGM invalido."]));
    assert.deepEqual(r.linhas.map((l) => l.rgm), ["12.345-6"]);
  });

  it("le uma planilha de cada vez, e uma falha nao trava a fila", async () => {
    const grande = await xlsx([["Nome", "RGM"], ...Array.from({ length: 1000 }, (_, i) => [`P ${i}`, `${i}`])]);
    const pequena = await basica();
    const ordem: string[] = [];
    const ler = (nome: string, bytes: Buffer) => lerPlanilha(bytes).finally(() => ordem.push(nome));
    const rs = await Promise.allSettled([ler("grande", grande), ler("lixo", Buffer.from("x")), ler("pequena", pequena)]);
    assert.deepEqual(ordem, ["grande", "lixo", "pequena"]);
    assert.deepEqual(rs.map((r) => r.status), ["fulfilled", "rejected", "fulfilled"]);
  });

  it("aceita 1000 linhas de dados e recusa 1001", async () => {
    const gerar = (n: number) => xlsx([["Nome", "RGM"], ...Array.from({ length: n }, (_, i) => [`P ${i}`, `${i}`])]);
    assert.equal((await lerPlanilha(await gerar(1000))).linhas.length, 1000);
    await assert.rejects(lerPlanilha(await gerar(1001)), { status: 400, message: /1000 linhas/ });
  });
});

describe("rotas /admin-turma", () => {
  beforeEach(async () => {
    await chamar("DELETE", A, { token: admin });
  });

  it("so administrador acessa", async () => {
    const planilha = await basica();
    const rotas: [string, string][] = [
      ["GET", A],
      ["POST", `${A}/candidatos`],
      ["POST", `${A}/reuniao`],
      ["PUT", `${A}/candidatos/x`],
      ["DELETE", A],
    ];
    for (const [metodo, rota] of rotas) {
      const corpo = metodo === "GET" ? undefined : planilha;
      assert.equal((await chamarBruto(metodo, rota, { corpo })).status, 401, `${metodo} ${rota}`);
      const r = await chamarBruto(metodo, rota, { token: aluno, corpo });
      assert.equal(r.status, 403, `${metodo} ${rota}`);
      assert.equal(r.corpo.candidatos, undefined);
    }
    assert.equal(await prisma.turmaSelecao.count(), 0);
  });

  it("sem selecao aberta", async () => {
    const r = await chamar("GET", A, { token: admin });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.equal(r.corpo.selecao, null);
    assert.deepEqual(r.corpo.candidatos, []);
    assert.equal((await enviar("reuniao", await basica())).status, 404);
  });

  it("cria a selecao na ordem da planilha, sem criar contas; segunda planilha de candidatos da 409", async () => {
    const contas = await prisma.usuario.count();
    const r = await enviar("candidatos", await xlsx([CABECALHO, ["Zeca", "900"], ["Ana", "100"], ["", "5"]]));
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.equal(r.corpo.lidos, 2);
    assert.deepEqual(r.corpo.problemas.map((p: any) => p.linha), [4]);
    const estado = await ver();
    assert.equal(estado.selecao.reuniaoEnviada, false);
    assert.ok(estado.selecao.id && estado.selecao.criadaEm);
    assert.deepEqual(estado.candidatos.map((c: any) => c.nome), ["Zeca", "Ana"]);
    assert.equal(estado.candidatos[0].presente, false);
    assert.equal(estado.candidatos[0].conta, null);
    assert.equal(await prisma.usuario.count(), contas);

    assert.equal((await enviar("candidatos", await basica())).status, 409);
    assert.equal((await ver()).candidatos.length, 2);
  });

  it("dois envios ao mesmo tempo: um cria, o outro recebe 409", async () => {
    const planilha = await basica();
    const rs = await Promise.all([enviar("candidatos", planilha), enviar("candidatos", planilha)]);
    assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409]);
    assert.equal(await prisma.turmaCandidato.count(), 2);
  });

  it("planilha sem nenhum candidato valido nao abre selecao", async () => {
    const r = await enviar("candidatos", await xlsx([CABECALHO, ["", "1"]]));
    assert.equal(r.status, 200);
    assert.equal(r.corpo.lidos, 0);
    assert.equal(r.corpo.problemas.length, 1);
    assert.equal((await ver()).selecao, null);
  });

  it("recusa arquivo invalido, tipo de conteudo errado e acima de 5 MB", async () => {
    const lixo = await enviar("candidatos", Buffer.from("isto nao e um excel"));
    assert.equal(lixo.status, 400);
    assert.equal(lixo.corpo.erro, INVALIDO);
    const json = await chamar("POST", `${A}/candidatos`, { token: admin, corpo: { a: 1 } });
    assert.equal(json.status, 400);
    assert.equal(json.corpo.erro, INVALIDO);
    assert.equal((await enviar("candidatos", Buffer.alloc(5 * 1024 * 1024 + 1))).status, 413);
    assert.equal((await ver()).selecao, null);
  });

  it("segunda planilha cruza pelo RGM, preserva os dias e pode ser reenviada", async () => {
    await enviar("candidatos", await xlsx([CABECALHO, ["Ana", "001"], ["Bia", "002"]]));
    const ana = await porRgm("001");
    await chamar("PUT", `${A}/candidatos/${ana.uuid}`, {
      token: admin,
      corpo: { diaPedido1: "SEGUNDA", diaPedido2: "TERCA", robotica: true },
    });

    const reuniao = await xlsx([["RGM", "Nome"], ["001", "Ana outra grafia"], ["777", "Novo"], ["", "Sem"]]);
    const r = await enviar("reuniao", reuniao);
    assert.equal(r.status, 200);
    assert.deepEqual(
      { ...r.corpo, problemas: r.corpo.problemas.length },
      { presentes: 2, faltaram: 1, novos: 1, problemas: 1 },
    );
    let estado = await ver();
    assert.equal(estado.selecao.reuniaoEnviada, true);
    assert.deepEqual(
      estado.candidatos.map((c: any) => [c.nome, c.presente, c.soNaReuniao]),
      [["Ana", true, false], ["Bia", false, false], ["Novo", true, true]],
    );
    assert.equal(estado.candidatos[0].diaPedido1, "SEGUNDA");
    assert.equal(estado.candidatos[0].robotica, true);

    const de_novo = await enviar("reuniao", await xlsx([["RGM", "Nome"], ["001", "Ana"], ["002", "Bia"], ["777", "Novo"]]));
    assert.deepEqual([de_novo.corpo.presentes, de_novo.corpo.faltaram, de_novo.corpo.novos], [3, 0, 0]);
    estado = await ver();
    assert.equal(estado.candidatos.length, 3);
    assert.equal(estado.candidatos[0].diaPedido2, "TERCA");
    assert.equal(estado.candidatos[2].soNaReuniao, true);

    // Planilha sem ninguem valido nao pode marcar todo mundo como ausente.
    assert.equal((await enviar("reuniao", await xlsx([["RGM", "Nome"]]))).status, 400);
    assert.equal((await ver()).candidatos.filter((c: any) => c.presente).length, 3);
  });

  it("reuniao casa RGM que so difere por zeros a esquerda e guarda a forma com zeros", async () => {
    await enviar("candidatos", await xlsx([["Nome", "RGM"], ["Curto", "123"], ["Longo", "00456"], ["Um", "07"], ["Dois", "007"]]));
    const curto = await porRgm("123");
    await chamar("PUT", `${A}/candidatos/${curto.uuid}`, { token: admin, corpo: { diaPedido1: "SEGUNDA" } });

    const r = await enviar("reuniao", await xlsx([["Nome", "RGM"], ["Curto", "000123"], ["Longo", "456"], ["Sete", "7"]]));
    assert.equal(r.status, 200);
    // "7" bate com "07" e "007": ambiguo, entra como pessoa nova.
    assert.deepEqual([r.corpo.presentes, r.corpo.faltaram, r.corpo.novos], [3, 2, 1]);
    const estado = await ver();
    assert.deepEqual(
      estado.candidatos.map((c: any) => [c.nome, c.rgm, c.presente]),
      [["Curto", "000123", true], ["Longo", "00456", true], ["Um", "07", false], ["Dois", "007", false], ["Sete", "7", true]],
    );
    assert.equal(estado.candidatos[0].uuid, curto.uuid);
    assert.equal(estado.candidatos[0].diaPedido1, "SEGUNDA");
  });

  it("duas linhas da reuniao para o mesmo candidato por zeros: so a exata casa", async () => {
    await enviar("candidatos", await xlsx([["Nome", "RGM"], ["Ana", "55"]]));
    const r = await enviar("reuniao", await xlsx([["Nome", "RGM"], ["X", "055"], ["Y", "0055"]]));
    assert.deepEqual([r.corpo.presentes, r.corpo.faltaram, r.corpo.novos], [2, 1, 2]);
    assert.equal((await porRgm("55")).presente, false);
  });

  it("corrige candidato a mao e valida os campos", async () => {
    await enviar("candidatos", await basica());
    const { uuid } = await porRgm("001");
    const put = (corpo: unknown, id = uuid) => chamar("PUT", `${A}/candidatos/${id}`, { token: admin, corpo });

    const ok = await put({ presente: true, diaPedido1: "SEGUNDA", diaPedido2: "TERCA", diaAula: "QUINTA", robotica: true, horarioRobotica: "H15" });
    assert.equal(ok.status, 200);
    assert.equal(ok.corpo.diaAula, "QUINTA");
    assert.equal(ok.corpo.horarioRobotica, "H15");

    for (const corpo of [
      { diaPedido1: "SEXTA" },
      { diaAula: "SEXTA" },
      { diaPedido2: "SEGUNDA" },
      { horarioRobotica: "H14" },
      { robotica: false, horarioRobotica: "H15" },
      { nome: "Outro" },
      {},
    ]) {
      assert.equal((await put(corpo)).status, 400, JSON.stringify(corpo));
    }
    assert.equal((await put({ presente: true }, "nao-existe")).status, 404);

    assert.equal((await put({ robotica: false })).corpo.horarioRobotica, null);
    // Repetir a mesma opcao mantem o dia escolhido; trocar a opcao desfaz.
    assert.equal((await put({ diaPedido1: "SEGUNDA" })).corpo.diaAula, "QUINTA");
    assert.equal((await put({ diaPedido1: "QUARTA" })).corpo.diaAula, null);
    assert.equal((await put({ diaPedido1: null })).corpo.diaPedido1, null);
  });

  it("indica a conta existente e conta as vagas com os ativos fora da selecao", async () => {
    const senha = "x";
    await prisma.usuario.createMany({
      data: [
        { nome: "Ativo fora", rgm: "v-fora", senha, diaAula: "SEGUNDA", horarioRobotica: "H15" },
        { nome: "Arquivado fora", rgm: "v-arq-fora", senha, diaAula: "SEGUNDA", arquivado: true },
        { nome: "Outro horario", rgm: "v-h14", senha, horarioRobotica: "H14" },
        { nome: "Ativo na lista", rgm: "v-ativo", senha, diaAula: "TERCA" },
        { nome: "Arquivado", rgm: "v-arq", senha, arquivado: true },
        { nome: "Admin", rgm: "v-adm", senha, eAdmin: true },
      ],
    });
    await enviar("candidatos", await xlsx([["Nome", "RGM"], ["A", "v-ativo"], ["B", "v-arq"], ["C", "v-adm"], ["D", "v-novo"]]));
    let estado = await ver();
    assert.deepEqual(estado.candidatos.map((c: any) => c.conta), ["ativa", "arquivada", "admin", null]);
    // Quem esta na lista mas nao esta presente continua ocupando a propria vaga.
    assert.equal(estado.vagas.dias.TERCA.usadas, 1);
    assert.equal(estado.vagas.dias.SEGUNDA.usadas, 1);
    assert.equal(estado.vagas.dias.SEGUNDA.limite, 15);
    assert.equal(estado.vagas.dias.SEXTA, undefined);
    assert.equal(estado.vagas.robotica.usadas, 1);
    assert.ok(estado.vagas.robotica.limite > 0);

    for (const c of estado.candidatos) {
      await chamar("PUT", `${A}/candidatos/${c.uuid}`, {
        token: admin,
        corpo: { presente: true, diaAula: "SEGUNDA", robotica: true, horarioRobotica: "H15" },
      });
    }
    estado = await ver();
    // 1 de fora + 3 presentes (o admin nao recebe dias).
    assert.equal(estado.vagas.dias.SEGUNDA.usadas, 4);
    assert.equal(estado.vagas.dias.TERCA.usadas, 0);
    assert.equal(estado.vagas.robotica.usadas, 4);
  });

  it("descartar apaga selecao e candidatos", async () => {
    await enviar("candidatos", await basica());
    assert.equal((await chamar("DELETE", A, { token: admin })).status, 204);
    assert.equal(await prisma.turmaSelecao.count(), 0);
    assert.equal(await prisma.turmaCandidato.count(), 0);
    assert.equal((await enviar("candidatos", await basica())).status, 200);
  });
});

type Dia = "SEGUNDA" | "TERCA" | "QUARTA" | "QUINTA";
type Cand = {
  rgm: string;
  nome?: string;
  presente?: boolean;
  diaPedido1?: Dia | null;
  diaPedido2?: Dia | null;
  diaAula?: Dia | null;
  robotica?: boolean;
  horarioRobotica?: "H15" | null;
  telefone?: string;
  email?: string;
};

/** Abre a selecao direto no banco, na ordem dada; por padrao presente e com segunda/terca. */
async function abrir(candidatos: Cand[]) {
  await prisma.turmaSelecao.create({
    data: {
      candidatos: {
        createMany: {
          data: candidatos.map((c, i) => ({
            ordem: i + 1,
            nome: `Pessoa ${c.rgm}`,
            presente: true,
            diaPedido1: "SEGUNDA" as const,
            diaPedido2: "TERCA" as const,
            ...c,
          })),
        },
      },
    },
  });
}

const contaDeAluno = (rgm: string, extra: Record<string, unknown> = {}) =>
  prisma.usuario.create({ data: { nome: `Conta ${rgm}`, rgm, senha: "x", ...extra } });
const ocupar = (qtd: number, extra: Record<string, unknown>, prefixo = "oc") =>
  prisma.usuario.createMany({
    data: Array.from({ length: qtd }, (_, i) => ({
      nome: "Ocupa",
      rgm: `${prefixo}-${JSON.stringify(extra)}-${i}`,
      senha: "x",
      ...extra,
    })),
  });
const serie = (qtd: number, extra: Partial<Cand> = {}) =>
  Array.from({ length: qtd }, (_, i) => ({ rgm: `s${String(i + 1).padStart(2, "0")}`, ...extra }));
const distribuir = () => chamar("POST", `${A}/distribuir`, { token: admin });
const confirmar = () => chamar("POST", `${A}/confirmar`, { token: admin });
const login = (rgm: string, senha: string) => chamar("POST", "/auth/login", { corpo: { rgm, senha } });

/** Apaga a selecao e as contas criadas por testes anteriores (mantem admin e aluno do arquivo). */
async function zerar() {
  await prisma.turmaSelecao.deleteMany();
  const fixos = [admin, aluno].map((t) => JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString()).sub);
  await prisma.usuario.deleteMany({ where: { uuid: { notIn: fixos } } });
}

describe("distribuir a turma", () => {
  beforeEach(zerar);

  it("so admin, sem cache, 404 sem selecao", async () => {
    for (const rota of ["distribuir", "confirmar"]) {
      assert.equal((await chamar("POST", `${A}/${rota}`)).status, 401);
      assert.equal((await chamar("POST", `${A}/${rota}`, { token: aluno })).status, 403);
      const r = await chamar("POST", `${A}/${rota}`, { token: admin });
      assert.equal(r.status, 404);
      assert.equal(r.headers.get("cache-control"), "no-store");
    }
  });

  it("16 no mesmo dia: 15 ficam na 1a opcao e a 16a vai para a 2a, na ordem da planilha", async () => {
    await abrir(serie(16));
    const r = await distribuir();
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.deepEqual(r.corpo, { alocados: 16, aDecidir: [], semOpcoes: [] });
    const estado = await ver();
    assert.deepEqual(
      estado.candidatos.map((c: any) => c.diaAula),
      [...Array(15).fill("SEGUNDA"), "TERCA"],
    );
    assert.equal(estado.vagas.dias.SEGUNDA.usadas, 15);
  });

  it("as duas opcoes cheias: a decidir, sem mandar para dia nao pedido", async () => {
    await ocupar(15, { diaAula: "SEGUNDA" });
    await ocupar(15, { diaAula: "TERCA" });
    await abrir([{ rgm: "c1", nome: "Caio" }]);
    const r = await distribuir();
    assert.equal(r.corpo.alocados, 0);
    assert.equal(r.corpo.aDecidir.length, 1);
    assert.equal(r.corpo.aDecidir[0].nome, "Caio");
    assert.ok(r.corpo.aDecidir[0].uuid);
    assert.match(r.corpo.aDecidir[0].motivo, /dia/);
    assert.equal((await porRgm("c1")).diaAula, null);
  });

  it("vagas contam os ativos fora da selecao; arquivados nao; ativo da lista conta pelo marcado", async () => {
    await ocupar(14, { diaAula: "SEGUNDA" });
    await ocupar(5, { diaAula: "SEGUNDA", arquivado: true });
    await contaDeAluno("na-lista", { diaAula: "SEGUNDA" });
    await abrir([{ rgm: "na-lista" }, { rgm: "novo" }]);
    await distribuir();
    assert.equal((await porRgm("na-lista")).diaAula, "SEGUNDA");
    assert.equal((await porRgm("novo")).diaAula, "TERCA");
  });

  it("escolha manual passa do limite e a distribuicao nao a desfaz", async () => {
    await ocupar(15, { diaAula: "SEGUNDA" });
    await abrir([
      { rgm: "m1" },
      { rgm: "m2", diaAula: "SEGUNDA" },
      { rgm: "m3", diaAula: "QUINTA" },
    ]);
    for (let vez = 0; vez < 2; vez++) {
      const r = await distribuir();
      assert.deepEqual(r.corpo, { alocados: 3, aDecidir: [], semOpcoes: [] });
      assert.deepEqual((await ver()).candidatos.map((c: any) => c.diaAula), ["TERCA", "SEGUNDA", "QUINTA"]);
    }
    assert.equal((await ver()).vagas.dias.SEGUNDA.usadas, 16);
  });

  it("escolha manual de quem vem depois ja ocupa a vaga antes de distribuir os anteriores", async () => {
    await ocupar(14, { diaAula: "SEGUNDA" });
    await abrir([{ rgm: "a1" }, { rgm: "a2", diaAula: "SEGUNDA" }]);
    await distribuir();
    assert.deepEqual((await ver()).candidatos.map((c: any) => c.diaAula), ["TERCA", "SEGUNDA"]);
  });

  it("ausentes ficam de fora e quem nao tem as duas opcoes vai para semOpcoes", async () => {
    await abrir([
      { rgm: "f1", presente: false },
      { rgm: "f2", diaPedido2: null },
      { rgm: "f3", diaPedido1: null, diaPedido2: null },
    ]);
    const r = await distribuir();
    assert.equal(r.corpo.alocados, 0);
    assert.deepEqual(r.corpo.aDecidir, []);
    assert.deepEqual(r.corpo.semOpcoes.map((p: any) => p.nome), ["Pessoa f2", "Pessoa f3"]);
    assert.deepEqual((await ver()).candidatos.map((c: any) => c.diaAula), [null, null, null]);
  });

  it("robotica as 15h tem 8 vagas; o 9o fica a decidir", async () => {
    assert.equal(env.capacidadeMaximaRobotica, 8);
    await contaDeAluno("antigo-h14", { horarioRobotica: "H14", interesseRobotica: true });
    await abrir(serie(9, { robotica: true }));
    const r = await distribuir();
    assert.equal(r.corpo.alocados, 9);
    assert.equal(r.corpo.aDecidir.length, 1);
    assert.equal(r.corpo.aDecidir[0].nome, "Pessoa s09");
    assert.match(r.corpo.aDecidir[0].motivo, /robotica/i);
    const estado = await ver();
    assert.deepEqual(estado.candidatos.map((c: any) => c.horarioRobotica), [...Array(8).fill("H15"), null]);
    assert.deepEqual(estado.vagas.robotica, { usadas: 8, limite: 8 });
  });
});

describe("confirmar a turma", () => {
  beforeEach(async () => {
    ganchosConfirmacao.antesDeCriarConta = undefined;
    await zerar();
  });
  after(() => {
    ganchosConfirmacao.antesDeCriarConta = undefined;
  });

  it("cria, reativa, atualiza, ignora admin e apaga os candidatos", async () => {
    const hash = await hashSenha("senha-antiga-123");
    await contaDeAluno("arq", {
      senha: hash,
      senhaAlterada: true,
      arquivado: true,
      arquivadoEm: new Date(),
      telefone: "111",
      frequencia: 4,
    });
    await contaDeAluno("ativo", {
      senha: hash,
      senhaAlterada: true,
      diaAula: "QUINTA",
      interesseRobotica: true,
      horarioRobotica: "H14",
    });
    const adm = await contaDeAluno("chefe", { senha: hash, eAdmin: true });
    await abrir([
      { rgm: "novo", nome: "Nova Pessoa", telefone: "83 9999", email: "n@x.com", diaAula: "SEGUNDA", robotica: true, horarioRobotica: "H15" },
      { rgm: "arq", nome: "Outro nome", telefone: "222", email: "volta@x.com", diaAula: "TERCA" },
      { rgm: "ativo", nome: "Outro nome", diaAula: "QUARTA" },
      { rgm: "chefe", diaPedido1: null, diaPedido2: null },
      { rgm: "faltou", presente: false },
    ]);

    const r = await confirmar();
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.deepEqual(r.corpo.ignoradas, [{ rgm: "chefe", motivo: "conta de administrador" }]);
    const [novo, arq, ativo] = r.corpo.pessoas;
    assert.equal(r.corpo.pessoas.length, 3);
    const senha = novo.senhaTemporaria as string;
    assert.equal(senha, "nov@novo");
    assert.deepEqual(
      { ...novo, senhaTemporaria: undefined },
      { nome: "Nova Pessoa", rgm: "novo", telefone: "83 9999", email: "n@x.com", tipo: "criada", diaAula: "SEGUNDA", horarioRobotica: "H15", senhaTemporaria: undefined },
    );
    assert.deepEqual(arq, { nome: "Conta arq", rgm: "arq", telefone: "111", email: "volta@x.com", tipo: "reativada", diaAula: "TERCA", horarioRobotica: null });
    assert.deepEqual(ativo, { nome: "Conta ativo", rgm: "ativo", telefone: null, email: null, tipo: "atualizada", diaAula: "QUARTA", horarioRobotica: "H14" });

    const u = await prisma.usuario.findUniqueOrThrow({ where: { rgm: "novo" } });
    assert.equal(u.senhaAlterada, false);
    assert.equal(u.eAdmin, false);
    assert.notEqual(u.senha, senha);
    assert.deepEqual(
      [u.diaPedido1, u.diaPedido2, u.diaAula, u.origemDiaAula, u.interesseRobotica, u.horarioRoboticaPedido, u.horarioRobotica, u.origemHorarioRobotica],
      ["SEGUNDA", "TERCA", "SEGUNDA", "PRIMEIRA_OPCAO", true, "H15", "H15", "PEDIDO"],
    );
    assert.equal((await login("novo", senha)).status, 403);
    assert.equal((await chamar("POST", "/auth/login", { corpo: { rgm: "novo", senha, confirmacao: "n@x.com" } })).status, 200);

    const volta = await prisma.usuario.findUniqueOrThrow({ where: { rgm: "arq" } });
    assert.deepEqual(
      [volta.arquivado, volta.arquivadoEm, volta.diaAula, volta.origemDiaAula, volta.senha, volta.senhaAlterada, volta.frequencia],
      [false, null, "TERCA", "SEGUNDA_OPCAO", hash, true, 4],
    );
    assert.ok(volta.faltasDesde);

    const segue = await prisma.usuario.findUniqueOrThrow({ where: { rgm: "ativo" } });
    assert.deepEqual(
      [segue.nome, segue.senha, segue.senhaAlterada, segue.diaAula, segue.origemDiaAula, segue.interesseRobotica, segue.horarioRobotica],
      ["Conta ativo", hash, true, "QUARTA", "REALOCADO", true, "H14"],
    );
    assert.ok(segue.faltasDesde);

    assert.deepEqual(await prisma.usuario.findUniqueOrThrow({ where: { uuid: adm.uuid } }), adm);
    assert.equal(await prisma.usuario.count({ where: { rgm: "faltou" } }), 0);
    assert.equal(await prisma.turmaSelecao.count(), 0);
    assert.equal(await prisma.turmaCandidato.count(), 0);
    assert.ok(!JSON.stringify(await ver()).includes(senha));
  });

  it("409 com a lista do que falta, sem gravar nada", async () => {
    await abrir([
      { rgm: "ok", diaAula: "SEGUNDA" },
      { rgm: "sem", nome: "Sem Opcoes", diaPedido2: null, diaAula: "SEGUNDA" },
      { rgm: "dec", nome: "A Decidir", robotica: true },
      { rgm: "faltou", presente: false, diaPedido1: null, diaPedido2: null },
    ]);
    const r = await confirmar();
    assert.equal(r.status, 409);
    assert.deepEqual(
      r.corpo.pendencias.map((p: any) => [p.nome, p.falta]),
      [
        ["Sem Opcoes", ["opcoes de dia"]],
        ["A Decidir", ["dia", "robotica"]],
      ],
    );
    assert.ok(r.corpo.pendencias.every((p: any) => p.uuid));
    assert.match(r.corpo.erro, /Sem Opcoes/);
    assert.match(r.corpo.erro, /A Decidir/);
    assert.equal(await prisma.usuario.count({ where: { rgm: "ok" } }), 0);
    assert.equal(await prisma.turmaCandidato.count(), 4);
  });

  it("ninguem presente para confirmar: 409 e a selecao continua", async () => {
    await abrir([{ rgm: "faltou", presente: false }]);
    assert.equal((await confirmar()).status, 409);
    assert.equal(await prisma.turmaCandidato.count(), 1);
  });

  it("falha no meio nao deixa metade da turma", async () => {
    await contaDeAluno("arq", { arquivado: true, arquivadoEm: new Date() });
    await abrir([
      { rgm: "arq", diaAula: "SEGUNDA" },
      { rgm: "um", diaAula: "SEGUNDA" },
      { rgm: "dois", diaAula: "SEGUNDA" },
    ]);
    ganchosConfirmacao.antesDeCriarConta = (rgm) => {
      if (rgm === "dois") throw new Error("falha simulada");
    };
    assert.equal((await confirmar()).status, 500);
    assert.equal(await prisma.usuario.count({ where: { rgm: { in: ["um", "dois"] } } }), 0);
    assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { rgm: "arq" } })).arquivado, true);
    assert.equal(await prisma.turmaCandidato.count(), 3);

    ganchosConfirmacao.antesDeCriarConta = undefined;
    assert.equal((await confirmar()).status, 200);
  });

  it("confirmar duas vezes ao mesmo tempo: uma conclui, a outra recebe 404", async () => {
    await abrir([{ rgm: "d1", diaAula: "SEGUNDA" }, { rgm: "d2", diaAula: "TERCA" }]);
    const rs = await Promise.all([confirmar(), confirmar()]);
    assert.deepEqual(rs.map((r) => r.status).sort(), [200, 404]);
    assert.equal(await prisma.usuario.count({ where: { rgm: { in: ["d1", "d2"] } } }), 2);
    const feita = rs.find((r) => r.status === 200)!.corpo.pessoas[0];
    assert.equal((await login("d1", feita.senhaTemporaria)).status, 200);
    assert.equal((await confirmar()).status, 404);
  });

  it("conta criada por outra via no meio: refaz sem 500 e sem metade", async () => {
    await abrir([{ rgm: "um", diaAula: "SEGUNDA" }, { rgm: "corrida", diaAula: "TERCA" }]);
    ganchosConfirmacao.antesDeCriarConta = async (rgm) => {
      if (rgm !== "corrida") return;
      ganchosConfirmacao.antesDeCriarConta = undefined;
      await contaDeAluno("corrida");
    };
    const r = await confirmar();
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.deepEqual(r.corpo.pessoas.map((p: any) => [p.rgm, p.tipo]), [["um", "criada"], ["corrida", "atualizada"]]);
    assert.equal(r.corpo.pessoas[1].senhaTemporaria, undefined);
    assert.equal((await login("um", r.corpo.pessoas[0].senhaTemporaria)).status, 200);
  });
});

describe("zeros a esquerda no RGM", () => {
  beforeEach(zerar);

  it("casa a unica conta que so difere por zeros e mantem o RGM dela", async () => {
    await contaDeAluno("007", { arquivado: true, arquivadoEm: new Date() });
    await contaDeAluno("42", { diaAula: "SEGUNDA" });
    await abrir([{ rgm: "7", diaAula: "SEGUNDA" }, { rgm: "0042", diaAula: "TERCA" }]);
    const estado = await ver();
    assert.deepEqual(estado.candidatos.map((c: any) => c.conta), ["arquivada", "ativa"]);
    // A conta "42" conta pelo que foi marcado na selecao, nao pelo dia antigo.
    assert.equal(estado.vagas.dias.SEGUNDA.usadas, 1);
    assert.equal(estado.vagas.dias.TERCA.usadas, 1);

    const r = await confirmar();
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.deepEqual(r.corpo.pessoas.map((p: any) => [p.rgm, p.tipo]), [["007", "reativada"], ["42", "atualizada"]]);
    assert.equal(await prisma.usuario.count({ where: { rgm: { in: ["7", "0042"] } } }), 0);
  });

  it("o RGM exato tem preferencia sobre o parecido", async () => {
    await contaDeAluno("5", { diaAula: "QUINTA" });
    await contaDeAluno("005", { diaAula: "QUINTA" });
    await abrir([{ rgm: "005", diaAula: "SEGUNDA" }]);
    assert.equal((await porRgm("005")).conta, "ativa");
    const r = await confirmar();
    assert.deepEqual(r.corpo.pessoas.map((p: any) => p.rgm), ["005"]);
    assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { rgm: "5" } })).diaAula, "QUINTA");
  });

  it("mais de uma conta parecida, ou dois candidatos para a mesma conta: ignora e explica", async () => {
    await contaDeAluno("09", { diaAula: "SEGUNDA" });
    await contaDeAluno("009");
    await contaDeAluno("03");
    await contaDeAluno("04");
    await abrir([
      { rgm: "9", diaPedido1: null, diaPedido2: null },
      { rgm: "3" },
      { rgm: "003" },
      { rgm: "04", diaAula: "QUARTA" },
      { rgm: "4" },
    ]);
    const estado = await ver();
    assert.deepEqual(estado.candidatos.map((c: any) => c.conta), ["ambigua", "ambigua", "ambigua", "ativa", "ambigua"]);
    assert.equal(estado.vagas.dias.SEGUNDA.usadas, 1);

    assert.deepEqual((await distribuir()).corpo, { alocados: 1, aDecidir: [], semOpcoes: [] });
    const r = await confirmar();
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.deepEqual(r.corpo.pessoas.map((p: any) => p.rgm), ["04"]);
    assert.deepEqual(r.corpo.ignoradas.map((i: any) => i.rgm), ["9", "3", "003", "4"]);
    assert.match(r.corpo.ignoradas[0].motivo, /mais de uma conta/);
    assert.match(r.corpo.ignoradas[1].motivo, /mesma conta/);
    assert.equal(await prisma.usuario.count({ where: { rgm: { in: ["9", "3", "003", "4"] } } }), 0);
  });
});

describe("robotica so as 15h em novos pedidos", () => {
  beforeEach(zerar);
  const OUTROS = ["H13", "H14", "H16"];

  it("cadastro e troca de horario recusam outros horarios", async () => {
    const conta = await contaDeAluno("r1");
    for (const h of OUTROS) {
      const criar = await chamar("POST", "/usuarios", {
        token: admin,
        corpo: { nome: "N", rgm: `r-${h}`, interesseRobotica: true, horarioRoboticaPedido: h },
      });
      assert.equal(criar.status, 400, h);
      const trocar = await chamar("PUT", `/usuarios/${conta.uuid}/robotica`, { token: admin, corpo: { interesse: true, horarioPedido: h } });
      assert.equal(trocar.status, 400, h);
      const inscricao = await chamar("POST", "/inscricoes", {
        corpo: { nome: "N", rgm: "r-ins", telefone: "1", diaPedido1: "SEGUNDA", diaPedido2: "TERCA", interesseRobotica: true, horarioRoboticaPedido: h },
      });
      assert.equal(inscricao.status, 400, h);
    }
    const ok = await chamar("PUT", `/usuarios/${conta.uuid}/robotica`, { token: admin, corpo: { interesse: true, horarioPedido: "H15" } });
    assert.equal(ok.corpo.resultado.horario, "H15");
  });

  it("15h cheia: nao realoca para outro horario", async () => {
    await ocupar(8, { horarioRobotica: "H15" });
    const r = await chamar("POST", "/usuarios", {
      token: admin,
      corpo: { nome: "N", rgm: "cheio", interesseRobotica: true, horarioRoboticaPedido: "H15" },
    });
    assert.equal(r.status, 201, JSON.stringify(r.corpo));
    assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { rgm: "cheio" } })).horarioRobotica, null);
  });

  it("dados antigos continuam listando e sobrevivem a edicao de outros campos", async () => {
    const velho = await contaDeAluno("velho", { interesseRobotica: true, horarioRoboticaPedido: "H14", horarioRobotica: "H14" });
    assert.equal((await chamar("PUT", `/usuarios/${velho.uuid}`, { token: admin, corpo: { telefone: "999" } })).status, 200);
    const dia = await chamar("PUT", `/usuarios/${velho.uuid}/dias-aula`, { token: admin, corpo: { diaPedido1: "SEGUNDA", diaPedido2: "TERCA" } });
    assert.equal(dia.status, 200);
    const lista = await chamar("GET", "/usuarios", { token: admin });
    assert.equal(lista.status, 200);
    assert.equal(lista.corpo.find((u: any) => u.rgm === "velho").horarioRobotica, "H14");
  });

  it("importacao so concede 15h e nao apaga o horario antigo repetido na planilha", async () => {
    const antigo = { interesseRobotica: true, horarioRoboticaPedido: "H14", horarioRobotica: "H14" };
    await contaDeAluno("i-velho", antigo);
    const linha = (rgm: string, hora: string) => ["N", rgm, "Segunda", "Terca", "sim", hora];
    await aplicarImportacao([[], linha("i-velho", "14:00"), linha("i-novo", "13h"), linha("i-quinze", "15:00")], {});
    const de = async (rgm: string) => {
      const u = await prisma.usuario.findUniqueOrThrow({ where: { rgm } });
      return [u.interesseRobotica, u.horarioRobotica];
    };
    assert.deepEqual(await de("i-velho"), [true, "H14"]);
    assert.deepEqual(await de("i-novo"), [false, null]);
    assert.deepEqual(await de("i-quinze"), [true, "H15"]);
  });
});

describe("robotica de conta ativa na selecao", () => {
  beforeEach(zerar);

  const DESDE = new Date("2026-01-01T00:00:00.000Z");
  const comRobotica = (rgm: string, horario: "H14" | "H15", extra: Record<string, unknown> = {}) =>
    contaDeAluno(rgm, {
      diaAula: "SEGUNDA",
      interesseRobotica: true,
      horarioRoboticaPedido: horario,
      horarioRobotica: horario,
      origemHorarioRobotica: "REALOCADO",
      faltasDesde: DESDE,
      ...extra,
    });
  const roboticaDe = async (rgm: string) => {
    const u = await prisma.usuario.findUniqueOrThrow({ where: { rgm } });
    return [u.interesseRobotica, u.horarioRoboticaPedido, u.horarioRobotica, u.origemHorarioRobotica];
  };
  const faltasDesdeDe = async (rgm: string) =>
    (await prisma.usuario.findUniqueOrThrow({ where: { rgm } })).faltasDesde?.toISOString();

  it("sem robotica marcada: a vaga das 15h continua da conta e conta nas vagas", async () => {
    await comRobotica("dono", "H15");
    await abrir([{ rgm: "dono" }, ...serie(8, { robotica: true })]);
    let estado = await ver();
    assert.deepEqual(estado.vagas.robotica, { usadas: 1, limite: 8 });
    assert.equal(estado.candidatos[0].contaRobotica, "H15");
    assert.equal(estado.candidatos[1].contaRobotica, null);

    const r = await distribuir();
    assert.deepEqual(r.corpo.aDecidir.map((p: any) => p.nome), ["Pessoa s08"]);
    estado = await ver();
    assert.equal(estado.candidatos[0].horarioRobotica, null);
    assert.deepEqual(estado.vagas.robotica, { usadas: 8, limite: 8 });

    const ultimo = estado.candidatos[8].uuid;
    await chamar("PUT", `${A}/candidatos/${ultimo}`, { token: admin, corpo: { robotica: false } });
    const feito = await confirmar();
    assert.equal(feito.status, 200, JSON.stringify(feito.corpo));
    assert.equal(feito.corpo.pessoas[0].horarioRobotica, "H15");
    assert.deepEqual(await roboticaDe("dono"), [true, "H15", "H15", "REALOCADO"]);
    // Mesmo dia e robotica intocada: as faltas nao recomecam.
    assert.equal(await faltasDesdeDe("dono"), DESDE.toISOString());
    assert.equal(await prisma.usuario.count({ where: { horarioRobotica: "H15" } }), 8);
  });

  it("horario antigo e mantido; trocar so o dia recomeca as faltas sem tocar na robotica", async () => {
    await comRobotica("antigo", "H14");
    await comRobotica("muda-dia", "H14");
    await abrir([{ rgm: "antigo", diaAula: "SEGUNDA" }, { rgm: "muda-dia", diaAula: "TERCA" }]);
    assert.deepEqual((await ver()).candidatos.map((c: any) => c.contaRobotica), ["H14", "H14"]);
    assert.equal((await ver()).vagas.robotica.usadas, 0);

    const r = await confirmar();
    assert.deepEqual(r.corpo.pessoas.map((p: any) => p.horarioRobotica), ["H14", "H14"]);
    for (const rgm of ["antigo", "muda-dia"]) assert.deepEqual(await roboticaDe(rgm), [true, "H14", "H14", "REALOCADO"]);
    assert.equal(await faltasDesdeDe("antigo"), DESDE.toISOString());
    assert.notEqual(await faltasDesdeDe("muda-dia"), DESDE.toISOString());
  });

  it("robotica marcada e conta ja nas 15h: a vaga e dela, contada uma vez so", async () => {
    await comRobotica("dono", "H15");
    // O dono vem depois na planilha: a turma cheia nao pode tirar a vaga dele.
    await abrir([...serie(8, { robotica: true }), { rgm: "dono", robotica: true }]);
    assert.equal((await ver()).vagas.robotica.usadas, 1);

    const r = await distribuir();
    assert.deepEqual(r.corpo.aDecidir.map((p: any) => p.nome), ["Pessoa s08"]);
    assert.equal((await porRgm("dono")).horarioRobotica, "H15");
    assert.deepEqual((await ver()).vagas.robotica, { usadas: 8, limite: 8 });
  });

  it("robotica marcada e conta ja nas 15h: confirma sem distribuir, mesmo com a turma cheia", async () => {
    await ocupar(8, { horarioRobotica: "H15" });
    await comRobotica("dono", "H15");
    await abrir([{ rgm: "dono", robotica: true, diaAula: "SEGUNDA" }]);
    const r = await confirmar();
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.equal(r.corpo.pessoas[0].horarioRobotica, "H15");
    assert.equal(await faltasDesdeDe("dono"), DESDE.toISOString());
  });

  it("arquivada sem robotica marcada fica sem robotica e sem contaRobotica", async () => {
    await comRobotica("arq", "H15", { arquivado: true, arquivadoEm: new Date() });
    await abrir([{ rgm: "arq", diaAula: "SEGUNDA" }]);
    assert.equal((await porRgm("arq")).contaRobotica, null);
    assert.equal((await ver()).vagas.robotica.usadas, 0);
    assert.equal((await confirmar()).status, 200);
    assert.deepEqual(await roboticaDe("arq"), [false, null, null, null]);
  });
});
