import { z } from "zod";
import { camposContato } from "../usuarios/usuarios.schema";

function texto(max: number, rotulo: string, min = 0, msgMin = "") {
  return z
    .string({ required_error: `${rotulo} e obrigatorio.` })
    .trim()
    .min(min, msgMin)
    .max(max, `${rotulo} deve ter no maximo ${max} caracteres.`)
    .refine((v) => !v.includes("\u0000"), `${rotulo} contem caractere invalido.`);
}

// Formulario novo: telefone (obrigatorio) e e-mail (opcional), com os mesmos
// validadores de contato dos usuarios. A forma antiga { nome, contato } ainda
// vale: sem telefone, o `contato` informado e usado como esta.
const baseDoacao = z.object({
  nome: texto(120, "Nome", 1, "Nome e obrigatorio."),
  telefone: camposContato.telefone,
  email: camposContato.email,
  // Contato so de espacos conta como ausente.
  contato: texto(120, "Contato")
    .transform((v) => (v === "" ? undefined : v))
    .optional(),
  materiais: z.array(texto(120, "Material", 1, "Material nao pode ser vazio.")).max(50, "No maximo 50 materiais.").default([]),
});
type DadosDoacao = z.infer<typeof baseDoacao>;

// Sem `contato` (forma nova) o telefone e obrigatorio. A regra fica no proprio
// campo, e nao num refine do objeto, para o erro do telefone sair junto com os
// dos outros campos (um refine de objeto e pulado quando outro campo falha).
const doacaoNova = baseDoacao.extend({
  telefone: texto(20, "Telefone", 1, "Telefone e obrigatorio."),
});

export const criarDoacaoSchema = z.unknown().transform((bruto, ctx): DadosDoacao => {
  const contato = (bruto as { contato?: unknown } | null)?.contato;
  const legado = typeof contato === "string" && contato.trim() !== "";
  const r = (legado ? baseDoacao : doacaoNova).safeParse(bruto);
  if (!r.success) {
    for (const problema of r.error.issues) ctx.addIssue(problema);
    return z.NEVER;
  }
  return r.data;
});
export type CriarDoacaoInput = z.infer<typeof criarDoacaoSchema>;

export const atualizarDoacaoSchema = z.object({
  nome: z.string().trim().min(1).optional(),
  contato: z.string().trim().min(1).optional(),
  situacao: z.enum(["AGUARDANDO", "RECEBIDA", "CONSERTO", "ENTREGUE"]).optional(),
});
export type AtualizarDoacaoInput = z.infer<typeof atualizarDoacaoSchema>;

export const criarMaterialSchema = z.object({
  materialDoado: z.string().trim().min(1, "materialDoado e obrigatorio."),
});
export type CriarMaterialInput = z.infer<typeof criarMaterialSchema>;
