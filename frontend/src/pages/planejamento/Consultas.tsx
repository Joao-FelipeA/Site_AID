// Histórico, relatórios e pesquisa geral.
import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Botao, Cartao, STATUS_ATIVIDADE, STATUS_AULA, Selecao, TIPOS_COMPROMISSO, TIPOS_MATERIAL, Titulo, Vazio,
  campoClasse, dataBr, deIso, hoje, mensagemDeErro, opcoesDe, somarDias, usePlanejamento,
} from "./base";
import { DetalheAula, ItemAula } from "./Aulas";
import { baixarPlanilhasDoSemestre } from "../../lib/exportacao";
import { AcoesArquivo, Barra, usarProgresso } from "./Cadastros";

function Periodo({ de, ate, onDe, onAte }: { de: string; ate: string; onDe: (v: string) => void; onAte: (v: string) => void }) {
  return (
    <>
      <input aria-label="De" type="date" value={de} onChange={(e) => onDe(e.target.value)} className={`${campoClasse} !w-auto`} />
      <input aria-label="Até" type="date" value={ate} onChange={(e) => onAte(e.target.value)} className={`${campoClasse} !w-auto`} />
    </>
  );
}

export function Historico() {
  const { estado } = usePlanejamento();
  const [de, setDe] = useState("");
  const [ate, setAte] = useState(hoje());
  const [status, setStatus] = useState("");
  const [modulo, setModulo] = useState("");
  const [aberta, setAberta] = useState<number | null>(null);
  const aulas = estado.aulas
    .filter((a) => (!de || a.data >= de) && (!ate || a.data <= ate) && (!status || a.status === status) && (!modulo || String(a.moduloId) === modulo))
    .reverse();

  return (
    <div className="flex flex-col gap-3">
      <Titulo acoes={<>
        <Periodo de={de} ate={ate} onDe={setDe} onAte={setAte} />
        <Selecao rotulo="Status" valor={status} onChange={setStatus} opcoes={STATUS_AULA} vazio="Todos os status" />
        <Selecao rotulo="Módulo" valor={modulo} onChange={setModulo} opcoes={opcoesDe(estado.modulos, (m) => m.nome)} vazio="Todos os módulos" />
      </>}>Histórico de aulas</Titulo>
      {aulas.length === 0 && <Vazio>Nenhuma aula no período.</Vazio>}
      {aulas.map((a) => {
        const detalhes = [
          estado.conteudos.filter((c) => a.conteudoIds.includes(c.id)).map((c) => c.titulo).join(", "),
          estado.atividades.filter((x) => x.aulaId === a.id).map((x) => x.nome).join(", "),
          estado.materiais.filter((x) => x.aulaId === a.id).map((x) => x.nome).join(", "),
          a.registroExecucao || a.observacoes,
        ];
        return (
          <div key={a.id} className="border-l-2 border-cyan/40 pl-3 flex flex-col gap-1">
            <ItemAula aula={a} onAbrir={() => setAberta(a.id)} />
            {["Conteúdos", "Atividades", "Materiais", "Observações"].map((r, i) =>
              detalhes[i] ? <p key={r} className="text-xs text-gray-400">{r}: {detalhes[i]}</p> : null)}
          </div>
        );
      })}
      <details>
        <summary className="cursor-pointer text-cyan text-xs">Registro de alterações ({estado.registros.length} mais recentes)</summary>
        {estado.registros.map((r) => <p key={r.id} className="text-xs text-gray-400 mt-1">{new Date(r.criadoEm).toLocaleString("pt-BR")}: {r.mensagem}</p>)}
      </details>
      {aberta !== null && <DetalheAula id={aberta} onFechar={() => setAberta(null)} />}
    </div>
  );
}

