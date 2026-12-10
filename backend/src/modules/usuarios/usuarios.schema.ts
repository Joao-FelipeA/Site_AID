import { z } from "zod";
import { DiaSemana, HorarioRobotica } from "@prisma/client";
import { INVISIVEIS } from "../../lib/texto";

const diaSemanaEnum = z.nativeEnum(DiaSemana);
/** Novos pedidos de robotica: so as 15h. */
export const horarioRoboticaOferecido = z.literal(HorarioRobotica.H15, {
  errorMap: () => ({ message: "A robotica acontece somente as 15h." }),
});

/** Sexta-feira e exclusiva pra robotica: nao e mais uma opcao valida pra aula normal. */
export const diaUtilRegularEnum = diaSemanaEnum.refine((dia) => dia !== DiaSemana.SEXTA, {
  message: "Sexta-feira e exclusiva para robotica, nao esta mais disponivel para aula normal.",
});

const doisDiasPedidosSchema = z
  .object({
    diaPedido1: diaUtilRegularEnum,
    diaPedido2: diaUtilRegularEnum,
  })
  .refine((dias) => dias.diaPedido1 !== dias.diaPedido2, {
    message: "A 1a e a 2a opcao de dia devem ser diferentes.",
    path: ["diaPedido2"],
  });

/** Texto opcional de contato: trim, sem caractere nulo, limite de tamanho; vazio vira null. */
function textoOpcional(max: number, rotulo: string) {
  return z
    .string()
    .trim()
    .max(max, `${rotulo} deve ter no maximo ${max} caracteres.`)
    .refine((v) => !v.includes("\u0000"), `${rotulo} contem caractere invalido.`)
    .transform((v) => (v === "" ? null : v))
    .optional();
}

const emailOpcional = z
  .string()
  .trim()
  .max(120, "E-mail deve ter no maximo 120 caracteres.")
  .refine((v) => !v.includes("\u0000"), "E-mail contem caractere invalido.")
  .refine((v) => v === "" || z.string().email().safeParse(v).success, "E-mail invalido.")
  .transform((v) => (v === "" ? null : v))
  .optional();

export const camposContato = {
  telefone: textoOpcional(20, "Telefone"),
  email: emailOpcional,
  curso: textoOpcional(80, "Curso"),
  periodo: textoOpcional(20, "Periodo"),
};

/** Mesma validacao dos campos de contato, para as colunas da planilha de importacao. */
export const contatoPlanilhaSchema = z.object(camposContato);

export const criarUsuarioSchema = z
  .object({
    nome: z.string().trim().min(1, "Nome e obrigatorio."),
    rgm: z.string().trim().min(1, "RGM e obrigatorio."),
    eAdmin: z.boolean().optional().default(false),
    /** Se omitido, uma senha temporaria aleatoria e gerada e devolvida. */
    senha: z.string().min(4).optional(),
    diaPedido1: diaUtilRegularEnum.optional(),
    diaPedido2: diaUtilRegularEnum.optional(),
    interesseRobotica: z.boolean().optional().default(false),
    horarioRoboticaPedido: horarioRoboticaOferecido.optional(),
    ...camposContato,
  })
  .refine((dados) => !dados.diaPedido1 ===!dados.diaPedido2, {
    message: "Informe as 2 opcoes de dia, ou nenhuma.",
    path: ["diaPedido2"],
  })
  .refine((dados) => !dados.diaPedido1 || dados.diaPedido1 !== dados.diaPedido2, {
    message: "A 1a e a 2a opcao de dia devem ser diferentes.",
    path: ["diaPedido2"],
  })
  .refine((dados) => !dados.interesseRobotica || !!dados.horarioRoboticaPedido, {
    message: "Informe o horario de robotica pedido quando houver interesse.",
    path: ["horarioRoboticaPedido"],
  });
export type CriarUsuarioInput = z.infer<typeof criarUsuarioSchema>;

export const atualizarUsuarioSchema = z.object({
  nome: z.string().trim().min(1).optional(),
  rgm: z.string().trim().min(1).optional(),
  eAdmin: z.boolean().optional(),
  senha: z.string().min(4).optional(),
  ...camposContato,
});
export type AtualizarUsuarioInput = z.infer<typeof atualizarUsuarioSchema>;

/** Nome no forum: aparado, 2 a 40 pontos de codigo, sem caracteres de controle ou invisiveis; vazio limpa (null). */
const nomeExibicaoOpcional = z
  .string()
  .trim()
  .refine((v) => v === "" || Array.from(v).length >= 2, "Nome no forum deve ter pelo menos 2 caracteres.")
  .refine((v) => Array.from(v).length <= 40, "Nome no forum deve ter no maximo 40 caracteres.")
  .refine((v) => !INVISIVEIS.test(v), "Nome no forum contem caractere invalido.")
  .transform((v) => (v === "" ? null : v))
  .optional();

/** Contato e nome no forum, editados pelo proprio aluno; qualquer outro campo (nome, rgm, eAdmin...) e recusado. */
export const atualizarPerfilSchema = z.object({ ...camposContato, nomeExibicao: nomeExibicaoOpcional }).strict();
export type AtualizarPerfilInput = z.infer<typeof atualizarPerfilSchema>;

export const substituirDiaAulaSchema = doisDiasPedidosSchema;
export type SubstituirDiaAulaInput = z.infer<typeof substituirDiaAulaSchema>;

export const substituirRoboticaSchema = z
  .object({
    interesse: z.boolean(),
    horarioPedido: horarioRoboticaOferecido.optional(),
  })
  .refine((dados) => !dados.interesse || !!dados.horarioPedido, {
    message: "Informe o horario pedido quando houver interesse na robotica.",
    path: ["horarioPedido"],
  });
export type SubstituirRoboticaInput = z.infer<typeof substituirRoboticaSchema>;

export const loginSchema = z.object({
  rgm: z.string().trim().min(1, "RGM e obrigatorio.").max(40, "RGM invalido."),
  senha: z.string().min(1, "Senha e obrigatoria."),
  confirmacao: z.string().max(120).optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const alterarSenhaSchema = z.object({
  senhaAtual: z.string().min(1, "Senha atual e obrigatoria."),
  novaSenha: z.string().min(8, "Nova senha deve ter pelo menos 8 caracteres."),
});
export type AlterarSenhaInput = z.infer<typeof alterarSenhaSchema>;

export const esqueciSenhaSchema = z.object({
  rgm: z.string().trim().min(1, "RGM e obrigatorio.").max(40, "RGM invalido."),
});
export type EsqueciSenhaInput = z.infer<typeof esqueciSenhaSchema>;

export const importarUsuariosSchema = z.object({
  spreadsheetIdOuUrl: z.string().trim().min(1, "Informe o ID ou o link da planilha."),
});
export type ImportarUsuariosInput = z.infer<typeof importarUsuariosSchema>;

export const previaImportacaoSchema = importarUsuariosSchema;

export const aplicarImportacaoSchema = importarUsuariosSchema.extend({
  naoArquivar: z.array(z.string().trim().min(1).max(40, "RGM invalido.")).max(2000).optional(),
  zerarFrequencia: z.boolean().optional(),
  confirmarArquivar: z.array(z.string().trim().min(1).max(60)).max(2000).optional(),
});
export type AplicarImportacaoInput = z.infer<typeof aplicarImportacaoSchema>;

export const fotoPublicaSchema = z.object({ publica: z.boolean() }).strict();
