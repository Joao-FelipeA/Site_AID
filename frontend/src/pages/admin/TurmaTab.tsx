import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Banner } from "../../components/Banner";
import { Modal } from "../../components/Modal";
import { api, ApiError, enviarPlanilhaTurma } from "../../lib/api";
import { segurarSaida } from "../../lib/credenciais";
import { formatarData, labelDiaSemana, ORDEM_DIAS_SEMANA } from "../../lib/diasSemana";
import { acentuar } from "../../lib/erros";
import { HORARIO_ROBOTICA, labelHorarioRobotica } from "../../lib/horarioRobotica";
import type {
  CandidatoTurma,
  DiaSemana,
  HorarioRobotica,
  PendenciaTurma,
  ProblemaPlanilha,
  RespostaTurma,
  ResultadoDistribuicao,
  ResultadoTurma,
  Vagas,
} from "../../lib/types";
import { BOTAO_CIANO, BOTAO_NEUTRO, BOTAO_PERIGO } from "./turmaEstilos";
import { CheckinImersao } from "./CheckinImersao";
import { TurmaResultado } from "./TurmaResultado";
import { useSegurarVoltar } from "../../lib/useSegurarVoltar";

const LIMITE_ARQUIVO = 5 * 1024 * 1024;
const SELECT = "bg-sunken border border-cyan/40 text-cyan text-sm rounded block w-full min-w-0 p-2 disabled:opacity-50";

// O servidor escreve sem acento; so os textos da selecao de turma.
const ACENTOS: [RegExp, string][] = [
  [/\bselecao\b/g, "seleção"],
  [/\bSelecao\b/g, "Seleção"],
  [/\bJa\b/g, "Já"],
  [/\bcomecar\b/g, "começar"],
  [/\bnao\b/g, "não"],
  [/\bNao\b/g, "Não"],
  [/\bso\b/g, "só"],
  [/\bsem imagens nem formatacao\b/g, "sem imagens nem formatação"],
  [/\bvalid([oa])\b/g, "válid$1"],
  [/\breuniao\b/g, "reunião"],
  [/\b1a e a 2a opcao\b/g, "1ª e a 2ª opção"],
  [/\bopcoes\b/g, "opções"],
  [/\bopcao\b/g, "opção"],
  [/\brobotica\b/g, "robótica"],
  [/\bhorario\b/g, "horário"],
  [/\bas 15h\b/g, "às 15h"],
  [/\bestao\b/g, "estão"],
  [/\bno maximo\b/g, "no máximo"],
  [/\bConteudo\b/g, "Conteúdo"],
];

function texto(mensagem: string): string {
  return ACENTOS.reduce((saida, [de, para]) => saida.replace(de, para), acentuar(mensagem));
}

function mensagemDoErro(e: unknown, padrao: string): string {
  return e instanceof ApiError ? texto(e.message) : padrao;
}

type Etapa = "candidatos" | "reuniao" | "distribuir" | "confirmar" | "descartar";

type Mudanca = Partial<
  Pick<CandidatoTurma, "presente" | "diaPedido1" | "diaPedido2" | "robotica" | "diaAula" | "horarioRobotica">
>;

/** Mostra a mudanca na hora, com as mesmas consequencias que o servidor aplica. */
function aplicar(c: CandidatoTurma, mudanca: Mudanca): CandidatoTurma {
  const novo = { ...c, ...mudanca };
  if (!novo.robotica) novo.horarioRobotica = null;
  const mudouOpcao = novo.diaPedido1 !== c.diaPedido1 || novo.diaPedido2 !== c.diaPedido2;
  if (mudouOpcao && mudanca.diaAula === undefined) novo.diaAula = null;
  return novo;
}

const ignorado = (c: CandidatoTurma) => c.conta === "admin" || c.conta === "ambigua";
const temOpcoes = (c: CandidatoTurma) => !!c.diaPedido1 && !!c.diaPedido2 && c.diaPedido1 !== c.diaPedido2;

const MOTIVO_IGNORADO = {
  admin: "RGM de uma conta de administrador",
  ambigua: "o RGM não aponta para uma única conta, mudando só os zeros à esquerda",
};

/** O que ainda impede confirmar (mesma regra do servidor). */
function faltaEm(c: CandidatoTurma): string[] {
  const falta: string[] = [];
  if (!temOpcoes(c)) falta.push("opções de dia");
  if (!c.diaAula) falta.push("dia");
  if (c.robotica && !c.horarioRobotica && c.contaRobotica !== HORARIO_ROBOTICA) falta.push("robótica");
  return falta;
}

