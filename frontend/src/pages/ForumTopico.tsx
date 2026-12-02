import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Layout } from "../components/Layout";
import { CabecalhoPagina } from "../components/CabecalhoPagina";
import { Banner } from "../components/Banner";
import { Modal } from "../components/Modal";
import AvatarAutor from "../components/AvatarAutor";
import {
  BOTAO_CIANO,
  BOTAO_NEUTRO,
  BOTAO_PERIGO,
  CAMPO,
  ConviteLogin,
  Contador,
  NomeAutor,
  Paginacao,
  RegrasModal,
} from "../components/ForumPecas";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { aceitarRegras, AVISO_ARQUIVADA, dataHora, LIMITE_TEXTO, mensagemDoErro, regrasAceitas } from "../lib/forum";
import type { ForumMensagem, ForumTopicoDetalhe } from "../lib/types";

export function ForumTopico() {
  const { usuario } = useAuth();
  const { uuid = "" } = useParams();
  return (
    <Layout publica largura="max-w-3xl">
      {usuario ? <Topico key={uuid} uuid={uuid} /> : (
        <>
          <CabecalhoPagina titulo="Fórum" />
          <ConviteLogin />
        </>
      )}
    </Layout>
  );
}

function Topico({ uuid }: { uuid: string }) {
  const { usuario } = useAuth();
  const arquivada = Boolean(usuario?.arquivado);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const pedida = Number(params.get("pagina"));
  const pagina = Number.isInteger(pedida) && pedida >= 1 ? pedida : 1;
  const [dados, setDados] = useState<ForumTopicoDetalhe | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [recarga, setRecarga] = useState(0);

  const ir = useCallback((p: number) => setParams(p <= 1 ? {} : { pagina: String(p) }), [setParams]);
  const recarregar = useCallback(() => setRecarga((n) => n + 1), []);

  useEffect(() => setAviso(null), [pagina]);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    api
      .get<ForumTopicoDetalhe>(`/forum/topicos/${encodeURIComponent(uuid)}?pagina=${pagina}`)
      .then((d) => {
        if (!ativo) return;
        setDados(d);
        setErro(null);
      })
      .catch((e) => {
        if (!ativo) return;
        if (e instanceof ApiError && e.status === 404) {
          setDados(null);
          setErro("Tópico não encontrado. Ele pode ter sido excluído.");
        } else setErro(mensagemDoErro(e, "Não foi possível carregar o tópico."));
      })
      .finally(() => ativo && setCarregando(false));
    return () => {
      ativo = false;
    };
  }, [uuid, pagina, recarga]);

  const alemDoFim = dados !== null && dados.mensagens.length === 0 && dados.totalPaginas >= 1 && pagina > dados.totalPaginas;
  const fechado = dados?.topico.status === "FECHADO";

  const depoisDeApagar = useCallback(
    (eraUnica: boolean) => {
      if (eraUnica && pagina === 1) {
        // Sem respostas, apagar a mensagem inicial exclui o topico inteiro.
        api
          .get(`/forum/topicos/${encodeURIComponent(uuid)}`)
          .then(recarregar)
          .catch((e) => (e instanceof ApiError && e.status === 404 ? navigate("/forum") : recarregar()));
      } else recarregar();
    },
    [navigate, pagina, recarregar, uuid],
  );

  return (
    <>
      <CabecalhoPagina
        titulo={dados?.topico.titulo ?? "Tópico"}
        acoes={
          <Link to="/forum" className={BOTAO_NEUTRO}>
            Voltar para o fórum
          </Link>
        }
        descricao={fechado ? "Tópico fechado: não aceita novas respostas." : undefined}
      />
      <Banner texto={erro} />
      <Banner texto={aviso} tipo="sucesso" />

      {carregando && !dados && !erro && (
        <p className="text-gray-400" role="status">
          Carregando mensagens...
        </p>
      )}

      {alemDoFim && dados && (
        <div className="cartao p-5 flex flex-col gap-3 items-start">
          <p className="text-ice">Esta página não existe mais: o tópico tem {dados.totalPaginas} {dados.totalPaginas === 1 ? "página" : "páginas"}.</p>
          <button type="button" className={BOTAO_CIANO} onClick={() => ir(dados.totalPaginas)}>
            Ir para a última página
          </button>
        </div>
      )}

      {dados && (
        <ul className={`flex flex-col gap-3 ${carregando ? "opacity-60" : ""}`} aria-busy={carregando}>
          {dados.mensagens.map((m) => (
            <li key={m.uuid}>
              <ItemMensagem
                m={m}
                arquivada={arquivada}
                admin={Boolean(usuario?.eAdmin)}
                unica={pagina === 1 && dados.mensagens.length === 1}
                aoErro={setErro}
                aoMudar={recarregar}
                aoApagar={() => depoisDeApagar(dados.mensagens.length === 1)}
                aoAviso={(t) => {
                  setErro(null);
                  setAviso(t);
                }}
              />
            </li>
          ))}
        </ul>
      )}

      {dados && !alemDoFim && <Paginacao pagina={dados.pagina} totalPaginas={dados.totalPaginas} onIr={ir} desabilitado={carregando} />}

      {dados && (
        <CaixaResposta
          uuid={uuid}
          usuarioUuid={usuario?.uuid ?? ""}
          aoErro={setErro}
          bloqueadaPor={arquivada ? AVISO_ARQUIVADA : fechado ? "Este tópico está fechado: não aceita novas respostas." : null}
          aoEnviar={async () => {
            setErro(null);
            setAviso(null);
            try {
              const d = await api.get<ForumTopicoDetalhe>(`/forum/topicos/${encodeURIComponent(uuid)}?pagina=1`);
              if (d.totalPaginas !== pagina) ir(d.totalPaginas);
              else recarregar();
            } catch {
              recarregar();
            }
          }}
        />
      )}
      <div className="mb-10" />
    </>
  );
}

