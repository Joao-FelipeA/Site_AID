import { Link } from "react-router-dom";

/** `compacta`: só o logo, para a barra do topo das telas pequenas. */
export function Marca({ compacta = false }: { compacta?: boolean }) {
  return (
    <Link to="/" className="inline-flex flex-col gap-2" aria-label="Projeto AID, início">
      <img
        src="/assets/logo-aid-degrade.png"
        alt=""
        className={`h-auto drop-shadow-[0_4px_14px_rgba(20,189,149,0.25)] ${compacta ? "w-16" : "w-24"}`}
      />
      {!compacta && <span className="whitespace-nowrap font-sub text-sm leading-tight text-ice">Apoio à Inclusão Digital</span>}
    </Link>
  );
}