/** Quantos passam do limite se esta pessoa ocupar a vaga. */
function excesso(v: Vagas, jaContada: boolean): number {
  return Math.max(0, v.usadas + (jaContada ? 0 : 1) - v.limite);
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

type Filtro = "todos" | "presentes" | "falta" | "ausentes";

const FILTROS: Record<Filtro, string> = {
  todos: "Todos",
  presentes: "Presentes",
  falta: "Falta completar",
  ausentes: "Ausentes",
};

/** Minusculas e sem acento: "joao" acha "João". */
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function passaNoFiltro(c: CandidatoTurma, filtro: Filtro): boolean {
  if (filtro === "presentes") return c.presente;
  if (filtro === "ausentes") return !c.presente;
  if (filtro === "falta") return c.presente && !ignorado(c) && faltaEm(c).length > 0;
  return true;
}

// Seleção parada: os dados dos candidatos ficam guardados ate confirmar ou descartar.
const DIAS_PARA_LEMBRAR = 7;
const diasDesde = (data: string) => Math.floor((Date.now() - new Date(data).getTime()) / 86_400_000);

export function TurmaTab({ recarregarUsuarios }: { recarregarUsuarios: () => Promise<void> }) {
  const [dados, setDados] = useState<RespostaTurma | null>(null);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<Etapa | null>(null);
  const [erroEtapa, setErroEtapa] = useState<{ etapa: Etapa; texto: string } | null>(null);
  const [leitura, setLeitura] = useState<{ lidos: number; problemas: ProblemaPlanilha[] } | null>(null);
  const [reuniao, setReuniao] = useState<{
    presentes: number;
    faltaram: number;
    novos: number;
    problemas: ProblemaPlanilha[];
  } | null>(null);
  const [distribuicao, setDistribuicao] = useState<ResultadoDistribuicao | null>(null);
  const [pendenciasServidor, setPendenciasServidor] = useState<PendenciaTurma[]>([]);
  const [errosLinha, setErrosLinha] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(0);
  const [modal, setModal] = useState<{ tipo: "descartar" | "confirmar" } | { tipo: "reenviar"; arquivo: File } | null>(null);
  // As senhas temporarias ficam so aqui, na memoria, ate a janela de entrega fechar.
  const [entrega, setEntrega] = useState<{ resultado: ResultadoTurma; nomes: Record<string, string> } | null>(null);

  const [confirmando, setConfirmando] = useState(false);
  const tentouVoltar = useSegurarVoltar(confirmando || entrega !== null);

  const ocupadoRef = useRef(false);
  // Uma fila por candidato: o servidor recebe as mudancas na ordem em que foram feitas.
  const filas = useRef(new Map<string, Promise<void>>());
  const naFila = useRef(new Map<string, number>());
  const pendentes = useRef(0);
  /** Ultima versao de cada candidato confirmada pelo servidor. */
  const gravados = useRef(new Map<string, CandidatoTurma>());
  /** Muda a cada pedido ou mudanca: leitura antiga nao sobrescreve a tela. */
  const versao = useRef(0);

  const recarregar = useCallback(async () => {
    const minha = ++versao.current;
    const resposta = await api.get<RespostaTurma>("/admin-turma");
    if (minha !== versao.current) return;
    gravados.current = new Map(resposta.candidatos.map((c) => [c.uuid, c]));
    setDados(resposta);
    setErroCarga(null);
  }, []);

  const carregar = useCallback(() => {
    recarregar().catch((e) => setErroCarga(mensagemDoErro(e, "Falha ao carregar a seleção.")));
  }, [recarregar]);

  useEffect(carregar, [carregar]);

  // Ao voltar do telao para esta aba, mostra quem confirmou. Nunca por cima de algo ainda salvando.
  const atualizarSeParado = useCallback(async () => {
    if (pendentes.current === 0 && !ocupadoRef.current) await recarregar();
  }, [recarregar]);
  useEffect(() => {
    const aoFocar = () => void atualizarSeParado().catch(() => undefined);
    window.addEventListener("focus", aoFocar);
    return () => window.removeEventListener("focus", aoFocar);
  }, [atualizarSeParado]);

  const trocarNaTela = (uuid: string, troca: (c: CandidatoTurma) => CandidatoTurma) =>
    setDados((d) => d && { ...d, candidatos: d.candidatos.map((c) => (c.uuid === uuid ? troca(c) : c)) });

  function salvar(uuid: string, mudanca: Mudanca) {
    const antes = naFila.current.get(uuid) ?? 0;
    naFila.current.set(uuid, antes + 1);
    versao.current += 1;
    setSalvando(++pendentes.current);
    setPendenciasServidor([]);
    // O aviso de falha so sai quando a pessoa mexe de novo na linha, depois de tudo respondido.
    if (antes === 0) setErrosLinha(({ [uuid]: _, ...resto }) => resto);
    trocarNaTela(uuid, (c) => aplicar(c, mudanca));

    const anterior = filas.current.get(uuid) ?? Promise.resolve();
    filas.current.set(
      uuid,
      anterior.then(async () => {
        try {
          gravados.current.set(uuid, await api.put<CandidatoTurma>(`/admin-turma/candidatos/${uuid}`, mudanca));
        } catch (e) {
          const motivo = mensagemDoErro(e, "Sem resposta do servidor.");
          setErrosLinha((erros) => ({ ...erros, [uuid]: motivo }));
        }
        const restam = naFila.current.get(uuid)! - 1;
        naFila.current.set(uuid, restam);
        const gravado = gravados.current.get(uuid);
        if (restam === 0 && gravado) trocarNaTela(uuid, () => gravado);
        setSalvando(--pendentes.current);
        // Vagas e contas dependem de todos: busca de novo quando nada mais esta salvando.
        if (pendentes.current === 0) carregar();
      }),
    );
  }

  /** Uma acao de etapa por vez, depois que as mudancas das linhas chegaram ao servidor. */
  async function executar(etapa: Etapa, acao: () => Promise<void>) {
    if (ocupadoRef.current) return;
    ocupadoRef.current = true;
    setOcupado(etapa);
    setErroEtapa(null);
    try {
      await Promise.all(filas.current.values());
      await acao();
    } catch (e) {
      setErroEtapa({ etapa, texto: mensagemDoErro(e, "Falha ao falar com o servidor. Tente de novo.") });
      carregar();
    } finally {
      ocupadoRef.current = false;
      setOcupado(null);
    }
  }

  function limparAvisos() {
    setLeitura(null);
    setReuniao(null);
    setDistribuicao(null);
    setPendenciasServidor([]);
    setErrosLinha({});
  }

  function arquivoRecusado(etapa: Etapa, arquivo: File): boolean {
    const motivo = !/\.xlsx$/i.test(arquivo.name)
      ? "Envie um arquivo Excel com final .xlsx."
      : arquivo.size > LIMITE_ARQUIVO
        ? "O arquivo passa de 5 MB. Envie só a lista, sem imagens nem formatação extra."
        : null;
    if (motivo) setErroEtapa({ etapa, texto: motivo });
    return motivo !== null;
  }

  function enviarCandidatos(arquivo: File) {
    if (arquivoRecusado("candidatos", arquivo)) return;
    void executar("candidatos", async () => {
      limparAvisos();
      setLeitura(await enviarPlanilhaTurma("candidatos", arquivo));
      await recarregar();
    });
  }

  function enviarReuniao(arquivo: File) {
    setModal(null);
    void executar("reuniao", async () => {
      setReuniao(null);
      setDistribuicao(null);
      setPendenciasServidor([]);
      setReuniao(await enviarPlanilhaTurma("reuniao", arquivo));
      await recarregar();
    });
  }

  function escolherReuniao(arquivo: File) {
    if (arquivoRecusado("reuniao", arquivo)) return;
    // Reenviar apaga a presenca corrigida a mao: pergunta antes.
    if (dados?.selecao?.reuniaoEnviada) setModal({ tipo: "reenviar", arquivo });
    else enviarReuniao(arquivo);
  }

  function distribuir() {
    void executar("distribuir", async () => {
      setDistribuicao(await api.post<ResultadoDistribuicao>("/admin-turma/distribuir"));
      await recarregar();
    });
  }

  function descartar() {
    void executar("descartar", async () => {
      await api.delete("/admin-turma");
      setModal(null);
      limparAvisos();
      await recarregar();
    });
  }

  function revisar() {
    // Mostra o resumo com o que esta gravado agora.
    void executar("confirmar", async () => {
      await recarregar();
      setModal({ tipo: "confirmar" });
    });
  }

  function confirmar() {
    const nomes = Object.fromEntries((dados?.candidatos ?? []).map((c) => [c.rgm, c.nome]));
    void executar("confirmar", async () => {
      let resultado: ResultadoTurma;
      // Sair com o pedido no ar criaria as contas e perderia as senhas.
      window.addEventListener("beforeunload", segurarSaida);
      setConfirmando(true);
      try {
        resultado = await api.post<ResultadoTurma>("/admin-turma/confirmar");
      } catch (e) {
        setModal(null);
        if (e instanceof ApiError && e.status < 500) {
          const lista = (e.corpo as { pendencias?: PendenciaTurma[] } | undefined)?.pendencias;
          if (lista) {
            setPendenciasServidor(lista);
            setErroEtapa({ etapa: "confirmar", texto: "Nada foi confirmado: complete o que falta, indicado neste passo." });
          } else if (e.status === 404) {
            setErroEtapa({
              etapa: "confirmar",
              texto:
                "A seleção não está mais aberta: pode ter sido concluída ou descartada. Antes de enviar a planilha de novo, confira na aba Usuários se as contas foram criadas.",
            });
          } else {
            setErroEtapa({ etapa: "confirmar", texto: texto(e.message) });
          }
        } else {
          setErroEtapa({
            etapa: "confirmar",
            texto:
              "Não veio resposta da confirmação. Antes de tentar de novo, confira na aba Usuários se as contas foram criadas; se foram, redefina por lá a senha de quem ficou sem.",
          });
        }
        carregar();
        return;
      } finally {
        window.removeEventListener("beforeunload", segurarSaida);
        setConfirmando(false);
      }
      // Primeiro as senhas na tela; atualizar as listas nao pode escondê-las.
      setEntrega({ resultado, nomes });
      setModal(null);
      limparAvisos();
      await Promise.allSettled([recarregar(), recarregarUsuarios()]);
    });
  }

  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const idsDaLista = (dados?.candidatos ?? []).map((c) => c.uuid).join();
  // Calculado so quando a busca, o filtro ou a lista mudam (nao a cada edicao):
  // quem acabou de ser completado nao some debaixo do dedo.
  const visiveis = useMemo(() => {
    const procurado = semAcento(busca.trim());
    return new Set(
      (dados?.candidatos ?? [])
        .filter((c) => passaNoFiltro(c, filtro))
        .filter((c) => !procurado || semAcento(`${c.nome} ${c.rgm}`).includes(procurado))
        .map((c) => c.uuid),
    );
  }, [busca, filtro, idsDaLista, distribuicao, reuniao]);

  const erroDe = (etapa: Etapa) => (erroEtapa?.etapa === etapa ? erroEtapa.texto : null);
  const selecao = dados?.selecao ?? null;
  const candidatos = dados?.candidatos ?? [];
  const comReuniao = selecao?.reuniaoEnviada === true;
  const presentes = candidatos.filter((c) => c.presente);
  const elegiveis = presentes.filter((c) => !ignorado(c));
  const ignorados = presentes.filter(ignorado);
  const faltaram = candidatos.length - presentes.length;
  const soNaReuniao = candidatos.filter((c) => c.soNaReuniao).length;
  const pendencias = elegiveis.flatMap((c) => {
    const falta = faltaEm(c);
    return falta.length ? [{ uuid: c.uuid, nome: c.nome, falta }] : [];
  });
  const listaPendencias = pendenciasServidor.length
    ? pendenciasServidor.map((p) => ({ ...p, falta: p.falta.map(texto) }))
    : pendencias;
  const podeDistribuir = comReuniao && elegiveis.some(temOpcoes);
  const bloqueado = ocupado !== null;

  return (
    <div className="flex flex-col gap-4 min-w-0 [overflow-wrap:anywhere]">
      {erroCarga && (
        <div className="flex flex-col items-start gap-2">
          <Banner texto={erroCarga} />
          <button type="button" onClick={carregar} className={BOTAO_CIANO}>
            Tentar de novo
          </button>
        </div>
      )}
      {!dados ? (
        !erroCarga && <p className="text-gray-400">Carregando…</p>
      ) : (
        <>
          <Passo numero={1} titulo="Candidatos">
            {selecao ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-gray-300">
                  Seleção aberta em {formatarData(selecao.criadaEm)}, com {plural(candidatos.length, "candidato", "candidatos")}.
                </p>
                <button type="button" disabled={bloqueado} onClick={() => setModal({ tipo: "descartar" })} className={BOTAO_PERIGO}>
                  Descartar seleção
                </button>
                {diasDesde(selecao.criadaEm) >= DIAS_PARA_LEMBRAR && (
                  <p role="note" className="w-full rounded-md border border-yellow-500 bg-yellow-500/10 px-3 py-2 text-sm text-yellow-200">
                    Esta seleção está aberta há {diasDesde(selecao.criadaEm)} dias, guardando dados de candidatos. Confirme a
                    turma ou descarte a seleção.
                  </p>
                )}
              </div>
            ) : (
              <EscolherArquivo rotulo="Planilha de candidatos (.xlsx)" desabilitado={bloqueado} onEscolher={enviarCandidatos} />
            )}
            {ocupado === "candidatos" && <p className="text-sm text-gray-400">Enviando…</p>}
            <Banner texto={erroDe("candidatos")} />
            <Banner texto={modal?.tipo === "descartar" ? null : erroDe("descartar")} />
            {leitura && (selecao || leitura.lidos === 0) && (
              <>
                <p role="status" className="text-sm text-gray-300">
                  {leitura.lidos === 0
                    ? "Nenhuma linha válida: nada foi aberto. Corrija a planilha e envie de novo."
                    : `${plural(leitura.lidos, "candidato lido", "candidatos lidos")}.`}
                </p>
                <Problemas lista={leitura.problemas} />
              </>
            )}
          </Passo>

          <Passo
            numero={2}
            titulo="Imersão (presença)"
            aguardando={selecao ? null : "Envie primeiro a planilha de candidatos."}
            erro={erroDe("reuniao")}
          >
            {selecao && (
              <CheckinImersao
                key={selecao.id}
                selecao={selecao}
                confirmados={candidatos.filter((c) => c.checkinEm).length}
                desabilitado={bloqueado}
                onMudou={atualizarSeParado}
              />
            )}
            <p className="text-sm text-gray-400">Ou, se preferir, envie a planilha de quem compareceu:</p>
            <EscolherArquivo rotulo="Planilha de quem compareceu (.xlsx)" desabilitado={bloqueado} onEscolher={escolherReuniao} />
            {ocupado === "reuniao" && <p className="text-sm text-gray-400">Enviando…</p>}
            {reuniao && (
              <>
                <p role="status" className="text-sm text-gray-300">
                  {plural(reuniao.presentes, "presente", "presentes")}, {plural(reuniao.faltaram, "faltou", "faltaram")}.
                </p>
                <p role="status" className="rounded-md border border-yellow-500 bg-yellow-500/10 px-3 py-2 text-yellow-200">
                  <span className="font-headline text-2xl font-bold">{reuniao.novos}</span>{" "}
                  {reuniao.novos === 1 ? "pessoa nova" : "pessoas novas"} (só na lista da reunião) neste envio.
                </p>
                <Problemas lista={reuniao.problemas} />
              </>
            )}
            {soNaReuniao > 0 && (
              <p className="text-sm text-yellow-300">
                {plural(soNaReuniao, "pessoa está", "pessoas estão")} só na lista da reunião, com a marca “Só na reunião”
                abaixo. Confira se não é um RGM digitado errado.
              </p>
            )}
          </Passo>

          <Passo numero={3} titulo="Presença e dias" aguardando={comReuniao ? null : "Abra o check-in ou envie a planilha de quem compareceu."}>
            <p className="text-sm text-gray-400">
              Marque para cada presente a 1ª e a 2ª opção de dia e, se quiser, a robótica. Cada mudança é salva na hora.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2" aria-label="Vagas ocupadas" role="group">
              {ORDEM_DIAS_SEMANA.map((dia) => (
                <Contador key={dia} rotulo={labelDiaSemana(dia)} vagas={dados.vagas.dias[dia as Exclude<DiaSemana, "SEXTA">]} />
              ))}
              <Contador rotulo="Robótica (sexta 15h)" vagas={dados.vagas.robotica} />
            </div>
            <p className="text-xs text-gray-500">
              Contam os alunos já ativos e os presentes desta seleção. {plural(presentes.length, "presente", "presentes")},{" "}
              {plural(faltaram, "ausente", "ausentes")}.
            </p>
            <p role="status" className="min-h-5 text-xs text-gray-400">
              {salvando > 0 ? "Salvando…" : ""}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por nome ou RGM"
                aria-label="Buscar candidato por nome ou RGM"
                className={`${SELECT} sm:flex-1`}
              />
              <select
                value={filtro}
                onChange={(e) => setFiltro(e.target.value as Filtro)}
                aria-label="Filtrar candidatos"
                className={`${SELECT} sm:!w-auto`}
              >
                {(Object.keys(FILTROS) as Filtro[]).map((f) => (
                  <option key={f} value={f}>
                    {FILTROS[f]} ({candidatos.filter((c) => passaNoFiltro(c, f)).length})
                  </option>
                ))}
              </select>
            </div>
            {visiveis.size < candidatos.length && (
              <p role="status" className="text-xs text-gray-400">
                Mostrando {visiveis.size} de {candidatos.length}.
              </p>
            )}
            <ul className="flex flex-col gap-2">
              {candidatos.filter((c) => visiveis.has(c.uuid)).map((c) => (
                <Candidato key={c.uuid} c={c} vagas={dados.vagas} erro={errosLinha[c.uuid]} bloqueado={bloqueado} onSalvar={salvar} />
              ))}
            </ul>
          </Passo>

          <Passo
            numero={4}
            titulo="Distribuir"
            aguardando={podeDistribuir ? null : "Marque as duas opções de dia de pelo menos um presente."}
            erro={erroDe("distribuir")}
          >
            <p className="text-sm text-gray-400">
              Na ordem da planilha: 1ª opção se houver vaga, senão a 2ª; com as duas cheias a pessoa fica “a decidir” e você
              escolhe o dia na lista. Só preenche o que está vazio: para redistribuir alguém, volte o dia ou a vaga da
              robótica para “A decidir”.
            </p>
            <button type="button" disabled={bloqueado} onClick={distribuir} className={`${BOTAO_CIANO} self-start`}>
              {ocupado === "distribuir" ? "Distribuindo…" : "Distribuir"}
            </button>
            {distribuicao && (
              <div role="status" className="flex flex-col gap-2 text-sm text-gray-300">
                <p>Última distribuição: {plural(distribuicao.alocados, "pessoa com dia", "pessoas com dia")}.</p>
                {distribuicao.aDecidir.length > 0 && (
                  <Lista titulo="A decidir" itens={distribuicao.aDecidir.map((p) => [p.uuid, `${p.nome}: ${texto(p.motivo)}`])} />
                )}
                {distribuicao.semOpcoes.length > 0 && (
                  <Lista titulo="Sem as duas opções de dia" itens={distribuicao.semOpcoes.map((p) => [p.uuid, p.nome])} />
                )}
              </div>
            )}
          </Passo>

          <Passo
            numero={5}
            titulo="Confirmar"
            aguardando={comReuniao ? null : "Abra o check-in ou envie a planilha de quem compareceu."}
            erro={erroDe("confirmar")}
          >
            {elegiveis.length === 0 ? (
              <p className="text-sm text-gray-400">Nenhum presente pode receber conta ainda.</p>
            ) : listaPendencias.length > 0 ? (
              <Lista
                titulo={`Falta completar (${listaPendencias.length})`}
                itens={listaPendencias.map((p) => [p.uuid, `${p.nome}: ${p.falta.join(", ")}`])}
              />
            ) : (
              <p className="text-sm text-gray-300">Tudo preenchido. Revise antes de criar as contas.</p>
            )}
            <button
              type="button"
              disabled={bloqueado || elegiveis.length === 0 || pendencias.length > 0}
              onClick={revisar}
              className={`${BOTAO_CIANO} self-start`}
            >
              Revisar e confirmar
            </button>
          </Passo>
        </>
      )}

      <Modal aberto={modal?.tipo === "reenviar"} onFechar={() => setModal(null)} titulo="Enviar a reunião de novo?">
        <div className="flex flex-col gap-4 text-sm text-gray-300">
          <p>
            Vale a última lista enviada: a presença do check-in e a marcada à mão serão substituídas pela da planilha. Os dias já
            preenchidos continuam.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setModal(null)} className={BOTAO_NEUTRO}>
              Cancelar
            </button>
            <button type="button" onClick={() => modal?.tipo === "reenviar" && enviarReuniao(modal.arquivo)} className={BOTAO_PERIGO}>
              Enviar e substituir a presença
            </button>
          </div>
        </div>
      </Modal>

      <Modal aberto={modal?.tipo === "descartar"} onFechar={() => !ocupadoRef.current && setModal(null)} titulo="Descartar a seleção?">
        <div className="flex flex-col gap-4 text-sm text-gray-300">
          <p>
            Apaga os {candidatos.length} candidatos e tudo o que foi preenchido. Nenhuma conta é criada ou alterada. Isso não
            pode ser desfeito.
          </p>
          <Banner texto={erroDe("descartar")} />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" disabled={bloqueado} onClick={() => setModal(null)} className={BOTAO_NEUTRO}>
              Cancelar
            </button>
            <button type="button" disabled={bloqueado} onClick={descartar} className={BOTAO_PERIGO}>
              {ocupado === "descartar" ? "Aguarde…" : "Descartar"}
            </button>
          </div>
        </div>
      </Modal>

      <Modal aberto={modal?.tipo === "confirmar" && !!dados?.selecao} onFechar={() => !ocupadoRef.current && setModal(null)} titulo="Confirmar a turma">
        {dados && (
          <Resumo
            vagas={dados.vagas}
            elegiveis={elegiveis}
            ignorados={ignorados}
            faltaram={faltaram}
            naoSalvos={candidatos.filter((c) => errosLinha[c.uuid]).map((c) => c.nome)}
            ocupado={bloqueado}
            incompleto={pendencias.length > 0 || elegiveis.length === 0}
            onCancelar={() => setModal(null)}
            onConfirmar={confirmar}
          />
        )}
      </Modal>

      {entrega && <TurmaResultado
          resultado={entrega.resultado}
          nomes={entrega.nomes}
          tentouVoltar={tentouVoltar}
          onFechar={() => setEntrega(null)}
        />}
    </div>
  );
}

