import { useState } from "react";
import { Modal } from "../../components/Modal";
import { api } from "../../lib/api";
import {
  Botao, Cartao, DIAS, Etiqueta, Formulario, STATUS_ATIVIDADE, STATUS_AULA, Selecao, Titulo, Vazio,
  dataBr, deIso, faixaHoraria, hoje, opcoesDe, usePlanejamento, useNovo, Situacao, type Campo,
} from "./base";
import { FormAtividade, FormMaterial, AcoesArquivo } from "./Cadastros";
import type { Aula } from "./tipos";

const ESCOPOS = { uma: "Só esta", seguintes: "Esta e as seguintes", todas: "Toda a sequência" };

export function FormAula({ aula, data, onFechar }: { aula?: Aula; data?: string; onFechar: () => void }) {
  const { estado, executar } = usePlanejamento();
  const campos: Campo[] = [
    { nome: "titulo", rotulo: "Título", obrigatorio: true },
    { nome: "data", rotulo: "Data", tipo: "data", obrigatorio: true },
    { nome: "inicio", rotulo: "Início", tipo: "hora" },
    { nome: "fim", rotulo: "Fim", tipo: "hora" },
    { nome: "status", rotulo: "Status", tipo: "selecao", opcoes: STATUS_AULA, obrigatorio: true },
    { nome: "moduloId", rotulo: "Módulo", tipo: "selecao", idNumerico: true, opcoes: opcoesDe(estado.modulos, (m) => m.nome) },
    { nome: "conteudoIds", rotulo: "Conteúdos trabalhados", tipo: "varios",
      opcoes: opcoesDe(estado.conteudos, (c) => `${estado.modulos.find((m) => m.id === c.moduloId)?.nome}: ${c.titulo}`) },
    { nome: "tema", rotulo: "Tema" },
    { nome: "objetivos", rotulo: "Objetivos", tipo: "area" },
    { nome: "roteiro", rotulo: "Roteiro", tipo: "area" },
    { nome: "observacoes", rotulo: "Observações", tipo: "area" },
    { nome: "registroExecucao", rotulo: "Registro de execução", tipo: "area" },
  ];
  if (aula?.serieId) campos.push({ nome: "escopo", rotulo: "Aplicar a", tipo: "selecao", opcoes: ESCOPOS, obrigatorio: true });
  if (aula?.itemId) {
    campos.push({ nome: "fixada", rotulo: "Data fixa", tipo: "marcar",
      dica: "Esta aula vem do plano do semestre. Mudar data ou horário a fixa; desmarque para voltar ao calendário automático." });
  }
  if (!aula) {
    campos.push(
      { nome: "frequencia", rotulo: "Repetir", tipo: "selecao", opcoes: { semanal: "Toda semana", mensal: "Todo mês", diaria: "A cada N dias" } },
      { nome: "intervalo", rotulo: "Intervalo (N)", tipo: "numero" },
      { nome: "quantidade", rotulo: "Quantidade de aulas", tipo: "numero", dica: "Vazio: repete por até um ano." },
    );
  }

  return (
    <Formulario
      titulo={aula ? "Editar aula" : "Nova aula"}
      campos={campos}
      inicial={aula ? { ...aula, escopo: "uma" } : { data: data ?? hoje(), status: "planejada" }}
      onFechar={onFechar}
      onSalvar={({ frequencia, intervalo, quantidade, ...corpo }) => {
        // Manda só o que mudou: numa aula do plano, reenviar a data sem mudança não pode fixá-la.
        const alterado = aula
          ? Object.fromEntries(Object.entries(corpo).filter(([k, v]) => k === "escopo" || JSON.stringify(v) !== JSON.stringify(aula[k as keyof Aula])))
          : corpo;
        const recorrencia = frequencia
          ? { frequencia, intervalo: intervalo || 1, quantidade, diasSemana: [deIso(corpo.data).getDay()] }
          : undefined;
        return executar(
          () => aula ? api.put(`/planejamento/aulas/${aula.id}`, alterado) : api.post("/planejamento/aulas", { ...alterado, recorrencia }),
          "Aula salva.",
        );
      }}
    />
  );
}

