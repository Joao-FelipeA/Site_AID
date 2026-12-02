import { ApiError } from "./api";

export type ErrosPorCampo = Record<string, string>;

/** Primeira mensagem de cada campo em `detalhes.fieldErrors` (400 de validacao). */
export function errosPorCampo(e: unknown): ErrosPorCampo {
  if (!(e instanceof ApiError)) return {};
  const campos = (e.detalhes as { fieldErrors?: Record<string, string[] | undefined> } | undefined)?.fieldErrors;
  const saida: ErrosPorCampo = {};
  for (const [campo, mensagens] of Object.entries(campos ?? {})) if (mensagens?.[0]) saida[campo] = mensagens[0];
  return saida;
}
