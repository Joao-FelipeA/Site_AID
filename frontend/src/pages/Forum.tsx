import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Layout } from "../components/Layout";
import { CabecalhoPagina } from "../components/CabecalhoPagina";
import { Banner } from "../components/Banner";
import { Modal } from "../components/Modal";
import AvatarAutor from "../components/AvatarAutor";
import { BOTAO_CIANO, BOTAO_NEUTRO, CAMPO, ConviteEscrever, Contador, NomeAutor, Paginacao, RegrasModal } from "../components/ForumPecas";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { errosPorCampo } from "../lib/erros";
import { useMetadados } from "../lib/useMetadados";
import {
  aceitarRegras,
  atividadeRelativa,
  AVISO_ARQUIVADA,
  AVISO_SENHA_PADRAO,
  CATEGORIAS,
  LISTA_DE_CATEGORIAS,
  LIMITE_TEXTO,
  LIMITE_TITULO,
  mensagemDeLeitura,
  mensagemDePublicacao,
  regrasAceitas,
} from "../lib/forum";
import { Icone } from "../components/Icone";
import type { CategoriaForum, ForumListaTopicos } from "../lib/types";

export function Forum() {
  useMetadados("Fórum | Projeto AID", "Fórum do Projeto AID (Apoio à Inclusão Digital): conversas abertas para leitura.");
  return (
    <Layout publica largura="max-w-3xl">
      <CabecalhoPagina titulo="Fórum" descricao="Conversas sobre o Projeto AID. Qualquer pessoa pode ler." />
      <ListaTopicos />
    </Layout>
  );
}

