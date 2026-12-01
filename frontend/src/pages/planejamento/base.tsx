// Peças compartilhadas das telas de planejamento: contexto, rótulos,
// datas, componentes básicos e um formulário genérico em modal.
import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Modal } from "../../components/Modal";
import { Icone } from "../../components/Icone";
import { ApiError } from "../../lib/api";
import type { Estado } from "./tipos";

interface Contexto {
  estado: Estado;
  /** Executa uma alteração, recarrega os dados e mostra o resultado. Devolve false se falhar. */
  executar: (acao: () => Promise<unknown>, sucesso?: string) => Promise<boolean>;
}
export const PlanejamentoContexto = createContext<Contexto | null>(null);
export function usePlanejamento(): Contexto {
  const c = useContext(PlanejamentoContexto);
  if (!c) throw new Error("usePlanejamento fora do PlanejamentoContexto");
  return c;
}

export const mensagemDeErro = (e: unknown) => {
  if (!(e instanceof ApiError)) return "Falha na operação.";
  const campos = (e.detalhes as { fieldErrors?: Record<string, string[]> } | undefined)?.fieldErrors;
  const detalhes = Object.entries(campos ?? {}).map(([c, m]) => `${c}: ${m.join(", ")}`);
  return detalhes.length ? `${e.message} ${detalhes.join("; ")}` : e.message;
};

// ---------- rótulos ----------
export type Opcoes = Record<string, string>;
export const STATUS_AULA: Opcoes = { planejada: "Planejada", em_andamento: "Em andamento", realizada: "Realizada", adiada: "Adiada", cancelada: "Cancelada" };
export const STATUS_ATIVIDADE: Opcoes = { a_planejar: "A planejar", planejada: "Planejada", em_execucao: "Em execução", concluida: "Concluída", nao_realizada: "Não realizada" };
export const STATUS_MODULO: Opcoes = { planejamento: "Em planejamento", em_andamento: "Em andamento", concluido: "Concluído", pausado: "Pausado" };
export const TIPOS_ITEM: Opcoes = { aula: "Aula", pratica: "Prática", revisao: "Revisão", extra: "Extra", avaliacao: "Avaliação" };
export const TIPOS_COMPROMISSO: Opcoes = { reuniao: "Reunião", coleta: "Coleta", entrega: "Entrega", outro: "Outro" };
export const TIPOS_MATERIAL: Opcoes = { apresentacao: "Apresentação", documento: "Documento", planilha: "Planilha", imagem: "Imagem", video: "Vídeo", outro: "Outro" };
export const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

// ---------- datas (texto AAAA-MM-DD) ----------
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const hoje = () => iso(new Date());
export const deIso = (s: string) => new Date(`${s}T12:00:00`);
export const somarDias = (s: string, n: number) => { const d = deIso(s); d.setDate(d.getDate() + n); return iso(d); };
export const dataBr = (s: string | null) => (s ? s.split("-").reverse().join("/") : "—");
export const faixaHoraria = (inicio: string | null, fim: string | null) => [inicio, fim].filter(Boolean).join("–");

// ---------- componentes ----------
export function Botao({ children, onClick, tipo = "button", variante = "cyan", desativado, titulo }: {
  children: ReactNode; onClick?: () => void; tipo?: "button" | "submit"; variante?: "cyan" | "vermelho" | "neon"; desativado?: boolean; titulo?: string;
}) {
  const cores = {
    cyan: "bg-cyan/10 text-ice border-cyan/35 hover:bg-cyan/20 hover:border-cyan",
    neon: "btn-neon-fill border-transparent text-white",
    vermelho: "bg-red-500/10 text-red-200 border-red-500/40 hover:bg-red-500/25",
  }[variante];
  return (
    <button type={tipo} onClick={onClick} disabled={desativado} title={titulo} aria-label={titulo}
      className={`${cores} text-sm font-semibold px-3 py-1.5 border transition-colors rounded-[9px] disabled:opacity-40 disabled:pointer-events-none print:hidden`}>
      <span>{children}</span>
    </button>
  );
}

export function Cartao({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`cartao p-4 ${className}`}>{children}</div>;
}

