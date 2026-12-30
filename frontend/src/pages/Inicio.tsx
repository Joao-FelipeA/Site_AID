import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { Layout } from "../components/Layout";
import { Banner } from "../components/Banner";
import { CarrosselDeFotos } from "../components/CarrosselDeFotos";
import { Etapas } from "../components/Etapas";
import { Revelar } from "../components/Revelar";
import { Icone } from "../components/Icone";
import { AntesEDepois } from "../components/AntesEDepois";
import { NumerosDoProjeto } from "../components/NumerosDoProjeto";
import { NoticiasDeFora } from "../components/NoticiasDeFora";
import { api, urlImagemNoticia } from "../lib/api";
import { useAuth, paginaInicialParaUsuario } from "../lib/auth";
import type { NoticiaResumo } from "../lib/types";

interface PaginaNoticias {
  itens: NoticiaResumo[];
  pagina: number;
  totalPaginas: number;
}

// É o caminho de um computador doado, por isso os passos são numerados.
const PASSOS = [
  { icone: "inventory_2", titulo: "Você doa", texto: "Computador, peça ou periférico, em qualquer estado." },
  { icone: "build", titulo: "A turma recupera", texto: "Os alunos testam, consertam e montam." },
  { icone: "volunteer_activism", titulo: "Alguém recebe", texto: "Sem custo para a pessoa ou a família." },
];

function ComoFunciona() {
  return (
    <section aria-labelledby="titulo-como" className="mb-6">
      <h2 id="titulo-como" className="mb-4 font-sub text-xl text-ice">
        Como funciona
      </h2>
      <Etapas etapas={PASSOS} rotulo="titulo-como" />
    </section>
  );
}

const enderecoDaPagina = (pagina: number) => (pagina <= 1 ? "/" : `/?pagina=${pagina}`);

// O servidor trata numeros maiores que isso como pagina 1; o menu precisa concordar.
const MAIOR_PAGINA = 2_147_483_647;

// Quem troca de página pelos links volta ao início da lista, mas só quando as
// notícias novas chegam (antes disso a página está curta e a rolagem não alcança).
let voltarAoTituloAoCarregar = false;
const pedirVoltaAoTitulo = () => {
  voltarAoTituloAoCarregar = true;
};

const LINK_PAGINA = "btn-outline-cyan flex items-center gap-1.5 rounded-[10px] px-4 py-2 text-sm font-semibold text-ice";

export function Inicio() {
  const { usuario } = useAuth();
  const [params] = useSearchParams();
  const { hash, key } = useLocation();
  const tinhaHash = useRef(false);
  const rolouEm = useRef(0);
  const [assentadas, setAssentadas] = useState(0);
  const pedida = Number(params.get("pagina") ?? 1);
  const pagina = Number.isInteger(pedida) && pedida >= 1 && pedida <= MAIOR_PAGINA ? pedida : 1;

  // "/#noticias" rola até as notícias (a cada clique, mesmo com a âncora já ativa); sem animação se o usuário
  // pediu menos movimento. Só volta ao topo quando a âncora some por outra navegação que não a paginação.
  useEffect(() => {
    const suave = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior: ScrollBehavior = suave ? "smooth" : "auto";
    if (hash === "#noticias") {
      tinhaHash.current = true;
      rolouEm.current = Date.now();
      document.getElementById("noticias")?.scrollIntoView({ behavior, block: "start" });
    } else if (tinhaHash.current) {
      tinhaHash.current = false;
      rolouEm.current = 0;
      if (!voltarAoTituloAoCarregar) window.scrollTo({ top: 0, behavior });
    }
  }, [hash, key]);

  // Quando as notícias chegam a página cresce; refaz a rolagem se a navegação acabou de acontecer.
  useEffect(() => {
    if (assentadas === 0 || hash !== "#noticias" || Date.now() - rolouEm.current > 4000) return;
    const suave = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("noticias")?.scrollIntoView({ behavior: suave ? "smooth" : "auto", block: "start" });
  }, [assentadas, hash]);

  return (
    <Layout publica largura="max-w-5xl">
      <CarrosselDeFotos />

      <section className="anim-escalonado mt-2 mb-6">
        <h1 className="font-headline text-3xl md:text-5xl font-semibold leading-tight max-w-[22ch] md:max-w-none">Tecnologia para quem mais precisa</h1>
        <p className="mt-3 max-w-[75ch] text-lg leading-relaxed text-gray-300">
          O <strong className="text-ice">Projeto AID</strong> é um projeto de extensão que recebe eletrônicos usados,
          monta computadores e os doa de graça para quem não tem acesso ao mundo digital.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Link to="/doacao" className="btn-neon-fill rounded-[10px] px-6 py-3 font-semibold">
            <span>Quero doar</span>
          </Link>
          <Link to="/quero-participar" className="btn-outline-cyan rounded-[10px] px-6 py-3 font-semibold text-ice">
            Quero participar
          </Link>
          {usuario && (
            <Link to={paginaInicialParaUsuario(usuario)} className="px-2 py-3 font-semibold text-neon underline">
              Meu painel
            </Link>
          )}
        </div>
      </section>

      <ComoFunciona />

      <NumerosDoProjeto />
      <AntesEDepois />

      {/* A chave reinicia o carregamento ao trocar de página. */}
      <ListaDeNoticias key={pagina} pagina={pagina} aoAssentar={() => setAssentadas((n) => n + 1)} />
      <Revelar>
        <NoticiasDeFora />
      </Revelar>
    </Layout>
  );
}