interface PassoProps {
  numero: number;
  titulo: string;
  /** Texto do que falta para o passo abrir; null quando esta liberado. */
  aguardando?: string | null;
  /** Aparece mesmo com o passo fechado: a falha pode ter sido justamente o que o fechou. */
  erro?: string | null;
  children: ReactNode;
}

function Passo({ numero, titulo, aguardando, erro, children }: PassoProps) {
  const aviso = useRef<HTMLDivElement>(null);
  // Se a tela encolher ou o passo fechar, o aviso continua a vista.
  useEffect(() => {
    if (erro) aviso.current?.scrollIntoView({ block: "nearest" });
  }, [erro, aguardando]);

  return (
    <section aria-labelledby={`passo-${numero}`} className="cartao p-4 flex flex-col gap-3 min-w-0">
      <h2 id={`passo-${numero}`} className={`font-sub text-lg ${aguardando ? "text-gray-500" : "text-ice"}`}>
        {numero}. {titulo}
      </h2>
      {aguardando ? <p className="text-sm text-gray-500">{aguardando}</p> : children}
      <div ref={aviso} className="empty:hidden">
        <Banner texto={erro ?? null} />
      </div>
    </section>
  );
}

function EscolherArquivo({ rotulo, desabilitado, onEscolher }: { rotulo: string; desabilitado: boolean; onEscolher: (arquivo: File) => void }) {
  return (
    <label className="flex flex-col gap-1 text-sm text-gray-300 min-w-0">
      {rotulo}
      <input
        type="file"
        accept=".xlsx"
        disabled={desabilitado}
        onChange={(e) => {
          const arquivo = e.target.files?.[0];
          // Limpa para que escolher o mesmo arquivo corrigido dispare de novo.
          e.target.value = "";
          if (arquivo) onEscolher(arquivo);
        }}
        className="w-full min-w-0 text-sm text-gray-400 file:mr-3 file:rounded-[9px] file:border file:border-cyan file:bg-cyan/10 file:px-4 file:py-2 file:text-xs file:text-cyan disabled:opacity-50"
      />
    </label>
  );
}

