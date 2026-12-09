import { useEffect, useRef, useState } from "react";
import { Icone } from "./Icone";

// Para trocar as fotos: coloque <nome>-800.webp e <nome>-1600.webp (16:9) em public/assets/galeria.
const FOTOS = [
  { nome: "bancada", legenda: "Na bancada: desmontando e recuperando equipamentos", alt: "Cinco integrantes do AID desmontando equipamentos numa bancada" },
  { nome: "coleta", legenda: "Triagem dos equipamentos arrecadados", alt: "Muitos gabinetes e peças no gramado, ao lado de contêineres, com integrantes organizando" },
  { nome: "auditorio", legenda: "Apresentação do AID 2026.2", alt: "Auditório cheio durante a apresentação do AID" },
];

const INTERVALO = 6000;

const BOTAO =
  "flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/55 text-white hover:bg-black/80";

export function CarrosselDeFotos() {
  const trilho = useRef<HTMLDivElement>(null);
  const [atual, setAtual] = useState(0);
  const [pausado, setPausado] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [emUso, setEmUso] = useState(false);

  const irPara = (indice: number) => {
    const caixa = trilho.current;
    if (!caixa) return;
    const alvo = (indice + FOTOS.length) % FOTOS.length;
    const suave = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    caixa.scrollTo({ left: alvo * caixa.clientWidth, behavior: suave ? "smooth" : "auto" });
  };

  // Passa sozinho, menos quando a pessoa pausou ou está com o ponteiro ou o foco no carrossel.
  useEffect(() => {
    if (pausado || emUso) return;
    const timer = window.setTimeout(() => irPara(atual + 1), INTERVALO);
    return () => window.clearTimeout(timer);
  }, [atual, pausado, emUso]);

  return (
    <section
      aria-roledescription="carrossel"
      aria-label="Fotos do projeto"
      className="relative overflow-hidden rounded-2xl border border-cyan/35"
      onPointerEnter={(e) => e.pointerType === "mouse" && setEmUso(true)}
      onPointerLeave={() => setEmUso(false)}
      onFocus={() => setEmUso(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setEmUso(false)}
    >
      {/* Rolagem com encaixe: arrastar com o dedo funciona sem código extra. */}
      <div
        ref={trilho}
        onScroll={(e) => setAtual(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        className="flex snap-x snap-mandatory overflow-x-auto sem-barra"
      >
        {FOTOS.map((foto, i) => (
          <figure
            key={foto.nome}
            aria-label={`${i + 1} de ${FOTOS.length}`}
            aria-hidden={i !== atual}
            className="relative w-full shrink-0 snap-center"
          >
            <img
              src={`/assets/galeria/${foto.nome}-1600.webp`}
              srcSet={`/assets/galeria/${foto.nome}-800.webp 800w, /assets/galeria/${foto.nome}-1600.webp 1600w`}
              sizes="(min-width: 1080px) 1024px, 100vw"
              width={1600}
              height={900}
              alt={foto.alt}
              loading={i === 0 ? "eager" : "lazy"}
              className="aspect-video h-auto w-full object-cover md:aspect-[5/2]"
            />
            <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-4 pb-3 pt-10 text-sm font-semibold text-white">
              <span className="block max-w-[calc(100%-7rem)]">{foto.legenda}</span>
            </figcaption>
          </figure>
        ))}
      </div>

      <div className="absolute inset-x-3 top-1/2 flex -translate-y-1/2 justify-between pointer-events-none">
        <button type="button" onClick={() => irPara(atual - 1)} aria-label="Foto anterior" className={`${BOTAO} pointer-events-auto`}>
          <Icone nome="chevron_left" />
        </button>
        <button type="button" onClick={() => irPara(atual + 1)} aria-label="Próxima foto" className={`${BOTAO} pointer-events-auto`}>
          <Icone nome="chevron_right" />
        </button>
      </div>

      <div className="absolute bottom-3 right-3 flex items-center gap-2">
        <span className="rounded-full bg-black/55 px-2.5 py-1 text-xs text-white">
          {atual + 1}/{FOTOS.length}
        </span>
        <button
          type="button"
          onClick={() => setPausado((p) => !p)}
          aria-label={pausado ? "Passar as fotos sozinho" : "Pausar as fotos"}
          className={BOTAO}
        >
          <Icone nome={pausado ? "play_arrow" : "pause"} />
        </button>
      </div>
    </section>
  );
}