export function DetalheAula({ id, onFechar }: { id: number; onFechar: () => void }) {
  const { estado, executar } = usePlanejamento();
  const [editando, setEditando] = useState(false);
  const [novaAtividade, setNovaAtividade] = useState(false);
  const [novoMaterial, setNovoMaterial] = useState(false);
  const [escopo, setEscopo] = useState("uma");
  const aula = estado.aulas.find((a) => a.id === id);
  if (!aula) return null;

  if (editando) return <FormAula aula={aula} onFechar={() => setEditando(false)} />;
  if (novaAtividade) return <FormAtividade aulaId={id} onFechar={() => setNovaAtividade(false)} />;
  if (novoMaterial) return <FormMaterial aulaId={id} onFechar={() => setNovoMaterial(false)} />;

  const modulo = estado.modulos.find((m) => m.id === aula.moduloId);
  const atividades = estado.atividades.filter((a) => a.aulaId === id);
  const materiais = estado.materiais.filter((m) => m.aulaId === id);
  const conteudos = estado.conteudos.filter((c) => aula.conteudoIds.includes(c.id));
  const registros = estado.registros.filter((r) => r.aulaId === id);
  const blocos = [
    ["Tema", aula.tema], ["Objetivos", aula.objetivos], ["Roteiro", aula.roteiro],
    ["Observações", aula.observacoes], ["Registro de execução", aula.registroExecucao],
    ["Conteúdos", conteudos.map((c) => c.titulo).join(", ")],
  ].filter(([, v]) => v);

  async function remover() {
    if (!confirm("Excluir esta aula?")) return;
    if (await executar(() => api.delete(`/planejamento/aulas/${id}?escopo=${escopo}`), "Aula excluída.")) onFechar();
  }

  return (
    <Modal aberto onFechar={onFechar} titulo={aula.titulo}>
      <div className="flex flex-col gap-3 text-left text-sm">
        <div className="flex flex-wrap gap-2">
          <Etiqueta>{DIAS[deIso(aula.data).getDay()]} {dataBr(aula.data)} {faixaHoraria(aula.inicio, aula.fim)}</Etiqueta>
          <Situacao valor={aula.status} opcoes={STATUS_AULA} />
          {modulo && <Etiqueta cor={modulo.cor}>{modulo.nome}</Etiqueta>}
        </div>
        {blocos.map(([rotulo, valor]) => (
          <div key={rotulo}>
            <p className="text-xs text-cyan">{rotulo}</p>
            <p className="text-gray-300 whitespace-pre-wrap">{valor}</p>
          </div>
        ))}

        <Cartao>
          <p className="text-xs text-cyan mb-2">Presença por QR code</p>
          {aula.aulaPresencaUuid ? (
            <p className="text-gray-300">
              {aula.aulaPresenca?.finalizada ? "Finalizada" : "Aberta"}: {aula.aulaPresenca?.qtdPresenca ?? 0} de {aula.aulaPresenca?.qtdAluno ?? 0} presentes.
              O QR code fica em <a href="/admin" className="text-cyan underline">Painel Admin › Aulas</a>.
            </p>
          ) : (
            <Botao onClick={() => executar(() => api.post(`/planejamento/aulas/${id}/presenca`), "Presença ligada a esta aula.")}>
              Abrir presença desta data
            </Botao>
          )}
        </Cartao>

        <Titulo acoes={<Botao onClick={() => setNovaAtividade(true)}>+ Atividade</Botao>}>Atividades</Titulo>
        {atividades.map((a) => <Cartao key={a.id}>{a.nome} <Etiqueta>{STATUS_ATIVIDADE[a.status]}</Etiqueta></Cartao>)}

        <Titulo acoes={<Botao onClick={() => setNovoMaterial(true)}>+ Material</Botao>}>Materiais</Titulo>
        {materiais.map((m) => (
          <Cartao key={m.id} className="flex justify-between gap-2 flex-wrap">
            <span>{m.nome}</span><AcoesArquivo material={m} />
          </Cartao>
        ))}

        {registros.length > 0 && (
          <details>
            <summary className="cursor-pointer text-cyan text-xs">Histórico desta aula</summary>
            {registros.map((r) => <p key={r.id} className="text-xs text-gray-400 mt-1">{new Date(r.criadoEm).toLocaleString("pt-BR")}: {r.mensagem}</p>)}
          </details>
        )}

        <div className="flex gap-2 justify-end flex-wrap border-t border-cyan/10 pt-3">
          {!aula.itemId && aula.serieId && <Selecao rotulo="Escopo da exclusão" valor={escopo} onChange={setEscopo} opcoes={ESCOPOS} />}
          {!aula.itemId && <Botao variante="vermelho" onClick={remover}>Excluir</Botao>}
          <Botao variante="neon" onClick={() => setEditando(true)}>Editar</Botao>
        </div>
      </div>
    </Modal>
  );
}

