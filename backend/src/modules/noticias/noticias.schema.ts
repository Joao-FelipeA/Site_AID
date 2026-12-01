import { z } from "zod";
import { CHAVE_IMAGEM } from "./imagem";

export const novaNoticiaSchema = z.object({
  titulo: z.string().trim().min(1, "Campo obrigatorio.").max(150),
  resumo: z.string().trim().max(300).optional(),
  texto: z.string().trim().min(1, "Campo obrigatorio.").max(10_000),
  publicada: z.boolean().optional(),
  imagemDescricao: z.string().trim().max(200).optional(),
  /** Chave devolvida pelo envio da imagem; null remove. */
  imagemChave: z.string().regex(CHAVE_IMAGEM, "Imagem invalida.").nullable().optional(),
});

export const edicaoNoticiaSchema = novaNoticiaSchema.partial();

export type NovaNoticia = z.infer<typeof novaNoticiaSchema>;
export type EdicaoNoticia = z.infer<typeof edicaoNoticiaSchema>;
