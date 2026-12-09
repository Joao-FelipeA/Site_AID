// Fotos das doacoes: o formulario e publico, entao o arquivo enviado e sempre
// reencodado em WebP (sem metadados, como o local onde a foto foi tirada) e so
// administradores o veem. Quem acabou de registrar recebe um passe curto, que
// vale apenas para anexar fotos naquela doacao.
import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import sharp from "sharp";
import { env } from "../../config/env";
import { AppError } from "../../lib/appError";
import { tipoDaImagem } from "../noticias/imagem";
import { emFila } from "../usuarios/foto";

export const LIMITE_FOTO_DOACAO = 5 * 1024 * 1024;
export const MAXIMO_FOTOS = 3;
const LADO_MAXIMO = 1600;
const LIMITE_PIXELS = 25_000_000;
const VALIDADE_DO_PASSE_MS = 15 * 60 * 1000;

export const novaChaveDeDoacao = () => `doacao-${randomUUID()}.webp`;

const assinar = (texto: string) => createHmac("sha256", env.jwtSecret).update(`foto-de-doacao:${texto}`).digest("hex");

export function criarPasse(doacaoUuid: string, agora = Date.now()): string {
  const validade = agora + VALIDADE_DO_PASSE_MS;
  return `${validade}.${assinar(`${doacaoUuid}.${validade}`)}`;
}

export function conferirPasse(passe: unknown, doacaoUuid: string, agora = Date.now()): void {
  const [validade, assinatura] = typeof passe === "string" ? passe.split(".") : [];
  const esperada = Buffer.from(assinar(`${doacaoUuid}.${validade}`));
  const recebida = Buffer.from(assinatura ?? "");
  const confere = recebida.length === esperada.length && timingSafeEqual(recebida, esperada);
  if (!confere || !(Number(validade) > agora)) {
    throw new AppError(403, "O prazo para anexar fotos terminou. Registre a doacao de novo ou envie a foto a equipe.");
  }
}

export function processarFotoDeDoacao(bytes: Buffer): Promise<Buffer> {
  return emFila(async () => {
    if (!tipoDaImagem(bytes)) throw new AppError(400, "Envie uma imagem PNG, JPG ou WebP.");
    try {
      return await sharp(bytes, { limitInputPixels: LIMITE_PIXELS, failOn: "error" })
        .rotate()
        .resize(LADO_MAXIMO, LADO_MAXIMO, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
    } catch {
      throw new AppError(400, "Nao foi possivel ler a imagem. Tente outra foto.");
    }
  });
}
