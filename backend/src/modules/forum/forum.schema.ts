import { z } from "zod";

/** O PostgreSQL nao guarda o caractere nulo em texto: sem isso o erro virava 500. */
const semNulo = (valor: string) => !valor.includes("\u0000");
function texto(maximo: number, rotulo: string) {
  return z
    .string({ required_error: `${rotulo} e obrigatorio.`, invalid_type_error: `${rotulo} invalido.` })
    .trim()
    .min(1, `${rotulo} e obrigatorio.`)
    .max(maximo, `${rotulo} deve ter no maximo ${maximo} caracteres.`)
    .refine(semNulo, `${rotulo} contem caractere invalido.`);
}

export const LIMITE_TITULO = 150;
export const LIMITE_MENSAGEM = 5000;

export const novoTopicoSchema = z.object({
  titulo: texto(LIMITE_TITULO, "Titulo"),
  texto: texto(LIMITE_MENSAGEM, "Mensagem"),
});

export const novaMensagemSchema = z.object({
  texto: texto(LIMITE_MENSAGEM, "Mensagem"),
});

export const editarMensagemSchema = novaMensagemSchema;

/** Pagina ausente ou invalida vira 1. */
export function paginaDe(valor: unknown): number {
  const n = typeof valor === "string" ? Number(valor) : 1;
  return Number.isInteger(n) && n >= 1 && n <= 1_000_000 ? n : 1;
}

/** Mesma regra de RGM do restante do sistema (aparado, ate 40), sem caractere nulo. */
export const bloqueioSchema = z.object({
  rgm: z
    .string({ required_error: "RGM e obrigatorio.", invalid_type_error: "RGM invalido." })
    .trim()
    .min(1, "RGM e obrigatorio.")
    .max(40, "RGM invalido.")
    .refine(semNulo, "RGM invalido."),
});
