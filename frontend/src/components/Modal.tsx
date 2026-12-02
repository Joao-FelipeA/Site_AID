import type { ReactNode } from "react";

interface ModalProps {
  aberto: boolean;
  onFechar: () => void;
  titulo: string;
  corTitulo?: string;
  children: ReactNode;
  /** false: clique no fundo nao fecha (so o botao de fechar). */
  fecharAoClicarFora?: boolean;
}

export function Modal({ aberto, onFechar, titulo, corTitulo = "text-cyan", children, fecharAoClicarFora = true }: ModalProps) {
  if (!aberto) return null;

  return (
    <div
      className="anim-aparecer fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={(evento) => {
        if (fecharAoClicarFora && evento.target === evento.currentTarget) onFechar();
      }}
    >
      <div className="anim-modal bg-panel border border-cyan/35 rounded-2xl p-6 w-full max-w-lg shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-4">
          <h4 className={`font-sub text-lg ${corTitulo}`}>{titulo}</h4>
          <button type="button" aria-label="Fechar" onClick={onFechar} className="text-gray-500 hover:text-white text-lg leading-none">
            &times;
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
