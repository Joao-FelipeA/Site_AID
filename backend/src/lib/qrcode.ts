import { randomUUID } from "crypto";

/** Token unico embutido no QR code de uma aula. */
export function gerarTokenQrCode(): string {
  return randomUUID();
}
