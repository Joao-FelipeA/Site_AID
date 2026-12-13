import { XMLParser } from "fast-xml-parser";

export interface ItemFeed {
  titulo: string;
  link: string;
  data: Date;
  imagem?: string;
}

const analisador = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  processEntities: true,
  htmlEntities: true,
  trimValues: true,
});

const comoLista = <T>(valor: T | T[] | undefined): T[] => (valor === undefined || valor === null ? [] : Array.isArray(valor) ? valor : [valor]);

/** Texto de um no do XML: pode vir como texto puro ou como objeto com "#text" (Atom com type="html"). */
function texto(no: unknown): string {
  if (typeof no === "string") return no;
  if (typeof no === "number") return String(no);
  if (no && typeof no === "object" && "#text" in no) return texto((no as Record<string, unknown>)["#text"]);
  return "";
}

/** RSS traz o endereco no texto; Atom, no atributo href (preferindo rel="alternate" ou sem rel). */
function enderecoDoItem(link: unknown): string {
  const candidatos = comoLista(link as unknown);
  for (const c of candidatos) {
    if (typeof c === "string") return c.trim();
  }
  for (const c of candidatos) {
    if (c && typeof c === "object") {
      const obj = c as Record<string, unknown>;
      const rel = obj["@_rel"];
      if ((rel === undefined || rel === "alternate") && typeof obj["@_href"] === "string") return obj["@_href"].trim();
    }
  }
  return "";
}

const TAMANHO_MAXIMO_DO_ENDERECO = 1000;
// Enfeites que os sites colocam no meio do texto: banners, logotipos, avatares, contadores e produtos de loja.
const NAO_E_FOTO = /\/themes\/|gravatar|avatar|logo|pixel|emoji|media-amazon|\.gif($|\?)/i;

function fotoAceita(url: unknown): string | undefined {
  if (typeof url !== "string" || url.length > TAMANHO_MAXIMO_DO_ENDERECO) return undefined;
  try {
    const endereco = new URL(url.trim());
    return endereco.protocol === "https:" && !NAO_E_FOTO.test(endereco.href) ? endereco.href : undefined;
  } catch {
    return undefined;
  }
}

/** Foto da materia, na ordem em que os feeds costumam informar: anexo, media:* e a primeira do texto. */
function imagemDoItem(item: Record<string, unknown>): string | undefined {
  const candidatas: unknown[] = [];
  for (const chave of ["enclosure", "media:content", "media:thumbnail"]) {
    for (const no of comoLista(item[chave] as unknown)) {
      if (!no || typeof no !== "object") continue;
      const atributos = no as Record<string, unknown>;
      const tipo = String(atributos["@_type"] ?? atributos["@_medium"] ?? "image");
      if (tipo.startsWith("image")) candidatas.push(atributos["@_url"]);
    }
  }
  const html = texto(item["content:encoded"]) || texto(item.content) || texto(item.description);
  for (const achada of html.matchAll(/<img\b[^>]*?\ssrc=["']([^"']+)["']/gi)) candidatas.push(achada[1].replace(/&amp;/g, "&"));

  for (const c of candidatas) {
    const url = fotoAceita(c);
    if (url) return url;
  }
  return undefined;
}

function dataDoItem(item: Record<string, unknown>): Date {
  const bruta = texto(item.pubDate) || texto(item.published) || texto(item.updated) || texto(item["dc:date"]);
  const data = new Date(bruta);
  const agora = new Date();
  // Data ausente, invalida ou no futuro (relogio errado no site de origem) vira "agora".
  if (Number.isNaN(data.getTime()) || data.getTime() > agora.getTime() + 86_400_000) return agora;
  return data;
}

/** Le RSS 2.0, RSS 1.0 (RDF) e Atom. Qualquer coisa que nao seja feed, ou estiver quebrada, vira lista vazia. */
export function lerFeed(xml: string): ItemFeed[] {
  let documento: Record<string, any>;
  try {
    documento = analisador.parse(xml);
  } catch {
    return [];
  }
  const itens: Record<string, unknown>[] = comoLista(
    documento?.rss?.channel?.item ?? documento?.feed?.entry ?? documento?.["rdf:RDF"]?.item,
  );

  const lidos: ItemFeed[] = [];
  for (const item of itens) {
    if (!item || typeof item !== "object") continue;
    const titulo = texto(item.title).trim();
    const link = enderecoDoItem(item.link);
    if (titulo && link) lidos.push({ titulo, link, data: dataDoItem(item), imagem: imagemDoItem(item) });
  }
  return lidos;
}
