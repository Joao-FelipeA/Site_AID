// Painel: abre pela próxima aula, que é o que a equipe precisa preparar.
import { useState, type CSSProperties } from "react";
import { useAnimado } from "../../lib/useAnimado";
import { Link } from "react-router-dom";
import { Icone } from "../../components/Icone";
import {
  Botao, Cartao, DIAS, Situacao, STATUS_AULA, Titulo, Vazio,
  dataBr, deIso, faixaHoraria, hoje, somarDias, usePlanejamento,
} from "./base";
import { DetalheAula, FormAula, ItemAula } from "./Aulas";
import { Barra, usarProgresso } from "./Cadastros";
import { FormCompromisso, ItemCompromisso } from "./Compromissos";
import type { Aula, Compromisso } from "./tipos";

const ABERTAS = ["planejada", "em_andamento"];

function quando(data: string) {
  const dias = Math.round((deIso(data).getTime() - deIso(hoje()).getTime()) / 86_400_000);
  return dias === 0 ? "Hoje" : dias === 1 ? "Amanhã" : `Em ${dias} dias`;
}

function ProximaAula({ aula, onAbrir, onNova }: { aula?: Aula; onAbrir: (id: number) => void; onNova: () => void }) {
  const { estado } = usePlanejamento();
  const modulo = estado.modulos.find((m) => m.id === aula?.moduloId);
  const atividades = estado.atividades.filter((a) => a.aulaId === aula?.id).length;
  const materiais = estado.materiais.filter((m) => m.aulaId === aula?.id).length;

  return (
    <section className="relative overflow-hidden rounded-2xl border border-cyan/35 p-6 flex flex-col items-start gap-3 bg-[radial-gradient(520px_220px_at_100%_0%,rgba(12,94,206,0.38),transparent_70%),linear-gradient(135deg,rgba(18,77,62,0.95),rgba(1,39,30,0.96))]">
      <svg aria-hidden="true" viewBox="0 0 260 150" className="pointer-events-none absolute -right-3 -bottom-3 w-72 opacity-25 stroke-cyan fill-none" strokeWidth="1.5">
        <path d="M0 120h60l20-20h50l15-15h115M40 150v-15l15-15M150 150v-40l15-15h40l20-20h35" />
        <rect x="190" y="30" width="46" height="34" rx="3" />
        <path d="M198 30v-9M210 30v-9M222 30v-9M198 64v9M210 64v9M222 64v9" />
      </svg>
      <p className="flex items-center gap-2 font-sub text-cyan">
        <Icone nome="schedule" className="text-[18px]" />
        Próxima aula
      </p>
      {aula ? (
        <>
          <h2 className="font-headline text-[1.75rem] font-semibold leading-tight">{aula.titulo}</h2>
          <p className="flex flex-wrap gap-x-5 gap-y-1 text-gray-300">
            <span>{DIAS[deIso(aula.data).getDay()]}, {dataBr(aula.data)}</span>
            {faixaHoraria(aula.inicio, aula.fim) && <span>{faixaHoraria(aula.inicio, aula.fim)}</span>}
          </p>
          {modulo && (
            <p className="flex items-center gap-2 text-gray-300">
              <span className="w-2.5 h-2.5 rounded-[3px]" style={{ backgroundColor: modulo.cor }} />
              {modulo.nome}
            </p>
          )}
          {aula.tema && <p className="max-w-[60ch] text-gray-400">{aula.tema}</p>}
          <p className="flex flex-wrap items-center gap-3 text-sm text-gray-400">
            <span className="rounded-full bg-cyan/15 px-3 py-1 font-semibold text-cyan">{quando(aula.data)}</span>
            <Situacao valor={aula.status} opcoes={STATUS_AULA} />
            <span>{atividades} atividade(s) e {materiais} material(is)</span>
          </p>
          <Botao variante="neon" onClick={() => onAbrir(aula.id)}>Abrir aula</Botao>
        </>
      ) : (
        <>
          <h2 className="font-headline text-2xl font-semibold">Nenhuma aula futura planejada</h2>
          <p className="max-w-[60ch] text-gray-300">
            Cadastre uma aula avulsa ou monte o plano em <Link to="/planejamento?aba=semestres" className="text-cyan underline">Semestres</Link>.
          </p>
          <Botao variante="neon" onClick={onNova}>Nova aula</Botao>
        </>
      )}
    </section>
  );
}

