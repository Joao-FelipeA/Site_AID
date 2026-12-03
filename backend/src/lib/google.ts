import { OAuth2Client } from "google-auth-library";
import { env } from "../config/env";

export interface IdentidadeGoogle {
  sub: string;
  email: string;
  nome: string;
}

/** Subconjunto do OAuth2Client usado aqui (facilita simular o cliente nos testes). */
export type ClienteGoogle = Pick<OAuth2Client, "verifyIdToken">;

/**
 * Valida o ID token do Google: assinatura, expiracao e publico-alvo (`audience`)
 * ficam por conta do `verifyIdToken`; aqui exigimos ainda `sub`, e-mail e
 * `email_verified`. Lanca erro em qualquer falha.
 */
export async function verificarComCliente(
  cliente: ClienteGoogle,
  credential: string,
  audience: string,
): Promise<IdentidadeGoogle> {
  const ticket = await cliente.verifyIdToken({ idToken: credential, audience });
  const payload = ticket.getPayload();
  if (!payload || !payload.sub || !payload.email || payload.email_verified !== true) {
    throw new Error("ID token do Google sem sub ou com e-mail nao verificado.");
  }
  return { sub: payload.sub, email: payload.email, nome: payload.name ?? "" };
}

let cliente: OAuth2Client | undefined;

async function verificarNoGoogle(credential: string): Promise<IdentidadeGoogle> {
  cliente ??= new OAuth2Client();
  return verificarComCliente(cliente, credential, env.googleClientId);
}

/**
 * PONTO DE SUBSTITUICAO PARA TESTES: `verificarIdTokenGoogle` sempre chama
 * `verificadorGoogle.verificar`. Os testes trocam essa propriedade por uma
 * funcao falsa para a suite nunca falar com o Google. Em producao ela e a
 * verificacao real acima.
 */
export const verificadorGoogle: { verificar: (credential: string) => Promise<IdentidadeGoogle> } = {
  verificar: verificarNoGoogle,
};

export function verificarIdTokenGoogle(credential: string): Promise<IdentidadeGoogle> {
  return verificadorGoogle.verificar(credential);
}
