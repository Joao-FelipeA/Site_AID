/**
 * Le o `exp` do JWT so pra saber se a sessao guardada ainda serve (a
 * assinatura quem confere e a API). Token ilegivel ou sem `exp` nao vale.
 */
export function tokenExpirado(token: string, agoraMs = Date.now()): boolean {
  try {
    const partes = token.split(".");
    if (partes.length !== 3) return true;
    const base64 = partes[1].replace(/-/g, "+").replace(/_/g, "/");
    const { exp } = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")));
    return typeof exp !== "number" || exp * 1000 <= agoraMs;
  } catch {
    return true;
  }
}
