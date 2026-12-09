import { OAuth2Client } from "google-auth-library";
import { env } from "../config/env";
import { AppError } from "./appError";
import { enderecoDeFotoGoogle } from "./fotoGoogle";

export interface IdentidadeGoogle {
  sub: string;
  email: string;
  nome: string;
  foto?: string | null;
}

/** O Google nao pode ser consultado agora (rede, DNS, download das chaves): 503, e a tentativa nao conta no limite. */
export class ErroGoogleIndisponivel extends AppError {
  constructor() {
    super(503, "Login com Google indisponivel.");
  }
}

const CODIGOS_DE_REDE = new Set([
  "ENOTFOUND", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "EAI_AGAIN", "ECONNABORTED", "ENETUNREACH", "EPIPE", "ERR_NETWORK",
]);

/**
 * A biblioteca lanca erro comum para token ruim (assinatura, audiencia, expiracao,
 * "Wrong number of segments", "No pem found..."). Falha de rede/chaves vem como
 * GaxiosError, com `code` de rede ou com a mensagem de download das chaves.
 */
export function ehFalhaDeRede(erro: unknown): boolean {
  const e = erro as { name?: string; code?: unknown; message?: string } | null;
  if (!e) return false;
  if (typeof e.code === "string" && CODIGOS_DE_REDE.has(e.code)) return true;
  if (e.name === "GaxiosError") return true;
  return typeof e.message === "string" && e.message.startsWith("Failed to retrieve verification certificates");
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
  let ticket;
  try {
    ticket = await cliente.verifyIdToken({ idToken: credential, audience });
  } catch (erro) {
    // Rede/download das chaves do Google: nao e culpa do token (503, nao 401).
    if (ehFalhaDeRede(erro)) throw new ErroGoogleIndisponivel();
    throw erro;
  }
  const payload = ticket.getPayload();
  if (!payload || !payload.sub || !payload.email || payload.email_verified !== true) {
    throw new Error("ID token do Google sem sub ou com e-mail nao verificado.");
  }
  return { sub: payload.sub, email: payload.email, nome: payload.name ?? "", foto: enderecoDeFotoGoogle(payload.picture) };
}

let cliente: OAuth2Client | undefined;

async function verificarNoGoogle(credential: string): Promise<IdentidadeGoogle> {
  // Defesa extra: o servico ja barra antes, mas nunca valide sem audiencia configurada.
  if (!env.googleClientId) throw new AppError(503, "Login com Google indisponivel.");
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
