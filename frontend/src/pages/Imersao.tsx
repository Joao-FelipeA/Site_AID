import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Banner } from "../components/Banner";
import { Layout } from "../components/Layout";
import { api, ApiError } from "../lib/api";
import { labelDiaSemana, ORDEM_DIAS_SEMANA } from "../lib/diasSemana";
import { acentuar, errosPorCampo } from "../lib/erros";
import { soNumeros } from "../lib/rgm";

// O passe dura so a aba (5 min no servidor); o recibo fica para mostrar o link de novo.
const PASSE = "aid_imersao_passe";
const RECIBO = "aid_imersao_recibo";

function guardado(onde: "session" | "local", chave: string): string | null {
  try {
    return (onde === "local" ? localStorage : sessionStorage).getItem(chave);
  } catch {
    return null;
  }
}

function guardar(onde: "session" | "local", chave: string, valor: string | null): void {
  try {
    const caixa = onde === "local" ? localStorage : sessionStorage;
    if (valor === null) caixa.removeItem(chave);
    else caixa.setItem(chave, valor);
  } catch {
    /* navegacao privada: so perde o "mostrar de novo" */
  }
}

const SERVIDOR: [string, string][] = [
  ["O check-in nao esta aberto", "O check-in não está aberto"],
  ["Escaneie o QR do telao", "Escaneie o QR do telão"],
  ["Presenca ja confirmada", "Presença já confirmada"],
  ["opcao", "opção"],
];

function mensagem(e: unknown): string {
  if (!(e instanceof ApiError)) return "Sem conexão. Tente de novo.";
  const campos = Object.values(errosPorCampo(e));
  return SERVIDOR.reduce((texto, [de, para]) => texto.replace(de, para), acentuar(campos.join(" ") || e.message));
}

interface Confirmado {
  nome: string;
  linkGrupo: string | null;
}

const CAMPO = "w-full rounded-[10px] border border-cyan/30 bg-black/35 px-3.5 py-2.5 text-ice focus:border-cyan focus:outline-none";
const BOTAO = "btn-neon-fill w-full rounded-[10px] px-5 py-2.5 font-semibold disabled:opacity-60";

