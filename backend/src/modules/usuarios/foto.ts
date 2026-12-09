// Foto de perfil do aluno: o arquivo enviado e sempre reencodado em WebP
// quadrado (mini e perfil), sem metadados. Os bytes originais nunca sao guardados.
import sharp from "sharp";
import { v4 as uuid } from "uuid";
import { AppError } from "../../lib/appError";
import { tipoDaImagem } from "../noticias/imagem";

// Servidor pequeno: sem cache interno e uma thread do libvips, uma foto por vez.
sharp.cache(false);
sharp.concurrency(1);

export const LIMITE_FOTO = 5 * 1024 * 1024;
export const CHAVE_FOTO = /^foto-[0-9a-f-]{36}-(mini|perfil)\.webp$/;

const LIMITE_PIXELS = 25_000_000;
const TAMANHO_MINI = 96;
const TAMANHO_PERFIL = 512;

export const novaChaveDeFoto = () => `foto-${uuid()}`;

export const chavesDaFoto = (base: string) => ({ mini: `${base}-mini.webp`, perfil: `${base}-perfil.webp` });

let fila: Promise<unknown> = Promise.resolve();

/** Uma imagem por vez (em todos os pedidos): limita o pico de memoria do processo. */
export function emFila<T>(tarefa: () => Promise<T>): Promise<T> {
  const resultado = fila.then(tarefa);
  fila = resultado.catch(() => undefined);
  return resultado;
}

export const processarFoto = (bytes: Buffer): Promise<{ mini: Buffer; perfil: Buffer }> => emFila(() => processar(bytes));

async function processar(bytes: Buffer): Promise<{ mini: Buffer; perfil: Buffer }> {
  if (!tipoDaImagem(bytes)) throw new AppError(400, "Envie uma imagem PNG, JPG ou WebP.");
  try {
    // O original (possivelmente grande) e decodificado uma vez; a miniatura sai do perfil ja reduzido.
    const perfil = await sharp(bytes, { limitInputPixels: LIMITE_PIXELS, failOn: "error" })
      .rotate()
      .resize(TAMANHO_PERFIL, TAMANHO_PERFIL, { fit: "cover", position: "centre" })
      .webp({ quality: 80 })
      .toBuffer();
    const mini = await sharp(perfil)
      .resize(TAMANHO_MINI, TAMANHO_MINI, { fit: "cover", position: "centre" })
      .webp({ quality: 80 })
      .toBuffer();
    return { mini, perfil };
  } catch {
    throw new AppError(400, "Nao foi possivel ler a imagem. Tente outra foto.");
  }
}