/** Título de uma seção dentro da página. */
export function Titulo({ children, acoes, icone }: { children: ReactNode; acoes?: ReactNode; icone?: string }) {
  return (
    <div className="flex justify-between items-center gap-3 flex-wrap">
      <h2 className="flex items-center gap-2 font-sub text-lg text-ice">
        {icone && <Icone nome={icone} className="text-[20px] text-cyan" />}
        {children}
      </h2>
      <div className="flex gap-2 flex-wrap">{acoes}</div>
    </div>
  );
}

export const Vazio = ({ children }: { children: ReactNode }) => (
  <p className="p-5 text-center text-gray-500 text-sm border border-dashed border-cyan/20 rounded-xl">{children}</p>
);

export const Etiqueta = ({ children, cor }: { children: ReactNode; cor?: string }) => (
  <span className="inline-block whitespace-nowrap text-xs font-semibold border border-cyan/30 rounded-full px-2.5 py-0.5 text-gray-300"
    style={cor ? { borderColor: cor, color: cor } : undefined}>
    {children}
  </span>
);

const COR_DA_SITUACAO: Record<string, string> = {
  planejada: "#4fb4ec", planejamento: "#a3b5b0", a_planejar: "#a3b5b0",
  em_andamento: "#3fd0e0", em_execucao: "#3fd0e0",
  realizada: "#22d3a6", concluida: "#22d3a6", concluido: "#22d3a6",
  adiada: "#f0b450", pausado: "#f0b450",
  cancelada: "#ff7a7a", nao_realizada: "#ff7a7a",
};

/** Status com bolinha colorida; a cor repete o texto, não o substitui. */
export function Situacao({ valor, opcoes }: { valor: string; opcoes: Record<string, string> }) {
  const cor = COR_DA_SITUACAO[valor] ?? "#a3b5b0";
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold rounded-full border px-2.5 py-0.5"
      style={{ color: cor, borderColor: `${cor}66`, backgroundColor: `${cor}1f` }}>
      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: cor }} />
      {opcoes[valor] ?? valor}
    </span>
  );
}

