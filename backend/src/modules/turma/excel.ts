import ExcelJS from "exceljs";
import JSZip from "jszip";
import { AppError } from "../../lib/appError";
import { camposContato } from "../usuarios/usuarios.schema";

export const LIMITE_ARQUIVO = 5 * 1024 * 1024;
const LIMITE_LINHAS = 1000;
/** Um .xlsx e um zip: teto do conteudo ja descompactado (o exceljs carrega tudo na memoria). */
const LIMITE_DESCOMPACTADO = 8 * 1024 * 1024;
const LIMITE_ENTRADAS = 500;
/** Folga para linhas em branco no meio; acima disso o arquivo nao e uma lista. */
const MAIOR_LINHA = 20_000;
const MAX_NOME = 120;
const MAX_RGM = 40;

export const ARQUIVO_INVALIDO = "Envie um arquivo Excel (.xlsx) valido.";

export interface LinhaPlanilha {
  linha: number;
  nome: string;
  rgm: string;
  telefone: string | null;
  email: string | null;
  curso: string | null;
  periodo: string | null;
}

export interface ProblemaPlanilha {
  linha: number;
  motivo: string;
}

type Coluna = "nome" | "rgm" | "telefone" | "email" | "curso" | "periodo";

const SINONIMOS: Record<Coluna, string[]> = {
  nome: ["nome", "nome completo", "aluno"],
  rgm: ["rgm", "matricula"],
  telefone: ["telefone", "celular", "whatsapp", "contato"],
  email: ["email", "e-mail"],
  curso: ["curso"],
  periodo: ["periodo"],
};

const invalido = () => new AppError(400, ARQUIVO_INVALIDO);
const grande = () => new AppError(400, "Planilha grande demais. Envie so a lista, sem imagens nem formatacao extra.");

/** Descompacta uma entrada contando os bytes reais (o tamanho declarado no zip pode mentir). */
function descompactar(entrada: JSZip.JSZipObject, limite: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const partes: Buffer[] = [];
    let total = 0;
    const fluxo = entrada.nodeStream("nodebuffer");
    fluxo.on("data", (parte: Buffer) => {
      total += parte.length;
      if (total > limite) {
        fluxo.pause();
        reject(grande());
      } else {
        partes.push(parte);
      }
    });
    fluxo.on("error", reject);
    fluxo.on("end", () => resolve(Buffer.concat(partes)));
  });
}

/** Posicao logo apos o ">" que fecha a marca aberta em `de` (um ">" entre aspas nao conta). */
function fimDaMarca(xml: string, de: number): number {
  let aspas = "";
  for (let i = de; i < xml.length; i++) {
    const c = xml[i];
    if (aspas) {
      if (c === aspas) aspas = "";
    } else if (c === '"' || c === "'") aspas = c;
    else if (c === ">") return i + 1;
  }
  throw invalido();
}

/** Remove os elementos `nome` do XML (busca linear, sem expressao que retroceda no documento). */
function removerElemento(xml: string, nome: string): string {
  const abre = new RegExp(`<(?:[A-Za-z0-9_]{1,20}:)?${nome}(?=[\\s/>])`, "g");
  const fecha = new RegExp(`</(?:[A-Za-z0-9_]{1,20}:)?${nome}\\s*>`, "g");
  let saida = "";
  let copiado = 0;
  for (let achado = abre.exec(xml); achado; achado = abre.exec(xml)) {
    let fim = fimDaMarca(xml, abre.lastIndex);
    if (xml[fim - 2] !== "/") {
      fecha.lastIndex = fim;
      if (!fecha.exec(xml)) throw invalido();
      fim = fecha.lastIndex;
    }
    saida += xml.slice(copiado, achado.index);
    copiado = abre.lastIndex = fim;
  }
  return copiado === 0 ? xml : saida + xml.slice(copiado);
}

/** Unicas partes que o leitor precisa. Nomes exatos: o exceljs reconhece os dele sem ancorar. */
const PARTES = new Set([
  "[Content_Types].xml",
  "_rels/.rels",
  "xl/workbook.xml",
  "xl/_rels/workbook.xml.rels",
  "xl/sharedStrings.xml",
  "xl/styles.xml",
]);
const ABA = /^xl\/worksheets\/sheet\d+\.xml$/;

