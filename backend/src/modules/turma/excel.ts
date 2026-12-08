import { AppError } from "../../lib/appError";
import { camposContato } from "../usuarios/usuarios.schema";
import { Celula, Celulas, lerPrimeiraAba } from "./xlsx";

export { ARQUIVO_INVALIDO } from "./xlsx";

export const LIMITE_ARQUIVO = 5 * 1024 * 1024;
const LIMITE_LINHAS = 1000;
/** Folga para linhas em branco no meio; acima disso o arquivo nao e uma lista. */
const MAIOR_LINHA = 20_000;
const MAX_NOME = 120;
const MAX_RGM = 40;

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

/** Troca caracteres de controle (inclusive NUL) por espaco e apara. */
const limpar = (texto: string) => texto.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();

function textoDe(celula: Celula | undefined): string {
  const v = celula?.valor ?? "";
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  return limpar(String(v));
}

/** RGM de celula numerica: sem ".0" nem notacao cientifica; formato "000000" mantem os zeros. null = invalido. */
function rgmDe(celula: Celula | undefined): string | null {
  const v = celula?.valor ?? "";
  if (v instanceof Date) return null;
  if (typeof v !== "number") {
    const texto = limpar(v);
    // Numero ja convertido em texto ("3,8E+10", "123.0"): os digitos originais se perderam.
    return /^\d+([.,]\d+)?e\+?\d+$/i.test(texto) || /^\d+[.,]0{1,2}$/.test(texto) ? null : texto;
  }
  if (!Number.isSafeInteger(v) || v < 0) return null;
  const formato = celula?.formato ?? "";
  return /^0{1,40}$/.test(formato) ? String(v).padStart(formato.length, "0") : String(v);
}

const normalizar = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

function localizarColunas(cabecalho: Celulas): Partial<Record<Coluna, number>> {
  const colunas: Partial<Record<Coluna, number>> = {};
  for (const [numero, celula] of [...cabecalho].sort(([a], [b]) => a - b)) {
    const titulo = normalizar(textoDe(celula));
    const coluna = (Object.keys(SINONIMOS) as Coluna[]).find((c) => SINONIMOS[c].includes(titulo));
    if (coluna) colunas[coluna] ??= numero;
  }
  return colunas;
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

const semColunas = () => new AppError(400, "A planilha precisa das colunas Nome e RGM na primeira linha.");

async function lerAgora(bytes: Buffer): Promise<Leitura> {
  let colunas: Partial<Record<Coluna, number>> | undefined;
  const linhas: LinhaPlanilha[] = [];
  const problemas: ProblemaPlanilha[] = [];
  const vistos = new Set<string>();
  let lidas = 0;

  await lerPrimeiraAba(bytes, (numero, celulas) => {
    if (numero === 1) {
      // So o primeiro cabecalho vale (um arquivo adulterado pode repetir a linha 1).
      if (colunas) return;
      colunas = localizarColunas(celulas);
      if (!colunas.nome || !colunas.rgm) throw semColunas();
      return;
    }
    if (!colunas) throw semColunas();
    if (numero > MAIOR_LINHA) {
      throw new AppError(400, `A planilha tem dados abaixo da linha ${MAIOR_LINHA}. Apague as linhas sobrando.`);
    }
    const indices = colunas;
    const celula = (c: Coluna) => (indices[c] ? celulas.get(indices[c]!) : undefined);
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
  if (!colunas) throw semColunas();
  return { linhas, problemas };
}
