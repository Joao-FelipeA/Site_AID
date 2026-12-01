// Calendário (dia, semana, mês) com os compromissos ao lado.
import { useState } from "react";
import {
  Botao, Cartao, DIAS, Titulo, Vazio, campoClasse,
  dataBr, deIso, hoje, iso, somarDias, usePlanejamento, useNovo,
} from "./base";
import { DetalheAula, FormAula, ItemAula } from "./Aulas";
import { FormCompromisso, ItemCompromisso } from "./Compromissos";
import type { Compromisso } from "./tipos";

const VISOES = [["dia", "Dia"], ["semana", "Semana"], ["mes", "Mês"]] as const;
type Visao = (typeof VISOES)[number][0];

export function Calendario() {
  const { estado } = usePlanejamento();
  const [visao, setVisao] = useState<Visao>("mes");
  const [ref, setRef] = useState(hoje());
  const [dia, setDia] = useState(hoje());
  const [aberta, setAberta] = useState<number | null>(null);
  const [criando, setCriando] = useState<"aula" | "compromisso" | null>(null);
  const [editando, setEditando] = useState<Compromisso | null>(null);
  useNovo("compromisso", () => setCriando("compromisso"));

  const ir = (data: string) => {
    if (!data) return;
    setRef(data);
    setDia(data);
  };
  function navegar(sentido: number) {
    const d = deIso(ref);
    ir(visao === "mes" ? iso(new Date(d.getFullYear(), d.getMonth() + sentido, 1)) : somarDias(ref, sentido * (visao === "semana" ? 7 : 1)));
  }

  const base = deIso(ref);
  const inicioDoMes = iso(new Date(base.getFullYear(), base.getMonth(), 1));
  const inicio = visao === "mes" ? somarDias(inicioDoMes, -deIso(inicioDoMes).getDay()) : somarDias(ref, -base.getDay());
  // Só as semanas que o mês ocupa.
  const diasNoMes = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  const celulas = visao === "mes" ? Math.ceil((deIso(inicioDoMes).getDay() + diasNoMes) / 7) * 7 : 7;
  const dias = Array.from({ length: celulas }, (_, i) => somarDias(inicio, i));
  const mes = base.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const titulo = visao === "mes" ? mes[0].toUpperCase() + mes.slice(1) : visao === "dia" ? dataBr(ref) : `${dataBr(dias[0])} a ${dataBr(dias[6])}`;
  const bloqueio = (d: string) => estado.datasSemAula.find((x) => x.data === d);
  const aulasDo = (d: string) => estado.aulas.filter((a) => a.data === d);
  const compromissosDo = (d: string) => estado.compromissos.filter((c) => c.data === d);
  const selecionado = visao === "dia" ? ref : dia;
  const proximos = estado.compromissos.filter((c) => c.data >= hoje() && !c.concluido).slice(0, 6);

  return (
    <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_300px] items-start">
      <div className="flex flex-col gap-4 min-w-0">
        <Cartao className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Botao titulo="Anterior" onClick={() => navegar(-1)}>‹</Botao>
            <Botao onClick={() => ir(hoje())}>Hoje</Botao>
            <Botao titulo="Próximo" onClick={() => navegar(1)}>›</Botao>
            <h2 className="font-sub text-xl text-ice mx-2">{titulo}</h2>
            <input aria-label="Ir para a data" type="date" value={selecionado} onChange={(e) => ir(e.target.value)} className={`${campoClasse} !w-auto ml-auto`} />
            <div role="group" aria-label="Visão" className="flex overflow-hidden rounded-[10px] border border-cyan/35">
              {VISOES.map(([chave, rotulo]) => (
                <button key={chave} onClick={() => { ir(selecionado); setVisao(chave); }} aria-pressed={visao === chave}
                  className={`px-3.5 py-1.5 text-sm font-semibold ${visao === chave ? "bg-cyan/25 text-ice" : "text-gray-400 hover:bg-white/5"}`}>
                  {rotulo}
                </button>
              ))}
            </div>
          </div>

          {visao !== "dia" && (
            <div className="overflow-x-auto">
              <div className="grid grid-cols-7 min-w-[640px] border-t border-l border-cyan/15 rounded-lg overflow-hidden">
                {DIAS.map((d) => <div key={d} className="text-center text-xs text-gray-500 py-2 bg-black/25 border-r border-b border-cyan/15">{d.slice(0, 3)}</div>)}
                {dias.map((d) => {
                  const fora = visao === "mes" && d.slice(0, 7) !== ref.slice(0, 7);
                  const itens = [
                    ...aulasDo(d).map((a) => ({ chave: `a${a.id}`, hora: a.inicio, texto: a.titulo, classe: "border-cyan bg-cyan/15" })),
                    ...compromissosDo(d).map((c) => ({ chave: `c${c.id}`, hora: c.inicio, texto: c.titulo, classe: "border-violet-400 bg-violet-400/15" })),
                  ].sort((a, b) => (a.hora ?? "").localeCompare(b.hora ?? ""));
                  const limite = visao === "mes" ? 3 : 20;
                  return (
                    <button key={d} onClick={() => setDia(d)} aria-label={`${dataBr(d)}: ${itens.length} item(ns)`} aria-pressed={d === dia}
                      className={`min-w-0 text-left flex flex-col justify-start gap-1 p-1.5 border-r border-b border-cyan/15 transition-colors hover:bg-cyan/10 ${
                        visao === "mes" ? "min-h-[96px]" : "min-h-[240px]"} ${d === dia ? "bg-cyan/10 ring-1 ring-inset ring-cyan" : ""} ${
                        bloqueio(d) ? "bg-red-950/40" : ""}`}>
                      <span className={`grid place-items-center w-6 h-6 rounded-md text-sm font-semibold ${
                        d === hoje() ? "bg-[image:var(--degrade)] text-white" : fora ? "text-gray-600" : "text-gray-300"}`}>
                        {Number(d.slice(8))}
                      </span>
                      {itens.slice(0, limite).map((i) => (
                        <span key={i.chave} className={`block w-full truncate rounded-r border-l-[3px] px-1.5 py-0.5 text-xs text-ice ${i.classe} ${fora ? "opacity-50" : ""}`}>
                          {i.hora && <b className="mr-1">{i.hora}</b>}{i.texto}
                        </span>
                      ))}
                      {itens.length > limite && <span className="text-xs text-gray-400">mais {itens.length - limite}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </Cartao>

        <Titulo acoes={<>
          <Botao onClick={() => setCriando("compromisso")}>Novo compromisso</Botao>
          <Botao variante="neon" onClick={() => setCriando("aula")}>Nova aula</Botao>
        </>}>{DIAS[deIso(selecionado).getDay()]}, {dataBr(selecionado)}</Titulo>
        {bloqueio(selecionado) && <p className="text-sm text-red-300">Sem aula: {bloqueio(selecionado)!.motivo || "data bloqueada"}</p>}
        {aulasDo(selecionado).length + compromissosDo(selecionado).length === 0 && <Vazio>Nada neste dia.</Vazio>}
        {aulasDo(selecionado).map((a) => <ItemAula key={a.id} aula={a} onAbrir={() => setAberta(a.id)} />)}
        {compromissosDo(selecionado).map((c) => (
          <Cartao key={c.id}><ItemCompromisso compromisso={c} onEditar={() => setEditando(c)} /></Cartao>
        ))}
      </div>

      <Cartao className="flex flex-col gap-2">
        <Titulo icone="flag">Próximos compromissos</Titulo>
        {proximos.length === 0 && <Vazio>Nenhum compromisso pendente.</Vazio>}
        {proximos.map((c) => <ItemCompromisso key={c.id} compromisso={c} onEditar={() => setEditando(c)} />)}
      </Cartao>

      {criando === "aula" && <FormAula data={selecionado} onFechar={() => setCriando(null)} />}
      {criando === "compromisso" && <FormCompromisso data={selecionado} onFechar={() => setCriando(null)} />}
      {editando && <FormCompromisso compromisso={editando} onFechar={() => setEditando(null)} />}
      {aberta !== null && <DetalheAula id={aberta} onFechar={() => setAberta(null)} />}
    </div>
  );
}
