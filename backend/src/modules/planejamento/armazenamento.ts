import { promises as fs } from "fs";
import path from "path";
import { env } from "../../config/env";
import type { Response } from "express";
import { AppError } from "../../lib/appError";

// Onde ficam os arquivos dos materiais: Supabase Storage (bucket privado)
// quando SUPABASE_URL e SUPABASE_SERVICE_KEY estao definidos; senao, disco
// local, que em muita hospedagem e apagado a cada deploy.

const { url, chaveServico, bucket } = env.supabase;
export const usandoSupabase = Boolean(url && chaveServico);

const caminhoLocal = (chave: string) => path.join(env.pastaUploads, path.basename(chave));

function supabase(chave: string, init: RequestInit) {
  return fetch(`${url}/storage/v1/object/${bucket}/${path.basename(chave)}`, {
    ...init,
    headers: { Authorization: `Bearer ${chaveServico}`, apikey: chaveServico, ...(init.headers as Record<string, string>) },
  });
}

export async function salvarArquivo(chave: string, conteudo: Buffer): Promise<void> {
  if (!usandoSupabase) {
    await fs.mkdir(env.pastaUploads, { recursive: true });
    await fs.writeFile(caminhoLocal(chave), conteudo);
    return;
  }
  const resposta = await supabase(chave, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: conteudo,
  });
  if (!resposta.ok) {
    console.error("Supabase Storage (envio):", resposta.status, await resposta.text());
    throw new AppError(502, "Nao foi possivel guardar o arquivo.");
  }
}

export async function lerArquivo(chave: string): Promise<Buffer> {
  if (!usandoSupabase) {
    try {
      return await fs.readFile(caminhoLocal(chave));
    } catch {
      throw new AppError(404, "Arquivo nao encontrado no armazenamento.");
    }
  }
  const resposta = await supabase(chave, { method: "GET" });
  if (!resposta.ok) throw new AppError(404, "Arquivo nao encontrado no armazenamento.");
  return Buffer.from(await resposta.arrayBuffer());
}

/** Falha ao apagar nao impede a operacao: no pior caso sobra um arquivo orfao. */
export async function removerArquivo(chave: string): Promise<void> {
  try {
    if (usandoSupabase) await supabase(chave, { method: "DELETE" });
    else await fs.rm(caminhoLocal(chave), { force: true });
  } catch (erro) {
    console.error("Falha ao apagar arquivo", chave, erro);
  }
}

/** So estes tipos podem abrir no navegador; qualquer outro e so download. */
const TIPOS_VISUALIZAVEIS: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".txt": "text/plain; charset=utf-8",
};

export const tipoVisualizavel = (chave: string): string | undefined => TIPOS_VISUALIZAVEIS[path.extname(chave)];

/** Responde com o arquivo de um material: so os tipos seguros abrem no navegador. */
export async function enviarMaterial(
  res: Response,
  material: { arquivoChave: string | null; arquivoNome: string | null },
  baixar: boolean,
): Promise<void> {
  if (!material.arquivoChave) throw new AppError(404, "Este material nao tem arquivo.");
  const conteudo = await lerArquivo(material.arquivoChave);
  const tipo = tipoVisualizavel(material.arquivoChave);
  const nome = material.arquivoNome ?? "arquivo";
  res.set({
    "Content-Type": tipo ?? "application/octet-stream",
    "Content-Disposition": `${tipo && !baixar ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(nome)}`,
    "Cache-Control": "no-store",
  });
  res.end(conteudo);
}
