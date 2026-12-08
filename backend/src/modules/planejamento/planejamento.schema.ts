import { z } from "zod";
import { dataValida } from "./calendario";

const texto = z.string().max(20_000);
const obrigatorio = z.string().trim().min(1, "Campo obrigatorio.").max(300);
const data = z.string().refine(dataValida, "Data invalida (use AAAA-MM-DD).");
const dataOpcional = z.preprocess((v) => (v === "" ? null : v), data.nullable());
const hora = z.preprocess(
  (v) => (v === "" ? null : v),
  z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora invalida (use HH:MM).").nullable(),
);
const id = z.number().int().positive();
const idOpcional = id.nullable();

export const STATUS_AULA = ["planejada", "em_andamento", "realizada", "adiada", "cancelada"] as const;
export const STATUS_ATIVIDADE = ["a_planejar", "planejada", "em_execucao", "concluida", "nao_realizada"] as const;

export const horarioSchema = z.object({
  diaSemana: z.number().int().min(0).max(6),
  inicio: hora.optional(),
  fim: hora.optional(),
  rotulo: texto.optional(),
});

export const moduloSchema = z.object({
  nome: obrigatorio,
  descricao: texto.optional(),
  objetivos: texto.optional(),
  status: z.enum(["planejamento", "em_andamento", "concluido", "pausado"]).optional(),
  cor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  ordem: z.number().int().optional(),
});

export const conteudoSchema = z.object({
  moduloId: id,
  titulo: obrigatorio,
  trabalhado: z.boolean().optional(),
  ordem: z.number().int().optional(),
});

export const atividadeSchema = z.object({
  nome: obrigatorio,
  aulaId: idOpcional.optional(),
  moduloId: idOpcional.optional(),
  descricao: texto.optional(),
  objetivo: texto.optional(),
  materiais: texto.optional(),
  passos: texto.optional(),
  duracaoMin: z.number().int().min(0).max(10_000).nullable().optional(),
  observacoes: texto.optional(),
  registroExecucao: texto.optional(),
  status: z.enum(STATUS_ATIVIDADE).optional(),
});

export const compromissoSchema = z.object({
  titulo: obrigatorio,
  data,
  inicio: hora.optional(),
  fim: hora.optional(),
  tipo: z.enum(["reuniao", "coleta", "entrega", "outro"]).optional(),
  descricao: texto.optional(),
  concluido: z.boolean().optional(),
});

/** Devolvido por POST /arquivos. A chave e sempre gerada pelo servidor. */
export const arquivoSchema = z.object({
  chave: z.string().regex(/^[0-9a-f-]{36}(\.[a-z0-9]{1,8})?$/, "Arquivo invalido."),
  nome: obrigatorio,
  tamanho: z.number().int().min(0),
});

export const materialSchema = z.object({
  nome: obrigatorio,
  descricao: texto.optional(),
  tipo: z.string().max(40).optional(),
  moduloId: idOpcional.optional(),
  aulaId: idOpcional.optional(),
  tags: texto.optional(),
  arquivo: arquivoSchema.optional(),
  visivelAluno: z.boolean().optional(),
});

export const aulaSchema = z.object({
  titulo: obrigatorio,
  data,
  inicio: hora.optional(),
  fim: hora.optional(),
  moduloId: idOpcional.optional(),
  tema: texto.optional(),
  objetivos: texto.optional(),
  roteiro: texto.optional(),
  observacoes: texto.optional(),
  registroExecucao: texto.optional(),
  status: z.enum(STATUS_AULA).optional(),
  fixada: z.boolean().optional(),
});

const recorrenciaSchema = z.object({
  frequencia: z.enum(["semanal", "mensal", "diaria"]),
  intervalo: z.number().int().min(1).max(52).optional(),
  diasSemana: z.array(z.number().int().min(0).max(6)).optional(),
  fim: dataOpcional.optional(),
  quantidade: z.number().int().min(1).max(400).nullable().optional(),
});

export const novaAulaSchema = aulaSchema.extend({
  conteudoIds: z.array(id).optional(),
  recorrencia: recorrenciaSchema.optional(),
});

export const edicaoAulaSchema = aulaSchema.partial().extend({
  conteudoIds: z.array(id).optional(),
  /** Em aulas de uma sequencia: quais recebem a alteracao. */
  escopo: z.enum(["uma", "seguintes", "todas"]).optional(),
});

export const semestreSchema = z.object({
  ano: z.number().int().min(2000).max(2100),
  periodo: z.number().int().min(1).max(2),
  nome: z.string().trim().max(60).optional(),
  inicio: dataOpcional.optional(),
  fim: dataOpcional.optional(),
  observacoes: texto.optional(),
});

export const cursoSchema = z.object({
  semestreId: id,
  nome: obrigatorio,
  horarioIds: z.array(id).max(20).optional(),
  inicio: dataOpcional.optional(),
  copiarDe: id.optional(),
});

export const itemSchema = z.object({
  titulo: obrigatorio,
  tipo: z.enum(["aula", "pratica", "revisao", "extra", "avaliacao"]).optional(),
  ativo: z.boolean().optional(),
  moduloId: idOpcional.optional(),
  tema: texto.optional(),
  objetivos: texto.optional(),
  roteiro: texto.optional(),
  link: z.string().trim().max(2000).regex(/^(https?:\/\/.*)?$/i, "O link deve comecar com http:// ou https://.").optional(),
});

export const novosItensSchema = z.object({ itens: z.array(itemSchema).min(1).max(300) });
export const ordemSchema = z.object({ ids: z.array(id) });
export const copiarSchema = z.object({ deCursoId: id });
export const datasSemAulaSchema = z.object({
  datas: z.array(z.object({ data, motivo: z.string().max(200).optional() })).max(500),
});
