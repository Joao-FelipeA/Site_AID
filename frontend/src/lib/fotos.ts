import { buscarFoto, buscarFotoAutor, buscarFotoDeUsuario } from "./api";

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

/** Miniaturas dos autores do forum, por `autorUuid`. */
const cacheAutores = new Map<string, Promise<Blob | null>>();

export function fotoAutorEmCache(autorUuid: string): Promise<Blob | null> {
  let promessa = cacheAutores.get(autorUuid);
  if (!promessa) {
    promessa = buscarFotoAutor(autorUuid);
    cacheAutores.set(autorUuid, promessa);
    const propria = promessa;
    const esquecer = () => {
      // So apaga a propria entrada: um logout/login no meio pode ter posto outra no lugar.
      if (cacheAutores.get(autorUuid) === propria) cacheAutores.delete(autorUuid);
    };
    propria.catch(esquecer);
    // Sem foto (404) so vale por um minuto: a pessoa pode enviar uma foto depois.
    propria
      .then((blob) => {
        if (blob === null) setTimeout(esquecer, 60_000);
      })
      .catch(() => {});
  }
  return promessa;
}

/** A pessoa trocou, removeu ou mudou a visibilidade da propria foto. */
export function esquecerFotoDoAutor(autorUuid: string): void {
  cacheAutores.delete(autorUuid);
}

/** Miniaturas vistas pelo admin na lista de usuarios; a chave muda quando a conta muda. */
const cacheUsuarios = new Map<string, Promise<Blob | null>>();

export function fotoDeUsuarioEmCache(uuid: string, versao: string): Promise<Blob | null> {
  const chave = `${uuid}:${versao}`;
  let promessa = cacheUsuarios.get(chave);
  if (!promessa) {
    promessa = buscarFotoDeUsuario(uuid, chave);
    cacheUsuarios.set(chave, promessa);
    promessa.catch(() => cacheUsuarios.delete(chave));
  }
  return promessa;
}

/** Login, logout: nada da sessao anterior sobra na memoria. */
export function limparCacheFotos(): void {
  cache.clear();
  cacheAutores.clear();
  cacheUsuarios.clear();
}
