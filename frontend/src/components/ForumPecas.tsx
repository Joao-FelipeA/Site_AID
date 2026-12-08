import { Link } from "react-router-dom";
import { Modal } from "./Modal";
import { EntrarComGoogle } from "./EntrarComGoogle";
import { REGRAS_DO_FORUM } from "../lib/forum";
import type { ForumAutor } from "../lib/types";

export const BOTAO = "rounded-[9px] px-4 py-2 text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
export const BOTAO_CIANO = `${BOTAO} bg-cyan/10 border border-cyan text-cyan hover:bg-cyan hover:text-black`;
export const BOTAO_NEUTRO = `${BOTAO} border border-[var(--linha-forte)] text-gray-300 hover:bg-white/10`;
export const BOTAO_PERIGO = `${BOTAO} bg-red-900/30 border border-red-700 text-red-400 hover:bg-red-700 hover:text-white`;
export const CAMPO =
  "mt-1 w-full rounded-lg border border-[var(--linha-forte)] bg-sunken px-3 py-2 text-ice focus:outline-2 focus:outline-cyan";

/** Visitante: so o convite, sem nenhuma chamada ao forum. */
export function ConviteLogin() {
  return (
    <div className="cartao p-6 flex flex-col gap-3 items-start">
      <p className="text-ice">O fórum é só para quem tem conta no Projeto AID. Entre para ler e participar das conversas.</p>
      <Link to="/login" className={`${BOTAO_CIANO} inline-block`}>
        Entrar
      </Link>
      <EntrarComGoogle />
    </div>
  );
}

export function NomeAutor({ autor }: { autor: ForumAutor }) {
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0">
      <span className="truncate text-ice">{autor.nome}</span>
      {autor.admin && (
        <span className="shrink-0 rounded-full border border-cyan/40 bg-cyan/10 px-2 py-0.5 text-[0.7rem] text-cyan">Admin</span>
      )}
    </span>
  );
}

export function Contador({ valor, limite }: { valor: number; limite: number }) {
  return (
    <span className={`text-xs ${valor > limite ? "text-red-300" : "text-gray-500"}`}>
      {valor}/{limite}
    </span>
  );
}

interface PaginacaoProps {
  pagina: number;
  totalPaginas: number;
  onIr: (pagina: number) => void;
  desabilitado?: boolean;
}

export function Paginacao({ pagina, totalPaginas, onIr, desabilitado }: PaginacaoProps) {
  if (totalPaginas <= 1) return null;
  return (
    <nav aria-label="Paginação" className="flex items-center justify-between gap-3">
      <button type="button" className={BOTAO_NEUTRO} disabled={desabilitado || pagina <= 1} onClick={() => onIr(pagina - 1)}>
        Anterior
      </button>
      <span className="text-sm text-gray-400">
        Página {pagina} de {totalPaginas}
      </span>
      <button
        type="button"
        className={BOTAO_NEUTRO}
        disabled={desabilitado || pagina >= totalPaginas}
        onClick={() => onIr(pagina + 1)}
      >
        Próxima
      </button>
    </nav>
  );
}

/** Regras de uso, mostradas antes da primeira mensagem de cada pessoa. */
export function RegrasModal({ aberto, onFechar, onAceitar }: { aberto: boolean; onFechar: () => void; onAceitar: () => void }) {
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Regras do fórum" fecharAoClicarFora={false}>
      <p className="text-gray-300 mb-2">Antes da sua primeira mensagem, combine com a gente:</p>
      <ul className="list-disc pl-5 text-gray-300 flex flex-col gap-1.5 mb-4">
        {REGRAS_DO_FORUM.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <div className="flex justify-end gap-2">
        <button type="button" className={BOTAO_NEUTRO} onClick={onFechar}>
          Cancelar
        </button>
        <button type="button" className={BOTAO_CIANO} onClick={onAceitar}>
          Li e aceito
        </button>
      </div>
    </Modal>
  );
}
