import { Link } from "react-router-dom";

export function Marca() {
  return (
    <Link to="/" className="inline-flex flex-col gap-2" aria-label="Projeto AID, início">
      <img
        src="/assets/logo-aid-degrade.png"
        alt=""
        className="w-24 h-auto drop-shadow-[0_4px_14px_rgba(20,189,149,0.25)]"
      />
      <span className="font-sub text-sm leading-tight text-ice">Apoio à Inclusão Digital</span>
    </Link>
  );
}