function CaixaResposta({
  uuid,
  usuarioUuid,
  bloqueadaPor,
  aoErro,
  aoEnviar,
}: {
  uuid: string;
  usuarioUuid: string;
  bloqueadaPor: string | null;
  aoErro: (texto: string | null) => void;
  aoEnviar: () => Promise<void>;
}) {
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [regras, setRegras] = useState(false);

  async function enviar() {
    if (enviando) return;
    setEnviando(true);
    aoErro(null);
    try {
      await api.post(`/forum/topicos/${encodeURIComponent(uuid)}/mensagens`, { texto });
      setTexto("");
      await aoEnviar();
    } catch (e) {
      aoErro(mensagemDoErro(e, "Não foi possível enviar a resposta."));
    } finally {
      setEnviando(false);
    }
  }

  function aoSubmeter(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    if (!regrasAceitas(usuarioUuid)) setRegras(true);
    else void enviar();
  }

  return (
    <>
    <form onSubmit={aoSubmeter} className="cartao p-4 flex flex-col gap-3">
      <label className="text-sm text-gray-400">
        Sua resposta
        <textarea
          rows={4}
          value={texto}
          disabled={Boolean(bloqueadaPor) || enviando}
          onChange={(e) => setTexto(e.target.value)}
          className={`${CAMPO} disabled:opacity-50`}
        />
      </label>
      {bloqueadaPor ? (
        <p className="text-sm text-gray-400">{bloqueadaPor}</p>
      ) : (
        <div className="flex justify-between items-center gap-3">
          <Contador valor={texto.length} limite={LIMITE_TEXTO} />
          <button type="submit" className={BOTAO_CIANO} disabled={enviando || !texto.trim() || texto.length > LIMITE_TEXTO}>
            {enviando ? "Enviando..." : "Responder"}
          </button>
        </div>
      )}
    </form>
    <RegrasModal
      aberto={regras}
      onFechar={() => setRegras(false)}
      onAceitar={() => {
        aceitarRegras(usuarioUuid);
        setRegras(false);
        void enviar();
      }}
    />
    </>
  );
}

interface ItemProps {
  m: ForumMensagem;
  arquivada: boolean;
  admin: boolean;
  unica: boolean;
  aoErro: (texto: string | null) => void;
  aoMudar: () => void;
  aoApagar: () => void;
  aoAviso: (texto: string) => void;
}

