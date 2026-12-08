import { z } from "zod";
import { diaUtilRegularEnum, horarioRoboticaOferecido } from "../usuarios/usuarios.schema";

/** Correcao manual de um candidato; null limpa o campo. */
export const atualizarCandidatoSchema = z
  .object({
    presente: z.boolean(),
    diaPedido1: diaUtilRegularEnum.nullable(),
    diaPedido2: diaUtilRegularEnum.nullable(),
    robotica: z.boolean(),
    diaAula: diaUtilRegularEnum.nullable(),
    horarioRobotica: horarioRoboticaOferecido.nullable(),
  })
  .partial()
  .strict()
  .refine((d) => Object.keys(d).length > 0, "Informe o que mudar.");
export type AtualizarCandidatoInput = z.infer<typeof atualizarCandidatoSchema>;

// ---------- check-in da imersao ----------

export const abrirCheckinSchema = z
  .object({
    linkGrupo: z
      .string()
      .trim()
      .max(200)
      .regex(/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]{6,}(\?[^\s]*)?$/, "Cole o link de convite do grupo do WhatsApp."),
  })
  .strict();

const passe = z.string().max(300);
const rgm = z.string().trim().min(1, "RGM e obrigatorio.").max(40, "RGM invalido.").regex(/^\d+$/, "RGM invalido.");

export const entrarCheckinSchema = z.object({ codigo: z.string().max(100) }).strict();
export const buscarCheckinSchema = z.object({ passe, rgm }).strict();
export const reciboCheckinSchema = z.object({ recibo: z.string().max(200) }).strict();
export const confirmarCheckinSchema = z
  .object({
    passe,
    rgm,
    diaPedido1: diaUtilRegularEnum,
    diaPedido2: diaUtilRegularEnum,
    robotica: z.boolean(),
    telefone: z
      .string()
      .trim()
      .regex(/^[0-9()+\s-]{8,20}$/, "Telefone invalido.")
      .optional(),
  })
  .strict()
  .refine((d) => d.diaPedido1 !== d.diaPedido2, {
    message: "A 1a e a 2a opcao de dia devem ser diferentes.",
    path: ["diaPedido2"],
  });
export type ConfirmarCheckinInput = z.infer<typeof confirmarCheckinSchema>;
