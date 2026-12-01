/**
 * Valida o parametro `redirect` vindo da URL: so aceita caminho do proprio
 * site ("/algo?x=1"). Qualquer outra coisa (outro dominio, "//host", "/\host",
 * esquema como "javascript:") cai no destino padrao. Evita redirecionamento
 * aberto depois do login.
 */
export function destinoSeguro(valor: string | null | undefined, padrao: string): string {
  if (!valor || valor[0] !== "/" || valor[1] === "/" || valor[1] === "\\") return padrao;
  // Controles e barras invertidas: o navegador as normaliza e o caminho pode virar outro host.
  if (/[\u0000-\u001f\u007f\\]/.test(valor)) return padrao;
  try {
    const url = new URL(valor, "http://site.invalido");
    if (url.origin !== "http://site.invalido") return padrao;
  } catch {
    return padrao;
  }
  // Redirecionar para a propria tela de login/troca nao leva a lugar nenhum.
  const caminho = valor.split(/[?#]/)[0];
  if (caminho === "/login") return padrao;
  return valor;
}
