import { z } from "zod";
import { camposContato } from "../usuarios/usuarios.schema";

// Formulario novo: telefone (obrigatorio) e e-mail (opcional), com os mesmos
// validadores de contato dos usuarios. A forma antiga { nome, contato } ainda
// vale: sem telefone, o `contato` informado e usado como esta.
export const criarDoacaoSchema = z
  .object({
    nome: z.string().trim().min(1, "Nome e obrigatorio."),
    telefone: camposContato.telefone,
    email: camposContato.email,
    contato: z.string().trim().min(1, "Contato e obrigatorio.").optional(),
    materiais: z.array(z.string().trim().min(1)).default([]),
  })
  .refine((d) => d.telefone || d.contato, { message: "Telefone e obrigatorio.", path: ["telefone"] });
export type CriarDoacaoInput = z.infer<typeof criarDoacaoSchema>;

export const atualizarDoacaoSchema = z.object({
  nome: z.string().trim().min(1).optional(),
  contato: z.string().trim().min(1).optional(),
});
export type AtualizarDoacaoInput = z.infer<typeof atualizarDoacaoSchema>;

export const criarMaterialSchema = z.object({
  materialDoado: z.string().trim().min(1, "materialDoado e obrigatorio."),
});
export type CriarMaterialInput = z.infer<typeof criarMaterialSchema>;