function ListaDeNoticias({ pagina, aoAssentar }: { pagina: number; aoAssentar: () => void }) {
  const [dados, setDados] = useState<PaginaNoticias | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    let atual = true;
    api
      .get<PaginaNoticias>(`/noticias?pagina=${pagina}`)
      .then((resposta) => atual && setDados(resposta))
      .catch(() => atual && setFalhou(true));
    return () => {
      atual = false;
    };
  }, [pagina]);

  useEffect(() => {
    if (!dados && !falhou) return;
    aoAssentar();
    if (!voltarAoTituloAoCarregar) return;
    voltarAoTituloAoCarregar = false;
    const titulo = document.getElementById("titulo-noticias");
    titulo?.scrollIntoView({ block: "start" });
    titulo?.focus({ preventScroll: true });
  }, [dados, falhou]);

  // Além da última página (ou em caso de falha) ainda é preciso um caminho de volta.
  const anterior = dados ? Math.min(pagina - 1, dados.totalPaginas) : 1;
  const temMaisNovas = pagina > 1 && (dados !== null || falhou);
  const temMaisAntigas = dados !== null && pagina < dados.totalPaginas;

  return (
    <section id="noticias" aria-labelledby="titulo-noticias" className="flex flex-col gap-3 mb-10 scroll-mt-20">
      <h2 id="titulo-noticias" tabIndex={-1} className="mt-4 scroll-mt-20 font-sub text-xl text-ice outline-none">
        Notícias do AID
      </h2>

      {falhou ? (
        <Banner texto="Não foi possível carregar as notícias." />
      ) : !dados ? (
        <div role="status" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <span className="sr-only">Carregando notícias…</span>
          <div className="esqueleto h-64" />
          <div className="esqueleto h-64 hidden sm:block" />
        </div>
      ) : dados.itens.length === 0 ? (
        <p className="cartao p-5 text-gray-400">
          {pagina > 1 ? "Não há notícias nesta página." : "Nenhuma notícia publicada ainda."}
        </p>
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {dados.itens.map((noticia, i) => (
            <li key={noticia.id} className="relative min-w-0 hover:z-20 focus-within:z-20">
              <Revelar atraso={(i % 3) * 110} className="h-full">
                <Link
                  to={`/noticias/${noticia.id}`}
                  className={`group cartao relative flex h-full flex-col transition-[transform,border-color,box-shadow,border-radius] duration-300 hover:scale-[1.05] hover:!border-cyan hover:shadow-2xl focus-visible:scale-[1.05] ${noticia.trecho ? "hover:!rounded-b-none focus-visible:!rounded-b-none hover:!border-b-transparent" : ""}`}
                >
                  {noticia.temImagem && (
                    <div className="overflow-hidden rounded-t-[inherit]">
                      <img
                        src={urlImagemNoticia(noticia.id)}
                        alt={noticia.imagemDescricao}
                        loading="lazy"
                        className="aspect-video w-full object-cover transition-transform duration-500 group-hover:scale-[1.08]"
                      />
                    </div>
                  )}
                  <div className="flex flex-col gap-2 p-4 [overflow-wrap:anywhere]">
                    <h3 className="font-headline text-lg font-semibold leading-snug text-ice">{noticia.titulo}</h3>
                    <time dateTime={noticia.publicadaEm} className="text-sm text-gray-500">
                      {new Date(noticia.publicadaEm).toLocaleDateString("pt-BR")}
                    </time>
                    {noticia.resumo && <span className="text-sm text-gray-400">{noticia.resumo}</span>}
                  </div>
                  {noticia.trecho && (
                    // Por cima do que vem abaixo, para a pagina nao pular. So para quem tem mouse (ou usa o teclado).
                    <div aria-hidden="true" className="pointer-events-none invisible absolute inset-x-[-1px] top-[calc(100%-6px)] -translate-y-2 rounded-b-2xl border border-t-0 border-cyan bg-panel px-4 pb-4 pt-2 text-sm leading-relaxed text-gray-300 opacity-0 shadow-2xl transition-all duration-300 [overflow-wrap:anywhere] group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:visible group-focus-visible:translate-y-0 group-focus-visible:opacity-100">
                      {noticia.trecho}
                      <span className="mt-2 block font-semibold text-neon">Ler a notícia completa</span>
                    </div>
                  )}
                </Link>
              </Revelar>
            </li>
          ))}
        </ul>
      )}

      {(temMaisNovas || temMaisAntigas) && (
        <nav aria-label="Páginas de notícias" className="flex flex-wrap justify-between gap-3">
          {temMaisNovas && (
            <Link to={enderecoDaPagina(anterior)} onClick={pedirVoltaAoTitulo} className={LINK_PAGINA}>
              <Icone nome="chevron_left" className="text-[18px]" />
              Mais novas
            </Link>
          )}
          {temMaisAntigas && (
            <Link to={enderecoDaPagina(pagina + 1)} onClick={pedirVoltaAoTitulo} className={`${LINK_PAGINA} ml-auto`}>
              Mais antigas
              <Icone nome="chevron_right" className="text-[18px]" />
            </Link>
          )}
        </nav>
      )}
    </section>
  );
}