/** Abre o formulário quando se chega pela URL com ?novo=<valor> (botão "Novo" do topo). */
export function useNovo(valor: string, abrir: () => void) {
  const [params, setParams] = useSearchParams();
  const pedido = params.get("novo") === valor;
  useEffect(() => {
    if (!pedido) return;
    abrir();
    const resto = new URLSearchParams(params);
    resto.delete("novo");
    setParams(resto, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedido]);
}

export const campoClasse = "w-full bg-black/35 border border-cyan/30 rounded-[9px] px-3 py-2 text-sm text-ice focus:border-cyan focus:outline-none";

export function Selecao({ valor, onChange, opcoes, vazio, rotulo }: {
  valor: string; onChange: (v: string) => void; opcoes: Opcoes; vazio?: string; rotulo: string;
}) {
  return (
    <select aria-label={rotulo} value={valor} onChange={(e) => onChange(e.target.value)} className={`${campoClasse} !w-auto print:hidden`}>
      {vazio !== undefined && <option value="">{vazio}</option>}
      {Object.entries(opcoes).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  );
}

export const opcoesDe = <T extends { id: number }>(lista: T[], rotulo: (t: T) => string): Opcoes =>
  Object.fromEntries(lista.map((t) => [String(t.id), rotulo(t)]));

// ---------- formulário genérico ----------
export interface Campo {
  nome: string;
  rotulo: string;
  tipo?: "texto" | "area" | "data" | "hora" | "numero" | "cor" | "selecao" | "marcar" | "varios" | "arquivo";
  opcoes?: Opcoes;
  /** Em "selecao": o valor é um id numérico (vazio vira null). */
  idNumerico?: boolean;
  obrigatorio?: boolean;
  dica?: string;
}

export type Valores = Record<string, any>;

function paraEnvio(campo: Campo, v: any) {
  if (campo.tipo === "numero") return v === "" || v == null ? null : Number(v);
  if (campo.tipo === "selecao" && campo.idNumerico) return v ? Number(v) : null;
  if (campo.tipo === "data" || campo.tipo === "hora") return v || null;
  if (campo.tipo === "marcar") return Boolean(v);
  if (campo.tipo === "varios") return (v ?? []).map(Number);
  if (campo.tipo === "arquivo") return v ?? undefined;
  return v ?? "";
}

export function Formulario({ titulo, campos, inicial, onSalvar, onFechar, textoSalvar = "Salvar" }: {
  titulo: string; campos: Campo[]; inicial: Valores; textoSalvar?: string;
  onSalvar: (valores: Valores) => Promise<boolean>; onFechar: () => void;
}) {
  const [valores, setValores] = useState<Valores>(inicial);
  const [salvando, setSalvando] = useState(false);
  const mudar = (nome: string, v: unknown) => setValores((a) => ({ ...a, [nome]: v }));

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setSalvando(true);
    const corpo = Object.fromEntries(campos.map((c) => [c.nome, paraEnvio(c, valores[c.nome])]));
    if (await onSalvar(corpo)) onFechar();
    else setSalvando(false);
  }

  return (
    <Modal aberto onFechar={onFechar} titulo={titulo}>
      <form onSubmit={enviar} className="flex flex-col gap-3 text-left">
        {campos.map((c) => {
          // "varios" já tem um rótulo por opção: rótulo dentro de rótulo é inválido.
          const Caixa = c.tipo === "varios" ? "div" : "label";
          return (
          <Caixa key={c.nome} className="flex flex-col gap-1">
            <span className="text-sm font-semibold text-gray-400">{c.rotulo}</span>
            <Entrada campo={c} valor={valores[c.nome]} onChange={(v) => mudar(c.nome, v)} />
            {c.dica && <span className="text-xs text-gray-500">{c.dica}</span>}
          </Caixa>
          );
        })}
        <div className="flex justify-end gap-2 mt-2">
          <Botao onClick={onFechar}>Cancelar</Botao>
          <Botao tipo="submit" variante="neon" desativado={salvando}>{salvando ? "Salvando…" : textoSalvar}</Botao>
        </div>
      </form>
    </Modal>
  );
}

function Entrada({ campo, valor, onChange }: { campo: Campo; valor: any; onChange: (v: unknown) => void }) {
  const comum = { className: campoClasse, required: campo.obrigatorio };
  switch (campo.tipo) {
    case "area":
      return <textarea {...comum} rows={4} value={valor ?? ""} onChange={(e) => onChange(e.target.value)} />;
    case "selecao":
      return (
        <select {...comum} value={valor ?? ""} onChange={(e) => onChange(e.target.value)}>
          {!campo.obrigatorio && <option value="">—</option>}
          {Object.entries(campo.opcoes ?? {}).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
      );
    case "marcar":
      return <input type="checkbox" className="w-4 h-4 accent-[#00d4ff]" checked={Boolean(valor)} onChange={(e) => onChange(e.target.checked)} />;
    case "varios": {
      const marcados: string[] = (valor ?? []).map(String);
      return (
        <div className="max-h-32 overflow-y-auto border border-cyan/20 rounded p-2 flex flex-col gap-1">
          {Object.entries(campo.opcoes ?? {}).length === 0 && <span className="text-xs text-gray-500">Nada cadastrado.</span>}
          {Object.entries(campo.opcoes ?? {}).map(([v, t]) => (
            <label key={v} className="flex items-center gap-2 text-sm text-gray-300">
              <input type="checkbox" className="accent-[#00d4ff]" checked={marcados.includes(v)}
                onChange={(e) => onChange(e.target.checked ? [...marcados, v] : marcados.filter((x) => x !== v))} />
              {t}
            </label>
          ))}
        </div>
      );
    }
    case "arquivo":
      return <input type="file" className={campoClasse} onChange={(e) => onChange(e.target.files?.[0])} />;
    default: {
      const tipos = { data: "date", hora: "time", numero: "number", cor: "color", texto: "text" } as const;
      return <input {...comum} type={tipos[campo.tipo ?? "texto"]} value={valor ?? ""} onChange={(e) => onChange(e.target.value)} />;
    }
  }
}