function Problemas({ lista }: { lista: ProblemaPlanilha[] }) {
  if (lista.length === 0) return null;
  return (
    <Lista
      titulo={`${plural(lista.length, "linha ficou", "linhas ficaram")} de fora`}
      itens={lista.map((p, i) => [`${p.linha}-${i}`, `Linha ${p.linha}: ${texto(p.motivo)}`])}
    />
  );
}

function Lista({ titulo, itens }: { titulo: string; itens: [chave: string, texto: string][] }) {
  return (
    <div className="text-sm">
      <p className="font-semibold text-yellow-300">{titulo}</p>
      <ul tabIndex={0} aria-label={titulo} className="max-h-48 overflow-y-auto list-disc pl-5 text-gray-300">
        {itens.map(([chave, item]) => (
          <li key={chave}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function Contador({ rotulo, vagas }: { rotulo: string; vagas: Vagas }) {
  const acima = vagas.usadas - vagas.limite;
  return (
    <div className={`rounded-md border px-2 py-1.5 ${acima > 0 ? "border-yellow-500 bg-yellow-500/10" : "border-cyan/20"}`}>
      <span className="block text-xs text-gray-400">{rotulo}</span>
      <span className="block font-headline text-lg font-bold">
        {vagas.usadas}/{vagas.limite}
      </span>
      <span className={`block text-xs ${acima > 0 ? "text-yellow-300" : "text-gray-500"}`}>
        {acima > 0 ? `${acima} acima` : acima === 0 ? "cheio" : plural(-acima, "vaga", "vagas")}
      </span>
    </div>
  );
}

interface CandidatoProps {
  c: CandidatoTurma;
  vagas: RespostaTurma["vagas"];
  erro?: string;
  bloqueado: boolean;
  onSalvar: (uuid: string, mudanca: Mudanca) => void;
}

function Candidato({ c, vagas, erro, bloqueado, onSalvar }: CandidatoProps) {
  const salvar = (mudanca: Mudanca) => onSalvar(c.uuid, mudanca);
  const vagasDe = (dia: DiaSemana) => vagas.dias[dia as Exclude<DiaSemana, "SEXTA">];
  const naRobotica = c.horarioRobotica === HORARIO_ROBOTICA || c.contaRobotica === HORARIO_ROBOTICA;
  const acimaNoDia = c.diaAula ? excesso(vagasDe(c.diaAula), true) : 0;
  const acimaNaRobotica = c.robotica && naRobotica ? excesso(vagas.robotica, true) : 0;

  const opcao = (campo: "diaPedido1" | "diaPedido2", rotulo: string, outra: DiaSemana | null) => (
    <label className="flex flex-col gap-1 text-xs text-gray-400 min-w-0">
      {rotulo}
      <select
        value={c[campo] ?? ""}
        disabled={bloqueado}
        onChange={(e) => salvar({ [campo]: (e.target.value || null) as DiaSemana | null })}
        className={SELECT}
      >
        <option value="">Escolher</option>
        {ORDEM_DIAS_SEMANA.map((dia) => (
          <option key={dia} value={dia} disabled={dia === outra}>
            {labelDiaSemana(dia)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <li className={`rounded-md border p-3 flex flex-col gap-3 min-w-0 ${c.soNaReuniao ? "border-yellow-500/60" : "border-cyan/20"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold text-white">{c.nome}</p>
          <p className="text-xs text-gray-400">
            RGM {c.rgm}
            {c.curso ? ` · ${c.curso}` : ""}
            {c.periodo ? ` · ${c.periodo}` : ""}
          </p>
          <p className="flex flex-wrap gap-x-3 text-xs">
            {c.soNaReuniao && <span className="font-semibold text-yellow-300">Só na reunião</span>}
            {c.checkinEm && <span className="font-semibold text-cyan">Check-in</span>}
            {c.conta === "ativa" && <span className="text-cyan">Já tem conta ativa</span>}
            {c.conta === "arquivada" && <span className="text-cyan">Conta arquivada: será reativada</span>}
            {c.conta === null && <span className="text-gray-500">Sem conta</span>}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-200">
          <input
            type="checkbox"
            checked={c.presente}
            disabled={bloqueado}
            onChange={(e) => salvar({ presente: e.target.checked })}
            aria-label={`${c.nome} presente na reunião`}
            className="h-4 w-4 accent-cyan"
          />
          Presente
        </label>
      </div>

      {ignorado(c) && (
        <p className="text-xs text-yellow-300">
          Fica de fora: {MOTIVO_IGNORADO[c.conta as "admin" | "ambigua"]}. Nenhuma conta será criada nem alterada.
        </p>
      )}

      {c.presente && !ignorado(c) && (
        <fieldset className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 min-w-0">
          <legend className="sr-only">Dias de {c.nome}</legend>
          {opcao("diaPedido1", "1ª opção", c.diaPedido2)}
          {opcao("diaPedido2", "2ª opção", c.diaPedido1)}

          <label className="flex flex-col gap-1 text-xs text-gray-400 min-w-0">
            Dia final
            <select
              value={c.diaAula ?? ""}
              disabled={bloqueado}
              onChange={(e) => salvar({ diaAula: (e.target.value || null) as DiaSemana | null })}
              className={SELECT}
            >
              <option value="">A decidir</option>
              {ORDEM_DIAS_SEMANA.map((dia) => {
                const v = vagasDe(dia);
                const passa = excesso(v, c.diaAula === dia);
                return (
                  <option key={dia} value={dia}>
                    {labelDiaSemana(dia)} ({v.usadas}/{v.limite}
                    {passa > 0 ? `, passa ${passa}` : ""})
                  </option>
                );
              })}
            </select>
            {acimaNoDia > 0 && (
              <span className="text-yellow-300">
                {acimaNoDia} acima do limite de {vagasDe(c.diaAula!).limite}.
              </span>
            )}
          </label>

          <div className="flex flex-col gap-1 text-xs text-gray-400 min-w-0">
            <label className="flex items-center gap-2 text-sm text-gray-200">
              <input
                type="checkbox"
                checked={c.robotica}
                disabled={bloqueado}
                onChange={(e) => salvar({ robotica: e.target.checked })}
                className="h-4 w-4 accent-cyan"
              />
              Robótica (sexta, 15h)
            </label>
            {c.conta === "ativa" && (
              <span>Na conta hoje: {c.contaRobotica ? labelHorarioRobotica(c.contaRobotica) : "sem robótica"}.</span>
            )}
            {c.conta === "ativa" && !c.robotica && <span>Desmarcado não muda nada; para tirar a robótica, use a aba Usuários.</span>}
            {c.robotica && c.contaRobotica && c.contaRobotica !== HORARIO_ROBOTICA && (
              <span className="text-yellow-300">Ao confirmar, sai das {labelHorarioRobotica(c.contaRobotica)} e vai para as 15h.</span>
            )}
            {c.robotica &&
              (c.contaRobotica === HORARIO_ROBOTICA && !c.horarioRobotica ? (
                <span>Já está às 15h e continua com a vaga.</span>
              ) : (
                <select
                  aria-label={`Vaga de robótica de ${c.nome}`}
                  value={c.horarioRobotica ?? ""}
                  disabled={bloqueado}
                  onChange={(e) => salvar({ horarioRobotica: (e.target.value || null) as HorarioRobotica | null })}
                  className={SELECT}
                >
                  <option value="">A decidir</option>
                  <option value={HORARIO_ROBOTICA}>
                    {labelHorarioRobotica(HORARIO_ROBOTICA)} ({vagas.robotica.usadas}/{vagas.robotica.limite}
                    {excesso(vagas.robotica, naRobotica) > 0 ? `, passa ${excesso(vagas.robotica, naRobotica)}` : ""})
                  </option>
                </select>
              ))}
            {acimaNaRobotica > 0 && (
              <span className="text-yellow-300">
                {acimaNaRobotica} acima do limite de {vagas.robotica.limite}.
              </span>
            )}
          </div>
        </fieldset>
      )}

      {erro && (
        <p role="alert" className="text-sm text-red-300">
          Não foi salvo: {erro} Confira os valores desta pessoa e marque de novo.
        </p>
      )}
    </li>
  );
}

interface ResumoProps {
  vagas: RespostaTurma["vagas"];
  elegiveis: CandidatoTurma[];
  ignorados: CandidatoTurma[];
  faltaram: number;
  naoSalvos: string[];
  ocupado: boolean;
  incompleto: boolean;
  onCancelar: () => void;
  onConfirmar: () => void;
}

/** O que a confirmacao vai fazer, antes de fazer. */
function Resumo({ vagas, elegiveis, ignorados, faltaram, naoSalvos, ocupado, incompleto, onCancelar, onConfirmar }: ResumoProps) {
  const novas = elegiveis.filter((c) => c.conta === null).length;
  const reativadas = elegiveis.filter((c) => c.conta === "arquivada").length;
  const ativas = elegiveis.filter((c) => c.conta === "ativa");
  const acima = [
    ...ORDEM_DIAS_SEMANA.map((d) => [labelDiaSemana(d), vagas.dias[d as Exclude<DiaSemana, "SEXTA">]] as const),
    ["Robótica", vagas.robotica] as const,
  ].filter(([, v]) => v.usadas > v.limite);

  function mudancaDe(c: CandidatoTurma): string {
    const dia = c.diaAula ? labelDiaSemana(c.diaAula) : "sem dia";
    if (!c.robotica) {
      return c.contaRobotica ? `${dia}; robótica continua às ${labelHorarioRobotica(c.contaRobotica)}` : dia;
    }
    return `${dia}; robótica às 15h`;
  }

  return (
    <div className="flex flex-col gap-4 text-sm text-gray-300 [overflow-wrap:anywhere]">
      <ul className="list-disc pl-5">
        <li>{plural(novas, "conta será criada", "contas serão criadas")}, com senha temporária.</li>
        <li>{plural(reativadas, "conta arquivada será reativada", "contas arquivadas serão reativadas")}, com a senha de antes.</li>
        <li>{plural(ativas.length, "conta ativa será atualizada", "contas ativas serão atualizadas")}.</li>
      </ul>
      {ativas.length > 0 && (
        <Lista titulo="Contas ativas que recebem os dias novos" itens={ativas.map((c) => [c.uuid, `${c.nome}: ${mudancaDe(c)}`])} />
      )}
      {ignorados.length > 0 && (
        <Lista
          titulo="Serão ignorados (e os dados deles na seleção, apagados)"
          itens={ignorados.map((c) => [c.uuid, `${c.nome} (RGM ${c.rgm}): ${MOTIVO_IGNORADO[c.conta as "admin" | "ambigua"]}`])}
        />
      )}
      {acima.length > 0 && (
        <p className="text-yellow-300">
          Acima do limite: {acima.map(([nome, v]) => `${nome} ${v.usadas}/${v.limite}`).join(", ")}.
        </p>
      )}
      {naoSalvos.length > 0 && (
        <p role="alert" className="text-red-300">
          Há mudança que não foi salva em: {naoSalvos.join(", ")}. Cancele e confira antes de confirmar.
        </p>
      )}
      <p className="text-yellow-300">
        Ao concluir, a seleção é encerrada e os dados de quem não virou aluno são apagados
        {faltaram > 0 ? ` (inclusive ${plural(faltaram, "ausente", "ausentes")})` : ""}. As senhas aparecem uma única vez, na
        próxima janela.
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={ocupado} onClick={onCancelar} className={BOTAO_NEUTRO}>
          Cancelar
        </button>
        <button type="button" disabled={ocupado || incompleto} onClick={onConfirmar} className={BOTAO_CIANO}>
          {ocupado ? "Aguarde…" : "Confirmar turma"}
        </button>
      </div>
    </div>
  );
}
