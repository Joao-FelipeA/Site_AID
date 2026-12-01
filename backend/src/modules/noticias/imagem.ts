// Imagens das noticias. Dividem o armazenamento com os materiais do
// planejamento, que sao privados; o prefixo "noticia-" e o que separa os dois.

export const CHAVE_IMAGEM = /^noticia-[0-9a-f-]{36}\.(png|jpg|webp)$/;

const comecaCom = (bytes: Buffer, assinatura: number[], posicao = 0) =>
  bytes.subarray(posicao, posicao + assinatura.length).equals(Buffer.from(assinatura));

/** Decide pelos bytes iniciais; nome e Content-Type vindos do cliente nao contam. */
export function tipoDaImagem(bytes: Buffer): "png" | "jpg" | "webp" | null {
  if (comecaCom(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (comecaCom(bytes, [0xff, 0xd8, 0xff])) return "jpg";
  if (comecaCom(bytes, [...Buffer.from("RIFF")]) && comecaCom(bytes, [...Buffer.from("WEBP")], 8)) return "webp";
  return null;
}
