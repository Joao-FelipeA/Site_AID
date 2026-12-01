import { Icone } from "./Icone";
import type { NivelFaltas, ResumoFaltas } from "../lib/types";

const plural = (n: number) => `${n} ${n === 1 ? "falta" : "faltas"}`;

function mensagem(nivel: NivelFaltas, n: number, limite: number, assunto: string): string | null {
  switch (nivel) {
    case "atencao":
      return `Atenção: você tem ${plural(n)}${assunto}. O limite é ${limite}.`;
    case "limite":
      return `Você chegou ao limite de ${limite} faltas${assunto}. Fale com a coordenação.`;
    case "excedido":
      return `Você passou do limite de ${limite} faltas${assunto}: são ${n}. Fale com a coordenação.`;
    default:
      return null;
  }
}

/** Faixa de aviso para o aluno; some quando está longe do limite. */
export function AvisoFaltas({ faltas }: { faltas?: ResumoFaltas }) {
  if (!faltas) return null;
  const avisos = [
    mensagem(faltas.nivel, faltas.aulas, faltas.limite, ""),
    mensagem(faltas.nivelRobotica, faltas.robotica, faltas.limite, " na robótica"),
  ].filter((m): m is string => m !== null);
  if (avisos.length === 0) return null;

  const grave = faltas.nivel === "limite" || faltas.nivel === "excedido" || faltas.nivelRobotica === "limite" || faltas.nivelRobotica === "excedido";
  return (
    <div
      role={grave ? "alert" : "status"}
      className={`anim-entrar flex items-start gap-3 rounded-xl border p-4 text-left ${
        grave ? "border-red-400/50 bg-red-500/10 text-red-100" : "border-amber-300/50 bg-amber-300/10 text-amber-100"
      }`}
    >
      <Icone nome={grave ? "error" : "warning"} className="mt-0.5 text-[22px]" />
      <div className="flex flex-col gap-1">
        {avisos.map((aviso) => (
          <p key={aviso}>{aviso}</p>
        ))}
      </div>
    </div>
  );
}

const ESTILO: Record<NivelFaltas, string> = {
  ok: "border-cyan/30 bg-cyan/10 text-gray-200",
  atencao: "border-amber-300/50 bg-amber-300/15 text-amber-200",
  limite: "border-orange-400/60 bg-orange-400/15 text-orange-200",
  excedido: "border-red-400/60 bg-red-500/20 text-red-200",
};

const ROTULO: Record<NivelFaltas, string> = { ok: "", atencao: "atenção", limite: "no limite", excedido: "acima do limite" };

/** Selo da lista do admin: o número de faltas e, fora do normal, em que situação está. */
export function SeloFaltas({ faltas }: { faltas?: ResumoFaltas }) {
  if (!faltas) return <span className="text-gray-600 text-xs">—</span>;
  const pior: NivelFaltas = ordem(faltas.nivel) >= ordem(faltas.nivelRobotica) ? faltas.nivel : faltas.nivelRobotica;
  const texto = faltas.robotica > 0 ? `${faltas.aulas} + ${faltas.robotica} rob.` : String(faltas.aulas);
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs ${ESTILO[pior]}`}>
      {texto}
      {ROTULO[pior] && <span>· {ROTULO[pior]}</span>}
    </span>
  );
}

const ORDEM: NivelFaltas[] = ["ok", "atencao", "limite", "excedido"];
export const ordem = (nivel: NivelFaltas) => ORDEM.indexOf(nivel);