export function Imersao() {
  const [params, setParams] = useSearchParams();
  const [passe, setPasse] = useState<string | null>(() => guardado("session", PASSE));
  const [confirmado, setConfirmado] = useState<Confirmado | null>(null);
  const [rgm, setRgm] = useState("");
  const [pessoa, setPessoa] = useState<{ nome: string; pedirTelefone: boolean } | null>(null);
  const [dia1, setDia1] = useState("");
  const [dia2, setDia2] = useState("");
  const [robotica, setRobotica] = useState(false);
  const [telefone, setTelefone] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(true);
  // O codigo da URL so e trocado por um passe uma vez.
  const codigo = useRef(params.get("c"));

  useEffect(() => {
    async function preparar() {
      const recibo = guardado("local", RECIBO);
      if (recibo) {
        try {
          setConfirmado(await api.post<Confirmado>("/imersao/recibo", { recibo }));
        } catch (e) {
          if (e instanceof ApiError && e.status === 404) guardar("local", RECIBO, null);
        }
      }
      if (codigo.current) {
        const c = codigo.current;
        codigo.current = null;
        try {
          const r = await api.post<{ passe: string }>("/imersao/entrar", { codigo: c });
          guardar("session", PASSE, r.passe);
          setPasse(r.passe);
          setParams({}, { replace: true });
        } catch (e) {
          setErro(mensagem(e));
        }
      }
      setOcupado(false);
    }
    void preparar();
  }, []);

  function recomecar() {
    setPessoa(null);
    setRgm("");
    setDia1("");
    setDia2("");
    setRobotica(false);
    setTelefone("");
    setErro(null);
  }

  async function enviar(acao: () => Promise<void>) {
    setErro(null);
    setOcupado(true);
    try {
      await acao();
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) {
        guardar("session", PASSE, null);
        setPasse(null);
        setPessoa(null);
      }
      setErro(mensagem(e));
    } finally {
      setOcupado(false);
    }
  }

  const buscar = (evento: FormEvent) => {
    evento.preventDefault();
    void enviar(async () => setPessoa(await api.post("/imersao/buscar", { passe, rgm })));
  };

  const confirmar = (evento: FormEvent) => {
    evento.preventDefault();
    void enviar(async () => {
      const r = await api.post<Confirmado & { recibo: string }>("/imersao/confirmar", {
        passe,
        rgm,
        diaPedido1: dia1,
        diaPedido2: dia2,
        robotica,
        ...(telefone.trim() ? { telefone: telefone.trim() } : {}),
      });
      guardar("local", RECIBO, r.recibo);
      recomecar();
      setConfirmado(r);
    });
  };

  const diaSelect = (rotulo: string, valor: string, mudar: (v: string) => void, outro: string) => (
    <label className="flex flex-col gap-1 text-sm text-gray-300">
      {rotulo}
      <select required value={valor} onChange={(e) => mudar(e.target.value)} className={CAMPO}>
        <option value="">Escolha</option>
        {ORDEM_DIAS_SEMANA.map((d) => (
          <option key={d} value={d} disabled={d === outro}>
            {labelDiaSemana(d)}
          </option>
        ))}
      </select>
    </label>
  );

  let conteudo: ReactNode;
  if (confirmado) {
    conteudo = (
      <div className="flex flex-col gap-4 text-center">
        <p role="status" className="text-lg text-ice">
          Presença confirmada para <strong>{confirmado.nome}</strong>
        </p>
        {confirmado.linkGrupo && (
          <a href={confirmado.linkGrupo} target="_blank" rel="noreferrer" className={BOTAO}>
            <span>Entrar no grupo do WhatsApp</span>
          </a>
        )}
        {passe && (
          <button
            type="button"
            className="text-sm text-cyan underline"
            onClick={() => {
              guardar("local", RECIBO, null);
              setConfirmado(null);
            }}
          >
            Confirmar outra pessoa neste celular
          </button>
        )}
      </div>
    );
  } else if (!passe) {
    conteudo = <p className="text-center text-gray-300">{ocupado ? "Abrindo…" : "Escaneie o QR code do telão para começar."}</p>;
  } else if (!pessoa) {
    conteudo = (
      <form onSubmit={buscar} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm text-gray-300">
          Seu RGM
          <input required inputMode="numeric" maxLength={40} value={rgm} onChange={(e) => setRgm(soNumeros(e.target.value))} className={CAMPO} />
        </label>
        <button type="submit" disabled={ocupado || !rgm} className={BOTAO}>
          <span>Continuar</span>
        </button>
      </form>
    );
  } else {
    conteudo = (
      <form onSubmit={confirmar} className="flex flex-col gap-3">
        <p className="text-ice">
          Você é <strong>{pessoa.nome}</strong>?{" "}
          <button type="button" className="text-sm text-cyan underline" onClick={recomecar}>
            Não sou eu
          </button>
        </p>
        {diaSelect("1ª opção de dia", dia1, setDia1, dia2)}
        {diaSelect("2ª opção de dia", dia2, setDia2, dia1)}
        <label className="flex items-center gap-2 text-sm text-gray-300">
          <input type="checkbox" checked={robotica} onChange={(e) => setRobotica(e.target.checked)} className="h-4 w-4 accent-[#00d4ff]" />
          Quero robótica (sexta-feira, 15h)
        </label>
        {pessoa.pedirTelefone && (
          <label className="flex flex-col gap-1 text-sm text-gray-300">
            Telefone com WhatsApp (opcional)
            <input type="tel" autoComplete="tel" maxLength={20} value={telefone} onChange={(e) => setTelefone(e.target.value)} className={CAMPO} />
          </label>
        )}
        <button type="submit" disabled={ocupado} className={BOTAO}>
          <span>{ocupado ? "Enviando…" : "Confirmar presença"}</span>
        </button>
      </form>
    );
  }

  return (
    <Layout publica>
      <div className="cartao flex flex-col gap-4 p-5">
        <h1 className="text-center font-headline text-2xl font-semibold text-ice">Check-in da imersão</h1>
        {conteudo}
      </div>
      <Banner texto={erro} />
    </Layout>
  );
}
