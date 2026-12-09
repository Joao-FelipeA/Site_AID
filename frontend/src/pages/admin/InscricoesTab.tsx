import { useCallback, useEffect, useRef, useState } from "react";
import { CampoBusca } from "../../components/CampoBusca";
import { combinaBusca } from "../../lib/busca";
import { Modal } from "../../components/Modal";
import { useSegurarVoltar } from "../../lib/useSegurarVoltar";
import { Banner } from "../../components/Banner";
import { api, ApiError } from "../../lib/api";
import { baixarCredenciais, copiarTexto, segurarSaida } from "../../lib/credenciais";
import { formatarData, labelDiaSemana } from "../../lib/diasSemana";
import { acentuar } from "../../lib/erros";
import { labelHorarioRobotica } from "../../lib/horarioRobotica";
import { linkWhatsApp, mensagemDeBoasVindas } from "../../lib/whatsapp";
import type { Inscricao, InscricaoAprovada, InscricaoIgnorada, ResultadoAprovacao, StatusInscricao } from "../../lib/types";
import type { MostrarMensagem } from "./AdminDashboard";

interface Props {
  mostrarMensagem: MostrarMensagem;
}

const FILTROS: [StatusInscricao, string][] = [
  ["PENDENTE", "Pendentes"],
  ["APROVADA", "Aprovadas"],
  ["RECUSADA", "Recusadas"],
];

const MOTIVO_IGNORADA: Record<InscricaoIgnorada["motivo"], string> = {
  "conta ativa": "já existe uma conta ativa com este RGM",
  "sem vaga": "não há vaga em nenhum dia; continua pendente",
  "nao encontrada": "inscrição não encontrada",
  "ja decidida": "já foi aprovada ou recusada",
};

type Confirmacao = { tipo: "aprovar" } | { tipo: "recusar" } | { tipo: "excluir"; inscricao: Inscricao } | null;

const LIMITE_LOTE = 200;

const BOTAO = "rounded-[9px] px-4 py-2 text-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
const BOTAO_CIANO = `${BOTAO} bg-cyan/10 border border-cyan text-cyan hover:bg-cyan hover:text-black`;
const BOTAO_PERIGO = `${BOTAO} bg-red-900/30 border border-red-700 text-red-400 hover:bg-red-700 hover:text-white`;

function mensagemDoErro(e: unknown, padrao: string): string {
  return e instanceof ApiError ? acentuar(e.message) : padrao;
}

