import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../config/env";

/** Tempo de vida de cada codigo; aceitamos a janela atual e a anterior (ate ~40 s). */
export const JANELA_SEGUNDOS = 20;

export function janelaDe(agoraMs: number): number {
  return Math.floor(agoraMs / 1000 / JANELA_SEGUNDOS);
}

/** HMAC-SHA256(segredo, "<aula>:<janela>"), 16 primeiros bytes em base64url (22 caracteres). */
export function codigoDaChamada(aulaUuid: string, janela: number, segredo: string = env.presencaSegredo): string {
  return createHmac("sha256", segredo)
    .update(`${aulaUuid}:${janela}`)
    .digest()
    .subarray(0, 16)
    .toString("base64url");
}

function iguais(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/** "vencido" quando o codigo e da 2a ou 3a janela atras (leitura tardia); "invalido" para o resto. */
export function validarCodigo(
  aulaUuid: string,
  codigo: string,
  agoraMs: number = Date.now(),
  segredo: string = env.presencaSegredo,
): "ok" | "vencido" | "invalido" {
  if (typeof codigo !== "string" || codigo === "") return "invalido";
  if (!Number.isFinite(agoraMs)) return "invalido";
  const atual = janelaDe(agoraMs);
  // Confere todas as janelas candidatas sem interromper cedo.
  const bate = (atras: number) => iguais(codigo, codigoDaChamada(aulaUuid, atual - atras, segredo));
  const [a0, a1, a2, a3] = [bate(0), bate(1), bate(2), bate(3)];
  if (a0 || a1) return "ok";
  if (a2 || a3) return "vencido";
  return "invalido";
}

/** Segundos ate o codigo trocar: de 1 a 20 (na virada volta a 20). */
export function segundosAteTrocar(agoraMs: number): number {
  const fim = (janelaDe(agoraMs) + 1) * JANELA_SEGUNDOS * 1000;
  return Math.ceil((fim - agoraMs) / 1000);
}