export function Relatorios() {
  const { estado } = usePlanejamento();
  const progresso = usarProgresso();
  const [de, setDe] = useState(somarDias(hoje(), -180));
  const [ate, setAte] = useState(hoje());
  const aulas = estado.aulas.filter((a) => a.data >= de && a.data <= ate);
  const ids = new Set(aulas.map((a) => a.id));
  const realizadas = aulas.filter((a) => a.status === "realizada");
  const porMes = new Map<string, number>();
  for (const a of realizadas) porMes.set(a.data.slice(0, 7), (porMes.get(a.data.slice(0, 7)) ?? 0) + 1);
  const maior = Math.max(1, ...porMes.values());
  const vistos = new Set(realizadas.flatMap((a) => a.conteudoIds));
  const indicadores = [
    ["Aulas", aulas.length],
    ["Realizadas", realizadas.length],
    ["Canceladas", aulas.filter((a) => a.status === "cancelada").length],
    ["Atividades concluídas", estado.atividades.filter((a) => a.status === "concluida" && a.aulaId && ids.has(a.aulaId)).length],
  ] as const;

  return (
    <div className="flex flex-col gap-4">
      <Titulo acoes={<>
        <span className="print:hidden flex gap-2"><Periodo de={de} ate={ate} onDe={setDe} onAte={setAte} /></span>
        <Botao onClick={() => baixarPlanilhasDoSemestre(de, ate).catch((e) => alert(mensagemDeErro(e)))}
          titulo="Baixa o Excel com frequência, alunos, aulas e robótica do período escolhido">
          Exportar Excel
        </Botao>
        <Botao variante="neon" onClick={() => window.print()}>Exportar PDF</Botao>
      </>}>Relatório</Titulo>
      <p className="text-sm text-gray-400">Período: {dataBr(de)} a {dataBr(ate)}</p>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {indicadores.map(([r, v]) => (
          <Cartao key={r} className="text-center"><p className="text-3xl font-mono text-cyan">{v}</p><p className="text-xs text-gray-400">{r}</p></Cartao>
        ))}
      </div>
      <Titulo>Aulas realizadas por mês</Titulo>
      {porMes.size === 0 && <Vazio>Nenhuma aula realizada no período.</Vazio>}
      {[...porMes].sort().map(([mes, n]) => (
        <div key={mes}>
          <p className="text-sm text-gray-300 first-letter:uppercase">{deIso(`${mes}-01`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}: {n}</p>
          <Barra percentual={(100 * n) / maior} />
        </div>
      ))}
      <Titulo>Progresso dos módulos (geral)</Titulo>
      {estado.modulos.map((m) => (
        <div key={m.id}>
          <p className="text-sm text-gray-300">{m.nome}: {progresso(m.id).feitos}/{progresso(m.id).total} ({progresso(m.id).percentual}%)</p>
          <Barra percentual={progresso(m.id).percentual} cor={m.cor} />
        </div>
      ))}
      <Titulo>Conteúdos abordados no período</Titulo>
      {estado.conteudos.filter((c) => vistos.has(c.id)).map((c) => (
        <p key={c.id} className="text-sm text-gray-300">• {estado.modulos.find((m) => m.id === c.moduloId)?.nome}: {c.titulo}</p>
      ))}
      {vistos.size === 0 && <Vazio>Nenhum conteúdo registrado no período.</Vazio>}
    </div>
  );
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const TIPOS_BUSCA = { aulas: "Aulas", modulos: "Módulos", atividades: "Atividades", materiais: "Materiais", compromissos: "Compromissos" };

export function Pesquisa() {
  const { estado } = usePlanejamento();
  const [params] = useSearchParams();
  const doTopo = params.get("q") ?? "";
  const [q, setQ] = useState(doTopo);
  useEffect(() => setQ(doTopo), [doTopo]);
  const [tipo, setTipo] = useState("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [aberta, setAberta] = useState<number | null>(null);

  const termo = semAcento(q.trim());
  const achou = (...textos: (string | null)[]) => semAcento(textos.join(" ")).includes(termo);
  const noPeriodo = (d: string) => (!de || d >= de) && (!ate || d <= ate);
  const ativo = termo.length >= 2;
  const grupo = (chave: keyof typeof TIPOS_BUSCA, itens: ReactNode[]) =>
    ativo && (!tipo || tipo === chave) && itens.length > 0 && (
      <section className="flex flex-col gap-2" key={chave}><Titulo>{TIPOS_BUSCA[chave]} ({itens.length})</Titulo>{itens}</section>
    );

  const grupos = [
    grupo("aulas", estado.aulas.filter((a) => noPeriodo(a.data) && achou(a.titulo, a.tema, a.objetivos, a.roteiro, a.observacoes, a.registroExecucao))
      .map((a) => <ItemAula key={a.id} aula={a} onAbrir={() => setAberta(a.id)} />)),
    grupo("modulos", estado.modulos.filter((m) => achou(m.nome, m.descricao, m.objetivos,
      estado.conteudos.filter((c) => c.moduloId === m.id).map((c) => c.titulo).join(" ")))
      .map((m) => <Cartao key={m.id}>{m.nome}</Cartao>)),
    grupo("atividades", estado.atividades.filter((a) => achou(a.nome, a.descricao, a.objetivo, a.materiais, a.passos))
      .map((a) => <Cartao key={a.id}>{a.nome} · {STATUS_ATIVIDADE[a.status]}</Cartao>)),
    grupo("materiais", estado.materiais.filter((m) => achou(m.nome, m.descricao, m.tags, m.arquivoNome))
      .map((m) => <Cartao key={m.id} className="flex justify-between gap-2 flex-wrap"><span>{m.nome} · {TIPOS_MATERIAL[m.tipo] ?? m.tipo}</span><AcoesArquivo material={m} /></Cartao>)),
    grupo("compromissos", estado.compromissos.filter((c) => noPeriodo(c.data) && achou(c.titulo, c.descricao))
      .map((c) => <Cartao key={c.id}>{dataBr(c.data)} · {c.titulo} · {TIPOS_COMPROMISSO[c.tipo]}</Cartao>)),
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2 flex-wrap">
        <input autoFocus aria-label="Pesquisar" placeholder="Digite ao menos 2 letras" value={q} onChange={(e) => setQ(e.target.value)} className={`${campoClasse} !w-72`} />
        <Selecao rotulo="Tipo" valor={tipo} onChange={setTipo} opcoes={TIPOS_BUSCA} vazio="Tudo" />
        <Periodo de={de} ate={ate} onDe={setDe} onAte={setAte} />
      </div>
      {grupos}
      {ativo && grupos.every((g) => !g) && <Vazio>Nada encontrado.</Vazio>}
      {aberta !== null && <DetalheAula id={aberta} onFechar={() => setAberta(null)} />}
    </div>
  );
}
