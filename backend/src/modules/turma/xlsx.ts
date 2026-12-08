/**
 * Leitor minimo de .xlsx para arquivo enviado por upload. Le a primeira aba, linha a
 * linha, e guarda so o que a lista usa. Nada aqui reserva memoria em funcao de uma
 * referencia de celula, intervalo ou valor de atributo: o custo e o do texto lido,
 * limitado pelo teto de descompactacao.
 */
import { posix } from "node:path";
import JSZip from "jszip";
import { SaxesParser } from "saxes";
import { AppError } from "../../lib/appError";

/** Um .xlsx e um zip: teto do que e descompactado, somando todas as partes lidas. */
const LIMITE_DESCOMPACTADO = 8 * 1024 * 1024;
const MAX_COLUNAS = 50;
/** Nenhum campo aceita mais que 120 caracteres; o resto do texto e descartado. */
const MAX_TEXTO = 500;
const MAX_NIVEIS = 32;
const MAX_ATRIBUTOS = 100;
/** Um .xlsx de lista tem poucas dezenas de partes. */
const MAX_PARTES = 500;

/** Assinaturas do formato zip. */
const REGISTRO_CENTRAL = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
const REGISTRO_FINAL = Buffer.from([0x50, 0x4b, 0x05, 0x06]);

export const ARQUIVO_INVALIDO = "Envie um arquivo Excel (.xlsx) valido.";
export const invalido = () => new AppError(400, ARQUIVO_INVALIDO);
const grande = () => new AppError(400, "Planilha grande demais. Envie so a lista, sem imagens nem formatacao extra.");

export interface Celula {
  valor: string | number | Date;
  /** Formato de numero da celula ("" quando nao ha). */
  formato: string;
}

/** Chave = coluna (A = 1); so entram celulas com valor, ate a coluna 50. */
export type Celulas = Map<number, Celula>;

type Atributos = Record<string, string>;

interface Ouvintes {
  abre?: (nome: string, atributos: Atributos) => void;
  texto?: (texto: string) => void;
  fecha?: (nome: string) => void;
}

/** Nome sem o prefixo de namespace ("x:row" -> "row"). */
const local = (nome: string) => nome.slice(nome.lastIndexOf(":") + 1);

function percorrer(xml: string, { abre, texto, fecha }: Ouvintes): void {
  const parser = new SaxesParser();
  let niveis = 0;
  let atributos = 0;
  // Sem ouvinte de "error", o saxes lanca no primeiro XML mal formado.
  parser.on("doctype", () => {
    throw invalido();
  });
  parser.on("attribute", () => {
    if (++atributos > MAX_ATRIBUTOS) throw invalido();
  });
  parser.on("opentag", (marca) => {
    atributos = 0;
    if (++niveis > MAX_NIVEIS) throw invalido();
    abre?.(local(marca.name), marca.attributes as Atributos);
  });
  parser.on("closetag", (marca) => {
    niveis -= 1;
    fecha?.(local(marca.name));
  });
  if (texto) {
    parser.on("text", texto);
    parser.on("cdata", texto);
  }
  parser.write(xml).close();
}

const juntar = (atual: string, mais: string) =>
  atual.length >= MAX_TEXTO ? atual : (atual + mais.slice(0, MAX_TEXTO)).slice(0, MAX_TEXTO);

/** Desfaz o escape "_x000D_" que o Excel usa para caracteres de controle. */
const desescapar = (texto: string) =>
  texto.replace(/_x([0-9A-Fa-f]{4})_/g, (_, codigo: string) => String.fromCharCode(parseInt(codigo, 16)));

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

/**
 * Confere o zip ANTES do jszip, que le o nome de cada parte (ate 64 KB cada) ao
 * abrir, antes de qualquer teto: 20 mil registros apontando para o mesmo nome
 * enorme esgotam a memoria. Cada registro lido exige a propria assinatura no
 * arquivo, entao conta-las limita o trabalho; a quantidade declarada no fim do
 * zip nao e confiavel. Zip64 (marcado no registro final) tem outras estruturas
 * e uma lista de ate 5 MB nao precisa dele.
 */
function conferirEstrutura(bytes: Buffer): void {
  let registros = 0;
  for (let i = bytes.indexOf(REGISTRO_CENTRAL); i !== -1; i = bytes.indexOf(REGISTRO_CENTRAL, i + 4)) {
    if (++registros > MAX_PARTES) throw grande();
  }
  const fim = bytes.lastIndexOf(REGISTRO_FINAL);
  if (fim === -1 || fim + 22 > bytes.length) throw invalido();
  // Os mesmos campos que levam o jszip a procurar os registros zip64.
  const zip64 =
    [4, 6, 8, 10].some((campo) => bytes.readUInt16LE(fim + campo) === 0xffff) ||
    [12, 16].some((campo) => bytes.readUInt32LE(fim + campo) === 0xffffffff);
  if (zip64) throw invalido();
}

