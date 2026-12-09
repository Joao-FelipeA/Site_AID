import { Icone } from "./Icone";

interface Props {
  valor: string;
  onChange: (valor: string) => void;
  placeholder: string;
  rotulo: string;
  /** Quantos itens a busca achou; aparece só quando há algo digitado. */
  resultados?: number;
}

/** Barra de busca das listas do admin. */
export function CampoBusca({ valor, onChange, placeholder, rotulo, resultados }: Props) {
  return (
    <div className="relative">
      <Icone nome="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[20px] text-gray-400" />
      <input
        type="search"
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={rotulo}
        className="w-full rounded-[9px] border border-cyan/30 bg-black/35 py-2.5 pl-10 pr-24 text-sm text-ice placeholder:text-gray-500 focus:border-cyan focus:outline-none"
      />
      {valor && resultados !== undefined && (
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400" aria-live="polite">
          {resultados} {resultados === 1 ? "resultado" : "resultados"}
        </span>
      )}
    </div>
  );
}
