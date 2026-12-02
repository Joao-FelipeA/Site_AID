// Foto de perfil do aluno: o arquivo enviado e sempre reencodado em WebP
// quadrado (mini e perfil), sem metadados. Os bytes originais nunca sao guardados.
import sharp from "sharp";
import { v4 as uuid } from "uuid";
import { AppError } from "../../lib/appError";
import { tipoDaImagem } from "../noticias/imagem";

export const LIMITE_FOTO = 5 * 1024 * 1024;
export const CHAVE_FOTO = /^foto-[0-9a-f-]{36}-(mini|perfil)\.webp$/;

const LIMITE_PIXELS = 40_000_000;
const TAMANHO_MINI = 96;
const TAMANHO_PERFIL = 512;

export const novaChaveDeFoto = () => `foto-${uuid()}`;

export const chavesDaFoto = (base: string) => ({ mini: `${base}-mini.webp`, perfil: `${base}-perfil.webp` });

export async function processarFoto(bytes: Buffer): Promise<{ mini: Buffer; perfil: Buffer }> {
  if (!tipoDaImagem(bytes)) throw new AppError(400, "Envie uma imagem PNG, JPG ou WebP.");
  try {
    // Decodifica uma vez so; cada tamanho sai de um clone do mesmo decodificador.
    const base = sharp(bytes, { limitInputPixels: LIMITE_PIXELS, failOn: "error" }).rotate();
    const gerar = (tamanho: number) =>
      base.clone().resize(tamanho, tamanho, { fit: "cover", position: "centre" }).webp({ quality: 80 }).toBuffer();
    const [mini, perfil] = await Promise.all([gerar(TAMANHO_MINI), gerar(TAMANHO_PERFIL)]);
    return { mini, perfil };
  } catch {
    throw new AppError(400, "Nao foi possivel ler a imagem. Tente outra foto.");
  }
}