async function abrirZip(bytes: Buffer) {
  conferirEstrutura(bytes);
  const zip = await JSZip.loadAsync(bytes);
  const entradas = new Map(
    Object.values(zip.files)
      .filter((e) => !e.dir)
      .map((e) => [e.name.replace(/^\//, ""), e]),
  );
  let restante = LIMITE_DESCOMPACTADO;
  /** Texto da parte, ou null se ela nao existe. */
  return async (nome: string): Promise<string | null> => {
    const entrada = entradas.get(nome);
    if (!entrada) return null;
    const conteudo = await descompactar(entrada, restante);
    restante -= conteudo.length;
    return conteudo.toString("utf8");
  };
}

type LerParte = Awaited<ReturnType<typeof abrirZip>>;

async function obrigatoria(ler: LerParte, nome: string): Promise<string> {
  const xml = await ler(nome);
  if (xml === null) throw invalido();
  return xml;
}

/** Caminho da primeira aba visivel na ordem do workbook, e se as datas contam a partir de 1904. */
async function localizarPrimeiraAba(ler: LerParte): Promise<{ caminho: string; datas1904: boolean }> {
  let relacao: string | undefined;
  let datas1904 = false;
  percorrer(await obrigatoria(ler, "xl/workbook.xml"), {
    abre: (nome, atributos) => {
      // O Excel repete "workbookPr" (de extensao, sem date1904) dentro de extLst.
      if (nome === "workbookPr" && atributos.date1904 !== undefined) {
        datas1904 = atributos.date1904 === "1" || atributos.date1904 === "true";
      }
      const oculta = atributos.state === "hidden" || atributos.state === "veryHidden";
      if (nome === "sheet" && relacao === undefined && !oculta) {
        // "r:id" (qualquer prefixo); "sheetId" nao tem os dois pontos.
        const chave = Object.keys(atributos).find((k) => k.endsWith(":id"));
        relacao = chave ? atributos[chave] : "";
      }
    },
  });

  let alvo: string | undefined;
  percorrer(await obrigatoria(ler, "xl/_rels/workbook.xml.rels"), {
    abre: (nome, atributos) => {
      if (nome === "Relationship" && atributos.Id === relacao) alvo = atributos.Target;
    },
  });
  if (!alvo) throw invalido();
  // Alvo absoluto ("/xl/...") ou relativo a pasta xl.
  return { caminho: alvo.startsWith("/") ? alvo.slice(1) : posix.join("xl", alvo), datas1904 };
}

/** Textos compartilhados: junta os trechos formatados e ignora a leitura fonetica (rPh). */
function lerTextos(xml: string): string[] {
  const textos: string[] = [];
  let atual = "";
  let fonetica = false;
  let emTexto = false;
  percorrer(xml, {
    abre: (nome) => {
      if (nome === "si") atual = "";
      else if (nome === "rPh") fonetica = true;
      else if (nome === "t") emTexto = !fonetica;
    },
    texto: (t) => {
      if (emTexto) atual = juntar(atual, t);
    },
    fecha: (nome) => {
      if (nome === "si") textos.push(desescapar(atual));
      else if (nome === "rPh") fonetica = false;
      else if (nome === "t") emTexto = false;
    },
  });
  return textos;
}

interface Formato {
  codigo: string;
  data: boolean;
}

/** Formatos de data embutidos no Excel (nao aparecem em numFmts). */
const ehDataEmbutida = (id: number) =>
  (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58);

/** Formato proprio e de data se sobrar y/m/d/h/s fora de aspas, colchetes e escapes. */
const ehDataPropria = (codigo: string) => /[ymdhs]/i.test(codigo.replace(/"[^"]*"|\[[^\]]*\]|\\./g, ""));

/** Formato de cada estilo de celula (indice = atributo "s"). */
function lerFormatos(xml: string): Formato[] {
  const proprios = new Map<number, string>();
  const estilos: number[] = [];
  let secao = "";
  percorrer(xml, {
    abre: (nome, atributos) => {
      if (nome === "numFmts" || nome === "cellXfs") secao = nome;
      else if (secao === "numFmts" && nome === "numFmt") {
        proprios.set(Number(atributos.numFmtId), String(atributos.formatCode ?? "").slice(0, 60));
      } else if (secao === "cellXfs" && nome === "xf") estilos.push(Number(atributos.numFmtId ?? 0));
    },
    fecha: (nome) => {
      if (nome === secao) secao = "";
    },
  });
  return estilos.map((id) => {
    const codigo = proprios.get(id);
    return codigo === undefined ? { codigo: "", data: ehDataEmbutida(id) } : { codigo, data: ehDataPropria(codigo) };
  });
}

/** "AB12" -> 28; 0 se nao comecar por letra. Referencias longas param na 4a letra. */
function colunaDe(referencia: string): number {
  let coluna = 0;
  for (let i = 0; i < referencia.length && i < 4; i++) {
    const letra = referencia.charCodeAt(i) - 64;
    if (letra < 1 || letra > 26) break;
    coluna = coluna * 26 + letra;
  }
  return coluna;
}

interface Contexto {
  textos: string[];
  formatos: Formato[];
  datas1904: boolean;
}

/** Valor de uma celula pelo tipo "t"; formula vale pelo resultado salvo. "" = sem valor. */
function valorDe(tipo: string, bruto: string, formato: Formato | undefined, { textos, datas1904 }: Contexto): Celula["valor"] {
  if (tipo === "inlineStr" || tipo === "str") return desescapar(bruto);
  if (tipo === "e" || bruto === "") return "";
  if (tipo === "s") return textos[Number(bruto)] ?? "";
  if (tipo === "b") return bruto === "1" ? "true" : "false";
  if (tipo === "d") return new Date(bruto);
  const numero = Number(bruto);
  if (!Number.isFinite(numero)) return "";
  if (!formato?.data) return numero;
  // Numero de serie do Excel: 25569 e 01/01/1970.
  return new Date(Math.round((numero + (datas1904 ? 1462 : 0) - 25569) * 86_400_000));
}

/** Percorre a aba chamando `aoLerLinha` para cada linha com algum valor. */
function lerAba(xml: string, contexto: Contexto, aoLerLinha: (numero: number, celulas: Celulas) => void): void {
  let celulas: Celulas = new Map();
  let linha = 0;
  let coluna = 0;
  let tipo = "";
  let estilo = 0;
  let valor = "";
  let emCelula = false;
  let emTexto = false;
  let fonetica = false;
  percorrer(xml, {
    abre: (nome, atributos) => {
      if (nome === "row") {
        linha = atributos.r === undefined ? linha + 1 : Number(atributos.r);
        if (!Number.isInteger(linha) || linha < 1) throw invalido();
        coluna = 0;
        celulas = new Map();
      } else if (nome === "c") {
        coluna = colunaDe(atributos.r ?? "") || coluna + 1;
        tipo = atributos.t ?? "n";
        estilo = Number(atributos.s ?? 0);
        valor = "";
        emCelula = true;
      } else if (nome === "rPh") fonetica = true;
      // Texto na propria celula vem em <t>; os demais tipos, em <v>.
      else if (emCelula) emTexto = tipo === "inlineStr" ? nome === "t" && !fonetica : nome === "v";
    },
    texto: (t) => {
      if (emTexto) valor = juntar(valor, t);
    },
    fecha: (nome) => {
      if (nome === "row") {
        if (celulas.size > 0) aoLerLinha(linha, celulas);
        celulas = new Map();
      } else if (nome === "c") {
        emCelula = false;
        if (coluna > MAX_COLUNAS) return;
        const formato = contexto.formatos[estilo];
        const lido = valorDe(tipo, valor, formato, contexto);
        if (lido !== "") celulas.set(coluna, { valor: lido, formato: formato?.codigo ?? "" });
      } else if (nome === "rPh") fonetica = false;
      else if (nome === "v" || nome === "t") emTexto = false;
    },
  });
}

/** Le a primeira aba visivel do arquivo. Qualquer falha de formato vira 400. */
export async function lerPrimeiraAba(bytes: Buffer, aoLerLinha: (numero: number, celulas: Celulas) => void): Promise<void> {
  try {
    const ler = await abrirZip(bytes);
    const { caminho, datas1904 } = await localizarPrimeiraAba(ler);
    const textos = await ler("xl/sharedStrings.xml");
    const estilos = await ler("xl/styles.xml");
    const contexto = {
      textos: textos === null ? [] : lerTextos(textos),
      formatos: estilos === null ? [] : lerFormatos(estilos),
      datas1904,
    };
    lerAba(await obrigatoria(ler, caminho), contexto, aoLerLinha);
  } catch (erro) {
    if (erro instanceof AppError) throw erro;
    throw invalido();
  }
}
