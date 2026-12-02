import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Banner } from "../../components/Banner";
import { Modal } from "../../components/Modal";
import { BOTAO_CIANO, BOTAO_NEUTRO, BOTAO_PERIGO, CAMPO, NomeAutor, Paginacao } from "../../components/ForumPecas";
import { api } from "../../lib/api";
import { atividadeRelativa, dataHora, mensagemDoErro } from "../../lib/forum";
import type { ForumBloqueio, ForumDenuncia, ForumListaTopicos, ForumTopicoResumo } from "../../lib/types";
import type { MostrarMensagem } from "./AdminDashboard";

type Confirmacao =
  | { tipo: "ocultar"; denuncia: ForumDenuncia }
  | { tipo: "manter"; denuncia: ForumDenuncia }
  | { tipo: "fechar"; topico: ForumTopicoResumo }
  | { tipo: "excluir"; topico: ForumTopicoResumo }
  | { tipo: "desbloquear"; rgm: string }
  | null;

export function ForumTab({ mostrarMensagem }: { mostrarMensagem: MostrarMensagem }) {
  const [denuncias, setDenuncias] = useState<ForumDenuncia[] | null>(null);
  const [topicos, setTopicos] = useState<ForumTopicoResumo[] | null>(null);
  const [paginaTopicos, setPaginaTopicos] = useState(1);
  const [totalPaginas, setTotalPaginas] = useState(1);
  const [bloqueios, setBloqueios] = useState<ForumBloqueio[] | null>(null);
  const [confirmacao, setConfirmacao] = useState<Confirmacao>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erroModal, setErroModal] = useState<string | null>(null);
  const [rgm, setRgm] = useState("");
  const [bloqueando, setBloqueando] = useState(false);
  const [erroBloqueio, setErroBloqueio] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      const [d, t, b] = await Promise.all([
        api.get<ForumDenuncia[]>("/forum/admin/denuncias"),
        api.get<ForumListaTopicos>(`/forum/topicos?pagina=${paginaTopicos}`),
        api.get<ForumBloqueio[]>("/forum/admin/bloqueios"),
      ]);
      setDenuncias(d);
      setTopicos(t.itens);
      setTotalPaginas(t.totalPaginas);
      // Pagina vazia depois de excluir o ultimo item dela: volta para a ultima que existe.
      if (t.itens.length === 0 && paginaTopicos > 1) setPaginaTopicos(Math.max(1, t.totalPaginas));
      setBloqueios(b);
    } catch (e) {
      mostrarMensagem(mensagemDoErro(e, "Falha ao carregar o fórum."));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paginaTopicos]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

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
      await carregar();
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
      case "fechar":
        return executar(
          () => api.post(`/forum/admin/topicos/${encodeURIComponent(confirmacao.topico.uuid)}/fechar`),
          "Tópico fechado.",
        );
      case "excluir":
        return executar(() => api.delete(`/forum/admin/topicos/${encodeURIComponent(confirmacao.topico.uuid)}`), "Tópico excluído.");
      case "desbloquear":
        return executar(() => api.delete(`/forum/admin/bloqueios/${encodeURIComponent(confirmacao.rgm)}`), "RGM desbloqueado.");
    }
  }

  async function alternarStatus(t: ForumTopicoResumo) {
    if (ocupado) return;
    if (t.status !== "FECHADO") return pedir({ tipo: "fechar", topico: t });
    const abrir = true;
    setOcupado(true);
    try {
      await api.post(`/forum/admin/topicos/${encodeURIComponent(t.uuid)}/${abrir ? "abrir" : "fechar"}`);
      mostrarMensagem(abrir ? "Tópico aberto." : "Tópico fechado.", "sucesso");
      await carregar();
    } catch (e) {
      mostrarMensagem(mensagemDoErro(e, "Não foi possível alterar o tópico."));
    } finally {
      setOcupado(false);
    }
  }

  async function bloquear(e: FormEvent) {
    e.preventDefault();
    if (bloqueando || !rgm.trim()) return;
    setBloqueando(true);
    setErroBloqueio(null);
    try {
      await api.post("/forum/admin/bloqueios", { rgm: rgm.trim() });
      setRgm("");
      mostrarMensagem("RGM bloqueado: a pessoa continua lendo, mas não escreve no fórum.", "sucesso");
      await carregar();
    } catch (err) {
      setErroBloqueio(mensagemDoErro(err, "Não foi possível bloquear."));
    } finally {
      setBloqueando(false);
    }
  }

  const titulos: Record<string, string> = {
    ocultar: "Ocultar mensagem",
    fechar: "Fechar tópico",
    manter: "Manter mensagem",
    excluir: "Excluir tópico",
    desbloquear: "Desbloquear RGM",
  };

  return (
    <div className="flex flex-col gap-6 min-w-0">
      <section aria-labelledby="forum-denuncias" className="flex flex-col gap-3">
        <h2 id="forum-denuncias" className="font-headline text-lg text-ice">
          Denúncias abertas
        </h2>
        {denuncias === null && <p className="text-gray-400" role="status">Carregando...</p>}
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
                {d.estado !== "OCULTA" && (
                  <button type="button" className={BOTAO_PERIGO} onClick={() => pedir({ tipo: "ocultar", denuncia: d })}>
                    Ocultar
                  </button>
                )}
                <button type="button" className={BOTAO_NEUTRO} onClick={() => pedir({ tipo: "manter", denuncia: d })}>
                  Manter
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="forum-topicos" className="flex flex-col gap-3">
        <h2 id="forum-topicos" className="font-headline text-lg text-ice">
          Tópicos recentes
        </h2>
        {topicos === null && <p className="text-gray-400" role="status">Carregando...</p>}
        {topicos?.length === 0 && <p className="cartao p-4 text-gray-400">Nenhum tópico ainda.</p>}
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
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={BOTAO_NEUTRO} disabled={ocupado} onClick={() => alternarStatus(t)}>
                  {t.status === "FECHADO" ? "Abrir" : "Fechar"}
                </button>
                <button type="button" className={BOTAO_PERIGO} onClick={() => pedir({ tipo: "excluir", topico: t })}>
                  Excluir
                </button>
              </div>
            </li>
          ))}
        </ul>
        <Paginacao pagina={paginaTopicos} totalPaginas={totalPaginas} onIr={setPaginaTopicos} desabilitado={ocupado} />
      </section>

      <section aria-labelledby="forum-bloqueios" className="flex flex-col gap-3">
        <h2 id="forum-bloqueios" className="font-headline text-lg text-ice">
          Bloqueios por RGM
        </h2>
        <p className="text-sm text-gray-400">
          Quem está bloqueado continua lendo o fórum, mas não escreve. O bloqueio vale pelo RGM, mesmo se a conta for recriada.
        </p>
        <form onSubmit={bloquear} className="flex flex-wrap items-end gap-2">
          <label className="text-sm text-gray-400 flex-1 min-w-[10rem]">
            RGM
            <input value={rgm} maxLength={40} onChange={(e) => setRgm(e.target.value)} className={CAMPO} />
          </label>
          <button type="submit" className={BOTAO_PERIGO} disabled={bloqueando || !rgm.trim()}>
            {bloqueando ? "Bloqueando..." : "Bloquear"}
          </button>
        </form>
        <Banner texto={erroBloqueio} />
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
        <div className="mt-3">
          <Banner texto={erroModal} />
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={BOTAO_NEUTRO} disabled={ocupado} onClick={() => setConfirmacao(null)}>
            Cancelar
          </button>
          <button
            type="button"
            className={confirmacao?.tipo === "ocultar" || confirmacao?.tipo === "excluir" ? BOTAO_PERIGO : BOTAO_CIANO}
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
