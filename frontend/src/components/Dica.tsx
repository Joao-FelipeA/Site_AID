import { useId, useState } from "react";
import { Icone } from "./Icone";

/**
 * Ícone de ajuda que funciona no toque, no teclado e com o mouse: o texto só
 * aparece com o `title` do navegador no mouse, e isso não existe no celular.
 */
export function Dica({ rotulo, texto }: { rotulo: string; texto: string }) {
  const [aberta, setAberta] = useState(false);
  const id = useId();

  return (
    <span className="relative inline-flex" onMouseLeave={() => setAberta(false)}>
      <button
        type="button"
        aria-label={`Ajuda: ${rotulo}`}
        aria-expanded={aberta}
        aria-controls={id}
        onClick={() => setAberta((a) => !a)}
        onMouseEnter={() => setAberta(true)}
        onBlur={() => setAberta(false)}
        onKeyDown={(e) => e.key === "Escape" && setAberta(false)}
        className="grid place-items-center w-7 h-7 -m-1.5 rounded-full text-gray-400 hover:text-cyan transition-colors"
      >
        <Icone nome="help_outline" className="text-[18px]" />
      </button>
      {aberta && (
        <span
          id={id}
          role="note"
          className="anim-menu absolute right-0 top-7 z-20 w-60 rounded-lg border border-cyan/30 bg-panel p-3 text-left text-sm font-normal leading-snug text-gray-200 shadow-xl"
        >
          {texto}
        </span>
      )}
    </span>
  );
}
