import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CampoBusca } from "../../components/CampoBusca";
import { combinaBusca } from "../../lib/busca";
import { Link } from "react-router-dom";
import { Banner } from "../../components/Banner";
import { Modal } from "../../components/Modal";
import { BOTAO_CIANO, BOTAO_NEUTRO, BOTAO_PERIGO, CAMPO, NomeAutor, Paginacao } from "../../components/ForumPecas";
import { api } from "../../lib/api";
import { atividadeRelativa, CATEGORIAS, LISTA_DE_CATEGORIAS, dataHora, mensagemDeLeitura, mensagemDoErro } from "../../lib/forum";
import type { CategoriaForum, ForumBloqueio, ForumDenuncia, ForumListaTopicos, ForumTopicoResumo, ForumVisitante } from "../../lib/types";
import type { MostrarMensagem } from "./AdminDashboard";
import { soNumeros } from "../../lib/rgm";

type Confirmacao =
  | { tipo: "ocultar"; denuncia: ForumDenuncia }
  | { tipo: "manter"; denuncia: ForumDenuncia }
  | { tipo: "manterOculta"; denuncia: ForumDenuncia }
  | { tipo: "bloquearAutor"; denuncia: ForumDenuncia }
  | { tipo: "fechar"; topico: ForumTopicoResumo }
  | { tipo: "excluir"; topico: ForumTopicoResumo }
  | { tipo: "desbloquear"; rgm: string }
  | { tipo: "bloquearVisitante" | "desbloquearVisitante" | "excluirVisitante"; visitante: ForumVisitante }
  | null;

