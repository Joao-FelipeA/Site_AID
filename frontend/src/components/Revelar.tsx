import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Faz o conteudo surgir suavemente quando ele entra na tela, uma vez so. Para
 * quem pediu menos movimento (ou sem IntersectionObserver), ja aparece pronto.
 */
export function Revelar({ children, atraso = 0, className = "" }: { children: ReactNode; atraso?: number; className?: string }) {
  const alvo = useRef<HTMLDivElement>(null);
  const [visivel, setVisivel] = useState(
    () => typeof IntersectionObserver === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    if (visivel || !alvo.current) return;
    const observador = new IntersectionObserver(
      (entradas) => entradas.some((e) => e.isIntersecting) && setVisivel(true),
      { rootMargin: "0px 0px -40px 0px" },
    );
    observador.observe(alvo.current);
    return () => observador.disconnect();
  }, [visivel]);

  return (
    <div
      ref={alvo}
      className={`revelar ${visivel ? "revelar-visivel" : ""} ${className}`}
      style={atraso ? { transitionDelay: `${atraso}ms` } : undefined}
    >
      {children}
    </div>
  );
}