function Anel({ percentual }: { percentual: number }) {
  const p = useAnimado(percentual);
  return (
    <div role="img" aria-label={`${percentual}% concluído`} className="anel grid place-items-center w-24 h-24 shrink-0 rounded-full"
      style={{ "--p": p, background: "conic-gradient(#14bd95 calc(var(--p) * 1%), rgba(255,255,255,0.08) 0)" } as CSSProperties}>
      <span className="grid place-items-center w-[76px] h-[76px] rounded-full bg-panel font-headline text-xl font-bold">{percentual}%</span>
    </div>
  );
}

function ModuloAtual({ moduloId }: { moduloId?: number | null }) {
  const { estado } = usePlanejamento();
  const progresso = usarProgresso();
  const modulo =
    estado.modulos.find((m) => m.status === "em_andamento") ?? estado.modulos.find((m) => m.id === moduloId);
  if (!modulo) {
    return (
      <Cartao className="flex flex-col gap-3">
        <Titulo icone="layers">Módulo atual</Titulo>
        <Vazio>Marque um módulo como “Em andamento” para acompanhar aqui.</Vazio>
      </Cartao>
    );
  }
  const p = progresso(modulo.id);
  const vistos = new Set(estado.aulas.filter((a) => a.status === "realizada").flatMap((a) => a.conteudoIds));
  return (
    <Cartao className="flex flex-col gap-3">
      <Titulo icone="layers" acoes={<Link to="/planejamento?aba=modulos" className="text-sm text-cyan hover:underline">Ver módulos</Link>}>
        Módulo atual
      </Titulo>
      <div className="flex items-center gap-4">
        <Anel percentual={p.percentual} />
        <div>
          <p className="font-semibold text-ice">{modulo.nome}</p>
          <p className="text-sm text-gray-400">{p.feitos} de {p.total} conteúdos trabalhados</p>
        </div>
      </div>
      <ul className="flex flex-col gap-1">
        {estado.conteudos.filter((c) => c.moduloId === modulo.id).slice(0, 6).map((c) => {
          const feito = c.trabalhado || vistos.has(c.id);
          return (
            <li key={c.id} className={`flex items-center gap-2 text-sm ${feito ? "text-ice" : "text-gray-500"}`}>
              <Icone nome={feito ? "check_circle" : "radio_button_unchecked"} className={`text-[17px] ${feito ? "text-cyan" : ""}`} />
              {c.titulo}
              <span className="sr-only">{feito ? "(trabalhado)" : "(pendente)"}</span>
            </li>
          );
        })}
      </ul>
    </Cartao>
  );
}