export function ForumTab({ mostrarMensagem }: { mostrarMensagem: MostrarMensagem }) {
  const [denuncias, setDenuncias] = useState<ForumDenuncia[] | null>(null);
  const [topicos, setTopicos] = useState<ForumTopicoResumo[] | null>(null);
  const [paginaTopicos, setPaginaTopicos] = useState(1);
  const [buscaTopicos, setBuscaTopicos] = useState("");
  const [buscaTopicosAplicada, setBuscaTopicosAplicada] = useState("");
  const [buscaVisitantes, setBuscaVisitantes] = useState("");
  const [totalPaginas, setTotalPaginas] = useState(1);
  const [bloqueios, setBloqueios] = useState<ForumBloqueio[] | null>(null);
  const [visitantes, setVisitantes] = useState<ForumVisitante[] | null>(null);
  const [erroVisitantes, setErroVisitantes] = useState<string | null>(null);
  const pedidoVisitantes = useRef(0);
  const [confirmacao, setConfirmacao] = useState<Confirmacao>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erroModal, setErroModal] = useState<string | null>(null);
  const [rgm, setRgm] = useState("");
  const [bloqueando, setBloqueando] = useState(false);
  const [erroBloqueio, setErroBloqueio] = useState<string | null>(null);
  const [avisoBloqueio, setAvisoBloqueio] = useState<string | null>(null);
  const [carregandoTopicos, setCarregandoTopicos] = useState(true);
  const [erroDenuncias, setErroDenuncias] = useState<string | null>(null);
  const [erroTopicos, setErroTopicos] = useState<string | null>(null);
  const [erroBloqueios, setErroBloqueios] = useState<string | null>(null);
  // Contadores de pedido: so a resposta do pedido mais novo vale.
  const pedidoDenuncias = useRef(0);
  const pedidoTopicos = useRef(0);
  const pedidoBloqueios = useRef(0);

  const carregarDenuncias = useCallback(async () => {
    const id = ++pedidoDenuncias.current;
    try {
      const d = await api.get<ForumDenuncia[]>("/forum/admin/denuncias");
      if (id !== pedidoDenuncias.current) return;
      setDenuncias(d);
      setErroDenuncias(null);
    } catch (e) {
      if (id === pedidoDenuncias.current) setErroDenuncias(mensagemDoErro(e, "Falha ao carregar as denúncias."));
    }
  }, []);

  const carregarBloqueios = useCallback(async () => {
    const id = ++pedidoBloqueios.current;
    try {
      const b = await api.get<ForumBloqueio[]>("/forum/admin/bloqueios");
      if (id !== pedidoBloqueios.current) return;
      setBloqueios(b);
      setErroBloqueios(null);
    } catch (e) {
      if (id === pedidoBloqueios.current) setErroBloqueios(mensagemDoErro(e, "Falha ao carregar os bloqueios."));
    }
  }, []);

  const carregarVisitantes = useCallback(async () => {
    const id = ++pedidoVisitantes.current;
    try {
      const v = await api.get<ForumVisitante[]>("/forum/admin/visitantes");
      if (id !== pedidoVisitantes.current) return;
      setVisitantes(v);
      setErroVisitantes(null);
    } catch (e) {
      if (id === pedidoVisitantes.current) setErroVisitantes(mensagemDoErro(e, "Falha ao carregar os visitantes."));
    }
  }, []);

  const carregarTopicos = useCallback(async (pagina: number, busca: string) => {
    const id = ++pedidoTopicos.current;
    setCarregandoTopicos(true);
    try {
      const t = await api.get<ForumListaTopicos>(`/forum/topicos?pagina=${pagina}${busca ? `&busca=${encodeURIComponent(busca)}` : ""}`);
      if (id !== pedidoTopicos.current) return;
      setTopicos(t.itens);
      setTotalPaginas(t.totalPaginas);
      setErroTopicos(null);
      // Pagina vazia depois de excluir o ultimo item dela: volta para a ultima que existe
      // (so a lista de topicos e recarregada).
      if (t.itens.length === 0 && pagina > 1) setPaginaTopicos(Math.max(1, t.totalPaginas));
    } catch (e) {
      if (id === pedidoTopicos.current) setErroTopicos(mensagemDeLeitura(e, "Falha ao carregar os tópicos."));
    } finally {
      if (id === pedidoTopicos.current) setCarregandoTopicos(false);
    }
  }, []);

  useEffect(() => {
    void carregarDenuncias();
    void carregarBloqueios();
    void carregarVisitantes();
  }, [carregarDenuncias, carregarBloqueios, carregarVisitantes]);

  useEffect(() => {
    void carregarTopicos(paginaTopicos, buscaTopicosAplicada);
  }, [carregarTopicos, paginaTopicos, buscaTopicosAplicada]);

  // A busca de tópicos é feita no servidor (a lista é paginada); espera a pessoa parar de digitar.
  useEffect(() => {
    const espera = setTimeout(() => {
      setBuscaTopicosAplicada((atual) => {
        const nova = buscaTopicos.trim();
        if (nova !== atual) setPaginaTopicos(1);
        return nova;
      });
    }, 350);
    return () => clearTimeout(espera);
  }, [buscaTopicos]);

  function pedir(c: Confirmacao) {
    setErroModal(null);
    setConfirmacao(c);
  }

  async function executar(acao: () => Promise<unknown>, sucesso: string) {
    if (ocupado) return;
    setOcupado(true);
    setErroModal(null);
    try {
      await acao();
      setConfirmacao(null);
      mostrarMensagem(sucesso, "sucesso");
      await Promise.all([carregarDenuncias(), carregarTopicos(paginaTopicos, buscaTopicosAplicada), carregarBloqueios(), carregarVisitantes()]);
    } catch (e) {
      setErroModal(mensagemDoErro(e, "Não foi possível concluir a ação."));
    } finally {
      setOcupado(false);
    }
  }

  function confirmar() {
    if (!confirmacao) return;
    switch (confirmacao.tipo) {
      case "ocultar":
        return executar(
          () => api.post(`/forum/admin/mensagens/${encodeURIComponent(confirmacao.denuncia.mensagemUuid)}/ocultar`),
          "Mensagem ocultada.",
        );
      case "manter":
        return executar(
          () => api.post(`/forum/admin/mensagens/${encodeURIComponent(confirmacao.denuncia.mensagemUuid)}/restaurar`),
          "Mensagem mantida e denúncias resolvidas.",
        );
      case "manterOculta":
        return executar(
          () => api.post(`/forum/admin/mensagens/${encodeURIComponent(confirmacao.denuncia.mensagemUuid)}/ocultar`),
          "Mensagem mantida oculta e denúncias resolvidas.",
        );
      case "bloquearAutor":
        return executar(
          () => api.post(`/forum/admin/mensagens/${encodeURIComponent(confirmacao.denuncia.mensagemUuid)}/bloquear-autor`),
          "Autor bloqueado de escrever no fórum.",
        );
      case "fechar":
        return executar(
          () => api.post(`/forum/admin/topicos/${encodeURIComponent(confirmacao.topico.uuid)}/fechar`),
          "Tópico fechado.",
        );
      case "excluir":
        return executar(() => api.delete(`/forum/admin/topicos/${encodeURIComponent(confirmacao.topico.uuid)}`), "Tópico excluído.");
      case "desbloquear":
        return executar(() => api.delete(`/forum/admin/bloqueios/${encodeURIComponent(confirmacao.rgm)}`), "RGM desbloqueado.");
      case "bloquearVisitante":
        return executar(
          () => api.post(`/forum/admin/visitantes/${encodeURIComponent(confirmacao.visitante.uuid)}/bloquear`),
          "Visitante bloqueado.",
        );
      case "desbloquearVisitante":
        return executar(
          () => api.post(`/forum/admin/visitantes/${encodeURIComponent(confirmacao.visitante.uuid)}/desbloquear`),
          "Visitante desbloqueado.",
        );
      case "excluirVisitante":
        return executar(
          () => api.delete(`/forum/admin/visitantes/${encodeURIComponent(confirmacao.visitante.uuid)}`),
          "Conta de visitante excluída.",
        );
    }
  }

  async function abrirTopico(t: ForumTopicoResumo) {
    if (ocupado) return;
    setOcupado(true);
    try {
      await api.post(`/forum/admin/topicos/${encodeURIComponent(t.uuid)}/abrir`);
      mostrarMensagem("Tópico aberto.", "sucesso");
      await carregarTopicos(paginaTopicos, buscaTopicosAplicada);
    } catch (e) {
      mostrarMensagem(mensagemDoErro(e, "Não foi possível abrir o tópico."));
    } finally {
      setOcupado(false);
    }
  }

  // Fixar e mover se desfazem na hora, por isso não pedem confirmação.
  async function organizar(acao: () => Promise<unknown>, sucesso: string) {
    if (ocupado) return;
    setOcupado(true);
    try {
      await acao();
      mostrarMensagem(sucesso, "sucesso");
      await carregarTopicos(paginaTopicos, buscaTopicosAplicada);
    } catch (e) {
      mostrarMensagem(mensagemDoErro(e, "Não foi possível concluir a ação."));
    } finally {
      setOcupado(false);
    }
  }

  const rota = (t: ForumTopicoResumo) => `/forum/admin/topicos/${encodeURIComponent(t.uuid)}`;

  async function bloquear(e: FormEvent) {
    e.preventDefault();
    if (bloqueando || !rgm.trim()) return;
    setBloqueando(true);
    setErroBloqueio(null);
    setAvisoBloqueio(null);
    try {
      const r = await api.post<{ contaExiste?: boolean } | undefined>("/forum/admin/bloqueios", { rgm: rgm.trim() });
      setRgm("");
      if (r && r.contaExiste === false) {
        setAvisoBloqueio("Nenhuma conta tem este RGM. O bloqueio foi registrado, confira se o RGM está certo.");
      } else {
        mostrarMensagem("RGM bloqueado: a pessoa continua lendo, mas não escreve no fórum.", "sucesso");
      }
      await carregarBloqueios();
    } catch (err) {
      setErroBloqueio(mensagemDoErro(err, "Não foi possível bloquear."));
    } finally {
      setBloqueando(false);
    }
  }

  const visitantesVisiveis = visitantes?.filter((v) => combinaBusca(buscaVisitantes, v.nome, v.email));

  const titulos: Record<string, string> = {
    ocultar: "Ocultar mensagem",
    fechar: "Fechar tópico",
    manter: "Manter mensagem",
    manterOculta: "Manter oculta",
    bloquearAutor: "Bloquear autor",
    excluir: "Excluir tópico",
    desbloquear: "Desbloquear RGM",
    bloquearVisitante: "Bloquear visitante",
    desbloquearVisitante: "Desbloquear visitante",
    excluirVisitante: "Excluir conta de visitante",
  };

  return (
    <div className="flex flex-col gap-6 min-w-0">
      <section aria-labelledby="forum-denuncias" className="flex flex-col gap-3">
        <h2 id="forum-denuncias" className="font-headline text-lg text-ice">
          Denúncias abertas
        </h2>
        <Banner texto={erroDenuncias} />
        {denuncias === null && !erroDenuncias && <p className="text-gray-400" role="status">Carregando...</p>}
        {denuncias?.length === 0 && <p className="cartao p-4 text-gray-400">Nenhuma denúncia aberta.</p>}
        <ul className="flex flex-col gap-3">
          {denuncias?.map((d) => (
            <li key={d.mensagemUuid} className="cartao p-4 flex flex-col gap-2 min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-400">
                <NomeAutor autor={d.autor} />
                <span>
                  {d.denuncias} {d.denuncias === 1 ? "denúncia" : "denúncias"}
                </span>
                {d.estado === "OCULTA" && <span className="text-yellow-300">Já oculta</span>}
                <Link to={`/forum/${d.topicoUuid}`} className="text-cyan hover:underline break-words min-w-0">
                  {d.topicoTitulo}
                </Link>
              </div>
              <p className="whitespace-pre-wrap break-words text-ice">{d.texto}</p>
              <div className="flex flex-wrap gap-2">
                {d.estado === "OCULTA" ? (
                  <button type="button" className={BOTAO_NEUTRO} onClick={() => pedir({ tipo: "manterOculta", denuncia: d })}>
                    Manter oculta
                  </button>
                ) : (
                  <>
                    <button type="button" className={BOTAO_PERIGO} onClick={() => pedir({ tipo: "ocultar", denuncia: d })}>
                      Ocultar
                    </button>
                    <button type="button" className={BOTAO_NEUTRO} onClick={() => pedir({ tipo: "manter", denuncia: d })}>
                      Manter
                    </button>
                  </>
                )}
                {!d.autor.admin && (
                  <button type="button" className={BOTAO_PERIGO} onClick={() => pedir({ tipo: "bloquearAutor", denuncia: d })}>
                    Bloquear autor
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="forum-topicos" className="flex flex-col gap-3">
        <h2 id="forum-topicos" className="font-headline text-lg text-ice">
          Tópicos
        </h2>
        <Banner texto={erroTopicos} />
        {topicos === null && !erroTopicos && <p className="text-gray-400" role="status">Carregando...</p>}
        <CampoBusca valor={buscaTopicos} onChange={setBuscaTopicos} placeholder="Buscar tópico pelo título" rotulo="Buscar tópico" />
        {topicos?.length === 0 && (
          <p className="cartao p-4 text-gray-400">{buscaTopicosAplicada ? "Nenhum tópico encontrado." : "Nenhum tópico ainda."}</p>
        )}
        <ul className="flex flex-col gap-3">
          {topicos?.map((t) => (
            <li key={t.uuid} className="cartao p-4 flex flex-col gap-2 min-w-0">
              <Link to={`/forum/${t.uuid}`} className="font-headline text-ice hover:underline break-words">
                {t.titulo}
              </Link>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-400">
                <NomeAutor autor={t.autor} />
                <span>
                  {t.respostas} {t.respostas === 1 ? "resposta" : "respostas"}
                </span>
                <span>{atividadeRelativa(t.dtaUltimaAtividade)}</span>
                {t.status === "FECHADO" && <span className="text-gray-300">Fechado</span>}
                {t.fixado && <span className="text-neon">Fixado</span>}
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={BOTAO_NEUTRO} disabled={ocupado} onClick={() => (t.status === "FECHADO" ? abrirTopico(t) : pedir({ tipo: "fechar", topico: t }))}>
                  {t.status === "FECHADO" ? "Abrir" : "Fechar"}
                </button>
                <button
                  type="button"
                  className={BOTAO_NEUTRO}
                  disabled={ocupado}
                  onClick={() =>
                    organizar(
                      () => api.post(`${rota(t)}/${t.fixado ? "desafixar" : "fixar"}`),
                      t.fixado ? "Tópico desafixado." : "Tópico fixado no topo.",
                    )
                  }
                >
                  {t.fixado ? "Desafixar" : "Fixar"}
                </button>
                <select
                  aria-label={`Categoria de ${t.titulo}`}
                  value={t.categoria}
                  disabled={ocupado}
                  onChange={(e) => {
                    const categoria = e.target.value as CategoriaForum;
                    void organizar(() => api.put(`${rota(t)}/categoria`, { categoria }), "Categoria alterada.");
                  }}
                  className="rounded-[9px] border border-[var(--linha-forte)] bg-black/35 px-2 py-2 text-sm text-gray-300"
                >
                  {LISTA_DE_CATEGORIAS.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORIAS[c]}
                    </option>
                  ))}
                </select>
                <button type="button" className={BOTAO_PERIGO} onClick={() => pedir({ tipo: "excluir", topico: t })}>
                  Excluir
                </button>
              </div>
            </li>
          ))}
        </ul>
        <Paginacao pagina={paginaTopicos} totalPaginas={totalPaginas} onIr={setPaginaTopicos} desabilitado={ocupado || carregandoTopicos} />
      </section>

      <section aria-labelledby="forum-bloqueios" className="flex flex-col gap-3">
        <h2 id="forum-bloqueios" className="font-headline text-lg text-ice">
          Bloqueios por RGM
        </h2>
        <Banner texto={erroBloqueios} />
        <p className="text-sm text-gray-400">
          Quem está bloqueado continua lendo o fórum, mas não escreve. O bloqueio vale pelo RGM, mesmo se a conta for recriada.
        </p>
        <form onSubmit={bloquear} className="flex flex-wrap items-end gap-2">
          <label className="text-sm text-gray-400 flex-1 min-w-[10rem]">
            RGM
            <input value={rgm} maxLength={40} inputMode="numeric" onChange={(e) => setRgm(soNumeros(e.target.value))} className={CAMPO} />
          </label>
          <button type="submit" className={BOTAO_PERIGO} disabled={bloqueando || !rgm.trim()}>
            {bloqueando ? "Bloqueando..." : "Bloquear"}
          </button>
        </form>
        <Banner texto={erroBloqueio} />
        {avisoBloqueio && (
          <p role="status" className="rounded-md border border-yellow-500/60 bg-yellow-500/10 px-4 py-2 text-sm text-yellow-200">
            {avisoBloqueio}
          </p>
        )}
        {bloqueios?.length === 0 && <p className="cartao p-4 text-gray-400">Nenhum RGM bloqueado.</p>}
        <ul className="flex flex-col gap-2">
          {bloqueios?.map((b) => (
            <li key={b.rgm} className="cartao p-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-ice break-all">
                {b.rgm} <span className="text-sm text-gray-500">desde {dataHora(b.dtaCriacao)}</span>
              </span>
              <button type="button" className={BOTAO_NEUTRO} onClick={() => pedir({ tipo: "desbloquear", rgm: b.rgm })}>
                Desbloquear
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="forum-visitantes" className="flex flex-col gap-3">
        <h2 id="forum-visitantes" className="font-headline text-lg text-ice">
          Visitantes
        </h2>
        <p className="text-sm text-gray-400">
          Contas de quem entrou com o Google. O e-mail só aparece para administradores: não o publique nem o repasse.
        </p>
        <Banner texto={erroVisitantes} />
        {visitantes === null && !erroVisitantes && <p className="text-gray-400" role="status">Carregando...</p>}
        {visitantes && visitantes.length > 0 && (
          <CampoBusca
            valor={buscaVisitantes}
            onChange={setBuscaVisitantes}
            placeholder="Buscar visitante por nome ou e-mail"
            rotulo="Buscar visitante"
            resultados={visitantesVisiveis?.length}
          />
        )}
        {visitantes?.length === 0 && <p className="cartao p-4 text-gray-400">Nenhum visitante ainda.</p>}
        {visitantes && visitantes.length > 0 && visitantesVisiveis?.length === 0 && (
          <p className="cartao p-4 text-gray-400">Ninguém encontrado. Confira a escrita ou limpe a busca.</p>
        )}
        <ul className="flex flex-col gap-2">
          {visitantesVisiveis?.map((v) => (
            <li key={v.uuid} className="cartao p-3 flex flex-col gap-2 min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-ice break-words min-w-0">{v.nome}</span>
                {v.bloqueado && <span className="text-sm text-yellow-300">Bloqueado</span>}
              </div>
              <p className="text-sm text-gray-400 break-all">{v.email || "Conta apagada pela própria pessoa: só o bloqueio foi mantido."}</p>
              <p className="text-sm text-gray-500">
                Criada em {dataHora(v.dtaCriacao)} - {v.mensagens} {v.mensagens === 1 ? "mensagem" : "mensagens"}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={v.bloqueado ? BOTAO_NEUTRO : BOTAO_PERIGO}
                  onClick={() => pedir({ tipo: v.bloqueado ? "desbloquearVisitante" : "bloquearVisitante", visitante: v })}
                >
                  {v.bloqueado ? "Desbloquear" : "Bloquear"}
                </button>
                <button type="button" className={BOTAO_PERIGO} onClick={() => pedir({ tipo: "excluirVisitante", visitante: v })}>
                  Excluir
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <Modal
        aberto={confirmacao !== null}
        onFechar={() => !ocupado && setConfirmacao(null)}
        titulo={confirmacao ? titulos[confirmacao.tipo] : ""}
      >
        {confirmacao?.tipo === "ocultar" && (
          <p className="text-gray-300">A mensagem passa a aparecer como "Mensagem ocultada pela moderação" e as denúncias são resolvidas. Só admins veem o original.</p>
        )}
        {confirmacao?.tipo === "manter" && (
          <p className="text-gray-300">A mensagem fica visível e as denúncias abertas sobre ela são dispensadas.</p>
        )}
        {confirmacao?.tipo === "manterOculta" && (
          <p className="text-gray-300">A mensagem continua oculta e as denúncias abertas sobre ela são resolvidas.</p>
        )}
        {confirmacao?.tipo === "bloquearAutor" && (
          <p className="text-gray-300 break-words">
            Bloquear {confirmacao.denuncia.autor.nome} de escrever no fórum? A pessoa continua podendo ler.
          </p>
        )}
        {confirmacao?.tipo === "fechar" && (
          <p className="text-gray-300 break-words">Fechar o tópico "{confirmacao.topico.titulo}"? Ninguém poderá responder até ele ser aberto de novo.</p>
        )}
        {confirmacao?.tipo === "excluir" && (
          <p className="text-gray-300 break-words">
            Excluir o tópico "{confirmacao.topico.titulo}" e todas as mensagens? Isso não pode ser desfeito.
          </p>
        )}
        {confirmacao?.tipo === "desbloquear" && (
          <p className="text-gray-300">O RGM {confirmacao.rgm} volta a poder escrever no fórum.</p>
        )}
        {confirmacao?.tipo === "bloquearVisitante" && (
          <p className="text-gray-300 break-words">Bloquear {confirmacao.visitante.nome}? A pessoa continua lendo, mas não escreve no fórum.</p>
        )}
        {confirmacao?.tipo === "desbloquearVisitante" && (
          <p className="text-gray-300 break-words">
            {confirmacao.visitante.email
              ? `${confirmacao.visitante.nome} volta a poder escrever no fórum.`
              : "O registro desta conta apagada é descartado e a pessoa pode criar uma conta nova."}
          </p>
        )}
        {confirmacao?.tipo === "excluirVisitante" && (
          <p className="text-gray-300 break-words">
            Excluir a conta de {confirmacao.visitante.nome}? O texto das mensagens é apagado, o autor passa a aparecer como "Visitante
            removido" e os tópicos sem outras mensagens são excluídos. Isso não pode ser desfeito. A pessoa pode criar outra conta; para
            impedir que escreva, prefira Bloquear.
          </p>
        )}
        <div className="mt-3">
          <Banner texto={erroModal} />
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={BOTAO_NEUTRO} disabled={ocupado} onClick={() => setConfirmacao(null)}>
            Cancelar
          </button>
          <button
            type="button"
            className={confirmacao && ["ocultar", "excluir", "bloquearAutor", "bloquearVisitante", "excluirVisitante"].includes(confirmacao.tipo) ? BOTAO_PERIGO : BOTAO_CIANO}
            disabled={ocupado}
            onClick={confirmar}
          >
            {ocupado ? "Aguarde..." : "Confirmar"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
