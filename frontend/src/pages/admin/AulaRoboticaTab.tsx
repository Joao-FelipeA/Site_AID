import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Modal } from "../../components/Modal";
import { SelectHorarioRobotica } from "../../components/SelectHorarioRobotica";
import { abrirChamada, api, ApiError, fecharChamada } from "../../lib/api";
import { formatarData } from "../../lib/diasSemana";
import { HORARIO_ROBOTICA, ORDEM_HORARIOS_ROBOTICA, labelHorarioRobotica, proximaSextaISO } from "../../lib/horarioRobotica";
import type { AulaRobotica, AulaRoboticaComPresencas, HorarioRobotica, Usuario } from "../../lib/types";
import type { MostrarMensagem } from "./AdminDashboard";

interface Props {
  usuarios: Usuario[];
  mostrarMensagem: MostrarMensagem;
}

interface ResultadoFinalizacao {
  aula: AulaRobotica;
  presentes: Usuario[];
  ausentes: Usuario[];
}

type EstadoModal =
  | { tipo: "fechado" }
  | { tipo: "nova" }
  | { tipo: "finalizada"; resultado: ResultadoFinalizacao }
  | { tipo: "presencas"; aula: AulaRobotica };

export function AulaRoboticaTab({ usuarios, mostrarMensagem }: Props) {
  const [aulas, setAulas] = useState<AulaRobotica[]>([]);
  const [modal, setModal] = useState<EstadoModal>({ tipo: "fechado" });

  async function recarregar() {
    const dados = await api.get<AulaRobotica[]>("/aulas-robotica");
    setAulas(dados);
  }

  useEffect(() => {
    recarregar().catch((e) => mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao carregar aulas de robótica."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function abrirChamadaDe(aula: AulaRobotica) {
    // A janela abre agora, ainda dentro do clique; o endereco entra depois que a chamada abrir.
    const janela = window.open("about:blank", "_blank");
    if (janela) janela.opener = null;
    try {
      await abrirChamada("robotica", aula.uuid);
    } catch (e) {
      janela?.close();
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao abrir a chamada.");
      return;
    }
    if (janela) janela.location.href = `/chamada/robotica/${aula.uuid}`;
    else mostrarMensagem("O navegador bloqueou a janela. Use o botão Abrir telão.");
    try {
      await recarregar();
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao atualizar a lista.");
    }
  }

  async function encerrarChamadaDe(aula: AulaRobotica) {
    try {
      await fecharChamada("robotica", aula.uuid);
      await recarregar();
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao encerrar a chamada.");
    }
  }

  async function finalizarAula(aula: AulaRobotica) {
    if (!confirm("Finalizar esta aula? Alunos que não marcaram presença serão registrados como falta.")) return;
    try {
      const resultado = await api.post<ResultadoFinalizacao>(`/aulas-robotica/${aula.uuid}/finalizar`);
      await recarregar();
      setModal({ tipo: "finalizada", resultado });
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao finalizar aula.");
    }
  }

  async function removerAula(aula: AulaRobotica) {
    if (!confirm("Remover esta aula e todas as presenças registradas nela?")) return;
    try {
      await api.delete(`/aulas-robotica/${aula.uuid}`);
      await recarregar();
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao remover aula.");
    }
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h3 className="font-sub text-lg text-ice">Gerenciar Robótica</h3>
        <button
          onClick={() => setModal({ tipo: "nova" })}
          className="bg-cyan/10 border border-cyan/40 text-ice hover:bg-cyan hover:text-black px-4 py-2 text-xs transition-colors rounded-[9px]"
        >
          Nova Aula de Robótica
        </button>
      </div>

      <p className="text-xs text-gray-400 mb-4">
        Robótica acontece às sextas-feiras, às 15h, com chamada por QR que muda sozinho. Um horário antigo só
        aparece em "Nova Aula" enquanto ainda houver aluno ativo nele.
      </p>

      <div className="overflow-x-auto border border-purple-400/20 rounded-md bg-panel/50">
        <table className="w-full text-left text-sm text-gray-300">
          <thead className="bg-black/25 text-purple-300 text-xs ">
            <tr>
              <th className="px-4 py-3">Data</th>
              <th className="px-4 py-3">Horário</th>
              <th className="px-4 py-3">Matriculados</th>
              <th className="px-4 py-3">Presenças</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-purple-400/10">
            {aulas.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-gray-500">
                  Nenhuma aula de robótica cadastrada.
                </td>
              </tr>
            ) : (
              aulas.map((aula) => (
                <tr key={aula.uuid} className="hover:bg-cyan/25 transition-colors">
                  <td className="px-4 py-3 font-mono font-bold">{formatarData(aula.dataAula)}</td>
                  <td className="px-4 py-2">{labelHorarioRobotica(aula.horario)}</td>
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
                          href={`/chamada/robotica/${aula.uuid}`}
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

      <NovaAulaRoboticaModal
        usuarios={usuarios}
        aberto={modal.tipo === "nova"}
        onFechar={() => setModal({ tipo: "fechado" })}
        onCriada={async () => {
          setModal({ tipo: "fechado" });
          await recarregar();
        }}
      />

      {modal.tipo === "presencas" && (
        <PresencasRoboticaModal
          aula={modal.aula}
          usuarios={usuarios}
          mostrarMensagem={mostrarMensagem}
          onFechar={() => setModal({ tipo: "fechado" })}
          onAtualizado={recarregar}
        />
      )}

      {modal.tipo === "finalizada" && (
        <Modal aberto onFechar={() => setModal({ tipo: "fechado" })} titulo="Aula Finalizada" corTitulo="text-neon">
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

function PresencasRoboticaModal({
  aula,
  usuarios,
  mostrarMensagem,
  onFechar,
  onAtualizado,
}: {
  aula: AulaRobotica;
  usuarios: Usuario[];
  mostrarMensagem: MostrarMensagem;
  onFechar: () => void;
  onAtualizado: () => Promise<void>;
}) {
  const [detalhe, setDetalhe] = useState<AulaRoboticaComPresencas | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [alterando, setAlterando] = useState<string | null>(null);

  const roster = useMemo(
    () =>
      usuarios
        .filter((u) => u.interesseRobotica && u.horarioRobotica === aula.horario)
        .sort((a, b) => a.nome.localeCompare(b.nome)),
    [usuarios, aula.horario],
  );

  async function carregarDetalhe() {
    setCarregando(true);
    try {
      const dados = await api.get<AulaRoboticaComPresencas>(`/aulas-robotica/${aula.uuid}`);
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
      await api.put(`/aulas-robotica/${aula.uuid}/presenca-admin`, { usuarioUuid: usuario.uuid, presente });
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
        <p className="text-gray-500 text-sm">Nenhum aluno matriculado nesse horário.</p>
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

function NovaAulaRoboticaModal({
  usuarios,
  aberto,
  onFechar,
  onCriada,
}: {
  usuarios: Usuario[];
  aberto: boolean;
  onFechar: () => void;
  onCriada: () => void;
}) {
  const [data, setData] = useState(proximaSextaISO());
  const [horario, setHorario] = useState<HorarioRobotica | "">(HORARIO_ROBOTICA);
  const opcoes = ORDEM_HORARIOS_ROBOTICA.filter(
    (h) => h === HORARIO_ROBOTICA || usuarios.some((u) => u.horarioRobotica === h),
  );
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (aberto) {
      setData(proximaSextaISO());
      setHorario(HORARIO_ROBOTICA);
    }
  }, [aberto]);

  async function criar(evento: FormEvent) {
    evento.preventDefault();
    setErro(null);

    if (!horario) {
      setErro("Selecione o horário.");
      return;
    }

    const dataIso = new Date(`${data}T12:00:00`).toISOString();
    try {
      await api.post("/aulas-robotica", { dataAula: dataIso, horario });
      onCriada();
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : "Falha ao criar aula.");
    }
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Nova Aula de Robótica" corTitulo="text-purple-300">
      {erro && <div className="text-red-400 text-xs mb-2">{erro}</div>}
      <form onSubmit={criar} className="flex flex-col gap-3">
        <div>
          <label className="block text-xs text-gray-400 mb-1">
            Data da aula (deve ser uma sexta-feira) *
          </label>
          <input
            type="date"
            required
            value={data}
            onChange={(e) => setData(e.target.value)}
            className="bg-sunken border border-purple-400/40 text-purple-300 text-sm rounded block w-full p-2"
          />
        </div>
        <div>
          <label className="block text-xs text-gray-400 mb-1">Horário *</label>
          <SelectHorarioRobotica
            opcoes={opcoes}
            value={horario}
            onChange={setHorario}
            placeholder="-- selecione --"
            className="bg-sunken border border-purple-400/40 text-purple-300 text-sm rounded block w-full p-2"
          />
        </div>
        <div className="flex gap-2 mt-2">
          <button
            type="submit"
            className="flex-1 bg-cyan/10 text-ice border border-cyan/40 hover:bg-cyan hover:text-black text-xs py-2 transition-colors rounded"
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
