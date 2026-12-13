import { Icone } from "./Icone";
import { Revelar } from "./Revelar";

export interface Etapa {
  icone: string;
  titulo: string;
  texto: string;
}

/** Passos em sequencia, ligados por setas: lado a lado no computador, um abaixo do outro no celular. */
export function Etapas({ etapas, rotulo }: { etapas: Etapa[]; rotulo: string }) {
  return (
    <ol aria-labelledby={rotulo} className="flex flex-col gap-10 py-3 md:flex-row md:items-stretch">
      {etapas.map((etapa, i) => (
        <li key={etapa.titulo} className="relative min-w-0 md:flex-1">
          <Revelar atraso={i * 180} className="h-full">
            <div className="cartao flex h-full flex-col items-center gap-2 px-4 pb-5 pt-4 text-center">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-full border-2 border-neon bg-sunken font-headline font-bold text-neon">
                  {i + 1}
                </span>
                <Icone nome={etapa.icone} className="text-[32px] text-neon" />
              </div>
              <h3 className="font-headline text-lg font-semibold text-ice">{etapa.titulo}</h3>
              <p className="text-sm text-gray-400">{etapa.texto}</p>
            </div>
          </Revelar>
          {i < etapas.length - 1 && (
            <span aria-hidden="true" className="absolute -bottom-10 left-1/2 grid h-10 w-10 -translate-x-1/2 place-items-center md:-right-10 md:bottom-auto md:left-auto md:top-1/2 md:-translate-y-1/2 md:translate-x-0">
              <Icone nome="arrow_forward" className="seta-etapa rotate-90 text-[28px] text-cyan md:rotate-0" />
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
