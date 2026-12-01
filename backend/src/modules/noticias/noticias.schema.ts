import { z } from "zod";
import { CHAVE_IMAGEM } from "./imagem";

/** O PostgreSQL nao guarda o caractere nulo em texto: sem isso o erro virava 500. */
const semNulo = (valor: string) => !valor.includes("\u0000");
const textoSimples = (maximo: number, minimo = 0) =>
  z.string().trim().min(minimo, "Campo obrigatorio.").max(maximo).refine(semNulo, "Caractere invalido.");

export const novaNoticiaSchema = z.object({
  titulo: textoSimples(150, 1),
  resumo: textoSimples(300).optional(),
  texto: textoSimples(10_000, 1),
  publicada: z.boolean().optional(),
  imagemDescricao: textoSimples(200).optional(),
  /** Chave devolvida pelo envio da imagem; null remove. */
  imagemChave: z.string().regex(CHAVE_IMAGEM, "Imagem invalida.").nullable().optional(),
});

export const edicaoNoticiaSchema = novaNoticiaSchema.partial();

export type NovaNoticia = z.infer<typeof novaNoticiaSchema>;
export type EdicaoNoticia = z.infer<typeof edicaoNoticiaSchema>;
