import { z } from "zod";

export const novaNoticiaSchema = z.object({
  titulo: z.string().trim().min(1, "Campo obrigatorio.").max(150),
  resumo: z.string().trim().max(300).optional(),
  texto: z.string().trim().min(1, "Campo obrigatorio.").max(10_000),
  publicada: z.boolean().optional(),
  imagemDescricao: z.string().trim().max(200).optional(),
});

export const edicaoNoticiaSchema = novaNoticiaSchema.partial();

export type NovaNoticia = z.infer<typeof novaNoticiaSchema>;
export type EdicaoNoticia = z.infer<typeof edicaoNoticiaSchema>;