export function Painel() {
  const { estado } = usePlanejamento();
  const progresso = usarProgresso();
  const [aberta, setAberta] = useState<number | null>(null);
  const [editando, setEditando] = useState<Compromisso | null>(null);
  const [criando, setCriando] = useState<"aula" | "compromisso" | null>(null);
  const agora = hoje();
  const futuras = estado.aulas.filter((a) => a.data >= agora && ABERTAS.includes(a.status));
  const doMes = estado.aulas.filter((a) => a.data.startsWith(agora.slice(0, 7)));
  const compromissos = estado.compromissos.filter((c) => c.data >= agora && !c.concluido).slice(0, 5);
  const semana = Array.from({ length: 7 }, (_, i) => somarDias(agora, i));
  const indicadores = [
    ["Aulas realizadas no mês", doMes.filter((a) => a.status === "realizada").length, "task_alt", "text-cyan bg-cyan/10"],
    ["Aulas pendentes", futuras.length, "schedule", "text-sky-300 bg-sky-400/10"],
    ["Aulas canceladas no mês", doMes.filter((a) => a.status === "cancelada").length, "cancel", "text-red-300 bg-red-400/10"],
    ["Atividades planejadas", estado.atividades.filter((a) => ["a_planejar", "planejada", "em_execucao"].includes(a.status)).length, "build", "text-teal-200 bg-teal-300/10"],
  ] as const;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 xl:grid-cols-[3fr_2fr]">
        <ProximaAula aula={futuras[0]} onAbrir={setAberta} onNova={() => setCriando("aula")} />
        <ModuloAtual moduloId={futuras[0]?.moduloId} />
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {indicadores.map(([rotulo, valor, icone, cor]) => (
          <Cartao key={rotulo} className="flex items-center gap-3">
            <span className={`grid place-items-center w-11 h-11 shrink-0 rounded-xl ${cor}`}><Icone nome={icone} className="text-[22px]" /></span>
            <span>
              <span className="block font-headline text-3xl font-bold leading-none">{valor}</span>
              <span className="block mt-1 text-sm text-gray-400">{rotulo}</span>
            </span>
          </Cartao>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[2fr_1fr] items-start">
        <div className="flex flex-col gap-5 min-w-0">
          <Cartao className="flex flex-col gap-3">
            <Titulo icone="date_range" acoes={<Link to="/planejamento?aba=calendario" className="text-sm text-cyan hover:underline">Abrir calendário</Link>}>
              Próximos 7 dias
            </Titulo>
            <div className="overflow-x-auto">
              <ol className="grid grid-cols-7 gap-1.5 min-w-[560px]">
                {semana.map((d) => (
                  <li key={d} className={`min-h-[108px] rounded-lg border p-1.5 flex flex-col gap-1 ${d === agora ? "border-cyan bg-cyan/10" : "border-cyan/15"}`}>
                    <span className="text-xs text-gray-400">{DIAS[deIso(d).getDay()].slice(0, 3)} {d.slice(8)}</span>
                    {estado.aulas.filter((a) => a.data === d).map((a) => (
                      <button key={a.id} onClick={() => setAberta(a.id)} className="text-left rounded-r border-l-[3px] border-cyan bg-cyan/15 px-1.5 py-1 text-xs text-ice hover:bg-cyan/25">
                        {a.inicio && <b className="block">{a.inicio}</b>}
                        <span className="line-clamp-2">{a.titulo}</span>
                      </button>
                    ))}
                    {estado.compromissos.filter((c) => c.data === d).map((c) => (
                      <button key={c.id} onClick={() => setEditando(c)} className="text-left rounded-r border-l-[3px] border-violet-400 bg-violet-400/15 px-1.5 py-1 text-xs text-ice hover:bg-violet-400/25">
                        {c.inicio && <b className="block">{c.inicio}</b>}
                        <span className="line-clamp-2">{c.titulo}</span>
                      </button>
                    ))}
                  </li>
                ))}
              </ol>
            </div>
          </Cartao>
          <section className="flex flex-col gap-2">
            <Titulo icone="co_present">Aulas na sequência</Titulo>
            {futuras.length <= 1 && <Vazio>Nada além da próxima aula.</Vazio>}
            {futuras.slice(1, 5).map((a) => <ItemAula key={a.id} aula={a} onAbrir={() => setAberta(a.id)} />)}
          </section>
        </div>

        <div className="flex flex-col gap-5">
          <Cartao className="flex flex-col gap-2">
            <Titulo icone="flag" acoes={<Botao titulo="Novo compromisso" onClick={() => setCriando("compromisso")}>+</Botao>}>Compromissos</Titulo>
            {compromissos.length === 0 && <Vazio>Nenhum compromisso pendente.</Vazio>}
            {compromissos.map((c) => <ItemCompromisso key={c.id} compromisso={c} onEditar={() => setEditando(c)} />)}
          </Cartao>
          <Cartao className="flex flex-col gap-3">
            <Titulo icone="trending_up">Progresso dos módulos</Titulo>
            {estado.modulos.length === 0 && <Vazio>Nenhum módulo cadastrado.</Vazio>}
            {estado.modulos.map((m) => (
              <div key={m.id} className="flex flex-col gap-1">
                <p className="flex justify-between gap-3 text-sm"><span className="text-gray-300">{m.nome}</span><b>{progresso(m.id).percentual}%</b></p>
                <Barra percentual={progresso(m.id).percentual} cor={m.cor} />
              </div>
            ))}
          </Cartao>
          <Cartao className="flex flex-col gap-2">
            <Titulo icone="folder">Últimos materiais</Titulo>
            {estado.materiais.length === 0 && <Vazio>Nenhum material enviado.</Vazio>}
            {estado.materiais.slice(0, 5).map((m) => (
              <p key={m.id} className="flex items-center gap-2 text-sm text-gray-300">
                <Icone nome="description" className="text-[18px] text-sky-300" />{m.nome}
              </p>
            ))}
          </Cartao>
        </div>
      </div>

      {aberta !== null && <DetalheAula id={aberta} onFechar={() => setAberta(null)} />}
      {editando && <FormCompromisso compromisso={editando} onFechar={() => setEditando(null)} />}
      {criando === "aula" && <FormAula onFechar={() => setCriando(null)} />}
      {criando === "compromisso" && <FormCompromisso onFechar={() => setCriando(null)} />}
    </div>
  );
}
