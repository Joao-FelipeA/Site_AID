import { prisma } from "../../lib/prisma";
import { assuntoAceito, limparTitulo, linkDaFonte, tituloAceito } from "./filtro";
import { lerFeed } from "./leitor";

export interface Fonte {
  id: string;
  nome: string;
  url: string;
  /** Dominio das materias; links de outro dominio sao descartados. */
  dominio: string;
  /** Para portais que hospedam varios sites: so os links deste caminho valem. */
  prefixoCaminho?: string;
}

/** Feeds publicos (sem chave de API). Dois de hardware e quatro de tecnologia em geral. */
export const FONTES: Fonte[] = [
  { id: "adrenaline", nome: "Adrenaline", url: "https://adrenaline.com.br/feed/", dominio: "adrenaline.com.br" },
  { id: "hardware", nome: "Hardware.com.br", url: "https://www.hardware.com.br/rss", dominio: "hardware.com.br" },
  { id: "tecnoblog", nome: "Tecnoblog", url: "https://tecnoblog.net/feed/", dominio: "tecnoblog.net" },
  { id: "canaltech", nome: "Canaltech", url: "https://canaltech.com.br/rss/", dominio: "canaltech.com.br" },
  { id: "olhardigital", nome: "Olhar Digital", url: "https://olhardigital.com.br/feed/", dominio: "olhardigital.com.br" },
  // O TecMundo hoje publica dentro do portal do Estadao.
  { id: "tecmundo", nome: "TecMundo", url: "https://rss.tecmundo.com.br/feed", dominio: "estadao.com.br", prefixoCaminho: "/tecmundo/" },
];

export interface RespostaDoFeed {
  /** Endereco final, depois de redirecionamentos. */
  url: string;
  status: number;
  texto: string;
}
export type Buscador = (url: string) => Promise<RespostaDoFeed>;

const LIMITE_BYTES = 2 * 1024 * 1024;
const TEMPO_LIMITE_MS = 8_000;
const POR_FONTE = 30;
const GUARDAR_DIAS = 30;

async function buscarDeVerdade(url: string): Promise<RespostaDoFeed> {
  const resposta = await fetch(url, {
    headers: {
      "User-Agent": "ProjetoAID/1.0 (leitor de manchetes)",
      Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
  });
  // Le o corpo aos poucos para nao carregar uma resposta gigante inteira na memoria.
  const leitor = resposta.body?.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  if (leitor) {
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.byteLength;
      if (total > LIMITE_BYTES) {
        await leitor.cancel();
        throw new Error("resposta grande demais");
      }
      partes.push(value);
    }
  }
  return { url: resposta.url, status: resposta.status, texto: Buffer.concat(partes).toString("utf8") };
}

let buscador: Buscador = buscarDeVerdade;
/** So para testes: troca a rede por uma resposta de mentira. */
export function definirBuscador(novo: Buscador): void {
  buscador = novo;
}

export interface ResultadoColeta {
  novas: number;
  erros: string[];
}

async function coletarDaFonte(fonte: Fonte, buscar: Buscador): Promise<number> {
  const resposta = await buscar(fonte.url);
  if (resposta.status < 200 || resposta.status > 299) throw new Error(`${fonte.nome}: resposta ${resposta.status}`);
  const hostFinal = new URL(resposta.url).hostname.toLowerCase();
  const dominioDoFeed = new URL(fonte.url).hostname.toLowerCase().replace(/^(www|rss)\./, "");
  if (hostFinal !== dominioDoFeed && !hostFinal.endsWith(`.${dominioDoFeed}`)) {
    throw new Error(`${fonte.nome}: o endereco foi redirecionado para outro site`);
  }

  const desde = Date.now() - GUARDAR_DIAS * 86_400_000;
  const aceitas = lerFeed(resposta.texto)
    .map((item) => ({ titulo: limparTitulo(item.titulo), link: linkDaFonte(item.link, fonte), data: item.data, imagem: item.imagem }))
    .filter((item): item is typeof item & { link: string } => item.link !== null)
    .filter((item) => tituloAceito(item.titulo) && assuntoAceito(item.link) && item.data.getTime() >= desde)
    .sort((a, b) => b.data.getTime() - a.data.getTime())
    .slice(0, POR_FONTE);
  if (aceitas.length === 0) return 0;

  // O link e unico: o que ja existe (inclusive oculto pelo admin) so ganha a imagem, se ainda nao tiver.
  const { count } = await prisma.noticiaExterna.createMany({
    data: aceitas.map((item) => ({
      fonte: fonte.nome,
      titulo: item.titulo,
      link: item.link,
      publicadaEm: item.data,
      imagem: item.imagem,
    })),
    skipDuplicates: true,
  });
  const imagens = new Map(aceitas.flatMap((item) => (item.imagem ? [[item.link, item.imagem] as const] : [])));
  const semImagem = await prisma.noticiaExterna.findMany({
    where: { link: { in: [...imagens.keys()] }, imagem: null },
    select: { id: true, link: true },
  });
  for (const n of semImagem) {
    await prisma.noticiaExterna.update({ where: { id: n.id }, data: { imagem: imagens.get(n.link) } });
  }
  return count;
}

/** Busca todas as fontes ao mesmo tempo; uma que falhe nao derruba as outras. */
export async function coletar(fontes: Fonte[] = FONTES, buscar: Buscador = buscador): Promise<ResultadoColeta> {
  const resultados = await Promise.allSettled(fontes.map((f) => coletarDaFonte(f, buscar)));
  let novas = 0;
  const erros: string[] = [];
  resultados.forEach((r, i) => {
    if (r.status === "fulfilled") novas += r.value;
    else erros.push(r.reason instanceof Error && r.reason.message.startsWith(fontes[i].nome) ? r.reason.message : `${fontes[i].nome}: ${r.reason instanceof Error ? r.reason.message : "falhou"}`);
  });
  await prisma.noticiaExterna.deleteMany({ where: { publicadaEm: { lt: new Date(Date.now() - GUARDAR_DIAS * 86_400_000) } } });
  return { novas, erros };
}
