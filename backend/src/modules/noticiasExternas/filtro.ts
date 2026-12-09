const TAMANHO_MAXIMO = 200;

const ENTIDADES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " " };

/** Titulo como texto simples: sem tags, entidades resolvidas, espacos uniformes, no maximo 200 caracteres. */
export function limparTitulo(bruto: string): string {
  const semTags = bruto.replace(/<[^>]*>/g, " ");
  const decodificado = semTags
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/g, (e) => ENTIDADES[e] ?? e)
    .replace(/&#(\d{1,6});/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)));
  const limpo = decodificado.replace(/\s+/g, " ").trim();
  return limpo.length > TAMANHO_MAXIMO ? `${limpo.slice(0, TAMANHO_MAXIMO - 1).trimEnd()}…` : limpo;
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// O site e de um projeto de extensao: nada de propaganda de loja nem de assunto pesado.
const PROPAGANDA =
  /\b(cupom|cupons|oferta|ofertas|promocao|promocoes|xepa|black friday|desconto|descontos|menor preco|liquidacao|imperdivel|nuuvem)\b|\d+\s*%\s*off\b/;
const SENSIVEL =
  /\b(suicidio|assassin\w*|estupr\w*|porn\w*|sexo|sexual|nude|nudes|morte|mortes|morto|morta|mortos|mortas|morre|morrem|matou|matam|tiroteio|terroris\w*|pedofil\w*|abuso)\b/;

const LOTERIA = /\b(loteria|loterias|lotofacil|lotomania|mega-?sena|quina|timemania|dupla sena)\b/;
const VIOLENCIA = /\b(bomba|bombas|explosivo|explosivos)\b/;

/** So o conteudo; vale tambem para o que ja esta guardado no banco. */
export function conteudoAceito(titulo: string): boolean {
  const t = semAcento(titulo);
  return ![PROPAGANDA, SENSIVEL, LOTERIA, VIOLENCIA].some((regra) => regra.test(t));
}

/** Falso se o titulo parece propaganda ou toca em assunto sensivel. Nao ha filtro perfeito: o admin pode ocultar. */
export function tituloAceito(titulo: string): boolean {
  return titulo.length >= 10 && conteudoAceito(titulo);
}

export interface FonteComDominio {
  dominio: string;
  /** Quando o dominio e compartilhado com outros sites (ex.: um portal), so este caminho vale. */
  prefixoCaminho?: string;
}

// O pedido e tecnologia e hardware: secoes de entretenimento ficam de fora pelo endereco.
const SECOES_FORA = new Set([
  "games", "jogos", "voxel", "entretenimento", "cinema", "series", "filmes", "musica", "esporte", "esportes", "celebridades", "apostas", "loteria", "loterias",
]);

/** Falso se o endereco da materia esta numa secao de jogos, cinema, esportes etc. */
export function assuntoAceito(link: string): boolean {
  let caminho: string;
  try {
    caminho = new URL(link).pathname;
  } catch {
    return false;
  }
  return !caminho.toLowerCase().split("/").some((trecho) => SECOES_FORA.has(trecho));
}

/**
 * O endereco da materia precisa ser https e do dominio da fonte (ou subdominio),
 * sem usuario/senha: um feed adulterado nao pode mandar o leitor a outro lugar.
 */
export function linkDaFonte(link: string, fonte: FonteComDominio): string | null {
  if (link.length === 0 || link.length > 500) return null;
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (host !== fonte.dominio && !host.endsWith(`.${fonte.dominio}`)) return null;
  if (fonte.prefixoCaminho && !url.pathname.startsWith(fonte.prefixoCaminho)) return null;
  return url.toString();
}
