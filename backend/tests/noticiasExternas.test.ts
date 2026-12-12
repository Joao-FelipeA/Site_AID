import { describe, it, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { lerFeed } from "../src/modules/noticiasExternas/leitor";
import { limparTitulo, tituloAceito, linkDaFonte, assuntoAceito } from "../src/modules/noticiasExternas/filtro";
import { coletar, definirBuscador, type Fonte } from "../src/modules/noticiasExternas/coleta";

usarServidor();

const DIA = 86_400_000;
const AGORA = Date.now();
const haDias = (n: number) => new Date(AGORA - n * DIA);

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Teste</title>
  <item><title><![CDATA[Nova <b>placa de vídeo</b> chega &amp; promete mais desempenho]]></title>
    <link>https://exemplo.com.br/placa-de-video</link><pubDate>${haDias(1).toUTCString()}</pubDate></item>
  <item><title>Linux no computador antigo: guia</title>
    <link>https://exemplo.com.br/linux-antigo</link><pubDate>${haDias(2).toUTCString()}</pubDate></item>
</channel></rss>`;

const ATOM = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom</title>
  <entry><title>SSD novo</title><link href="https://exemplo.com.br/ssd"/><updated>2026-11-28T12:00:00Z</updated></entry>
</feed>`;

const FONTE: Fonte = { id: "exemplo", nome: "Exemplo", url: "https://exemplo.com.br/feed", dominio: "exemplo.com.br" };

describe("leitor de feed", () => {
  it("le RSS com CDATA, entidades e datas", () => {
    const itens = lerFeed(RSS);
    assert.equal(itens.length, 2);
    assert.equal(itens[0].link, "https://exemplo.com.br/placa-de-video");
    assert.equal(itens[0].data.toUTCString(), haDias(1).toUTCString());
    assert.match(itens[0].titulo, /placa de vídeo/);
  });

  it("le Atom", () => {
    const itens = lerFeed(ATOM);
    assert.deepEqual(itens.map((i) => [i.titulo, i.link]), [["SSD novo", "https://exemplo.com.br/ssd"]]);
  });

  it("xml quebrado ou vazio nao derruba: devolve lista vazia", () => {
    assert.deepEqual(lerFeed(""), []);
    assert.deepEqual(lerFeed("<rss><channel><item><title>sem fim"), []);
    assert.deepEqual(lerFeed("<html><body>nao e feed</body></html>"), []);
  });
});

describe("filtro", () => {
  it("limparTitulo tira tags, entidades e espacos sobrando e limita o tamanho", () => {
    assert.equal(limparTitulo("  Nova <b>GPU</b>  &amp;   CPU\n"), "Nova GPU & CPU");
    assert.equal(limparTitulo("a".repeat(500)).length <= 200, true);
  });

  it("recusa propaganda e assuntos sensiveis; aceita o resto", () => {
    for (const ruim of [
      "Xepa da Black: notebook baixa R$ 1 mil",
      "Cupom de desconto para SSD",
      "Oferta: placa de vídeo em promoção",
      "Estudo aponta que IA criou carta de suicídio",
      "Homem é morto por assaltantes",
    ]) {
      assert.equal(tituloAceito(ruim), false, ruim);
    }
    for (const bom of ["Nova placa de vídeo chega ao mercado", "Linux no computador antigo: guia", "Intel anuncia processador"]) {
      assert.equal(tituloAceito(bom), true, bom);
    }
  });

  it("link: so https do dominio da fonte", () => {
    assert.equal(linkDaFonte("https://exemplo.com.br/a", FONTE), "https://exemplo.com.br/a");
    assert.equal(linkDaFonte("https://www.exemplo.com.br/a", FONTE), "https://www.exemplo.com.br/a");
    for (const ruim of ["http://exemplo.com.br/a", "javascript:alert(1)", "https://outro.com/a", "https://exemplo.com.br.mau.com/a", "//exemplo.com.br/a", "data:text/html,x", ""]) {
      assert.equal(linkDaFonte(ruim, FONTE), null, ruim);
    }
  });
});

describe("filtro de assunto e de caminho", () => {
  it("fonte com prefixo de caminho so aceita links dentro dele", () => {
    const fonte: Fonte = { ...FONTE, prefixoCaminho: "/tec/" };
    assert.equal(linkDaFonte("https://exemplo.com.br/tec/a", fonte), "https://exemplo.com.br/tec/a");
    for (const ruim of ["https://exemplo.com.br/outro/a", "https://exemplo.com.br/tecnologia/a", "https://exemplo.com.br/"]) {
      assert.equal(linkDaFonte(ruim, fonte), null, ruim);
    }
  });

  it("fora jogos, cinema, esportes e afins; hardware e tecnologia passam", () => {
    for (const ruim of [
      "https://exemplo.com.br/games/gta-6",
      "https://exemplo.com.br/entretenimento/filme",
      "https://exemplo.com.br/tecmundo/voxel/jogos-da-steam",
      "https://exemplo.com.br/cinema/estreia",
      "https://exemplo.com.br/esportes/final",
    ]) {
      assert.equal(assuntoAceito(ruim), false, ruim);
    }
    for (const bom of ["https://exemplo.com.br/hardware/nova-gpu", "https://exemplo.com.br/nvidia/sensores", "https://exemplo.com.br/seguranca/criptografia"]) {
      assert.equal(assuntoAceito(bom), true, bom);
    }
  });

  it("recusa resultado de loteria e manchete sobre bomba ou explosivo", () => {
    for (const ruim of [
      "Resultado da Quina de hoje: veja números e ganhadores",
      "Resultado da Lotofácil de hoje: concurso 3849",
      "Resultado da Mega-Sena de hoje",
      "BBC consegue instruções para fabricar bomba usando IA",
    ]) {
      assert.equal(tituloAceito(ruim), false, ruim);
    }
    assert.equal(assuntoAceito("https://exemplo.com.br/loterias/concurso-1"), false);
  });

  it("titulo de jogos em oferta e barrado", () => {
    assert.equal(tituloAceito("Jogos da Steam com até 95% OFF na Nuuvem; confira"), false);
    assert.equal(tituloAceito("Memória RAM DDR5 fica mais barata no mercado"), true);
  });
});

describe("coleta", () => {
  beforeEach(async () => {
    await prisma.noticiaExterna.deleteMany();
  });

  const buscaCom = (xml: string, status = 200) => async (url: string) => ({ url, status, texto: xml });

  it("grava so o que passa nos filtros, sem repetir", async () => {
    const xml = RSS.replace("</channel>", `<item><title>Cupom de desconto</title><link>https://exemplo.com.br/cupom</link><pubDate>${haDias(1).toUTCString()}</pubDate></item></channel>`);
    const r1 = await coletar([FONTE], buscaCom(xml));
    assert.equal(r1.novas, 2);
    const r2 = await coletar([FONTE], buscaCom(xml));
    assert.equal(r2.novas, 0);
    assert.equal(await prisma.noticiaExterna.count(), 2);
  });

  it("noticia oculta pelo admin continua oculta depois de nova coleta", async () => {
    await coletar([FONTE], buscaCom(RSS));
    const alvo = await prisma.noticiaExterna.findFirstOrThrow({ where: { link: "https://exemplo.com.br/linux-antigo" } });
    await prisma.noticiaExterna.update({ where: { id: alvo.id }, data: { oculta: true } });
    await coletar([FONTE], buscaCom(RSS));
    assert.equal((await prisma.noticiaExterna.findUniqueOrThrow({ where: { id: alvo.id } })).oculta, true);
  });

  it("uma fonte com erro nao derruba as outras", async () => {
    const outra: Fonte = { id: "outra", nome: "Outra", url: "https://outra.com/feed", dominio: "outra.com" };
    const buscar = async (url: string) => {
      if (url.includes("outra.com")) throw new Error("fora do ar");
      return { url, status: 200, texto: RSS };
    };
    const r = await coletar([outra, FONTE], buscar);
    assert.equal(r.novas, 2);
    assert.equal(r.erros.length, 1);
    assert.match(r.erros[0], /outra/i);
  });

  it("resposta de outro endereco (redirecionamento) ou com erro HTTP e ignorada", async () => {
    const desvio = await coletar([FONTE], async () => ({ url: "https://mau.com/feed", status: 200, texto: RSS }));
    assert.equal(desvio.novas, 0);
    const erro500 = await coletar([FONTE], buscaCom(RSS, 500));
    assert.equal(erro500.novas, 0);
    assert.equal(await prisma.noticiaExterna.count(), 0);
  });

  it("apaga as com mais de 30 dias", async () => {
    await prisma.noticiaExterna.create({
      data: { fonte: "Exemplo", titulo: "Velha", link: "https://exemplo.com.br/velha", publicadaEm: new Date(Date.now() - 40 * 86_400_000) },
    });
    await coletar([FONTE], buscaCom(RSS));
    assert.equal(await prisma.noticiaExterna.count({ where: { titulo: "Velha" } }), 0);
  });
});

describe("rotas", () => {
  let admin = "";
  let aluno = "";
  before(async () => {
    // Nenhum teste de rota vai a internet.
    definirBuscador(async (url) => ({ url, status: 200, texto: "" }));
    admin = (await criarConta({ eAdmin: true })).token;
    aluno = (await criarConta()).token;
  });
  beforeEach(async () => {
    await prisma.noticiaExterna.deleteMany();
  });

  async function semear(n: number) {
    await prisma.noticiaExterna.createMany({
      data: Array.from({ length: n }, (_, i) => ({
        fonte: "Exemplo",
        titulo: `Noticia ${i + 1}`,
        link: `https://exemplo.com.br/${i + 1}`,
        publicadaEm: haDias(n - i),
        coletadaEm: new Date(),
      })),
    });
  }

  it("publico: sem login, so campos seguros, mais novas primeiro, ate 12, sem ocultas", async () => {
    await semear(15);
    await prisma.noticiaExterna.updateMany({ where: { titulo: "Noticia 15" }, data: { oculta: true } });
    const r = await chamar("GET", "/noticias-externas");
    assert.equal(r.status, 200);
    assert.equal(r.corpo.itens.length, 12);
    assert.deepEqual(Object.keys(r.corpo.itens[0]).sort(), ["fonte", "id", "imagem", "link", "publicadaEm", "titulo"]);
    assert.equal(r.corpo.itens[0].titulo, "Noticia 14");
    assert.equal(r.corpo.itens.some((i: any) => i.titulo === "Noticia 15"), false);
  });

  it("publico: o que ja estava guardado e o filtro hoje recusa nao aparece", async () => {
    await prisma.noticiaExterna.deleteMany();
    await prisma.noticiaExterna.createMany({
      data: [
        { fonte: "Exemplo", titulo: "Resultado da Quina de hoje", link: "https://exemplo.com.br/a", publicadaEm: new Date() },
        { fonte: "Exemplo", titulo: "Nova placa de video no mercado", link: "https://exemplo.com.br/b", publicadaEm: new Date() },
      ],
    });
    const r = await chamar("GET", "/noticias-externas");
    assert.deepEqual(r.corpo.itens.map((n: { titulo: string }) => n.titulo), ["Nova placa de video no mercado"]);
  });

  it("publico: sem nenhuma noticia responde lista vazia, nao erro", async () => {
    const r = await chamar("GET", "/noticias-externas");
    assert.deepEqual(r.corpo.itens, []);
  });

  it("admin lista, oculta e mostra; aluno e visitante nao", async () => {
    await semear(2);
    const lista = await chamar("GET", "/admin-noticias-externas", { token: admin });
    assert.equal(lista.status, 200);
    const id = lista.corpo[0].id;
    assert.equal((await chamar("PUT", `/admin-noticias-externas/${id}`, { token: admin, corpo: { oculta: true } })).status, 200);
    assert.equal((await prisma.noticiaExterna.findUniqueOrThrow({ where: { id } })).oculta, true);
    assert.equal((await chamar("PUT", `/admin-noticias-externas/${id}`, { token: admin, corpo: { oculta: "sim" } })).status, 400);
    assert.equal((await chamar("PUT", "/admin-noticias-externas/abc", { token: admin, corpo: { oculta: true } })).status, 404);
    for (const [m, c] of [["GET", "/admin-noticias-externas"], ["PUT", `/admin-noticias-externas/${id}`], ["POST", "/admin-noticias-externas/coletar"]]) {
      const corpo = m === "GET" ? undefined : { oculta: true };
      assert.equal((await chamar(m, c, { token: aluno, corpo })).status, 403, `${m} ${c}`);
      assert.equal((await chamar(m, c, { corpo })).status, 401, `${m} ${c}`);
    }
  });

  it("admin pode mandar buscar agora", async () => {
    const r = await chamar("POST", "/admin-noticias-externas/coletar", { token: admin });
    assert.equal(r.status, 200);
    assert.equal(typeof r.corpo.novas, "number");
  });
});
