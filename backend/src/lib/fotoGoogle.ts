import sharp from "sharp";

const TAMANHO_MAXIMO = 2 * 1024 * 1024;

/** So aceita imagem servida pelo Google: o endereco e baixado pelo nosso servidor. */
export function enderecoDeFotoGoogle(valor: unknown): string | null {
  if (typeof valor !== "string" || valor.length > 1000) return null;
  try {
    const url = new URL(valor);
    const doGoogle = url.hostname.endsWith(".googleusercontent.com");
    return url.protocol === "https:" && doGoogle && !url.port && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

/** Ponto de substituicao para os testes nunca falarem com o Google. */
export const baixadorDeFoto = {
  async baixar(url: string): Promise<Buffer> {
    const resposta = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(5000) });
    const tipo = resposta.headers.get("content-type") ?? "";
    const tamanho = Number(resposta.headers.get("content-length") ?? 0);
    if (!resposta.ok || !tipo.startsWith("image/") || tamanho > TAMANHO_MAXIMO) throw new Error("Foto indisponivel.");
    const bytes = Buffer.from(await resposta.arrayBuffer());
    if (bytes.length > TAMANHO_MAXIMO) throw new Error("Foto grande demais.");
    return bytes;
  },
};

/** Miniatura no mesmo formato das fotos dos alunos. O navegador de quem le nunca fala com o Google. */
export async function miniaturaDaFotoGoogle(url: string): Promise<Buffer> {
  const bytes = await baixadorDeFoto.baixar(url);
  return sharp(bytes, { limitInputPixels: 4_000_000 }).resize(96, 96, { fit: "cover" }).webp().toBuffer();
}
