import { ApiError } from "./api";

export type ErrosPorCampo = Record<string, string>;

// O servidor escreve sem acento; aqui volta o texto acentuado (so o que conhecemos).
const ACENTOS: [string, string][] = [
  ["contem caractere invalido", "contém caractere inválido"],
  ["deve ter no maximo", "deve ter no máximo"],
  ["e obrigatorio", "é obrigatório"],
  ["invalido", "inválido"],
  ["Credenciais invalidas", "Credenciais inválidas"],
  ["nao pode escrever no forum", "não pode escrever no fórum"],
  ["Nome no forum", "Nome no fórum"],
  ["Envie uma foto antes de torna-la publica", "Envie uma foto antes de torná-la pública"],
  ["autor desta mensagem nao existe mais", "autor desta mensagem não existe mais"],
  ["Visitante nao encontrado", "Visitante não encontrado"],
  ["A foto mudou durante a remocao", "A foto mudou durante a remoção"],
  ["Voce nao pode denunciar a propria", "Você não pode denunciar a própria"],
  ["Voce ", "Você "],
  ["Topico fechado", "Tópico fechado"],
  ["nao pode mais ser alterada", "não pode mais ser alterada"],
  ["Topico nao encontrado", "Tópico não encontrado"],
  ["Mensagem nao encontrada", "Mensagem não encontrada"],
  ["ocultada pela moderacao", "ocultada pela moderação"],
  ["Mensagem ja removida", "Mensagem já removida"],
  ["Nao e possivel bloquear", "Não é possível bloquear"],
  ["RGM e obrigatorio", "RGM é obrigatório"],
  ["Materiais disponiveis", "Materiais disponíveis"],
  ["Material nao encontrado", "Material não encontrado"],
  ["O telefone nao confere", "O telefone não confere"],
  ["O e-mail nao confere", "O e-mail não confere"],
];

export function acentuar(mensagem: string): string {
  let saida = mensagem;
  for (const [de, para] of ACENTOS) saida = saida.split(de).join(para);
  return saida;
}

/** Primeira mensagem de cada campo em `detalhes.fieldErrors` (400 de validacao). */
export function errosPorCampo(e: unknown): ErrosPorCampo {
  if (!(e instanceof ApiError)) return {};
  const campos = (e.detalhes as { fieldErrors?: Record<string, string[] | undefined> } | undefined)?.fieldErrors;
  const saida: ErrosPorCampo = {};
  for (const [campo, mensagens] of Object.entries(campos ?? {})) if (mensagens?.[0]) saida[campo] = acentuar(mensagens[0]);
  return saida;
}
