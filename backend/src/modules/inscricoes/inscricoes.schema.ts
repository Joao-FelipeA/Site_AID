import { z } from "zod";
import { StatusInscricao } from "@prisma/client";
import { camposContato, diaUtilRegularEnum, horarioRoboticaOferecido } from "../usuarios/usuarios.schema";

function textoObrigatorio(max: number, rotulo: string) {
  return z
    .string({ required_error: `${rotulo} e obrigatorio.` })
    .trim()
    .min(1, `${rotulo} e obrigatorio.`)
    .max(max, `${rotulo} deve ter no maximo ${max} caracteres.`)
    .refine((v) => !v.includes("\u0000"), `${rotulo} contem caractere invalido.`);
}

export const novaInscricaoSchema = z
  .object({
    nome: textoObrigatorio(120, "Nome"),
    rgm: textoObrigatorio(40, "RGM"),
    ...camposContato,
    // Na inscricao o telefone e obrigatorio (os demais contatos seguem opcionais).
    telefone: textoObrigatorio(20, "Telefone"),
    diaPedido1: diaUtilRegularEnum,
    diaPedido2: diaUtilRegularEnum,
    interesseRobotica: z.boolean().optional().default(false),
    horarioRoboticaPedido: horarioRoboticaOferecido.optional(),
    /** Isca: campo escondido no formulario; so robo preenche. */
    site: z.unknown().optional(),
  })
  .refine((d) => d.diaPedido1 !== d.diaPedido2, {
    message: "A 1a e a 2a opcao de dia devem ser diferentes.",
    path: ["diaPedido2"],
  })
  .refine((d) => !d.interesseRobotica || !!d.horarioRoboticaPedido, {
    message: "Informe o horario de robotica pedido quando houver interesse.",
    path: ["horarioRoboticaPedido"],
  });
export type NovaInscricaoInput = z.infer<typeof novaInscricaoSchema>;

export const listarInscricoesSchema = z.object({
  status: z.nativeEnum(StatusInscricao).default(StatusInscricao.PENDENTE),
});

export const configInscricaoSchema = z.object({ aberta: z.boolean() });

export const recusarInscricoesSchema = z.object({
  uuids: z.array(z.string().min(1).max(60)).min(1).max(200),
});

export const aprovarInscricoesSchema = z.object({
  uuids: z.array(z.string().min(1).max(60)).min(1).max(200),
});
