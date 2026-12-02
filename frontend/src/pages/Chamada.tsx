import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import QRCode from "qrcode";
import { api, ApiError, buscarCodigoChamada, fecharChamada, type TipoChamada } from "../lib/api";
import { formatarData } from "../lib/diasSemana";
import { labelHorarioRobotica } from "../lib/horarioRobotica";
import type { Aula, AulaRobotica, CodigoChamada } from "../lib/types";

type Fase = "carregando" | "ativa" | "encerrada" | "offline";

const ANTECEDENCIA_MS = 1000; // pede o codigo novo 1 s antes de vencer
const REPOLL_MS = 5000; // reconsulta o numero de presentes
const RETRY_MS = 3000; // nova tentativa apos falha
const RAIO = 54;
const CIRCUNFERENCIA = 2 * Math.PI * RAIO;

function usaMenosMovimento(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

export function Chamada() {
  const { tipo, uuid } = useParams();
  if ((tipo !== "aula" && tipo !== "robotica") || !uuid) return <Navigate to="/admin" replace />;
  return <TelaoChamada tipo={tipo} uuid={uuid} />;
}

function TelaoChamada({ tipo, uuid }: { tipo: TipoChamada; uuid: string }) {
  const navigate = useNavigate();
  const abaVolta = tipo === "robotica" ? "robotica" : "aulas";

  const [fase, setFase] = useState<Fase>("carregando");
  const [mensagemErro, setMensagemErro] = useState<string | null>(null);
  const [presentes, setPresentes] = useState(0);
  const [janelaMs, setJanelaMs] = useState(20000);
  const [qrSrc, setQrSrc] = useState<string | null>(null);
  const [restanteMs, setRestanteMs] = useState(0);
  const [titulo, setTitulo] = useState("");
  const [encerrando, setEncerrando] = useState(false);
  const [erroEncerrar, setErroEncerrar] = useState<string | null>(null);
  const menosMovimento = useRef(usaMenosMovimento()).current;

  // Estado do ciclo fora do render: os timers nao dependem de closures velhas.
  const ciclo = useRef({
    ativo: true,
    emVoo: false,
    expiraMs: 0, // instante local em que o codigo atual vence
    ultimoSucesso: 0,
    proximaTentativa: 0,
    temCodigo: false,
    encerrada: false,
    qrSeq: 0,
  });

  const desenharQr = useCallback(async (url: string) => {
    const c = ciclo.current;
    const seq = ++c.qrSeq;
    try {
      const src = await QRCode.toDataURL(url, {
        errorCorrectionLevel: "M",
        margin: 4,
        width: 720,
        color: { dark: "#000000", light: "#ffffff" },
      });
      if (c.ativo && seq === c.qrSeq) setQrSrc(src);
    } catch {
      if (c.ativo && seq === c.qrSeq) setQrSrc(null);
    }
  }, []);

  const buscar = useCallback(async () => {
    const c = ciclo.current;
    if (c.emVoo || c.encerrada || !c.ativo) return;
    c.emVoo = true;
    try {
      const dados: CodigoChamada = await buscarCodigoChamada(tipo, uuid);
      if (!c.ativo) return;
      const recebidoEm = Date.now();
      // O tempo restante vem so do relogio do servidor (expiraEm - agora); o relogio local apenas
      // mede o que passa depois do recebimento (a demora da rede encurta o prazo, nunca o alonga).
      const restante = Date.parse(dados.expiraEm) - Date.parse(dados.agora);
      c.expiraMs = recebidoEm + restante;
      c.ultimoSucesso = recebidoEm;
      c.proximaTentativa = 0;
      c.temCodigo = true;
      setJanelaMs(dados.janelaSegundos * 1000);
      setPresentes(dados.presentes);
      setMensagemErro(null);
      setFase("ativa");
      setRestanteMs(restante);
      void desenharQr(dados.url);
    } catch (e) {
      if (!c.ativo) return;
      c.temCodigo = false;
      c.qrSeq++;
      setQrSrc(null);
      if (e instanceof ApiError && e.status === 409) {
        c.encerrada = true;
        setFase("encerrada");
      } else {
        c.proximaTentativa = Date.now() + RETRY_MS;
        setMensagemErro(e instanceof ApiError ? "Não foi possível atualizar o código. Tentando de novo…" : null);
        setFase("offline");
      }
    } finally {
      c.emVoo = false;
    }
  }, [tipo, uuid, desenharQr]);

  // Laco principal: um unico intervalo, sem pedidos sobrepostos.
  useEffect(() => {
    const c = ciclo.current;
    c.ativo = true;
    void buscar();
    const id = window.setInterval(() => {
      if (c.encerrada) return;
      const agora = Date.now();
      if (c.temCodigo) {
        const restante = c.expiraMs - agora;
        setRestanteMs(Math.max(0, restante));
        if (restante <= 0) {
          // Nunca deixa um QR vencido na tela.
          c.temCodigo = false;
          c.qrSeq++;
          setQrSrc(null);
        }
        if (restante <= ANTECEDENCIA_MS || agora - c.ultimoSucesso >= REPOLL_MS) void buscar();
      } else if (agora >= c.proximaTentativa) {
        void buscar();
      }
    }, 250);
    return () => {
      c.ativo = false;
      c.qrSeq++;
      window.clearInterval(id);
    };
  }, [buscar]);

  // Data/horario da aula (opcional: se falhar, o telao segue funcionando).
  useEffect(() => {
    let vivo = true;
    const caminho = tipo === "robotica" ? `/aulas-robotica/${uuid}` : `/aulas/${uuid}`;
    api
      .get<Aula | AulaRobotica>(caminho)
      .then((a) => {
        if (!vivo) return;
        const data = formatarData(a.dataAula);
        setTitulo("horario" in a ? `Robótica, ${data} às ${labelHorarioRobotica(a.horario)}` : `Aula de ${data}`);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [tipo, uuid]);

  async function encerrar() {
    setErroEncerrar(null);
    setEncerrando(true);
    try {
      await fecharChamada(tipo, uuid);
      ciclo.current.encerrada = true;
      navigate(`/admin?aba=${abaVolta}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        ciclo.current.encerrada = true;
        navigate(`/admin?aba=${abaVolta}`);
        return;
      }
      setErroEncerrar(e instanceof ApiError ? e.message : "Sem conexão. Não foi possível encerrar a chamada.");
      setEncerrando(false);
    }
  }

  const fracao = janelaMs > 0 ? Math.min(1, restanteMs / janelaMs) : 0;
  const segundos = Math.ceil(restanteMs / 1000);

  return (
    <div className="min-h-screen bg-black text-white flex flex-col items-center justify-between gap-6 px-4 py-6 sm:py-8">
      <header className="w-full max-w-5xl flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
        <div>
          <p className="text-sm sm:text-lg text-gray-300">{titulo || "Chamada"}</p>
          <h1 className="font-headline text-2xl sm:text-4xl font-bold">Escaneie para marcar presença</h1>
        </div>
        <p className="font-headline text-3xl sm:text-5xl font-bold tabular-nums" role="status" aria-live="polite">
          {presentes} {presentes === 1 ? "presente" : "presentes"}
        </p>
      </header>

      <main className="flex flex-col items-center gap-5 w-full">
        {fase === "encerrada" ? (
          <p role="status" className="font-headline text-3xl sm:text-5xl font-bold text-center py-20">
            Chamada encerrada
          </p>
        ) : fase === "ativa" && qrSrc ? (
          <div className="w-full max-w-[min(90vw,65vh)] aspect-square">
            <img src={qrSrc} alt="QR code da chamada" className="w-full h-full rounded-lg bg-white" />
          </div>
        ) : (
          <p role="status" className="text-xl sm:text-3xl text-center py-20 text-gray-200">
            {fase === "offline" ? (mensagemErro ?? "Sem conexão. Tentando de novo…") : "Carregando…"}
          </p>
        )}

        {fase === "ativa" && qrSrc && (
          <div className="flex items-center gap-4">
            <svg viewBox="0 0 120 120" className="w-16 h-16 sm:w-24 sm:h-24 -rotate-90" aria-hidden="true">
              <circle cx="60" cy="60" r={RAIO} fill="none" stroke="#333" strokeWidth="10" />
              <circle
                cx="60"
                cy="60"
                r={RAIO}
                fill="none"
                stroke="#3fd9b0"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={CIRCUNFERENCIA}
                strokeDashoffset={menosMovimento ? 0 : CIRCUNFERENCIA * (1 - fracao)}
              />
            </svg>
            <p className="text-lg sm:text-2xl text-gray-200">
              O código muda em <strong className="tabular-nums text-white">{segundos} s</strong>
            </p>
          </div>
        )}
      </main>

      <footer className="flex flex-col items-center gap-2">
        {erroEncerrar && (
          <p role="alert" className="text-red-300 text-sm">
            {erroEncerrar}
          </p>
        )}
        {fase === "encerrada" ? (
          <button
            onClick={() => navigate(`/admin?aba=${abaVolta}`)}
            className="border-2 border-white text-white px-6 py-3 text-base sm:text-xl rounded hover:bg-white hover:text-black transition-colors"
          >
            Voltar ao painel
          </button>
        ) : (
          <button
            onClick={encerrar}
            disabled={encerrando}
            className="border-2 border-yellow-400 text-yellow-300 px-6 py-3 text-base sm:text-xl rounded hover:bg-yellow-400 hover:text-black transition-colors disabled:opacity-60"
          >
            {encerrando ? "Encerrando…" : "Encerrar chamada"}
          </button>
        )}
      </footer>
    </div>
  );
}