export function InscricoesTab({ mostrarMensagem }: Props) {
  const [aberta, setAberta] = useState<boolean | null>(null);
  const [filtro, setFiltro] = useState<StatusInscricao>("PENDENTE");
  const [lista, setLista] = useState<Inscricao[] | null>(null);
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const ocupadoRef = useRef(false);
  const [confirmacao, setConfirmacao] = useState<Confirmacao>(null);
  const [erroConfirmacao, setErroConfirmacao] = useState<string | null>(null);
  // As senhas temporarias ficam so aqui, na memoria, e somem quando a janela fecha.
  const [resultado, setResultado] = useState<ResultadoAprovacao | null>(null);
  const [erroResultado, setErroResultado] = useState<string | null>(null);
  const [avisoResultado, setAvisoResultado] = useState<string | null>(null);
  // Quem ja teve a senha copiada (ou baixada na lista): nao precisa de aviso ao fechar.
  const [salvas, setSalvas] = useState<Set<string>>(new Set());
  const [confirmandoFechar, setConfirmandoFechar] = useState(false);
  const [copia, setCopia] = useState<{ uuid: string; ok: boolean } | null>(null);
  // Vale desde o envio da aprovacao ate a janela do resultado fechar.
  const aprovando = ocupado && confirmacao?.tipo === "aprovar";
  const tentouVoltar = useSegurarVoltar(resultado !== null || aprovando);
  // Recarregar ou fechar a aba do navegador tambem perderia as senhas.
  const senhasEmRisco =
    aprovando || (resultado?.aprovadas.some((p) => p.tipo === "criada" && p.senhaTemporaria && !salvas.has(p.uuid)) ?? false);
  useEffect(() => {
    if (!senhasEmRisco) return;
    window.addEventListener("beforeunload", segurarSaida);
    return () => window.removeEventListener("beforeunload", segurarSaida);
  }, [senhasEmRisco]);
  const [avisoLimite, setAvisoLimite] = useState(false);
  // Respostas de listas antigas nao podem sobrescrever uma mais nova.
  const pedidoLista = useRef(0);

  const carregarLista = useCallback(async (status: StatusInscricao) => {
    const meu = ++pedidoLista.current;
    const dados = await api.get<Inscricao[]>(`/admin-inscricoes?status=${status}`);
    if (meu !== pedidoLista.current) return;
    setLista(dados);
    setSelecionadas(new Set());
    setAvisoLimite(false);
  }, []);

  useEffect(() => {
    api
      .get<{ aberta: boolean }>("/admin-inscricoes/config")
      .then((c) => setAberta(c.aberta))
      .catch((e) => mostrarMensagem(mensagemDoErro(e, "Falha ao carregar a situação das inscrições.")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const meu = ++pedidoLista.current;
    setLista(null);
    setSelecionadas(new Set());
    setAvisoLimite(false);
    api
      .get<Inscricao[]>(`/admin-inscricoes?status=${filtro}`)
      .then((dados) => {
        if (meu !== pedidoLista.current) return;
        setLista(dados);
      })
      .catch((e) => {
        if (meu === pedidoLista.current) {
          setLista([]);
          mostrarMensagem(mensagemDoErro(e, "Falha ao carregar as inscrições."));
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtro]);

  /** Roda uma acao uma vez por vez: o segundo clique durante a espera e ignorado. */
  async function executar(acao: () => Promise<void>) {
    if (ocupadoRef.current) return;
    ocupadoRef.current = true;
    setOcupado(true);
    try {
      await acao();
    } finally {
      ocupadoRef.current = false;
      setOcupado(false);
    }
  }

  function alternarAbertura() {
    if (aberta === null) return;
    void executar(async () => {
      try {
        const r = await api.put<{ aberta: boolean }>("/admin-inscricoes/config", { aberta: !aberta });
        setAberta(r.aberta);
        mostrarMensagem(r.aberta ? "Inscrições abertas." : "Inscrições fechadas.", "sucesso");
      } catch (e) {
        mostrarMensagem(mensagemDoErro(e, "Falha ao alterar a situação das inscrições."));
      }
    });
  }

  function alternarUma(uuid: string) {
    setSelecionadas((atual) => {
      const novo = new Set(atual);
      if (novo.has(uuid)) novo.delete(uuid);
      else if (novo.size < LIMITE_LOTE) novo.add(uuid);
      return novo;
    });
    setAvisoLimite(!selecionadas.has(uuid) && selecionadas.size >= LIMITE_LOTE);
  }

  const pendentes = filtro === "PENDENTE";
  const visiveis = lista?.filter((i) => combinaBusca(busca, i.nome, i.rgm, i.telefone, i.email, i.curso, i.periodo)) ?? null;
  const todas = visiveis !== null && visiveis.length > 0 && selecionadas.size === Math.min(visiveis.length, LIMITE_LOTE);

  function alterarBusca(valor: string) {
    setBusca(valor);
    // Quem está escondido pela busca não pode ficar marcado: a aprovação em lote vale para o que se vê.
    setSelecionadas(new Set());
    setAvisoLimite(false);
  }

  function alternarTodas() {
    if (!visiveis) return;
    setAvisoLimite(!todas && visiveis.length > LIMITE_LOTE);
    // A lista vem na ordem de chegada: as mais antigas primeiro.
    setSelecionadas(todas ? new Set() : new Set(visiveis.slice(0, LIMITE_LOTE).map((i) => i.uuid)));
  }

  function pedirConfirmacao(c: NonNullable<Confirmacao>) {
    setErroConfirmacao(null);
    setConfirmacao(c);
  }

  function fecharConfirmacao() {
    if (ocupadoRef.current) return;
    setConfirmacao(null);
    setErroConfirmacao(null);
  }

  function confirmar() {
    if (!confirmacao) return;
    const atual = confirmacao;
    void executar(async () => {
      setErroConfirmacao(null);
      let decididas: string[] = [];
      try {
        if (atual.tipo === "aprovar") {
          const r = await api.post<ResultadoAprovacao>("/admin-inscricoes/aprovar", { uuids: [...selecionadas] });
          setConfirmacao(null);
          setErroResultado(null);
          setAvisoResultado(null);
          setSalvas(new Set());
          setCopia(null);
          setConfirmandoFechar(false);
          setResultado(r);
          decididas = r.aprovadas.map((p) => p.uuid);
        } else if (atual.tipo === "recusar") {
          const r = await api.post<{ recusadas: number }>("/admin-inscricoes/recusar", { uuids: [...selecionadas] });
          setConfirmacao(null);
          decididas = [...selecionadas];
          mostrarMensagem(r.recusadas === 1 ? "1 inscrição recusada." : `${r.recusadas} inscrições recusadas.`, "sucesso");
        } else {
          await api.delete(`/admin-inscricoes/${atual.inscricao.uuid}`);
          decididas = [atual.inscricao.uuid];
          setConfirmacao(null);
          mostrarMensagem("Inscrição excluída.", "sucesso");
        }
      } catch (e) {
        setErroConfirmacao(mensagemDoErro(e, "Falha ao concluir a ação."));
        return;
      }
      try {
        await carregarLista(filtro);
      } catch (e) {
        // A lista antiga continua na tela: tira da selecao o que ja foi decidido.
        setSelecionadas((s) => new Set([...s].filter((u) => !decididas.includes(u))));
        mostrarMensagem(mensagemDoErro(e, "Falha ao atualizar a lista."));
      }
    });
  }

  /** Pede confirmacao se ha senhas que ainda nao foram baixadas nem copiadas. */
  function tentarFecharResultado() {
    const faltaSalvar = resultado?.aprovadas.some((p) => p.tipo === "criada" && p.senhaTemporaria && !salvas.has(p.uuid)) ?? false;
    if (faltaSalvar) setConfirmandoFechar(true);
    else fecharResultado();
  }

  function fecharResultado() {
    setConfirmandoFechar(false);
    setResultado(null);
    setErroResultado(null);
    setAvisoResultado(null);
  }

  async function copiar(p: InscricaoAprovada) {
    const texto = mensagemDeBoasVindas(p, window.location.origin);
    const ok = await copiarTexto(texto);
    setCopia({ uuid: p.uuid, ok });
    if (ok) {
      setErroResultado(null);
      setSalvas((s) => new Set(s).add(p.uuid));
      setAvisoResultado(`Mensagem de ${p.nome} copiada.`);
    } else {
      setAvisoResultado(null);
      setErroResultado("Não foi possível copiar. Use o botão Abrir WhatsApp ou copie a senha pela lista de senhas.");
    }
  }

  function baixarSenhas(criadas: InscricaoAprovada[]) {
    try {
      baixarCredenciais(criadas.map((p) => ({ nome: p.nome, rgm: p.rgm, senhaTemporaria: p.senhaTemporaria ?? "" })));
      setErroResultado(null);
      setSalvas((s) => new Set([...s, ...criadas.map((p) => p.uuid)]));
    } catch {
      setErroResultado("Não foi possível gerar o arquivo de senhas.");
    }
  }

  const criadas = resultado?.aprovadas.filter((p) => p.tipo === "criada" && p.senhaTemporaria) ?? [];
  const nomePorUuid = (uuid: string) => lista?.find((i) => i.uuid === uuid);

  return (
    <div className="flex flex-col gap-4">
      <div className="cartao p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-sub text-ice">
            Inscrições:{" "}
            <span className={aberta ? "text-neon" : "text-gray-400"}>
              {aberta === null ? "carregando…" : aberta ? "abertas" : "fechadas"}
            </span>
          </p>
          <p className="text-xs text-gray-400">
            {aberta
              ? "Abertas: qualquer pessoa pode se inscrever pela página Quero participar."
              : "Fechadas, o formulário público avisa que não há inscrições no momento."}
          </p>
        </div>
        <button type="button" role="switch" aria-checked={aberta === true} aria-label={aberta ? "Fechar inscrições" : "Abrir inscrições"} onClick={alternarAbertura} disabled={ocupado || aberta === null}
          className={aberta ? BOTAO_PERIGO : BOTAO_CIANO}>
          {aberta ? "Fechar inscrições" : "Abrir inscrições"}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filtrar por situação" className="flex flex-wrap gap-2">
          {FILTROS.map(([valor, rotulo]) => (
            <button key={valor} type="button" aria-pressed={filtro === valor} onClick={() => setFiltro(valor)}
              className={`${BOTAO} border ${filtro === valor ? "bg-cyan text-black border-cyan" : "border-cyan/40 text-cyan hover:bg-cyan/10"}`}>
              {rotulo}
            </button>
          ))}
        </div>
        {pendentes && (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={ocupado || selecionadas.size === 0}
              onClick={() => pedirConfirmacao({ tipo: "aprovar" })} className={BOTAO_CIANO}>
              Aprovar selecionadas ({selecionadas.size})
            </button>
            <button type="button" disabled={ocupado || selecionadas.size === 0}
              onClick={() => pedirConfirmacao({ tipo: "recusar" })} className={BOTAO_PERIGO}>
              Recusar
            </button>
          </div>
        )}
      </div>

      {avisoLimite && (
        <p role="status" className="text-sm text-yellow-300">
          Máximo de {LIMITE_LOTE} por vez: selecionadas as {LIMITE_LOTE} mais antigas.
        </p>
      )}

      <CampoBusca
        valor={busca}
        onChange={alterarBusca}
        placeholder="Buscar por nome, RGM, e-mail ou telefone"
        rotulo="Buscar inscrição"
        resultados={visiveis?.length}
      />

      <div className="overflow-x-auto cartao">
        <table className="w-full text-left text-sm text-gray-300">
          <thead className="bg-black/25 text-cyan text-xs">
            <tr>
              {pendentes && (
                <th className="px-4 py-3 w-10">
                  <input type="checkbox" aria-label="Selecionar todas as inscrições" checked={todas}
                    onChange={alternarTodas} disabled={!visiveis || visiveis.length === 0} className="h-4 w-4 accent-cyan" />
                </th>
              )}
              <th className="px-4 py-3">Nome</th>
              <th className="px-4 py-3">RGM</th>
              <th className="px-4 py-3">Contato</th>
              <th className="px-4 py-3">Curso / período</th>
              <th className="px-4 py-3">Dias pedidos</th>
              <th className="px-4 py-3">Robótica</th>
              <th className="px-4 py-3">Enviada em</th>
              <th className="px-4 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cyan/10">
            {lista === null ? (
              <tr><td colSpan={9} className="px-4 py-6 text-center text-gray-500">Carregando…</td></tr>
            ) : visiveis !== null && visiveis.length === 0 ? (
              <tr><td colSpan={9} className="px-4 py-6 text-center text-gray-500">{lista.length === 0 ? "Nenhuma inscrição nesta lista." : "Ninguém encontrado. Confira a escrita ou limpe a busca."}</td></tr>
            ) : (
              visiveis?.map((i) => (
                <tr key={i.uuid} className="align-top hover:bg-cyan/5 transition-colors">
                  {pendentes && (
                    <td className="px-4 py-3">
                      <input type="checkbox" aria-label={`Selecionar ${i.nome}`} checked={selecionadas.has(i.uuid)}
                        onChange={() => alternarUma(i.uuid)} className="h-4 w-4 accent-cyan" />
                    </td>
                  )}
                  <td className="px-4 py-3 text-white font-bold">
                    {i.nome}
                    {pendentes && i.contaExistente === "ativa" && (
                      <span className="block mt-1 text-xs font-normal text-yellow-400">
                        Já existe conta ativa com este RGM: será ignorada ao aprovar.
                      </span>
                    )}
                    {pendentes && i.contaExistente === "arquivada" && (
                      <span className="block mt-1 text-xs font-normal text-yellow-400">
                        Conta arquivada com este RGM: será reativada com a senha de antes.
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono">{i.rgm}</td>
                  <td className="px-4 py-3">
                    <span className="block">{i.telefone}</span>
                    {i.email && <span className="block text-xs text-gray-400 break-all">{i.email}</span>}
                  </td>
                  <td className="px-4 py-3">{[i.curso, i.periodo].filter(Boolean).join(" · ") || "-"}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    1ª {labelDiaSemana(i.diaPedido1)}
                    <span className="block">2ª {labelDiaSemana(i.diaPedido2)}</span>
                  </td>
                  <td className="px-4 py-3">
                    {i.interesseRobotica && i.horarioRoboticaPedido ? labelHorarioRobotica(i.horarioRoboticaPedido) : "Sem interesse"}
                  </td>
                  <td className="px-4 py-3">{formatarData(i.dtaCriacao)}</td>
                  <td className="px-4 py-3 text-right">
                    <button type="button" disabled={ocupado} onClick={() => pedirConfirmacao({ tipo: "excluir", inscricao: i })}
                      className="text-xs text-red-400 hover:text-red-300 disabled:opacity-50">
                      Excluir
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal
        aberto={confirmacao !== null}
        onFechar={fecharConfirmacao}
        titulo={
          confirmacao?.tipo === "aprovar" ? "Aprovar inscrições" : confirmacao?.tipo === "recusar" ? "Recusar inscrições" : "Excluir inscrição"
        }
      >
        <div className="flex flex-col gap-4 text-sm text-gray-300">
          {confirmacao?.tipo === "aprovar" && (
            <p>
              Aprovar {selecionadas.size} {selecionadas.size === 1 ? "inscrição" : "inscrições"}? Serão criadas as contas,
              com senha temporária, e os dias de aula serão distribuídos pelas vagas. As senhas aparecem uma única vez,
              na próxima janela.
            </p>
          )}
          {confirmacao?.tipo === "recusar" && (
            <p>Recusar {selecionadas.size} {selecionadas.size === 1 ? "inscrição" : "inscrições"}? Ninguém é avisado automaticamente.</p>
          )}
          {confirmacao?.tipo === "excluir" && (
            <p>Excluir a inscrição de {confirmacao.inscricao.nome}? Isso não pode ser desfeito.</p>
          )}
          <Banner texto={erroConfirmacao} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={fecharConfirmacao} disabled={ocupado} className={`${BOTAO} border border-gray-600 text-gray-300 hover:bg-white/10`}>
              Cancelar
            </button>
            <button type="button" onClick={confirmar} disabled={ocupado}
              className={confirmacao?.tipo === "aprovar" ? BOTAO_CIANO : BOTAO_PERIGO}>
              {ocupado ? "Aguarde…" : confirmacao?.tipo === "aprovar" ? "Aprovar" : confirmacao?.tipo === "recusar" ? "Recusar" : "Excluir"}
            </button>
          </div>
        </div>
      </Modal>

      <Modal aberto={resultado !== null} onFechar={tentarFecharResultado} fecharAoClicarFora={false} titulo="Resultado da aprovação">
        {resultado && (
          <div className="flex flex-col gap-4 text-sm text-gray-300">
            {tentouVoltar && (
              <p role="alert" className="border border-yellow-500 bg-yellow-500/10 text-yellow-300 rounded-md px-3 py-2">
                Para sair desta tela, feche esta janela. Baixe a lista de senhas antes.
              </p>
            )}
            <Banner texto={erroResultado} />
            <Banner texto={avisoResultado} tipo="sucesso" />

            {resultado.aprovadas.length === 0 ? (
              <p>Nenhuma inscrição foi aprovada.</p>
            ) : (
              <>
                {criadas.length > 0 && (
                  <p role="note" className="border border-yellow-500 bg-yellow-500/10 text-yellow-300 rounded-md px-3 py-2">
                    A senha aparece só agora. Envie as mensagens ou baixe a lista antes de fechar esta janela.
                  </p>
                )}
                <ul className="flex flex-col gap-3">
                  {resultado.aprovadas.map((p) => {
                    const mensagem = mensagemDeBoasVindas(p, window.location.origin);
                    const link = linkWhatsApp(p.telefone, mensagem);
                    return (
                      <li key={p.uuid} className="border border-cyan/20 rounded-md p-3 flex flex-col gap-2">
                        <div>
                          <p className="text-white font-bold">{p.nome}</p>
                          <p className="text-xs text-gray-400">
                            RGM {p.rgm} · {p.tipo === "criada" ? "conta criada" : "conta reativada"}
                            {p.diaAula ? ` · ${labelDiaSemana(p.diaAula)}` : ""}
                            {p.horarioRobotica ? ` · robótica ${labelHorarioRobotica(p.horarioRobotica)}` : ""}
                          </p>
                          {p.avisoRobotica && <p className="text-xs text-yellow-400">{p.avisoRobotica}</p>}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {link ? (
                            <a href={link} target="_blank" rel="noopener noreferrer" className={BOTAO_CIANO}>
                              Abrir WhatsApp
                            </a>
                          ) : (
                            <button type="button" disabled aria-describedby={`sem-zap-${p.uuid}`} className={BOTAO_CIANO}>
                              Abrir WhatsApp
                            </button>
                          )}
                          <button type="button" onClick={() => void copiar(p)} className={BOTAO_CIANO}>
                            <span aria-live="polite">{copia?.uuid !== p.uuid ? "Copiar mensagem" : copia.ok ? "Copiado" : "Não copiou"}</span>
                          </button>
                        </div>
                        {!link && (
                          <p id={`sem-zap-${p.uuid}`} className="text-xs text-yellow-400">
                            O telefone ({p.telefone}) tem menos de 10 dígitos, então não dá para abrir o WhatsApp. Use Copiar
                            mensagem ou entre em contato por outro meio.
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {criadas.length > 0 && (
                  <button type="button" onClick={() => baixarSenhas(criadas)} className={`${BOTAO_CIANO} self-start`}>
                    Baixar lista de senhas
                  </button>
                )}
              </>
            )}

            {resultado.ignoradas.length > 0 && (
              <div>
                <p className="font-semibold text-ice mb-1">Não aprovadas</p>
                <ul className="list-disc pl-5 text-gray-400">
                  {resultado.ignoradas.map((ig) => (
                    <li key={ig.uuid}>
                      {nomePorUuid(ig.uuid)?.nome ?? "Inscrição"}: {MOTIVO_IGNORADA[ig.motivo] ?? ig.motivo}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex justify-end">
              <button type="button" onClick={tentarFecharResultado} className={`${BOTAO} border border-gray-600 text-gray-300 hover:bg-white/10`}>
                Fechar
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal aberto={confirmandoFechar} onFechar={() => setConfirmandoFechar(false)} fecharAoClicarFora={false} titulo="Fechar sem baixar ou copiar as senhas?">
        <div className="flex flex-col gap-4 text-sm text-gray-300">
          <p>Fechar sem baixar ou copiar as senhas? Elas não poderão ser vistas de novo.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConfirmandoFechar(false)} className={`${BOTAO} border border-gray-600 text-gray-300 hover:bg-white/10`}>
              Voltar
            </button>
            <button type="button" onClick={fecharResultado} className={BOTAO_PERIGO}>
              Fechar mesmo assim
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