function ListaTopicos() {
  const { usuario, visitante } = useAuth();
  const arquivada = Boolean(usuario?.arquivado);
  // O servidor recusa qualquer escrita de quem ainda esta com a senha padrao.
  const senhaPadrao = Boolean(usuario && !usuario.senhaAlterada);
  // Entrar ou sair recarrega a lista: o que o servidor devolve depende de quem pede.
  const quem = usuario?.uuid ?? visitante?.uuid ?? "";
  const [convite, setConvite] = useState(false);
  const [recarga, setRecarga] = useState(0);
  const [params, setParams] = useSearchParams();
  const pedida = Number(params.get("pagina"));
  const pagina = Number.isInteger(pedida) && pedida >= 1 ? pedida : 1;
  const [dados, setDados] = useState<ForumListaTopicos | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [novoAberto, setNovoAberto] = useState(false);
  const [bloqueioMsg, setBloqueioMsg] = useState<string | null>(null);

  const categoria = LISTA_DE_CATEGORIAS.find((c) => c === params.get("categoria"));
  const busca = (params.get("busca") ?? "").trim();
  const [termo, setTermo] = useState(busca);
  useEffect(() => setTermo(busca), [busca]);

  // O filtro fica no endereço: voltar do tópico ou copiar o link mantém a mesma lista.
  const enderecar = useCallback(
    (novo: { categoria?: CategoriaForum; busca?: string; pagina?: number }) => {
      const p: Record<string, string> = {};
      if (novo.categoria) p.categoria = novo.categoria;
      if (novo.busca) p.busca = novo.busca;
      if (novo.pagina && novo.pagina > 1) p.pagina = String(novo.pagina);
      setParams(p);
    },
    [setParams],
  );
  const ir = useCallback((p: number) => enderecar({ categoria, busca, pagina: p }), [enderecar, categoria, busca]);
  const filtrado = Boolean(categoria || busca);

  function buscar(e: FormEvent) {
    e.preventDefault();
    enderecar({ categoria, busca: termo.trim() });
  }

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    setErro(null);
    const consulta = new URLSearchParams({ pagina: String(pagina) });
    if (categoria) consulta.set("categoria", categoria);
    if (busca) consulta.set("busca", busca);
    api
      .get<ForumListaTopicos>(`/forum/topicos?${consulta}`)
      .then((d) => ativo && setDados(d))
      .catch((e) => ativo && setErro(mensagemDeLeitura(e, "Não foi possível carregar o fórum.")))
      .finally(() => ativo && setCarregando(false));
    return () => {
      ativo = false;
    };
  }, [pagina, quem, recarga, categoria, busca]);

  const alemDoFim = dados !== null && dados.itens.length === 0 && dados.totalPaginas >= 1 && pagina > dados.totalPaginas;

  return (
    <div className="flex flex-col gap-4 mb-10">
      {arquivada && <p className="cartao p-3 text-sm text-gray-300">{AVISO_ARQUIVADA}</p>}
      {senhaPadrao && <p className="cartao p-3 text-sm text-gray-300">{AVISO_SENHA_PADRAO}</p>}
      {bloqueioMsg && <Banner texto={bloqueioMsg} />}
      <div className="flex flex-wrap gap-2">
        <form role="search" onSubmit={buscar} className="flex min-w-0 flex-1 basis-64 gap-2">
          <input
            type="search"
            aria-label="Buscar no fórum"
            placeholder="Buscar no fórum"
            maxLength={80}
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            className="min-w-0 flex-1 rounded-[9px] border border-cyan/30 bg-black/35 px-3 py-2 text-sm text-ice focus:border-cyan focus:outline-none"
          />
          <button type="submit" className={BOTAO_NEUTRO}>
            Buscar
          </button>
        </form>
        <button type="button" className={BOTAO_CIANO} disabled={arquivada || senhaPadrao} onClick={() => (quem ? setNovoAberto(true) : setConvite(true))}>
          Novo tópico
        </button>
      </div>

      <nav aria-label="Categorias" className="flex flex-wrap gap-2">
        {[undefined, ...LISTA_DE_CATEGORIAS].map((c) => (
          <button
            key={c ?? "todas"}
            type="button"
            aria-pressed={categoria === c}
            onClick={() => enderecar({ categoria: c, busca })}
            className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
              categoria === c ? "border-cyan bg-cyan/20 font-semibold text-white" : "border-cyan/25 text-gray-300 hover:bg-cyan/10"
            }`}
          >
            {c ? CATEGORIAS[c] : "Todas"}
          </button>
        ))}
      </nav>

      {busca && dados && !carregando && (
        <p role="status" className="flex flex-wrap items-center gap-2 text-sm text-gray-400">
          Resultados para “{busca}”
          <button type="button" className="text-neon underline" onClick={() => enderecar({ categoria })}>
            Limpar busca
          </button>
        </p>
      )}
      <Banner texto={erro} />
      {erro && (
        <button type="button" className={`${BOTAO_NEUTRO} self-start`} disabled={carregando} onClick={() => setRecarga((n) => n + 1)}>
          Tentar novamente
        </button>
      )}

      {carregando && !dados && (
        <p className="text-gray-400" role="status">
          Carregando tópicos...
        </p>
      )}

      {alemDoFim && dados && (
        <div className="cartao p-5 flex flex-col gap-3 items-start">
          <p className="text-ice">
            Esta página não existe mais: o fórum tem {dados.totalPaginas} {dados.totalPaginas === 1 ? "página" : "páginas"}.
          </p>
          <button type="button" className={BOTAO_CIANO} onClick={() => ir(dados.totalPaginas)}>
            Ir para a última página
          </button>
        </div>
      )}

      {dados && dados.itens.length === 0 && !alemDoFim && !erro && (
        <p className="cartao p-5 text-gray-400">
          {filtrado
            ? "Nenhum tópico encontrado. Tente outra palavra ou outra categoria."
            : "Ainda não há tópicos. Seja a primeira pessoa a começar uma conversa."}
        </p>
      )}

      {dados && dados.itens.length > 0 && (
        <ul className={`flex flex-col gap-3 ${carregando ? "opacity-60" : ""}`} aria-busy={carregando}>
          {dados.itens.map((t) => (
            <li key={t.uuid}>
              <Link
                to={`/forum/${t.uuid}`}
                className="cartao flex items-start gap-3 p-4 hover:border-cyan/50 focus-visible:outline-2 focus-visible:outline-cyan"
              >
                <AvatarAutor autorUuid={t.autorUuid} nome={t.autor.nome} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    {t.fixado && (
                      <span className="flex shrink-0 items-center gap-1 rounded-full border border-cyan/50 bg-cyan/15 px-2 py-0.5 text-[0.7rem] text-neon">
                        <Icone nome="keep" className="text-[14px]" />
                        Fixado
                      </span>
                    )}
                    <span className="font-headline text-ice break-words min-w-0">{t.titulo}</span>
                    {t.status === "FECHADO" && (
                      <span className="shrink-0 rounded-full border border-gray-500/50 bg-white/5 px-2 py-0.5 text-[0.7rem] text-gray-300">
                        Fechado
                      </span>
                    )}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-400">
                    <span className="text-neon">{CATEGORIAS[t.categoria]}</span>
                    <NomeAutor autor={t.autor} />
                    <span>
                      {t.respostas} {t.respostas === 1 ? "resposta" : "respostas"}
                    </span>
                    <span>Última atividade: {atividadeRelativa(t.dtaUltimaAtividade)}</span>
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {dados && !alemDoFim && <Paginacao pagina={dados.pagina} totalPaginas={dados.totalPaginas} onIr={ir} desabilitado={carregando} />}

      <NovoTopicoModal
        categoriaInicial={categoria}
        aberto={novoAberto}
        onFechar={() => setNovoAberto(false)}
        onBloqueado={setBloqueioMsg}
        onSemSessao={() => setConvite(true)}
      />
      <ConviteEscrever aberto={convite} onFechar={() => setConvite(false)} />
    </div>
  );
}

interface NovoTopicoProps {
  /** Quem está filtrando uma categoria já começa com ela escolhida. */
  categoriaInicial?: CategoriaForum;
  aberto: boolean;
  onFechar: () => void;
  onBloqueado: (m: string) => void;
  /** A sessao acabou com o formulario aberto: o rascunho fica e o convite aparece. */
  onSemSessao: () => void;
}

function NovoTopicoModal({ categoriaInicial, aberto, onFechar, onBloqueado, onSemSessao }: NovoTopicoProps) {
  const navigate = useNavigate();
  const { usuario, visitante } = useAuth();
  const quem = usuario?.uuid ?? visitante?.uuid ?? "";
  const [regras, setRegras] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [categoria, setCategoria] = useState<CategoriaForum | "">("");
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [campos, setCampos] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!aberto) return;
    setErro(null);
    setCategoria((atual) => atual || categoriaInicial || "");
  }, [aberto, categoriaInicial]);

  function aoSubmeter(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    if (!quem) onSemSessao();
    else if (!regrasAceitas(quem)) setRegras(true);
    else void enviar();
  }

  async function enviar() {
    if (enviando) return;
    setEnviando(true);
    setErro(null);
    setCampos({});
    try {
      const { uuid } = await api.post<{ uuid: string }>("/forum/topicos", { titulo, texto, categoria });
      setTitulo("");
      setTexto("");
      setCategoria("");
      onFechar();
      navigate(`/forum/${uuid}`);
    } catch (err) {
      const msg = mensagemDePublicacao(err, "Não foi possível criar o tópico.", Boolean(visitante));
      setCampos(errosPorCampo(err));
      setErro(msg);
      if (err instanceof ApiError && err.status === 403) onBloqueado(msg);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
    <RegrasModal
      aberto={aberto && regras}
      onFechar={() => setRegras(false)}
      onAceitar={() => {
        aceitarRegras(quem);
        setRegras(false);
        void enviar();
      }}
    />
    <Modal aberto={aberto && !regras} onFechar={() => !enviando && onFechar()} titulo="Novo tópico" fecharAoClicarFora={false}>
      <form onSubmit={aoSubmeter} className="flex flex-col gap-3">
        <label className="text-sm text-gray-400">
          Categoria
          <select required value={categoria} onChange={(e) => setCategoria(e.target.value as CategoriaForum)} className={CAMPO}>
            <option value="" disabled>
              Escolha uma categoria
            </option>
            {LISTA_DE_CATEGORIAS.map((c) => (
              <option key={c} value={c}>
                {CATEGORIAS[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-gray-400">
          Título
          <input required value={titulo} onChange={(e) => setTitulo(e.target.value)} aria-invalid={Boolean(campos.titulo)} className={CAMPO} />
          <span className="flex justify-between">
            <span className="text-xs text-red-300">{campos.titulo}</span>
            <Contador valor={titulo.length} limite={LIMITE_TITULO} />
          </span>
        </label>
        <label className="text-sm text-gray-400">
          Mensagem
          <textarea
            required
            rows={6}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            aria-invalid={Boolean(campos.texto)}
            className={CAMPO}
          />
          <span className="flex justify-between">
            <span className="text-xs text-red-300">{campos.texto}</span>
            <Contador valor={texto.length} limite={LIMITE_TEXTO} />
          </span>
        </label>
        <Banner texto={erro} />
        <div className="flex justify-end gap-2">
          <button type="button" className={BOTAO_NEUTRO} onClick={onFechar} disabled={enviando}>
            Cancelar
          </button>
          <button
            type="submit"
            className={BOTAO_CIANO}
            disabled={enviando || !categoria || !titulo.trim() || !texto.trim() || titulo.length > LIMITE_TITULO || texto.length > LIMITE_TEXTO}
          >
            {enviando ? "Publicando..." : "Publicar"}
          </button>
        </div>
      </form>
    </Modal>
    </>
  );
}
