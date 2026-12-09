import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "../../lib/auth";
import { esquecerFotoDoAutor, fotoDeUsuarioEmCache } from "../../lib/fotos";
import { SeloFaltas, ordem } from "../../components/AvisoFaltas";
import type { NivelFaltas } from "../../lib/types";
import { Modal } from "../../components/Modal";
import { SelectDiaSemana } from "../../components/SelectDiaSemana";
import { SelectHorarioRobotica } from "../../components/SelectHorarioRobotica";
import { api, ApiError } from "../../lib/api";
import { baixarCredenciais } from "../../lib/credenciais";
import { acentuar } from "../../lib/erros";
import { ORDEM_DIAS_SEMANA, formatarData, labelDiaSemana, labelOrigemDiaAula } from "../../lib/diasSemana";
import { HORARIO_ROBOTICA, ORDEM_HORARIOS_ROBOTICA, labelHorarioRobotica, labelOrigemRobotica } from "../../lib/horarioRobotica";
import type {
  DiaSemana,
  HorarioRobotica,
  PreviaImportacao,
  ResultadoAlocacaoAluno,
  ResultadoAlocacaoRobotica,
  ResultadoImportacao,
  Usuario,
} from "../../lib/types";
import type { MostrarMensagem } from "./AdminDashboard";
import { soNumeros } from "../../lib/rgm";

interface Props {
  usuarios: Usuario[];
  recarregar: () => Promise<void>;
  mostrarMensagem: MostrarMensagem;
}

type EstadoModal =
  | { tipo: "fechado" }
  | { tipo: "novo" }
  | { tipo: "editar"; usuario: Usuario }
  | { tipo: "trocar-dias"; usuario: Usuario }
  | { tipo: "robotica"; usuario: Usuario }
  | { tipo: "remover-foto"; usuario: Usuario }
  | { tipo: "importar" }
  | { tipo: "encerrar-turma" }
  | { tipo: "relatorio-importacao"; resultado: ResultadoImportacao };

type FiltroSituacao = "ativos" | "arquivados" | "todos";

type ColunaOrdenacao = "dia" | "robotica";

function indiceOrdenacao(usuario: Usuario, coluna: ColunaOrdenacao): number {
  if (coluna === "dia") {
    const indice = usuario.diaAula ? ORDEM_DIAS_SEMANA.indexOf(usuario.diaAula) : -1;
    return indice === -1 ? Number.POSITIVE_INFINITY : indice;
  }
  const indice =
    usuario.interesseRobotica && usuario.horarioRobotica
      ? ORDEM_HORARIOS_ROBOTICA.indexOf(usuario.horarioRobotica)
      : -1;
  return indice === -1 ? Number.POSITIVE_INFINITY : indice;
}

const ordemFaltas = ordem;

/** Miniatura de quem tem foto (rota so de admin); a URL temporaria e revogada ao sair da tela. */
function FotoUsuario({ usuario }: { usuario: Usuario }) {
  const [url, setUrl] = useState<string | null>(null);
  const { uuid, temFoto, dtaAtualizacao } = usuario;

  useEffect(() => {
    if (!temFoto) return;
    let ativo = true;
    let criada: string | null = null;
    fotoDeUsuarioEmCache(uuid, dtaAtualizacao)
      .then((blob) => {
        if (!ativo || !blob) return;
        criada = URL.createObjectURL(blob);
        setUrl(criada);
      })
      .catch(() => {});
    return () => {
      ativo = false;
      if (criada) URL.revokeObjectURL(criada);
      setUrl(null);
    };
  }, [uuid, temFoto, dtaAtualizacao]);

  if (!url) return null;
  return <img src={url} alt={`Foto de ${usuario.nome}`} className="size-9 shrink-0 rounded-full object-cover border border-cyan/40" />;
}

function RemoverFotoModal({ usuario, onFechar, onRemovida }: { usuario: Usuario; onFechar: () => void; onRemovida: () => void }) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function remover() {
    setOcupado(true);
    setErro(null);
    try {
      await api.delete(`/usuarios/${encodeURIComponent(usuario.uuid)}/foto`);
      onRemovida();
    } catch (e) {
      setErro(e instanceof ApiError ? acentuar(e.message) : "Falha ao remover a foto.");
      setOcupado(false);
    }
  }

  return (
    <Modal aberto onFechar={() => !ocupado && onFechar()} titulo="Remover foto">
      <p className="text-gray-300 text-sm mb-3 break-words">
        Remover a foto de {usuario.nome}? Ela é apagada e deixa de aparecer (cópias em cache podem durar até 5 minutos). A pessoa pode
        enviar outra.
      </p>
      {erro && <div role="alert" className="text-red-400 text-xs mb-2">{erro}</div>}
      <div className="flex justify-end gap-2">
        <button type="button" disabled={ocupado} onClick={onFechar} className="border border-gray-600 text-gray-300 text-xs px-4 py-2 rounded disabled:opacity-50">
          Cancelar
        </button>
        <button type="button" disabled={ocupado} onClick={remover} className="bg-red-900/30 border border-red-700 text-red-400 text-xs px-4 py-2 rounded hover:bg-red-700 hover:text-white disabled:opacity-50">
          {ocupado ? "Aguarde..." : "Remover"}
        </button>
      </div>
    </Modal>
  );
}

interface ItemMenu {
  rotulo: string;
  ao: () => void;
  perigo?: boolean;
  aviso?: boolean;
}

/** Botão "Ações" com o menu das ações menos frequentes. Posição fixa para não ser cortado pela rolagem da tabela. */
function MenuAcoes({ nome, itens }: { nome: string; itens: ItemMenu[] }) {
  const [posicao, setPosicao] = useState<{ top: number; direita: number } | null>(null);
  const botao = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!posicao) return;
    const fechar = () => setPosicao(null);
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPosicao(null);
        botao.current?.focus();
      }
    };
    window.addEventListener("scroll", fechar, true);
    window.addEventListener("resize", fechar);
    window.addEventListener("keydown", tecla);
    return () => {
      window.removeEventListener("scroll", fechar, true);
      window.removeEventListener("resize", fechar);
      window.removeEventListener("keydown", tecla);
    };
  }, [posicao]);

  function alternar() {
    if (posicao) return setPosicao(null);
    const r = botao.current?.getBoundingClientRect();
    if (!r) return;
    const altura = itens.length * 36 + 8;
    const top = r.bottom + altura > window.innerHeight ? Math.max(8, r.top - altura) : r.bottom + 4;
    setPosicao({ top, direita: window.innerWidth - r.right });
  }

  return (
    <>
      <button
        ref={botao}
        type="button"
        aria-haspopup="menu"
        aria-expanded={posicao !== null}
        aria-label={`Mais ações para ${nome}`}
        onClick={alternar}
        className="bg-cyan/10 text-ice text-xs px-3 py-1.5 border border-cyan/40 hover:bg-cyan hover:text-black transition-colors rounded"
      >
        Ações ▾
      </button>
      {posicao &&
        createPortal(
        <>
          <div className="fixed inset-0 z-40" onClick={() => setPosicao(null)} aria-hidden="true" />
          <ul
            role="menu"
            style={{ top: posicao.top, right: posicao.direita }}
            className="fixed z-50 min-w-44 rounded-lg border border-cyan/30 bg-panel py-1 text-left shadow-xl"
          >
            {itens.map((item) => (
              <li key={item.rotulo} role="none">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setPosicao(null);
                    item.ao();
                  }}
                  className={`block w-full px-4 py-2 text-left text-sm hover:bg-cyan/10 ${
                    item.perigo ? "text-red-300" : item.aviso ? "text-yellow-300" : "text-ice"
                  }`}
                >
                  {item.rotulo}
                </button>
              </li>
            ))}
          </ul>
        </>,
        document.body,
      )}
    </>
  );
}

