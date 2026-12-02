import { XMLParser } from "fast-xml-parser";

export interface ItemFeed {
  titulo: string;
  link: string;
  data: Date;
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
    if (titulo && link) lidos.push({ titulo, link, data: dataDoItem(item) });
  }
  return lidos;
}
