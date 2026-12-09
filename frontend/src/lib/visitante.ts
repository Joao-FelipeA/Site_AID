import { api, ApiError, apiFetch } from "./api";
import { acentuar } from "./erros";
import type { ContaVisitante, Visitante } from "./types";

export const APELIDO_MIN = 2;
export const APELIDO_MAX = 40;

export function entrarComGoogle(credential: string, aceitoRegras?: boolean): Promise<{ token: string; visitante: Visitante }> {
  return api.post("/auth/google", { credential, aceitoRegras });
}

/** O 400 do primeiro acesso, que pede o aceite das regras. */
export function pedeAceiteDasRegras(e: unknown): boolean {
  return e instanceof ApiError && e.status === 400 && e.message.includes("aceitar as regras");
}

export function mensagemDoLogin(e: unknown): string {
  if (!(e instanceof ApiError)) return "Não foi possível entrar com o Google. Confira a conexão e tente de novo.";
  if (e.status === 401) return "Não foi possível confirmar sua conta Google. Tente entrar de novo.";
  if (e.status === 403) return "Esta conta de visitante está bloqueada pela moderação.";
  if (e.status === 429) return "Muitas tentativas de entrada. Aguarde um pouco e tente de novo.";
  if (e.status === 503) return "O login com Google está indisponível no momento. Tente mais tarde.";
  return acentuar(e.message);
}

export function obterConta(): Promise<ContaVisitante> {
  return api.get("/visitante/me");
}

export function definirFotoVisitante(mostrar: boolean): Promise<ContaVisitante> {
  return apiFetch("/visitante/me/foto-publica", { method: "PUT", body: JSON.stringify({ mostrar }) });
}

/** `token`: usado no primeiro acesso, antes de a sessao ser guardada. */
export function renomearVisitante(nome: string, token?: string): Promise<ContaVisitante> {
  return apiFetch("/visitante/me", {
    method: "PUT",
    body: JSON.stringify({ nome }),
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
  });
}

export function apagarContaVisitante(): Promise<void> {
  return api.delete("/visitante/me");
}

/** Mesma regra do servidor (conta pontos de codigo). null = apelido aceito. */
export function erroDoApelido(valor: string): string | null {
  const nome = valor.trim();
  const tamanho = Array.from(nome).length;
  if (tamanho < APELIDO_MIN) return `O apelido deve ter pelo menos ${APELIDO_MIN} caracteres.`;
  if (tamanho > APELIDO_MAX) return `O apelido deve ter no máximo ${APELIDO_MAX} caracteres.`;
  if (/[\p{Cc}\p{Cf}]/u.test(nome)) return "O apelido contém caractere inválido.";
  return null;
}
