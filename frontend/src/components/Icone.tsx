/** Ícone da fonte Material Symbols (carregada no index.html). Só decorativo. */
export function Icone({ nome, className = "" }: { nome: string; className?: string }) {
  return (
    <span aria-hidden="true" className={`material-symbols-outlined shrink-0 leading-none ${className || "text-[20px]"}`}>
      {nome}
    </span>
  );
}
