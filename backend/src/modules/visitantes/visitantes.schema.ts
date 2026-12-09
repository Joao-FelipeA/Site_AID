import { z } from "zod";
import { INVISIVEIS } from "../../lib/texto";

/** Apelido do visitante: aparado, 2 a 40 caracteres, sem caracteres de controle ou invisiveis. */
export const apelidoSchema = z
  .string({ required_error: "Nome e obrigatorio.", invalid_type_error: "Nome invalido." })
  .trim()
  // Conta em pontos de codigo (como apelidoInicial), nao em unidades UTF-16: emoji conta 1.
  .refine((v) => Array.from(v).length >= 2, "Nome deve ter pelo menos 2 caracteres.")
  .refine((v) => Array.from(v).length <= 40, "Nome deve ter no maximo 40 caracteres.")
  .refine((v) => !INVISIVEIS.test(v), "Nome contem caractere invalido.");

export const loginGoogleSchema = z.object({
  // Um ID token do Google tem poucos KB; o teto barra lixo antes de gastar CPU no verificador.
  credential: z.string().min(1).max(4096),
  aceitoRegras: z.boolean().optional(),
});

export const fotoVisitanteSchema = z.object({ mostrar: z.boolean() }).strict();

export const atualizarVisitanteSchema = z.object({ nome: apelidoSchema });