/**
 * Elementos tirados das abas e do workbook: os que o exceljs expande celula a celula
 * ou coluna a coluna (um intervalo gigante esgota a memoria) e os que apontam para
 * partes descartadas.
 */
const REMOVIDOS = [
  "cols",
  "mergeCells",
  "dataValidations",
  "definedNames",
  "hyperlinks",
  "drawing",
  "legacyDrawing",
  "legacyDrawingHF",
  "picture",
  "tableParts",
];

function limparXml(conteudo: Buffer): Buffer {
  const xml = conteudo.toString("utf8");
  // Comentario, CDATA ou DOCTYPE poderiam esconder o fim de um elemento removido.
  if (xml.includes("<!")) throw invalido();
  return Buffer.from(REMOVIDOS.reduce(removerElemento, xml), "utf8");
}

/**
 * Monta um zip novo so com as partes da lista, limpas, conferindo o tamanho
 * descompactado. O resto do arquivo nem chega a ser aberto.
 */
async function prepararArquivo(bytes: Buffer): Promise<Buffer> {
  const original = await JSZip.loadAsync(bytes);
  const entradas = Object.values(original.files).filter((e) => !e.dir);
  if (entradas.length > LIMITE_ENTRADAS) throw grande();

  const limpo = new JSZip();
  let restante = LIMITE_DESCOMPACTADO;
  for (const entrada of entradas) {
    // O exceljs ignora a barra inicial; compara e grava sem ela.
    const nome = entrada.name.replace(/^\//, "");
    const aba = ABA.test(nome);
    if (!aba && !PARTES.has(nome)) continue;
    let conteudo = await descompactar(entrada, restante);
    restante -= conteudo.length;
    if (aba || nome === "xl/workbook.xml") conteudo = limparXml(conteudo);
    limpo.file(nome, conteudo, { createFolders: false });
  }
  return limpo.generateAsync({ type: "nodebuffer", compression: "STORE" });
}

async function abrirPrimeiraAba(bytes: Buffer): Promise<ExcelJS.Worksheet> {
  try {
    const livro = new ExcelJS.Workbook();
    const preparado = await prepararArquivo(bytes);
    // Os tipos do exceljs declaram um Buffer proprio, incompativel com o do Node.
    await livro.xlsx.load(preparado as unknown as ArrayBuffer);
    const aba = livro.worksheets[0];
    if (!aba) throw invalido();
    return aba;
  } catch (erro) {
    if (erro instanceof AppError) throw erro;
    throw invalido();
  }
}

/** Troca caracteres de controle (inclusive NUL) por espaco e apara. */
const limpar = (texto: string) => texto.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();

/** Valor "de verdade" da celula: formula pelo resultado, texto rico e link pelo texto. */
function valorDe(valor: unknown): string | number | Date {
  if (valor === null || valor === undefined) return "";
  if (typeof valor === "string" || typeof valor === "number" || valor instanceof Date) return valor;
  if (typeof valor === "boolean") return String(valor);
  const v = valor as { richText?: { text?: string }[]; text?: unknown; result?: unknown };
  if (Array.isArray(v.richText)) return v.richText.map((p) => p.text ?? "").join("");
  if ("text" in v) return valorDe(v.text);
  // Formula sem resultado salvo ou celula com erro: vazio.
  return valorDe(v.result);
}

function textoDe(celula: ExcelJS.Cell | undefined): string {
  const v = celula ? valorDe(celula.value) : "";
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  return limpar(String(v));
}

/** RGM de celula numerica: sem ".0" nem notacao cientifica; formato "000000" mantem os zeros. null = invalido. */
function rgmDe(celula: ExcelJS.Cell | undefined): string | null {
  const v = celula ? valorDe(celula.value) : "";
  if (v instanceof Date) return null;
  if (typeof v !== "number") {
    const texto = limpar(v);
    // Numero ja convertido em texto ("3,8E+10", "123.0"): os digitos originais se perderam.
    return /^\d+([.,]\d+)?e\+?\d+$/i.test(texto) || /^\d+[.,]0{1,2}$/.test(texto) ? null : texto;
  }
  if (!Number.isSafeInteger(v) || v < 0) return null;
  const formato = celula?.numFmt ?? "";
  return /^0{1,40}$/.test(formato) ? String(v).padStart(formato.length, "0") : String(v);
}

const normalizar = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

function localizarColunas(cabecalho: ExcelJS.Row | undefined): Partial<Record<Coluna, number>> {
  const colunas: Partial<Record<Coluna, number>> = {};
  cabecalho?.eachCell((celula, numero) => {
    const titulo = normalizar(textoDe(celula));
    const coluna = (Object.keys(SINONIMOS) as Coluna[]).find((c) => SINONIMOS[c].includes(titulo));
    if (coluna) colunas[coluna] ??= numero;
  });
  return colunas;
}

/**
 * Linhas com valor, sem passar pelos buracos. `rowCount` e `eachRow` do exceljs
 * contam ate o maior numero de linha (r="1000000000" trava o processo por muitos
 * segundos); as chaves do vetor interno sao so as linhas presentes no arquivo.
 */
function linhasExistentes(aba: ExcelJS.Worksheet): ExcelJS.Row[] {
  const { _rows } = aba as unknown as { _rows: ExcelJS.Row[] };
  return Object.values(_rows).filter((row) => row.hasValues);
}

/** Mesmo validador dos contatos do projeto; invalido ou vazio vira null. */
function contato(campo: keyof typeof camposContato, texto: string): string | null {
  const r = camposContato[campo].safeParse(texto);
  return r.success ? r.data ?? null : null;
}

export interface Leitura {
  linhas: LinhaPlanilha[];
  problemas: ProblemaPlanilha[];
}

let fila: Promise<unknown> = Promise.resolve();

/**
 * Le a primeira aba de um .xlsx: cabecalho na linha 1, ate 1000 linhas de dados.
 * Uma planilha por vez no processo, para a memoria do leitor nao se somar.
 */
export function lerPlanilha(bytes: Buffer): Promise<Leitura> {
  const leitura = fila.then(() => lerAgora(bytes));
  fila = leitura.catch(() => undefined);
  return leitura;
}

async function lerAgora(bytes: Buffer): Promise<Leitura> {
  const aba = await abrirPrimeiraAba(bytes);
  const colunas = localizarColunas(aba.findRow(1));
  if (!colunas.nome || !colunas.rgm) {
    throw new AppError(400, "A planilha precisa das colunas Nome e RGM na primeira linha.");
  }

  const linhas: LinhaPlanilha[] = [];
  const problemas: ProblemaPlanilha[] = [];
  const vistos = new Set<string>();
  let lidas = 0;
  linhasExistentes(aba).forEach((row) => {
    const numero = row.number;
    if (numero === 1) return;
    if (numero > MAIOR_LINHA) {
      throw new AppError(400, `A planilha tem dados abaixo da linha ${MAIOR_LINHA}. Apague as linhas sobrando.`);
    }
    const celula = (c: Coluna) => (colunas[c] ? row.findCell(colunas[c]!) : undefined);
    const nome = textoDe(celula("nome"));
    const rgm = rgmDe(celula("rgm"));
    const telefone = textoDe(celula("telefone"));
    const email = textoDe(celula("email"));
    const curso = textoDe(celula("curso"));
    const periodo = textoDe(celula("periodo"));
    // Linha so com formatacao nao conta.
    if (rgm === "" && !nome && !telefone && !email && !curso && !periodo) return;
    if (++lidas > LIMITE_LINHAS) {
      throw new AppError(400, `A planilha pode ter no maximo ${LIMITE_LINHAS} linhas de dados.`);
    }

    const motivo = !nome
      ? "Sem nome."
      : rgm === ""
        ? "Sem RGM."
        : rgm === null || rgm.length > MAX_RGM
          ? "RGM invalido."
          : nome.length > MAX_NOME
            ? `Nome com mais de ${MAX_NOME} caracteres.`
            : vistos.has(rgm)
              ? "RGM repetido na planilha."
              : null;
    if (motivo) {
      problemas.push({ linha: numero, motivo });
      return;
    }
    vistos.add(rgm!);
    linhas.push({
      linha: numero,
      nome,
      rgm: rgm!,
      telefone: contato("telefone", telefone),
      email: contato("email", email),
      curso: contato("curso", curso),
      periodo: contato("periodo", periodo),
    });
  });
  return { linhas, problemas };
}
