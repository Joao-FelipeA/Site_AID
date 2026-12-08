import { useEffect, useId, useRef, useState, type ReactNode } from "react";

interface ModalProps {
  aberto: boolean;
  onFechar: () => void;
  titulo: string;
  corTitulo?: string;
  children: ReactNode;
  /** false: clique no fundo e Escape nao fecham (so os botoes). */
  fecharAoClicarFora?: boolean;
}

const FOCAVEIS =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, iframe, [tabindex]:not([tabindex="-1"])';

/** Modais abertos, na ordem em que abriram: so o ultimo responde ao teclado. */
const pilha: HTMLElement[] = [];

export function Modal({ aberto, ...resto }: ModalProps) {
  return aberto ? <ModalAberto {...resto} /> : null;
}

function ModalAberto({
  onFechar,
  titulo,
  corTitulo = "text-cyan",
  children,
  fecharAoClicarFora = true,
}: Omit<ModalProps, "aberto">) {
  const idTitulo = useId();
  const dialogo = useRef<HTMLDivElement>(null);
  // Lido durante a renderizacao: um campo com autoFocus pega o foco antes dos efeitos.
  const [anterior] = useState(() => document.activeElement as HTMLElement | null);
  const opcoes = useRef({ onFechar, fecharAoClicarFora });
  opcoes.current = { onFechar, fecharAoClicarFora };

  useEffect(() => {
    const caixa = dialogo.current;
    if (!caixa) return;
    pilha.push(caixa);
    const focaveis = () => Array.from(caixa.querySelectorAll<HTMLElement>(FOCAVEIS)).filter((el) => el.getClientRects().length > 0);
    if (!caixa.contains(document.activeElement)) (focaveis()[0] ?? caixa).focus();

    function tecla(e: KeyboardEvent) {
      if (!caixa || pilha[pilha.length - 1] !== caixa) return;
      if (e.key === "Escape") {
        if (opcoes.current.fecharAoClicarFora && !e.defaultPrevented && !e.isComposing) {
          e.preventDefault();
          opcoes.current.onFechar();
        }
        return;
      }
      if (e.key !== "Tab") return;
      const itens = focaveis();
      const atual = document.activeElement as HTMLElement;
      const primeiro = itens[0];
      const ultimo = itens[itens.length - 1];
      const fora = !caixa.contains(atual) || atual === caixa;
      if (!primeiro) {
        e.preventDefault();
        caixa.focus();
      } else if (e.shiftKey && (fora || atual === primeiro)) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && (fora || atual === ultimo)) {
        e.preventDefault();
        primeiro.focus();
      }
    }
    document.addEventListener("keydown", tecla);

    return () => {
      document.removeEventListener("keydown", tecla);
      pilha.splice(pilha.lastIndexOf(caixa), 1);
      // Depois que o React terminar: so devolve o foco se este modal saiu mesmo da
      // tela e se nao ha outro modal aberto que ficaria sem o foco.
      queueMicrotask(() => {
        const topo = pilha[pilha.length - 1];
        if (!caixa.isConnected && anterior?.isConnected && (!topo || topo.contains(anterior))) anterior.focus();
      });
    };
  }, [anterior]);

  return (
    <div
      className="anim-aparecer fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={(evento) => {
        if (fecharAoClicarFora && evento.target === evento.currentTarget) onFechar();
      }}
    >
      <div
        ref={dialogo}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        tabIndex={-1}
        className="anim-modal bg-panel border border-cyan/35 rounded-2xl p-6 w-full max-w-lg shadow-xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex justify-between items-center mb-4">
          <h4 id={idTitulo} className={`font-sub text-lg ${corTitulo}`}>
            {titulo}
          </h4>
          <button type="button" aria-label="Fechar" onClick={onFechar} className="text-gray-500 hover:text-white text-lg leading-none">
            &times;
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