function ItemMensagem({ m, arquivada, admin, unica, aoErro, aoMudar, aoApagar, aoAviso }: ItemProps) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(m.texto);
  const [ocupado, setOcupado] = useState(false);
  const [confirmar, setConfirmar] = useState<"apagar" | "denunciar" | "restaurar" | "ocultar" | "remover" | "bloquear" | null>(null);
  const [erroModal, setErroModal] = useState<string | null>(null);

  const visivel = m.estado === "VISIVEL";

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    aoErro(null);
    try {
      await api.put(`/forum/mensagens/${encodeURIComponent(m.uuid)}`, { texto });
      setEditando(false);
      aoMudar();
    } catch (err) {
      aoErro(mensagemDoErro(err, "Não foi possível salvar a edição."));
    } finally {
      setOcupado(false);
    }
  }

  async function confirmarAcao() {
    if (ocupado || !confirmar) return;
    setOcupado(true);
    setErroModal(null);
    try {
      const admBase = `/forum/admin/mensagens/${encodeURIComponent(m.uuid)}`;
      if (confirmar === "apagar") {
        await api.delete(`/forum/mensagens/${encodeURIComponent(m.uuid)}`);
        setConfirmar(null);
        aoApagar();
      } else if (confirmar === "remover") {
        await api.post(`${admBase}/remover`);
        setConfirmar(null);
        aoApagar();
      } else if (confirmar === "restaurar" || confirmar === "ocultar") {
        await api.post(`${admBase}/${confirmar}`);
        setConfirmar(null);
        aoMudar();
      } else if (confirmar === "bloquear") {
        await api.post(`${admBase}/bloquear-autor`);
        setConfirmar(null);
        aoAviso(`${m.autor.nome} foi bloqueado de escrever no fórum.`);
      } else {
        await api.post(`/forum/mensagens/${encodeURIComponent(m.uuid)}/denunciar`);
        setConfirmar(null);
        aoAviso("Obrigado: a denúncia foi enviada para a moderação.");
      }
    } catch (err) {
      setErroModal(mensagemDoErro(err, "Não foi possível concluir a ação."));
      if (err instanceof ApiError && err.status === 409) aoMudar();
    } finally {
      setOcupado(false);
    }
  }

  function abrirConfirmacao(c: NonNullable<typeof confirmar>) {
    setErroModal(null);
    setConfirmar(c);
  }

  const TITULOS = {
    apagar: "Apagar mensagem",
    denunciar: "Denunciar mensagem",
    restaurar: "Restaurar mensagem",
    ocultar: "Ocultar mensagem",
    remover: "Remover mensagem",
    bloquear: "Bloquear autor",
  } as const;
  const TEXTOS = {
    apagar: "Apagar esta mensagem? O texto deixa de aparecer e isso não pode ser desfeito.",
    denunciar: "Denunciar esta mensagem para a moderação? A pessoa autora não é avisada.",
    restaurar: "Restaurar esta mensagem? O texto original volta a aparecer para todas as pessoas.",
    ocultar: "Ocultar esta mensagem? Ela passa a aparecer como \"Mensagem ocultada pela moderação\" e só admins veem o original.",
    remover: "Remover esta mensagem? O texto é apagado de forma permanente e não pode ser recuperado.",
    bloquear: `Bloquear ${m.autor.nome} de escrever no fórum? Ela continua podendo ler.`,
  } as const;
  const ROTULOS = {
    apagar: "Apagar",
    denunciar: "Denunciar",
    restaurar: "Restaurar",
    ocultar: "Ocultar",
    remover: "Remover",
    bloquear: "Bloquear",
  } as const;
  const perigo = confirmar === "apagar" || confirmar === "remover" || confirmar === "bloquear";

  return (
    <>
    <article className="cartao p-4 flex gap-3" aria-label={`Mensagem de ${m.autor.nome}`}>
      <AvatarAutor autorUuid={m.autorUuid} nome={m.autor.nome} />
      <div className="min-w-0 flex-1 flex flex-col gap-2">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-400">
          <NomeAutor autor={m.autor} />
          <time dateTime={m.dtaCriacao}>{dataHora(m.dtaCriacao)}</time>
          {m.editada && visivel && <span className="text-xs text-gray-500">editada</span>}
        </header>

        {m.estado === "REMOVIDA" && <p className="italic text-gray-500">Mensagem removida.</p>}
        {m.estado === "OCULTA" && (
          <>
            <p className="italic text-gray-500">Mensagem ocultada pela moderação.</p>
            {m.textoOriginal !== undefined && (
              <details className="text-sm">
                <summary className="cursor-pointer text-cyan">ver original (só admins)</summary>
                <p className="mt-2 whitespace-pre-wrap break-words text-gray-300">{m.textoOriginal}</p>
              </details>
            )}
            {admin && (
              <div>
                <button type="button" className={BOTAO_NEUTRO} onClick={() => abrirConfirmacao("restaurar")}>
                  Restaurar
                </button>
              </div>
            )}
          </>
        )}
        {visivel && !editando && <p className="whitespace-pre-wrap break-words text-ice">{m.texto}</p>}
        {visivel && editando && (
          <form onSubmit={salvar} className="flex flex-col gap-2">
            <label className="text-sm text-gray-400">
              Editar mensagem
              <textarea rows={4} value={texto} onChange={(e) => setTexto(e.target.value)} className={CAMPO} />
            </label>
            <Contador valor={texto.length} limite={LIMITE_TEXTO} />
            <div className="flex gap-2">
              <button type="submit" className={BOTAO_CIANO} disabled={ocupado || !texto.trim() || texto.length > LIMITE_TEXTO}>
                {ocupado ? "Salvando..." : "Salvar"}
              </button>
              <button
                type="button"
                className={BOTAO_NEUTRO}
                disabled={ocupado}
                onClick={() => {
                  setEditando(false);
                  aoErro(null);
                }}
              >
                Cancelar
              </button>
            </div>
          </form>
        )}

        {visivel && !editando && (
          <div className="flex flex-wrap gap-2">
            {m.minha ? (
              <>
                {!arquivada && (
                  <button
                    type="button"
                    className={BOTAO_NEUTRO}
                    onClick={() => {
                      setTexto(m.texto);
                      setEditando(true);
                    }}
                  >
                    Editar
                  </button>
                )}
                <button type="button" className={BOTAO_PERIGO} onClick={() => abrirConfirmacao("apagar")}>
                  Apagar
                </button>
              </>
            ) : (
              <>
                {!arquivada && (
                  <button type="button" className={BOTAO_NEUTRO} onClick={() => abrirConfirmacao("denunciar")}>
                    Denunciar
                  </button>
                )}
                {admin && (
                  <>
                    <button type="button" className={BOTAO_NEUTRO} onClick={() => abrirConfirmacao("ocultar")}>
                      Ocultar
                    </button>
                    <button type="button" className={BOTAO_PERIGO} onClick={() => abrirConfirmacao("remover")}>
                      Remover
                    </button>
                    <button type="button" className={BOTAO_PERIGO} onClick={() => abrirConfirmacao("bloquear")}>
                      Bloquear autor
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </article>

      <Modal
        aberto={confirmar !== null}
        onFechar={() => !ocupado && setConfirmar(null)}
        titulo={confirmar ? TITULOS[confirmar] : ""}
      >
        <p className="text-gray-300 mb-4">
          {confirmar ? TEXTOS[confirmar] : ""}
          {(confirmar === "apagar" || confirmar === "remover") && unica && (
            <strong className="mt-2 block text-red-300">Esta é a única mensagem do tópico: o tópico inteiro será excluído.</strong>
          )}
        </p>
        <Banner texto={erroModal} />
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={BOTAO_NEUTRO} disabled={ocupado} onClick={() => setConfirmar(null)}>
            Cancelar
          </button>
          <button type="button" className={perigo ? BOTAO_PERIGO : BOTAO_CIANO} disabled={ocupado} onClick={confirmarAcao}>
            {ocupado ? "Aguarde..." : confirmar ? ROTULOS[confirmar] : ""}
          </button>
        </div>
      </Modal>
    </>
  );
}
