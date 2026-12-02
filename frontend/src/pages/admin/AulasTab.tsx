import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Modal } from "../../components/Modal";
import { abrirChamada, api, ApiError, fecharChamada } from "../../lib/api";
import { formatarData, hojeISO, labelDiaSemana } from "../../lib/diasSemana";
import type { Aula, AulaComPresencas, Usuario } from "../../lib/types";
import type { MostrarMensagem } from "./AdminDashboard";

interface Props {
  usuarios: Usuario[];
  mostrarMensagem: MostrarMensagem;
}

interface ResultadoFinalizacao {
  aula: Aula;
  presentes: Usuario[];
  ausentes: Usuario[];
  avisoPlanilha?: string;
}

type EstadoModal =
  | { tipo: "fechado" }
  | { tipo: "nova" }
  | { tipo: "finalizada"; resultado: ResultadoFinalizacao }
  | { tipo: "presencas"; aula: Aula };

export function AulasTab({ usuarios, mostrarMensagem }: Props) {
  const [aulas, setAulas] = useState<Aula[]>([]);
  const [modal, setModal] = useState<EstadoModal>({ tipo: "fechado" });

  async function recarregar() {
    const dados = await api.get<Aula[]>("/aulas");
    setAulas(dados);
  }

  useEffect(() => {
    recarregar().catch((e) => mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao carregar aulas."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function abrirChamadaDe(aula: Aula) {
    // A janela abre agora, ainda dentro do clique; o endereco entra depois que a chamada abrir.
    const janela = window.open("about:blank", "_blank");
    if (janela) janela.opener = null;
    try {
      await abrirChamada("aula", aula.uuid);
    } catch (e) {
      janela?.close();
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao abrir a chamada.");
      return;
    }
    if (janela) janela.location.href = `/chamada/aula/${aula.uuid}`;
    else mostrarMensagem("O navegador bloqueou a janela. Use o botão Abrir telão.");
    try {
      await recarregar();
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao atualizar a lista.");
    }
  }

  async function encerrarChamadaDe(aula: Aula) {
    try {
      await fecharChamada("aula", aula.uuid);
      await recarregar();
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao encerrar a chamada.");
    }
  }

  async function finalizarAula(aula: Aula) {
    if (!confirm("Finalizar esta aula? Alunos que não marcaram presença serão registrados como falta.")) return;
    try {
      const resultado = await api.post<ResultadoFinalizacao>(`/aulas/${aula.uuid}/finalizar`);
      await recarregar();
      setModal({ tipo: "finalizada", resultado });
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao finalizar aula.");
    }
  }

  async function removerAula(aula: Aula) {
    if (!confirm("Remover esta aula e todas as presenças registradas nela?")) return;
    try {
      await api.delete(`/aulas/${aula.uuid}`);
      await recarregar();
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao remover aula.");
    }
  }

  async function sincronizarFrequencia() {
    try {
      await api.post("/aulas/sincronizar-frequencia");
      mostrarMensagem("Planilha de frequência sincronizada.", "sucesso");
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao sincronizar planilha.");
    }
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h3 className="font-sub text-lg text-ice">Gerenciar Aulas</h3>
        <div className="flex gap-2">
          <button
            onClick={sincronizarFrequencia}
            className="bg-cyan/10 border border-cyan text-cyan hover:bg-cyan hover:text-black px-4 py-2 text-xs transition-colors rounded-[9px]"
          >
            Sincronizar Planilha
          </button>
          <button
            onClick={() => setModal({ tipo: "nova" })}
            className="bg-neon/10 border border-neon text-neon hover:bg-neon hover:text-black px-4 py-2 text-xs transition-colors rounded-[9px]"
          >
            Nova Aula
          </button>
        </div>
      </div>

      <div className="overflow-x-auto cartao">
        <table className="w-full text-left text-sm text-gray-300">
          <thead className="bg-black/25 text-cyan text-xs ">
            <tr>
              <th className="px-4 py-3">Data</th>
              <th className="px-4 py-3">Dia</th>
              <th className="px-4 py-3">Matriculados</th>
              <th className="px-4 py-3">Presenças</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cyan/10">
            {aulas.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-gray-500">
                  Nenhuma aula cadastrada.
                </td>
              </tr>
            ) : (
              aulas.map((aula) => (
                <tr key={aula.uuid} className="hover:bg-cyan/5 transition-colors">
                  <td className="px-4 py-3 font-mono font-bold">{formatarData(aula.dataAula)}</td>
                  <td className="px-4 py-2">{labelDiaSemana(aula.diaAula)}</td>
                  <td className="px-4 py-2">{aula.qtdAluno}</td>
                  <td className="px-4 py-2">{aula.qtdPresenca}</td>
                  <td className="px-4 py-2">
                    {aula.finalizada ? (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-gray-500/20 text-gray-400 border border-gray-500/50">
                        Finalizada
                      </span>
                    ) : aula.chamadaAberta ? (
                      <span className="whitespace-nowrap text-xs px-2 py-0.5 rounded-full bg-cyan/20 text-cyan border border-cyan/60">
                        Chamada aberta
                      </span>
                    ) : (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-green-500/20 text-green-400 border border-green-500/50">
                        Aberta
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right whitespace-nowrap">
                    {!aula.finalizada && !aula.chamadaAberta && (
                      <button
                        onClick={() => abrirChamadaDe(aula)}
                        className="bg-cyan/20 text-cyan text-xs px-2 py-1.5 border border-cyan hover:bg-cyan hover:text-black transition-colors rounded"
                      >
                        Abrir chamada
                      </button>
                    )}
                    {!aula.finalizada && aula.chamadaAberta && (
                      <>
                        <a
                          href={`/chamada/aula/${aula.uuid}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block bg-cyan/20 text-cyan text-xs px-2 py-1.5 border border-cyan hover:bg-cyan hover:text-black transition-colors rounded"
                        >
                          Abrir telão
                        </a>{" "}
                        <button
                          onClick={() => encerrarChamadaDe(aula)}
                          className="bg-yellow-500/10 text-yellow-300 text-xs px-2 py-1.5 border border-yellow-500/60 hover:bg-yellow-400 hover:text-black transition-colors rounded"
                        >
                          Encerrar chamada
                        </button>
                      </>
                    )}{" "}
                    <button
                      onClick={() => setModal({ tipo: "presencas", aula })}
                      className="bg-cyan/10 text-ice text-xs px-2 py-1.5 border border-cyan/40 hover:bg-cyan hover:text-black transition-colors rounded"
                    >
                      Presenças
                    </button>{" "}
                    {!aula.finalizada && (
                      <button
                        onClick={() => finalizarAula(aula)}
                        className="bg-neon/10 text-neon text-xs px-2 py-1.5 border border-neon/60 hover:bg-neon hover:text-black transition-colors rounded"
                      >
                        Finalizar
                      </button>
                    )}{" "}
                    <button
                      onClick={() => removerAula(aula)}
                      className="bg-red-900/30 text-red-400 text-xs px-2 py-1.5 border border-red-700 hover:bg-red-700 hover:text-white transition-colors rounded"
                    >
                      Remover
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <NovaAulaModal
        aberto={modal.tipo === "nova"}
        onFechar={() => setModal({ tipo: "fechado" })}
        onCriada={async () => {
          setModal({ tipo: "fechado" });
          await recarregar();
        }}
      />

      {modal.tipo === "presencas" && (
        <PresencasModal
          aula={modal.aula}
          usuarios={usuarios}
          mostrarMensagem={mostrarMensagem}
          onFechar={() => setModal({ tipo: "fechado" })}
          onAtualizado={recarregar}
        />
      )}

      {modal.tipo === "finalizada" && (
        <Modal aberto onFechar={() => setModal({ tipo: "fechado" })} titulo="Aula Finalizada" corTitulo="text-neon">
          {modal.resultado.avisoPlanilha && (
            <p className="text-yellow-400 text-xs mb-3">{modal.resultado.avisoPlanilha}</p>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-green-400 text-xs mb-2">
                Presentes ({modal.resultado.presentes.length})
              </p>
              <ul className="text-sm text-gray-300 list-disc list-inside space-y-0.5">
                {modal.resultado.presentes.length === 0 ? (
                  <li className="text-gray-500">Nenhum</li>
                ) : (
                  modal.resultado.presentes.map((u) => <li key={u.uuid}>{u.nome}</li>)
                )}
              </ul>
            </div>
            <div>
              <p className="text-red-400 text-xs mb-2">
                🚫 Ausentes ({modal.resultado.ausentes.length})
              </p>
              <ul className="text-sm text-gray-300 list-disc list-inside space-y-0.5">
                {modal.resultado.ausentes.length === 0 ? (
                  <li className="text-gray-500">Nenhum</li>
                ) : (
                  modal.resultado.ausentes.map((u) => <li key={u.uuid}>{u.nome}</li>)
                )}
              </ul>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setModal({ tipo: "fechado" })}
            className="w-full mt-4 bg-gray-800 text-gray-300 border border-gray-600 hover:bg-gray-700 text-xs py-2 transition-colors rounded"
          >
            Fechar
          </button>
        </Modal>
      )}
    </div>
  );
}

// ---------- Presenças (admin) ----------

function PresencasModal({
  aula,
  usuarios,
  mostrarMensagem,
  onFechar,
  onAtualizado,
}: {
  aula: Aula;
  usuarios: Usuario[];
  mostrarMensagem: MostrarMensagem;
  onFechar: () => void;
  onAtualizado: () => Promise<void>;
}) {
  const [detalhe, setDetalhe] = useState<AulaComPresencas | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [alterando, setAlterando] = useState<string | null>(null);

  const roster = useMemo(
    () =>
      usuarios
        .filter((u) => !u.eAdmin && u.diaAula === aula.diaAula)
        .sort((a, b) => a.nome.localeCompare(b.nome)),
    [usuarios, aula.diaAula],
  );

  async function carregarDetalhe() {
    setCarregando(true);
    try {
      const dados = await api.get<AulaComPresencas>(`/aulas/${aula.uuid}`);
      setDetalhe(dados);
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao carregar presenças.");
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregarDetalhe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aula.uuid]);

  const presentesUuids = new Set((detalhe?.presencas ?? []).map((p) => p.usuarioUuid));

  async function alternar(usuario: Usuario, presente: boolean) {
    setAlterando(usuario.uuid);
    try {
      const resultado = await api.put<{ avisoPlanilha?: string }>(`/aulas/${aula.uuid}/presenca-admin`, {
        usuarioUuid: usuario.uuid,
        presente,
      });
      if (resultado.avisoPlanilha) mostrarMensagem(resultado.avisoPlanilha);
      await carregarDetalhe();
      await onAtualizado();
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao atualizar presença.");
    } finally {
      setAlterando(null);
    }
  }

  async function marcarTodos(presente: boolean) {
    for (const usuario of roster) {
      if (presentesUuids.has(usuario.uuid) === presente) continue;
      await alternar(usuario, presente);
    }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo={`Presenças — ${formatarData(aula.dataAula)}`} corTitulo="text-cyan">
      {carregando ? (
        <p className="text-gray-400 text-sm">Carregando...</p>
      ) : roster.length === 0 ? (
        <p className="text-gray-500 text-sm">Nenhum aluno matriculado nesse dia.</p>
      ) : (
        <>
          <div className="flex gap-2 mb-3">
            <button
              onClick={() => marcarTodos(true)}
              className="flex-1 bg-green-500/10 text-green-400 text-xs px-2 py-1.5 border border-green-500/50 hover:bg-green-500 hover:text-black transition-colors rounded"
            >
              Marcar todos presentes
            </button>
            <button
              onClick={() => marcarTodos(false)}
              className="flex-1 bg-red-900/30 text-red-400 text-xs px-2 py-1.5 border border-red-700 hover:bg-red-700 hover:text-white transition-colors rounded"
            >
              Marcar todos ausentes
            </button>
          </div>
          <div className="max-h-96 overflow-y-auto border border-yellow-500/20 rounded divide-y divide-yellow-500/10">
            {roster.map((usuario) => {
              const presente = presentesUuids.has(usuario.uuid);
              return (
                <label
                  key={usuario.uuid}
                  className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-cyan/25 cursor-pointer"
                >
                  <span className="text-sm text-gray-200">
                    {usuario.nome} <span className="text-gray-500 text-xs">({usuario.rgm})</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={presente}
                    disabled={alterando === usuario.uuid}
                    onChange={(e) => alternar(usuario, e.target.checked)}
                    className="rounded border-yellow-500/40 bg-sunken w-4 h-4 accent-green-500"
                  />
                </label>
              );
            })}
          </div>
        </>
      )}
      <button
        type="button"
        onClick={onFechar}
        className="w-full mt-4 bg-gray-800 text-gray-300 border border-gray-600 hover:bg-gray-700 text-xs py-2 transition-colors rounded"
      >
        Fechar
      </button>
    </Modal>
  );
}

function NovaAulaModal({
  aberto,
  onFechar,
  onCriada,
}: {
  aberto: boolean;
  onFechar: () => void;
  onCriada: () => void;
}) {
  const [data, setData] = useState(hojeISO());
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (aberto) setData(hojeISO());
  }, [aberto]);

  async function criar(evento: FormEvent) {
    evento.preventDefault();
    setErro(null);

    const dataIso = new Date(`${data}T12:00:00`).toISOString();
    try {
      await api.post("/aulas", { dataAula: dataIso });
      onCriada();
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : "Falha ao criar aula.");
    }
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Nova Aula" corTitulo="text-neon">
      {erro && <div className="text-red-400 text-xs mb-2">{erro}</div>}
      <form onSubmit={criar} className="flex flex-col gap-3">
        <div>
          <label className="block text-xs text-gray-400 mb-1">
            Data da aula (dia útil, Seg–Sex) *
          </label>
          <input
            type="date"
            required
            value={data}
            onChange={(e) => setData(e.target.value)}
            className="bg-sunken border border-neon/40 text-neon text-sm rounded block w-full p-2"
          />
        </div>
        <div className="flex gap-2 mt-2">
          <button
            type="submit"
            className="flex-1 bg-neon/20 text-neon border border-neon hover:bg-neon hover:text-black text-xs py-2 transition-colors rounded"
          >
            Criar
          </button>
          <button
            type="button"
            onClick={onFechar}
            className="flex-1 bg-gray-800 text-gray-400 border border-gray-600 hover:bg-gray-700 text-xs py-2 transition-colors rounded"
          >
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  );
}