export function ItemAula({ aula, onAbrir }: { aula: Aula; onAbrir: () => void }) {
  const { estado } = usePlanejamento();
  const modulo = estado.modulos.find((m) => m.id === aula.moduloId);
  const curso = estado.cursos.find((c) => c.id === aula.cursoId);
  return (
    <button onClick={onAbrir} className="cartao w-full text-left p-3 hover:border-cyan/50 transition-colors flex items-center gap-3 flex-wrap">
      <DataEmBloco data={aula.data} />
      <span className="flex-1 min-w-[180px]">
        <span className="block text-ice font-semibold">{aula.titulo}</span>
        <span className="block text-sm text-gray-400">
          {[faixaHoraria(aula.inicio, aula.fim), curso?.nome].filter(Boolean).join(", ") || dataBr(aula.data)}
        </span>
      </span>
      <span className="flex gap-2 items-center flex-wrap">
        {modulo && <Etiqueta cor={modulo.cor}>{modulo.nome}</Etiqueta>}
        <Situacao valor={aula.status} opcoes={STATUS_AULA} />
      </span>
    </button>
  );
}

/** Dia e mês em destaque, para varrer listas por data. */
export function DataEmBloco({ data }: { data: string }) {
  return (
    <span className="w-[52px] shrink-0 text-center rounded-[10px] border border-cyan/20 bg-black/30 py-1">
      <span className="block font-headline text-xl font-bold leading-tight">{data.slice(8)}</span>
      <span className="block text-xs text-cyan">{deIso(data).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")}</span>
      <span className="sr-only">{dataBr(data)}</span>
    </span>
  );
}

export function Aulas() {
  const { estado } = usePlanejamento();
  const [aberta, setAberta] = useState<number | null>(null);
  const [nova, setNova] = useState(false);
  useNovo("aula", () => setNova(true));
  const [status, setStatus] = useState("");
  const [modulo, setModulo] = useState("");
  const lista = estado.aulas.filter((a) => (!status || a.status === status) && (!modulo || String(a.moduloId) === modulo));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Selecao rotulo="Status" valor={status} onChange={setStatus} opcoes={STATUS_AULA} vazio="Todos os status" />
        <Selecao rotulo="Módulo" valor={modulo} onChange={setModulo} opcoes={opcoesDe(estado.modulos, (m) => m.nome)} vazio="Todos os módulos" />
        <span className="ml-auto"><Botao variante="neon" onClick={() => setNova(true)}>Nova aula</Botao></span>
      </div>
      {lista.length === 0 && <Vazio>Nenhuma aula encontrada.</Vazio>}
      {lista.map((a) => <ItemAula key={a.id} aula={a} onAbrir={() => setAberta(a.id)} />)}
      {nova && <FormAula onFechar={() => setNova(false)} />}
      {aberta !== null && <DetalheAula id={aberta} onFechar={() => setAberta(null)} />}
    </div>
  );
}
