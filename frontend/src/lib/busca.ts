/** Minúsculas e sem acento, para a busca não depender de como a pessoa digitou. */
export const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Verdadeiro quando todas as palavras digitadas aparecem em algum dos campos. Busca vazia aceita tudo. */
export function combinaBusca(busca: string, ...campos: Array<string | null | undefined>): boolean {
  const termos = semAcento(busca).split(" ").filter(Boolean);
  if (termos.length === 0) return true;
  const texto = semAcento(campos.filter(Boolean).join(" "));
  return termos.every((t) => texto.includes(t));
}
