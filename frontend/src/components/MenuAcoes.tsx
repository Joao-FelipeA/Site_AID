import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface ItemMenu {
  rotulo: string;
  ao: () => void;
  perigo?: boolean;
  aviso?: boolean;
}

/** Botão "Ações" com o menu das ações menos frequentes. Posição fixa para não ser cortado pela rolagem da tabela. */
export function MenuAcoes({ nome, itens }: { nome: string; itens: ItemMenu[] }) {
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
