import ExcelJS from "exceljs";
import JSZip from "jszip";
import { AppError } from "../../lib/appError";
import { camposContato } from "../usuarios/usuarios.schema";

export const LIMITE_ARQUIVO = 5 * 1024 * 1024;
const LIMITE_LINHAS = 1000;
/** Um .xlsx e um zip: teto do conteudo ja descompactado (o exceljs carrega tudo na memoria). */
const LIMITE_DESCOMPACTADO = 20 * 1024 * 1024;
const LIMITE_ENTRADAS = 500;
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

/** Remove os elementos `nome` do XML (busca linear, sem expressao que retroceda no documento). */
function removerElemento(xml: string, nome: string): string {
  const abre = new RegExp(`<(?:[A-Za-z0-9_]{1,20}:)?${nome}(?=[\\s/>])`, "g");
  const fecha = new RegExp(`</(?:[A-Za-z0-9_]{1,20}:)?${nome}\\s*>`, "g");
  let saida = "";
  let copiado = 0;
  for (let achado = abre.exec(xml); achado; achado = abre.exec(xml)) {
    let fim = xml.indexOf(">", abre.lastIndex) + 1;
    if (fim === 0) throw invalido();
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

/**
 * Confere o tamanho descompactado e tira o que o exceljs expande celula a celula
 * (mesclagens, validacoes e nomes definidos: um intervalo "A1:XFD1048576" esgota a
 * memoria). Nada disso interessa para ler a lista.
 */
async function prepararArquivo(bytes: Buffer): Promise<Buffer> {
  const original = await JSZip.loadAsync(bytes);
  const entradas = Object.values(original.files).filter((e) => !e.dir);
  if (entradas.length > LIMITE_ENTRADAS) throw grande();

  const limpo = new JSZip();
  let restante = LIMITE_DESCOMPACTADO;
  for (const entrada of entradas) {
    let conteudo = await descompactar(entrada, restante);
    restante -= conteudo.length;
    if (entrada.name.toLowerCase().endsWith(".xml")) {
      const xml = conteudo.toString("utf8");
      const semExpansao = ["mergeCells", "dataValidations", "definedNames"].reduce(removerElemento, xml);
      if (semExpansao !== xml) conteudo = Buffer.from(semExpansao, "utf8");
    }
    limpo.file(entrada.name, conteudo, { createFolders: false });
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
  if (typeof v !== "number") return limpar(v);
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

/** Mesmo validador dos contatos do projeto; invalido ou vazio vira null. */
function contato(campo: keyof typeof camposContato, texto: string): string | null {
  const r = camposContato[campo].safeParse(texto);
  return r.success ? r.data ?? null : null;
}

/** Le a primeira aba de um .xlsx: cabecalho na linha 1, ate 1000 linhas de dados. */
export async function lerPlanilha(bytes: Buffer): Promise<{ linhas: LinhaPlanilha[]; problemas: ProblemaPlanilha[] }> {
  const aba = await abrirPrimeiraAba(bytes);
  const colunas = localizarColunas(aba.findRow(1));
  if (!colunas.nome || !colunas.rgm) {
    throw new AppError(400, "A planilha precisa das colunas Nome e RGM na primeira linha.");
  }

  const linhas: LinhaPlanilha[] = [];
  const problemas: ProblemaPlanilha[] = [];
  const vistos = new Set<string>();
  let lidas = 0;
  const ultima = aba.rowCount;
  for (let numero = 2; numero <= ultima; numero++) {
    const row = aba.findRow(numero);
    if (!row) continue;
    const celula = (c: Coluna) => (colunas[c] ? row.findCell(colunas[c]!) : undefined);
    const nome = textoDe(celula("nome"));
    const rgm = rgmDe(celula("rgm"));
    const telefone = textoDe(celula("telefone"));
    const email = textoDe(celula("email"));
    const curso = textoDe(celula("curso"));
    const periodo = textoDe(celula("periodo"));
    // Linha so com formatacao nao conta.
    if (rgm === "" && !nome && !telefone && !email && !curso && !periodo) continue;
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
      continue;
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
  }
  return { linhas, problemas };
}