export function UsuariosTab({ usuarios, recarregar, mostrarMensagem }: Props) {
  const { usuario: eu, atualizarUsuario } = useAuth();
  const [modal, setModal] = useState<EstadoModal>({ tipo: "fechado" });
  const [ordenarPor, setOrdenarPor] = useState<ColunaOrdenacao | null>(null);
  const [ordemAscendente, setOrdemAscendente] = useState(true);
  const [filtroFaltas, setFiltroFaltas] = useState<NivelFaltas>("ok");
  const [filtroSituacao, setFiltroSituacao] = useState<FiltroSituacao>("ativos");

  function alternarOrdenacao(coluna: ColunaOrdenacao) {
    if (ordenarPor === coluna) {
      setOrdemAscendente((atual) => !atual);
    } else {
      setOrdenarPor(coluna);
      setOrdemAscendente(true);
    }
  }

  const usuariosOrdenados = useMemo(() => {
    // "ok" = sem filtro; os outros mostram quem esta naquela situacao ou pior.
    const copia = usuarios.filter((u) => {
      if (filtroSituacao === "ativos" && u.arquivado) return false;
      if (filtroSituacao === "arquivados" && !u.arquivado) return false;
      if (filtroFaltas === "ok") return true;
      const f = u.faltas;
      return !!f && Math.max(ordemFaltas(f.nivel), ordemFaltas(f.nivelRobotica)) >= ordemFaltas(filtroFaltas);
    });
    copia.sort((a, b) => {
      // Admins sempre no topo, independente da ordenacao de coluna escolhida.
      const diferencaAdmin = Number(b.eAdmin) - Number(a.eAdmin);
      if (diferencaAdmin !== 0) return diferencaAdmin;
      if (!ordenarPor) return 0;
      const diferenca = indiceOrdenacao(a, ordenarPor) - indiceOrdenacao(b, ordenarPor);
      return ordemAscendente ? diferenca : -diferenca;
    });
    return copia;
  }, [usuarios, ordenarPor, ordemAscendente, filtroFaltas, filtroSituacao]);

  async function resetarSenha(usuario: Usuario) {
    if (!confirm(`Redefinir a senha de ${usuario.nome} para uma senha temporária aleatória?`)) return;
    try {
      const resultado = await api.post<{ usuario: Usuario; senhaTemporaria: string }>(
        `/usuarios/${usuario.uuid}/resetar-senha`,
      );
      await recarregar();
      mostrarMensagem(
        `Senha de ${usuario.nome} redefinida para "${resultado.senhaTemporaria}". Mostrada só agora; entregue à pessoa.`,
        "sucesso",
      );
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao redefinir senha.");
    }
  }

  async function arquivarUsuario(usuario: Usuario) {
    if (!confirm(`Arquivar ${usuario.nome}? A pessoa perde o acesso e a vaga; o histórico fica guardado e dá para reativar.`)) return;
    try {
      await api.post(`/usuarios/${usuario.uuid}/arquivar`);
      await recarregar();
      mostrarMensagem(`${usuario.nome} foi arquivado.`, "sucesso");
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao arquivar usuário.");
    }
  }

  async function reativarUsuario(usuario: Usuario) {
    try {
      await api.post(`/usuarios/${usuario.uuid}/reativar`);
      await recarregar();
      mostrarMensagem(`${usuario.nome} foi reativado. Defina o dia de aula em "Dias", se precisar.`, "sucesso");
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao reativar usuário.");
    }
  }

  async function removerUsuario(usuario: Usuario) {
    if (!confirm(`Remover o usuário ${usuario.nome}? Essa ação não pode ser desfeita.`)) return;
    try {
      await api.delete(`/usuarios/${usuario.uuid}`);
      await recarregar();
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao remover usuário.");
    }
  }

  async function fotoRemovida(usuario: Usuario) {
    setModal({ tipo: "fechado" });
    esquecerFotoDoAutor(usuario.uuid);
    try {
      // A propria foto tambem aparece no menu: atualiza a sessao.
      if (usuario.uuid === eu?.uuid) atualizarUsuario(await api.get<Usuario>("/usuarios/me"));
      await recarregar();
      mostrarMensagem(`Foto de ${usuario.nome} removida.`, "sucesso");
    } catch {
      mostrarMensagem("Foto removida, mas não deu para atualizar a tela. Recarregue a página.");
    }
  }

  return (
    <div>
      <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
        <h3 className="font-sub text-lg text-ice">Gerenciar Usuários</h3>
        <div className="flex flex-wrap gap-2">
          <label className="flex items-center gap-2 text-sm text-gray-400">
            Faltas
            <select
              value={filtroFaltas}
              onChange={(e) => setFiltroFaltas(e.target.value as NivelFaltas)}
              className="rounded-[9px] border border-cyan/30 bg-black/35 px-2 py-1.5 text-sm text-ice"
            >
              <option value="ok">Todos</option>
              <option value="atencao">Em atenção ou pior</option>
              <option value="limite">No limite ou acima</option>
              <option value="excedido">Acima do limite</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm text-gray-400">
            Situação
            <select
              value={filtroSituacao}
              onChange={(e) => setFiltroSituacao(e.target.value as FiltroSituacao)}
              className="rounded-[9px] border border-cyan/30 bg-black/35 px-2 py-1.5 text-sm text-ice"
            >
              <option value="ativos">Ativos</option>
              <option value="arquivados">Arquivados</option>
              <option value="todos">Todos</option>
            </select>
          </label>
          <button
            onClick={() => setModal({ tipo: "encerrar-turma" })}
            className="bg-yellow-500/10 border border-yellow-500 text-yellow-400 hover:bg-yellow-500 hover:text-black px-4 py-2 text-xs transition-colors rounded-[9px]"
          >
            Encerrar turma
          </button>
          <button
            onClick={() => setModal({ tipo: "importar" })}
            className="bg-cyan/10 border border-cyan text-cyan hover:bg-cyan hover:text-black px-4 py-2 text-xs transition-colors rounded-[9px]"
          >
            Importar Planilha
          </button>
          <button
            onClick={() => setModal({ tipo: "novo" })}
            className="bg-neon/10 border border-neon text-neon hover:bg-neon hover:text-black px-4 py-2 text-xs transition-colors rounded-[9px]"
          >
            Novo Usuário
          </button>
        </div>
      </div>

      <div className="overflow-x-auto cartao">
        <table className="w-full text-left text-sm text-gray-300">
          <thead className="bg-black/25 text-cyan text-xs ">
            <tr>
              <th className="px-4 py-3">Nome</th>
              <th className="px-4 py-3 hidden xl:table-cell">RGM</th>
              <th
                className="px-4 py-3 cursor-pointer select-none hover:text-white transition-colors hidden xl:table-cell"
                onClick={() => alternarOrdenacao("dia")}
                title="Ordenar por dia da semana"
              >
                Dia{ordenarPor === "dia" ? (ordemAscendente ? " ▲" : " ▼") : ""}
              </th>
              <th
                className="px-4 py-3 cursor-pointer select-none hover:text-white transition-colors hidden xl:table-cell"
                onClick={() => alternarOrdenacao("robotica")}
                title="Ordenar por horário de robótica"
              >
                Robótica{ordenarPor === "robotica" ? (ordemAscendente ? " ▲" : " ▼") : ""}
              </th>
              <th className="px-4 py-3 hidden xl:table-cell">Freq.</th>
              <th className="px-4 py-3 hidden xl:table-cell">Faltas</th>
              <th className="px-4 py-3 hidden xl:table-cell">Perfil</th>
              <th className="px-4 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cyan/10">
            {usuariosOrdenados.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-gray-500">
                  {usuarios.length === 0 ? "Nenhum usuário cadastrado." : "Nenhum usuário nesta visão."}
                </td>
              </tr>
            ) : (
              usuariosOrdenados.map((usuario) => (
                <tr key={usuario.uuid} className="hover:bg-cyan/5 transition-colors">
                  <td className="px-4 py-3 font-mono font-bold">
                    {usuario.temFoto && (
                      <span className="mr-2 inline-block align-middle">
                        <FotoUsuario usuario={usuario} />
                      </span>
                    )}
                    {usuario.nome}
                    {usuario.arquivado && (
                      <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-gray-500/20 text-gray-300 border border-gray-500/50">
                        Arquivado
                      </span>
                    )}
                    {usuario.resetSenhaSolicitado && (
                      <span
                        className="ml-2 text-xs px-2 py-0.5 rounded-full bg-yellow-500/20 text-yellow-400 border border-yellow-500/50"
                        title={
                          usuario.resetSenhaSolicitadoEm
                            ? `Pediu redefinição de senha em ${formatarData(usuario.resetSenhaSolicitadoEm)}`
                            : undefined
                        }
                      >
                        🔔 Pediu reset
                      </span>
                    )}
                    <div className="mt-1 text-xs font-normal text-gray-400 xl:hidden">
                      {[
                        usuario.eAdmin ? "Admin" : null,
                        usuario.rgm,
                        usuario.diaAula ? labelDiaSemana(usuario.diaAula) : null,
                        usuario.interesseRobotica && usuario.horarioRobotica ? `Robótica ${labelHorarioRobotica(usuario.horarioRobotica)}` : null,
                        `${usuario.frequencia} ${usuario.frequencia === 1 ? "presença" : "presenças"}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                    {!usuario.eAdmin && usuario.faltas && usuario.faltas.nivel !== "ok" && (
                      <div className="mt-1 xl:hidden">
                        <SeloFaltas faltas={usuario.faltas} />
                      </div>
                    )}
                    {(usuario.telefone || usuario.email || usuario.curso || usuario.periodo) && (
                      <div className="mt-1 text-xs font-normal text-gray-500">
                        {[usuario.telefone, usuario.email, [usuario.curso, usuario.periodo].filter(Boolean).join(" · ")]
                          .filter(Boolean)
                          .join(" | ")}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-2 hidden xl:table-cell">{usuario.rgm}</td>
                  <td className="px-4 py-2 hidden xl:table-cell">
                    {usuario.diaAula ? (
                      <span
                        className="inline-block whitespace-nowrap text-xs bg-cyan/10 border border-cyan/40 text-cyan px-1.5 py-0.5 rounded"
                        title={usuario.origemDiaAula ? labelOrigemDiaAula(usuario.origemDiaAula) : undefined}
                      >
                        {labelDiaSemana(usuario.diaAula)}
                      </span>
                    ) : (
                      <span className="text-gray-400 text-xs">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2 hidden xl:table-cell">
                    {usuario.interesseRobotica ? (
                      usuario.horarioRobotica ? (
                        <span
                          className="inline-block whitespace-nowrap text-xs bg-purple-500/10 border border-purple-400/40 text-purple-300 px-1.5 py-0.5 rounded"
                          title={usuario.origemHorarioRobotica ? labelOrigemRobotica(usuario.origemHorarioRobotica) : undefined}
                        >
                          Sex {labelHorarioRobotica(usuario.horarioRobotica)}
                        </span>
                      ) : (
                        <span className="text-xs text-yellow-400">sem vaga</span>
                      )
                    ) : (
                      <span className="text-gray-400 text-xs">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2 hidden xl:table-cell">{usuario.frequencia}</td>
                  <td className="px-4 py-2 hidden xl:table-cell">{usuario.eAdmin ? <span className="text-gray-400 text-xs">—</span> : <SeloFaltas faltas={usuario.faltas} />}</td>
                  <td className="px-4 py-2 hidden xl:table-cell">
                    {usuario.eAdmin ? (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-neon/20 text-neon border border-neon/50">
                        Admin
                      </span>
                    ) : (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-cyan/10 text-cyan border border-cyan/40">
                        Aluno
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right whitespace-nowrap">
                    <button
                      onClick={() => setModal({ tipo: "editar", usuario })}
                      className="bg-cyan/20 text-cyan text-xs px-3 py-1.5 border border-cyan hover:bg-cyan hover:text-black transition-colors rounded"
                    >
                      Editar
                    </button>{" "}
                    <MenuAcoes
                      nome={usuario.nome}
                      itens={[
                        ...(!usuario.arquivado
                          ? [
                              { rotulo: "Trocar dia de aula", ao: () => setModal({ tipo: "trocar-dias", usuario }) },
                              { rotulo: "Robótica", ao: () => setModal({ tipo: "robotica", usuario }) },
                              { rotulo: "Resetar senha", ao: () => resetarSenha(usuario) },
                            ]
                          : []),
                        ...(usuario.arquivado
                          ? [{ rotulo: "Reativar", ao: () => reativarUsuario(usuario) }]
                          : !usuario.eAdmin
                            ? [{ rotulo: "Arquivar", ao: () => arquivarUsuario(usuario), aviso: true }]
                            : []),
                        ...(usuario.temFoto
                          ? [{ rotulo: "Remover foto", ao: () => setModal({ tipo: "remover-foto", usuario }), perigo: true }]
                          : []),
                        { rotulo: "Excluir", ao: () => removerUsuario(usuario), perigo: true },
                      ]}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <NovoUsuarioModal
        aberto={modal.tipo === "novo"}
        onFechar={() => setModal({ tipo: "fechado" })}
        onCriado={async (senhaTemporaria) => {
          setModal({ tipo: "fechado" });
          await recarregar();
          if (senhaTemporaria) {
            mostrarMensagem(
              `Conta criada. Senha temporária: "${senhaTemporaria}". Mostrada só agora; entregue à pessoa.`,
              "sucesso",
            );
          }
        }}
      />

      {modal.tipo === "editar" && (
        <EditarUsuarioModal
          usuario={modal.usuario}
          onFechar={() => setModal({ tipo: "fechado" })}
          onSalvo={async () => {
            setModal({ tipo: "fechado" });
            await recarregar();
          }}
        />
      )}

      {modal.tipo === "trocar-dias" && (
        <TrocarDiasModal
          usuario={modal.usuario}
          onFechar={() => setModal({ tipo: "fechado" })}
          onTrocado={async (resultado) => {
            setModal({ tipo: "fechado" });
            await recarregar();
            if (resultado.diaAula) {
              mostrarMensagem(
                `${modal.usuario.nome} ficou matriculado em ${labelDiaSemana(resultado.diaAula)} (${labelOrigemDiaAula(resultado.origem)}).`,
                "sucesso",
              );
            } else {
              mostrarMensagem(`Nenhum dia com vaga disponível pra ${modal.usuario.nome}.`);
            }
          }}
        />
      )}

      {modal.tipo === "remover-foto" && (
        <RemoverFotoModal
          usuario={modal.usuario}
          onFechar={() => setModal({ tipo: "fechado" })}
          onRemovida={() => void fotoRemovida(modal.usuario)}
        />
      )}

      {modal.tipo === "robotica" && (
        <RoboticaModal
          usuario={modal.usuario}
          onFechar={() => setModal({ tipo: "fechado" })}
          onSalvo={async (resultado) => {
            setModal({ tipo: "fechado" });
            await recarregar();
            if (!resultado) {
              mostrarMensagem(`${modal.usuario.nome} saiu da robótica.`, "sucesso");
            } else if (resultado.horario) {
              mostrarMensagem(
                `${modal.usuario.nome} ficou em Sexta ${labelHorarioRobotica(resultado.horario)} (${labelOrigemRobotica(resultado.origem)}).`,
                "sucesso",
              );
            } else {
              mostrarMensagem(`Sem vaga às 15h: ${modal.usuario.nome} ficou sem horário de robótica.`);
            }
          }}
        />
      )}

      <ImportarPlanilhaModal
        aberto={modal.tipo === "importar"}
        onFechar={() => setModal({ tipo: "fechado" })}
        onImportado={async (resultado) => {
          // O resumo (e a lista unica de senhas) vem primeiro: falha ao atualizar nao pode escondê-lo.
          setModal({ tipo: "relatorio-importacao", resultado });
          try {
            await recarregar();
          } catch {
            mostrarMensagem("Importação concluída, mas não deu para atualizar a lista. Recarregue a página.");
          }
        }}
      />

      {modal.tipo === "encerrar-turma" && (
        <EncerrarTurmaModal
          onFechar={() => setModal({ tipo: "fechado" })}
          onEncerrada={async (arquivados, aviso) => {
            setModal({ tipo: "fechado" });
            await recarregar();
            mostrarMensagem(
              `Turma encerrada: ${arquivados} ${arquivados === 1 ? "aluno arquivado" : "alunos arquivados"}.${aviso ? ` ${aviso}` : ""}`,
              aviso ? "erro" : "sucesso",
            );
          }}
        />
      )}

      {modal.tipo === "relatorio-importacao" && (
        <RelatorioImportacaoModal resultado={modal.resultado} onFechar={() => setModal({ tipo: "fechado" })} />
      )}
    </div>
  );
}

// ---------- Novo Usuário ----------

function NovoUsuarioModal({
  aberto,
  onFechar,
  onCriado,
}: {
  aberto: boolean;
  onFechar: () => void;
  onCriado: (senhaTemporaria?: string) => void;
}) {
  const [nome, setNome] = useState("");
  const [rgm, setRgm] = useState("");
  const [senha, setSenha] = useState("");
  const [eAdmin, setEAdmin] = useState(false);
  const [dia1, setDia1] = useState<DiaSemana | "">("");
  const [dia2, setDia2] = useState<DiaSemana | "">("");
  const [interesseRobotica, setInteresseRobotica] = useState(false);
  const [horarioRobotica, setHorarioRobotica] = useState<HorarioRobotica | "">("");
  const [erro, setErro] = useState<string | null>(null);

  function limparEFechar() {
    setNome("");
    setRgm("");
    setSenha("");
    setEAdmin(false);
    setDia1("");
    setDia2("");
    setInteresseRobotica(false);
    setHorarioRobotica("");
    setErro(null);
    onFechar();
  }

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setErro(null);

    if ((dia1 && !dia2) || (!dia1 && dia2)) {
      setErro("Informe as 2 opções de dia, ou deixe ambas em branco.");
      return;
    }
    if (dia1 && dia2 && dia1 === dia2) {
      setErro("A 1ª e a 2ª opção de dia devem ser diferentes.");
      return;
    }
    if (interesseRobotica && !horarioRobotica) {
      setErro("Selecione o horário de robótica pedido.");
      return;
    }

    const corpo: Record<string, unknown> = { nome, rgm, eAdmin };
    if (senha) corpo.senha = senha;
    if (dia1 && dia2) {
      corpo.diaPedido1 = dia1;
      corpo.diaPedido2 = dia2;
    }
    if (interesseRobotica) {
      corpo.interesseRobotica = true;
      corpo.horarioRoboticaPedido = horarioRobotica;
    }

    try {
      const criado = await api.post<{ senhaTemporaria?: string }>("/usuarios", corpo);
      limparEFechar();
      onCriado(criado?.senhaTemporaria);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : "Falha ao cadastrar usuário.");
    }
  }

  return (
    <Modal aberto={aberto} onFechar={limparEFechar} titulo="Cadastrar Novo Usuário" corTitulo="text-neon">
      {erro && <div className="text-red-400 text-xs mb-2">{erro}</div>}
      <form onSubmit={salvar} className="flex flex-col gap-3">
        <Campo label="Nome *" value={nome} onChange={setNome} required />
        <Campo label="RGM *" value={rgm} onChange={(v) => setRgm(soNumeros(v))} inputMode="numeric" required />
        <Campo
          label="Senha (opcional — em branco, gera uma senha temporária aleatória)"
          value={senha}
          onChange={setSenha}
        />
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-gray-400 mb-1">1ª opção de dia</label>
            <SelectDiaSemana value={dia1} onChange={setDia1} placeholder="-- não definir --" />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">2ª opção de dia</label>
            <SelectDiaSemana value={dia2} onChange={setDia2} placeholder="-- não definir --" />
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-gray-300">
          <input
            type="checkbox"
            checked={interesseRobotica}
            onChange={(e) => {
              setInteresseRobotica(e.target.checked);
              setHorarioRobotica(e.target.checked ? HORARIO_ROBOTICA : "");
            }}
            className="rounded border-purple-400/40 bg-sunken"
          />
          Tem interesse em participar da robótica
        </label>
        {interesseRobotica && (
          <div>
            <label className="block text-xs text-gray-400 mb-1">Horário de robótica pedido</label>
            <SelectHorarioRobotica
              value={horarioRobotica}
              onChange={setHorarioRobotica}
              placeholder="-- selecione --"
              className="bg-sunken border border-purple-400/40 text-purple-300 text-sm rounded block w-full p-2"
            />
          </div>
        )}
        <label className="flex items-center gap-2 text-xs text-gray-300 mt-1">
          <input
            type="checkbox"
            checked={eAdmin}
            onChange={(e) => setEAdmin(e.target.checked)}
            className="rounded border-cyan/40 bg-sunken"
          />
          É administrador
        </label>
        <div className="flex gap-2 mt-2">
          <button
            type="submit"
            className="flex-1 bg-neon/20 text-neon border border-neon hover:bg-neon hover:text-black text-xs py-2 transition-colors rounded"
          >
            Cadastrar
          </button>
          <button
            type="button"
            onClick={limparEFechar}
            className="flex-1 bg-gray-800 text-gray-400 border border-gray-600 hover:bg-gray-700 text-xs py-2 transition-colors rounded"
          >
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Editar Usuário ----------

function EditarUsuarioModal({
  usuario,
  onFechar,
  onSalvo,
}: {
  usuario: Usuario;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [nome, setNome] = useState(usuario.nome);
  const [rgm, setRgm] = useState(usuario.rgm);
  const [senha, setSenha] = useState("");
  const [eAdmin, setEAdmin] = useState(usuario.eAdmin);
  const [telefone, setTelefone] = useState(usuario.telefone ?? "");
  const [email, setEmail] = useState(usuario.email ?? "");
  const [curso, setCurso] = useState(usuario.curso ?? "");
  const [periodo, setPeriodo] = useState(usuario.periodo ?? "");
  const [erro, setErro] = useState<string | null>(null);

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setErro(null);

    const corpo: Record<string, unknown> = { nome, rgm, eAdmin, telefone, email, curso, periodo };
    if (senha) corpo.senha = senha;

    try {
      await api.put(`/usuarios/${usuario.uuid}`, corpo);
      onSalvo();
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : "Falha ao salvar usuário.");
    }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Editar Usuário">
      {erro && <div className="text-red-400 text-xs mb-2">{erro}</div>}
      <form onSubmit={salvar} className="flex flex-col gap-3">
        <Campo label="Nome" value={nome} onChange={setNome} />
        <Campo label="RGM" value={rgm} onChange={(v) => setRgm(soNumeros(v))} inputMode="numeric" />
        <Campo label="Nova senha (deixe em branco para não alterar)" value={senha} onChange={setSenha} />
        <Campo label="Telefone" value={telefone} onChange={setTelefone} />
        <Campo label="E-mail" type="email" value={email} onChange={setEmail} />
        <Campo label="Curso" value={curso} onChange={setCurso} />
        <Campo label="Período" value={periodo} onChange={setPeriodo} />
        <label className="flex items-center gap-2 text-xs text-gray-300 mt-1">
          <input
            type="checkbox"
            checked={eAdmin}
            onChange={(e) => setEAdmin(e.target.checked)}
            className="rounded border-cyan/40 bg-sunken"
          />
          É administrador
        </label>
        <div className="flex gap-2 mt-2">
          <button
            type="submit"
            className="flex-1 bg-cyan/20 text-cyan border border-cyan hover:bg-cyan hover:text-black text-xs py-2 transition-colors rounded"
          >
            💾 Salvar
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

// ---------- Trocar Dias ----------

function TrocarDiasModal({
  usuario,
  onFechar,
  onTrocado,
}: {
  usuario: Usuario;
  onFechar: () => void;
  onTrocado: (resultado: ResultadoAlocacaoAluno) => void;
}) {
  const [dia1, setDia1] = useState<DiaSemana | "">(usuario.diaPedido1 ?? "");
  const [dia2, setDia2] = useState<DiaSemana | "">(usuario.diaPedido2 ?? "");
  const [erro, setErro] = useState<string | null>(null);

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setErro(null);

    if (dia1 === dia2) {
      setErro("A 1ª e a 2ª opção devem ser diferentes.");
      return;
    }

    try {
      const resposta = await api.put<{ usuario: Usuario; resultado: ResultadoAlocacaoAluno }>(
        `/usuarios/${usuario.uuid}/dias-aula`,
        { diaPedido1: dia1, diaPedido2: dia2 },
      );
      onTrocado(resposta.resultado);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : "Falha ao trocar dia.");
    }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo={`Trocar Dia de Aula — ${usuario.nome}`} corTitulo="text-cyan">
      {erro && <div className="text-red-400 text-xs mb-2">{erro}</div>}
      <p className="text-xs text-gray-400 mb-3">
        O aluno fica matriculado em 1 dia só: tenta a 1ª opção, depois a 2ª, e se as duas estiverem cheias
        (11/11) o sistema realoca automaticamente pro dia com mais vagas.
      </p>
      <form onSubmit={salvar} className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-gray-400 mb-1">1ª opção *</label>
            <SelectDiaSemana
              value={dia1}
              onChange={setDia1}
              required
              className="bg-sunken border border-yellow-500/40 text-yellow-400 text-sm rounded block w-full p-2"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">2ª opção *</label>
            <SelectDiaSemana
              value={dia2}
              onChange={setDia2}
              required
              className="bg-sunken border border-yellow-500/40 text-yellow-400 text-sm rounded block w-full p-2"
            />
          </div>
        </div>
        <div className="flex gap-2 mt-2">
          <button
            type="submit"
            className="flex-1 bg-cyan/10 text-ice border border-cyan/40 hover:bg-cyan hover:text-black text-xs py-2 transition-colors rounded"
          >
            💾 Salvar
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

// ---------- Robótica ----------

function RoboticaModal({
  usuario,
  onFechar,
  onSalvo,
}: {
  usuario: Usuario;
  onFechar: () => void;
  onSalvo: (resultado: ResultadoAlocacaoRobotica | null) => void;
}) {
  const [interesse, setInteresse] = useState(usuario.interesseRobotica);
  // Quem esta num horario antigo precisa escolher as 15h de proposito: nada vem marcado.
  const antigo = usuario.horarioRobotica && usuario.horarioRobotica !== HORARIO_ROBOTICA ? usuario.horarioRobotica : null;
  const [horario, setHorario] = useState<HorarioRobotica | "">(antigo ? "" : HORARIO_ROBOTICA);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setErro(null);

    if (interesse && !horario) {
      setErro("Selecione o horário pedido.");
      return;
    }

    try {
      const resposta = await api.put<{ usuario: Usuario; resultado: ResultadoAlocacaoRobotica | null }>(
        `/usuarios/${usuario.uuid}/robotica`,
        { interesse, horarioPedido: interesse ? horario : undefined },
      );
      onSalvo(resposta.resultado);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : "Falha ao salvar robótica.");
    }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo={`Robótica — ${usuario.nome}`} corTitulo="text-purple-300">
      {erro && <div className="text-red-400 text-xs mb-2">{erro}</div>}
      <p className="text-xs text-gray-400 mb-3">
        Robótica acontece toda sexta-feira, às 15h. Se a turma estiver cheia, o aluno fica sem horário.
      </p>
      {antigo && (
        <p className="text-xs text-yellow-300 mb-3">
          Hoje está às {labelHorarioRobotica(antigo)} (horário antigo). Salvar com as 15h move o aluno; se não houver
          vaga, nada muda e ele continua no horário atual. Para manter como está, clique em Cancelar.
        </p>
      )}
      <form onSubmit={salvar} className="flex flex-col gap-3">
        <label className="flex items-center gap-2 text-xs text-gray-300">
          <input
            type="checkbox"
            checked={interesse}
            onChange={(e) => setInteresse(e.target.checked)}
            className="rounded border-purple-400/40 bg-sunken"
          />
          Tem interesse em participar da robótica
        </label>
        {interesse && (
          <div>
            <label className="block text-xs text-gray-400 mb-1">Horário pedido *</label>
            <SelectHorarioRobotica
              value={horario}
              onChange={setHorario}
              placeholder="-- selecione --"
              className="bg-sunken border border-purple-400/40 text-purple-300 text-sm rounded block w-full p-2"
            />
          </div>
        )}
        <div className="flex gap-2 mt-2">
          <button
            type="submit"
            className="flex-1 bg-cyan/10 text-ice border border-cyan/40 hover:bg-cyan hover:text-black text-xs py-2 transition-colors rounded"
          >
            💾 Salvar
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

// ---------- Importar Planilha (prévia + aplicar) ----------

function ListaPrevia({
  titulo,
  cor,
  pessoas,
  vazio,
}: {
  titulo: string;
  cor: string;
  pessoas: { nome: string; rgm: string }[];
  vazio: string;
}) {
  return (
    <details className="border border-cyan/20 rounded mb-2 bg-black/20">
      <summary className={`cursor-pointer select-none px-3 py-2 text-xs font-bold ${cor}`}>
        {titulo} ({pessoas.length})
      </summary>
      {pessoas.length === 0 ? (
        <p className="px-3 pb-2 text-xs text-gray-500">{vazio}</p>
      ) : (
        <ul className="px-3 pb-2 text-xs text-gray-300 max-h-40 overflow-y-auto">
          {pessoas.map((p) => (
            <li key={p.rgm}>
              <span className="font-mono">{p.nome}</span> <span className="text-gray-500">({p.rgm})</span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

function ImportarPlanilhaModal({
  aberto,
  onFechar,
  onImportado,
}: {
  aberto: boolean;
  onFechar: () => void;
  onImportado: (resultado: ResultadoImportacao) => void;
}) {
  const [spreadsheetIdOuUrl, setSpreadsheetIdOuUrl] = useState("");
  const [previa, setPrevia] = useState<PreviaImportacao | null>(null);
  const [mantidos, setMantidos] = useState<Set<string>>(new Set());
  const [zerarFrequencia, setZerarFrequencia] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [dadosMudaram, setDadosMudaram] = useState(false);
  const requisicaoPrevia = useRef(0);

  function reiniciar() {
    setPrevia(null);
    setMantidos(new Set());
    setZerarFrequencia(false);
    setErro(null);
    setDadosMudaram(false);
  }

  function limparEFechar() {
    requisicaoPrevia.current++;
    setSpreadsheetIdOuUrl("");
    reiniciar();
    setCarregando(false);
    onFechar();
  }

  async function gerarPrevia(evento?: FormEvent) {
    evento?.preventDefault();
    reiniciar();
    const minha = ++requisicaoPrevia.current;
    setCarregando(true);
    try {
      const resposta = await api.post<PreviaImportacao>("/usuarios/importar/previa", { spreadsheetIdOuUrl });
      if (minha === requisicaoPrevia.current) setPrevia(resposta);
    } catch (e) {
      if (minha === requisicaoPrevia.current) setErro(e instanceof ApiError ? e.message : "Falha ao ler a planilha.");
    } finally {
      if (minha === requisicaoPrevia.current) setCarregando(false);
    }
  }

  async function aplicar() {
    if (!previa) return;
    setErro(null);
    setCarregando(true);
    try {
      const resultado = await api.post<ResultadoImportacao>("/usuarios/importar", {
        spreadsheetIdOuUrl,
        naoArquivar: [...mantidos],
        // Tudo o que a prévia mostrou: se algo novo entrar na fila de arquivar, o servidor recusa (409).
        confirmarArquivar: previa.arquivar.map((p) => p.uuid),
        zerarFrequencia,
      });
      setSpreadsheetIdOuUrl("");
      reiniciar();
      onImportado(resultado);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setDadosMudaram(true);
      setErro(e instanceof ApiError ? e.message : "Falha ao importar planilha.");
    } finally {
      setCarregando(false);
    }
  }

  function alternarMantido(rgm: string) {
    setMantidos((atual) => {
      const novo = new Set(atual);
      if (novo.has(rgm)) novo.delete(rgm);
      else novo.add(rgm);
      return novo;
    });
  }

  const aArquivar = previa ? previa.arquivar.length - previa.arquivar.filter((p) => mantidos.has(p.rgm)).length : 0;

  return (
    <Modal aberto={aberto} onFechar={limparEFechar} titulo="Importar Planilha de Alunos">
      {erro && (
        <div role="alert" className="text-red-400 text-xs mb-2">
          {erro}
          {dadosMudaram && (
            <button
              type="button"
              onClick={() => gerarPrevia()}
              disabled={carregando}
              className="ml-2 underline text-cyan hover:text-white disabled:opacity-60"
            >
              Refazer a prévia
            </button>
          )}
        </div>
      )}

      {!previa ? (
        <form onSubmit={gerarPrevia} className="flex flex-col gap-3">
          <div className="bg-cyan/10 border border-cyan/30 rounded p-3">
            <p className="text-ice text-xs leading-relaxed">
              Nada é apagado. Primeiro você vê uma <strong>prévia</strong> do que muda: quem será criado, atualizado,
              reativado ou arquivado. Quem tem o mesmo RGM é atualizado, não duplicado.
            </p>
          </div>
          <div>
            <label htmlFor="planilha-id" className="block text-xs text-gray-400 mb-1">
              ID ou link da planilha *
            </label>
            <input
              id="planilha-id"
              type="text"
              required
              placeholder="https://docs.google.com/spreadsheets/d/..."
              value={spreadsheetIdOuUrl}
              onChange={(e) => setSpreadsheetIdOuUrl(e.target.value)}
              className="bg-sunken border border-cyan/40 text-cyan text-sm rounded block w-full p-2"
            />
            <p className="text-xs text-gray-500 mt-1">
              A planilha precisa estar pública: Compartilhar → Acesso geral → "Qualquer pessoa com o link"
              (Leitor). Colunas: Nome, RGM, Dia1, Dia2, InteresseRobotica, HorarioRobotica, Telefone, Email, Curso,
              Periodo.
            </p>
          </div>
          <div className="flex gap-2 mt-2">
            <button
              type="submit"
              disabled={carregando}
              className="flex-1 bg-cyan/20 text-cyan border border-cyan hover:bg-cyan hover:text-black text-xs py-2 transition-colors rounded disabled:opacity-60"
            >
              {carregando ? "Lendo a planilha..." : "Ver prévia"}
            </button>
            <button
              type="button"
              onClick={limparEFechar}
              className="flex-1 bg-gray-800 text-gray-400 border border-gray-600 hover:bg-gray-700 text-xs py-2 transition-colors rounded"
            >
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col">
          <p className="text-xs text-gray-400 mb-3">
            Confira o que vai acontecer. Alunos já cadastrados têm nome e dia vindos da planilha; telefone, e-mail,
            curso e período só preenchem o que estiver vazio. Quem está na planilha mas com a robótica vazia ou
            inválida perde o horário de robótica que tinha.
          </p>

          <ListaPrevia titulo="Serão criados" cor="text-neon" pessoas={previa.criar} vazio="Ninguém novo." />
          <ListaPrevia titulo="Serão atualizados" cor="text-cyan" pessoas={previa.atualizar} vazio="Ninguém." />
          <ListaPrevia titulo="Serão reativados" cor="text-purple-300" pessoas={previa.reativar} vazio="Ninguém." />

          <div className="border border-yellow-500/40 rounded mb-2 bg-black/20">
            <p className="px-3 py-2 text-xs font-bold text-yellow-400">
              Serão arquivados ({aArquivar} de {previa.arquivar.length})
            </p>
            {previa.arquivar.length === 0 ? (
              <p className="px-3 pb-2 text-xs text-gray-500">Ninguém: todos os alunos ativos estão na planilha.</p>
            ) : (
              <>
                <p className="px-3 pb-1 text-xs text-gray-500">
                  Estão cadastrados mas não aparecem na planilha. Marque "Manter ativa" para quem deve continuar.
                </p>
                <ul className="px-3 pb-2 text-xs text-gray-300 max-h-48 overflow-y-auto">
                  {previa.arquivar.map((p) => (
                    <li key={p.uuid} className="flex items-center justify-between gap-2 py-0.5">
                      <span>
                        <span className="font-mono">{p.nome}</span> <span className="text-gray-500">({p.rgm})</span>
                      </span>
                      <label className="flex items-center gap-1 whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={mantidos.has(p.rgm)}
                          onChange={() => alternarMantido(p.rgm)}
                          aria-label={`Manter ${p.nome} ativa`}
                          className="rounded border-cyan/40 bg-sunken"
                        />
                        Manter ativa
                      </label>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          {!!previa.semRobotica?.length && (
            <div role="note" className="border border-yellow-500 bg-yellow-500/10 text-yellow-200 rounded-md px-3 py-2 text-xs">
              <p className="font-bold mb-1">
                Vão ficar sem robótica ({previa.semRobotica.length}): a robótica agora é só às 15h.
              </p>
              <ul className="max-h-32 overflow-y-auto">
                {previa.semRobotica.map((p) => (
                  <li key={p.rgm}>
                    {p.nome} (RGM {p.rgm}) pediu {labelHorarioRobotica(p.horario)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {previa.invalidas.length > 0 && (
            <div className="text-red-400 text-xs mb-2 border border-red-500/30 rounded p-3 bg-red-500/10">
              <p className="font-bold mb-1">Linhas inválidas ({previa.invalidas.length}), serão ignoradas:</p>
              <ul className="list-disc list-inside max-h-32 overflow-y-auto">
                {previa.invalidas.map((li) => (
                  <li key={li.linha}>
                    Linha {li.linha}: {li.motivo}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-gray-300 mt-2">
            <input
              type="checkbox"
              checked={zerarFrequencia}
              onChange={(e) => setZerarFrequencia(e.target.checked)}
              className="rounded border-cyan/40 bg-sunken"
            />
            Zerar a frequência (início de semestre)
          </label>

          <div className="flex gap-2 mt-4">
            <button
              type="button"
              onClick={aplicar}
              disabled={carregando || dadosMudaram}
              className="flex-1 bg-neon/20 text-neon border border-neon hover:bg-neon hover:text-black text-xs py-2 transition-colors rounded disabled:opacity-60"
            >
              {carregando ? "Aplicando..." : "Aplicar"}
            </button>
            <button
              type="button"
              onClick={reiniciar}
              disabled={carregando}
              className="flex-1 bg-gray-800 text-gray-400 border border-gray-600 hover:bg-gray-700 text-xs py-2 transition-colors rounded"
            >
              Voltar
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ---------- Encerrar turma ----------

function EncerrarTurmaModal({
  onFechar,
  onEncerrada,
}: {
  onFechar: () => void;
  onEncerrada: (arquivados: number, avisoPlanilha?: string) => void;
}) {
  const [total, setTotal] = useState<number | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    api
      .get<{ total: number }>("/usuarios/encerrar-turma")
      .then((r) => ativo && setTotal(r.total))
      .catch((e) => ativo && setErro(e instanceof ApiError ? e.message : "Falha ao contar os alunos."));
    return () => {
      ativo = false;
    };
  }, []);

  async function confirmar() {
    setErro(null);
    setCarregando(true);
    try {
      const r = await api.post<{ arquivados: number; avisoPlanilha?: string }>("/usuarios/encerrar-turma", {
        confirmar: true,
      });
      onEncerrada(r.arquivados, r.avisoPlanilha);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : "Falha ao encerrar a turma.");
      setCarregando(false);
    }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Encerrar turma" corTitulo="text-yellow-400">
      {erro && (
        <div role="alert" className="text-red-400 text-xs mb-2">
          {erro}
        </div>
      )}
      <p className="text-sm text-gray-300 mb-1">
        {total === null
          ? "Contando os alunos..."
          : `Serão arquivados ${total} ${total === 1 ? "aluno" : "alunos"}. Os administradores não são afetados.`}
      </p>
      <p className="text-xs text-gray-500">
        Os alunos perdem o acesso e as vagas. O histórico fica guardado e dá para reativar cada pessoa depois.
      </p>
      <div className="flex gap-2 mt-4">
        <button
          type="button"
          onClick={confirmar}
          disabled={carregando || total === null || total === 0}
          className="flex-1 bg-yellow-500/20 text-yellow-400 border border-yellow-500 hover:bg-yellow-500 hover:text-black text-xs py-2 transition-colors rounded disabled:opacity-60"
        >
          {carregando ? "Encerrando..." : "Encerrar turma"}
        </button>
        <button
          type="button"
          onClick={onFechar}
          disabled={carregando}
          className="flex-1 bg-gray-800 text-gray-400 border border-gray-600 hover:bg-gray-700 text-xs py-2 transition-colors rounded"
        >
          Cancelar
        </button>
      </div>
    </Modal>
  );
}

// ---------- Resumo da Importação ----------

function RelatorioImportacaoModal({
  resultado,
  onFechar,
}: {
  resultado: ResultadoImportacao;
  onFechar: () => void;
}) {
  const contagens: { valor: number; label: string; cor: string }[] = [
    { valor: resultado.criados, label: "Criados", cor: "text-neon border-neon/30" },
    { valor: resultado.atualizados, label: "Atualizados", cor: "text-cyan border-cyan/30" },
    { valor: resultado.reativados, label: "Reativados", cor: "text-purple-300 border-purple-400/30" },
    { valor: resultado.arquivados, label: "Arquivados", cor: "text-yellow-400 border-yellow-500/30" },
  ];

  return (
    <Modal aberto onFechar={onFechar} titulo="Resumo da Importação">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center mb-4">
        {contagens.map((c) => (
          <div key={c.label} className={`bg-black/25 border rounded p-2 ${c.cor}`}>
            <div className="text-lg font-mono">{c.valor}</div>
            <div className="text-xs text-gray-400">{c.label}</div>
          </div>
        ))}
      </div>

      {resultado.credenciais.length > 0 && (
        <div className="bg-yellow-500/10 border border-yellow-500/40 rounded p-3 mb-4">
          <p className="text-yellow-300 text-xs leading-relaxed mb-2">
            {resultado.credenciais.length}{" "}
            {resultado.credenciais.length === 1 ? "conta nova recebeu" : "contas novas receberam"} uma senha temporária.
            Esta lista aparece só agora: baixe e entregue às pessoas antes de fechar.
          </p>
          <button
            type="button"
            onClick={() => baixarCredenciais(resultado.credenciais)}
            className="w-full bg-yellow-500/20 text-yellow-300 border border-yellow-500 hover:bg-yellow-500 hover:text-black text-xs py-2 transition-colors rounded"
          >
            Baixar lista de senhas
          </button>
        </div>
      )}

      <div className="overflow-x-auto border border-cyan/20 rounded mb-4">
        <table className="w-full text-left text-xs text-gray-300">
          <thead className="bg-black/25 text-cyan text-xs">
            <tr>
              <th className="px-2 py-1.5">Nome</th>
              <th className="px-2 py-1.5">RGM</th>
              <th className="px-2 py-1.5">Opções pedidas</th>
              <th className="px-2 py-1.5">Dia final</th>
              <th className="px-2 py-1.5">Robótica</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cyan/10">
            {resultado.relatorio.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-2 py-3 text-center text-gray-500">
                  Nenhuma matrícula nova ou alterada.
                </td>
              </tr>
            ) : (
              resultado.relatorio.map((item) => (
                <tr key={item.rgm}>
                  <td className="px-2 py-1.5 font-mono">{item.nome}</td>
                  <td className="px-2 py-1.5">{item.rgm}</td>
                  <td className="px-2 py-1.5 text-xs">
                    1ª: {labelDiaSemana(item.diaPedido1)} · 2ª: {labelDiaSemana(item.diaPedido2)}
                  </td>
                  <td className="px-2 py-1.5 text-xs">
                    {item.diaAula ? (
                      <>
                        {labelDiaSemana(item.diaAula)}{" "}
                        <span className="text-gray-500">({labelOrigemDiaAula(item.origem)})</span>
                      </>
                    ) : (
                      <span className="text-red-400">sem vaga</span>
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-xs">
                    {item.interesseRobotica ? (
                      item.horarioRobotica ? (
                        <>
                          Sex {labelHorarioRobotica(item.horarioRobotica)}{" "}
                          <span className="text-gray-500">({labelOrigemRobotica(item.origemRobotica)})</span>
                        </>
                      ) : (
                        <span className="text-red-400">sem vaga</span>
                      )
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {resultado.linhasInvalidas.length > 0 && (
        <div className="text-red-400 text-xs">
          <p className="font-bold mb-1">Linhas inválidas:</p>
          <ul className="list-disc list-inside">
            {resultado.linhasInvalidas.map((li) => (
              <li key={li.linha}>
                Linha {li.linha}: {li.motivo}
              </li>
            ))}
          </ul>
        </div>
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

// ---------- Campo de texto reutilizavel ----------

function Campo({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  required,
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (valor: string) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
  inputMode?: "numeric";
}) {
  return (
    <div>
      <label className="block text-xs text-gray-400 mb-1">{label}</label>
      <input
        type={type}
        required={required}
        inputMode={inputMode}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-sunken border border-cyan/40 text-cyan text-sm rounded block w-full p-2"
      />
    </div>
  );
}
