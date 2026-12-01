import type { ReactNode } from "react";

export function CabecalhoPagina({ titulo, descricao, acoes }: { titulo: string; descricao?: ReactNode; acoes?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-2">
      <div>
        <h1 className="font-headline text-[1.75rem] leading-tight font-semibold text-ice">{titulo}</h1>
        {descricao && <p className="mt-1.5 max-w-[68ch] text-gray-400">{descricao}</p>}
      </div>
      {acoes && <div className="flex flex-wrap gap-2 print:hidden">{acoes}</div>}
    </div>
  );
}
