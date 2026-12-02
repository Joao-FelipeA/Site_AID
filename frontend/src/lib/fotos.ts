import { buscarFoto } from "./api";

/**
 * Cache em memoria das fotos baixadas. A chave sempre comeca por
 * `${uuid}:${dtaAtualizacao}`: uma foto nunca e reaproveitada por outro usuario
 * nem depois de trocada.
 */
const cache = new Map<string, Promise<Blob | null>>();

export function fotoEmCache(versao: string, tamanho: "mini" | "perfil"): Promise<Blob | null> {
  const chave = `${versao}:${tamanho}`;
  let promessa = cache.get(chave);
  if (!promessa) {
    promessa = buscarFoto(tamanho, versao);
    cache.set(chave, promessa);
    // Falha nao fica guardada: a proxima tentativa baixa de novo.
    promessa.catch(() => cache.delete(chave));
  }
  return promessa;
}

/** Esquece as fotos de quem nao e `uuidAtual` (troca de usuario). */
export function manterSoFotosDe(uuidAtual: string): void {
  for (const chave of [...cache.keys()]) {
    if (!chave.startsWith(`${uuidAtual}:`)) cache.delete(chave);
  }
}

/** Login, logout: nada da sessao anterior sobra na memoria. */
export function limparCacheFotos(): void {
  cache.clear();
}
