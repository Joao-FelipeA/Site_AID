// Semestres, cursos e o plano de aulas que gera o calendário; e as configurações.
import { useState } from "react";
import { api, baixarArquivo } from "../../lib/api";
import {
  Botao, Cartao, DIAS, Etiqueta, Formulario, TIPOS_ITEM, Titulo, Vazio,
  campoClasse, dataBr, faixaHoraria, mensagemDeErro, opcoesDe, usePlanejamento, type Campo,
} from "./base";
import { baixarPlanilhasDoSemestre } from "../../lib/exportacao";
import type { Curso, Horario, Item, Semestre } from "./tipos";

const BASE = "/planejamento";
const rotuloHorario = (h: Horario) => `${DIAS[h.diaSemana]} ${faixaHoraria(h.inicio, h.fim)}${h.rotulo ? ` · ${h.rotulo}` : ""}`;

/** Uma aula por linha; um link no fim da linha (Notion, por exemplo) vira o link de referência. */
export function lerListaDeAulas(texto: string) {
  return texto.split("\n").map((linha) => linha.trim()).filter(Boolean).map((linha) => {
    const link = linha.match(/https?:\/\/\S+/)?.[0] ?? "";
    const titulo = linha.replace(link, "").replace(/[\s\-–|:]+$/, "").trim();
    return { titulo: (titulo || link).slice(0, 300), link };
  });
}

type Edicao =
  | { o: "semestre"; semestre?: Semestre }
  | { o: "curso"; semestreId: number; curso?: Curso }
  | { o: "lista"; cursoId: number }
  | { o: "copiar"; cursoId: number }
  | { o: "item"; item: Item }
  | null;

function FormEdicao({ edicao, onFechar }: { edicao: NonNullable<Edicao>; onFechar: () => void }) {
  const { estado, executar } = usePlanejamento();
  const cursos = opcoesDe(estado.cursos, (c) => `${estado.semestres.find((s) => s.id === c.semestreId)?.nome} · ${c.nome}`);

  if (edicao.o === "semestre") {
    const s = edicao.semestre;
    return (
      <Formulario titulo={s ? "Editar semestre" : "Novo semestre"} onFechar={onFechar}
        inicial={s ?? { ano: new Date().getFullYear(), periodo: 1 }}
        campos={[
          { nome: "ano", rotulo: "Ano", tipo: "numero", obrigatorio: true },
          { nome: "periodo", rotulo: "Período (1 ou 2)", tipo: "numero", obrigatorio: true },
          { nome: "nome", rotulo: "Nome", dica: "Vazio: ano.período" },
          { nome: "inicio", rotulo: "Data de início", tipo: "data", dica: "Com ela, as aulas do plano são distribuídas no calendário." },
          { nome: "fim", rotulo: "Data de fim", tipo: "data" },
          { nome: "observacoes", rotulo: "Observações", tipo: "area" },
        ]}
        onSalvar={(c) => executar(() => s ? api.put(`${BASE}/semestres/${s.id}`, c) : api.post(`${BASE}/semestres`, c), "Semestre salvo.")} />
    );
  }

  if (edicao.o === "curso") {
    const { curso, semestreId } = edicao;
    const campos: Campo[] = [
      { nome: "nome", rotulo: "Nome do curso", obrigatorio: true },
      { nome: "horarioIds", rotulo: "Turmas", tipo: "varios", opcoes: opcoesDe(estado.horarios, rotuloHorario), dica: "Cadastre turmas em Configurações." },
      { nome: "inicio", rotulo: "Início próprio", tipo: "data", dica: "Vazio: usa o início do semestre." },
    ];
    if (!curso) campos.push({ nome: "copiarDe", rotulo: "Copiar plano de", tipo: "selecao", idNumerico: true, opcoes: cursos });
    return (
      <Formulario titulo={curso ? "Editar curso" : "Novo curso"} campos={campos} onFechar={onFechar} inicial={curso ?? {}}
        onSalvar={({ copiarDe, ...c }) => executar(
          () => curso ? api.put(`${BASE}/cursos/${curso.id}`, c)
            : api.post(`${BASE}/cursos`, { ...c, semestreId, ...(copiarDe ? { copiarDe } : {}) }), "Curso salvo.")} />
    );
  }

  if (edicao.o === "lista") {
    return (
      <Formulario titulo="Adicionar aulas ao plano" onFechar={onFechar} inicial={{}} textoSalvar="Adicionar"
        campos={[{ nome: "lista", rotulo: "Uma aula por linha", tipo: "area", obrigatorio: true, dica: "Links (Notion etc.) na mesma linha são aproveitados." }]}
        onSalvar={({ lista }) => executar(() => api.post(`${BASE}/cursos/${edicao.cursoId}/itens`, { itens: lerListaDeAulas(lista) }), "Plano atualizado.")} />
    );
  }

  if (edicao.o === "copiar") {
    return (
      <Formulario titulo="Copiar plano de outro curso" onFechar={onFechar} inicial={{}} textoSalvar="Copiar"
        campos={[{ nome: "deCursoId", rotulo: "Curso de origem", tipo: "selecao", idNumerico: true, obrigatorio: true, opcoes: { "": "Escolha…", ...cursos } }]}
        onSalvar={(c) => executar(() => api.post(`${BASE}/cursos/${edicao.cursoId}/copiar`, c), "Plano copiado.")} />
    );
  }

  const { item } = edicao;
  return (
    <Formulario titulo="Editar aula do plano" onFechar={onFechar} inicial={item}
      campos={[
        { nome: "titulo", rotulo: "Título", obrigatorio: true },
        { nome: "tipo", rotulo: "Tipo", tipo: "selecao", opcoes: TIPOS_ITEM, obrigatorio: true },
        { nome: "ativo", rotulo: "Entra no calendário", tipo: "marcar" },
        { nome: "moduloId", rotulo: "Módulo", tipo: "selecao", idNumerico: true, opcoes: opcoesDe(estado.modulos, (m) => m.nome) },
        { nome: "tema", rotulo: "Tema" },
        { nome: "objetivos", rotulo: "Objetivos", tipo: "area" },
        { nome: "roteiro", rotulo: "Roteiro", tipo: "area" },
        { nome: "link", rotulo: "Link de referência" },
      ]}
      onSalvar={(c) => executar(() => api.put(`${BASE}/itens/${item.id}`, c), "Plano atualizado.")} />
  );
}

export function Semestres() {
  const { estado, executar } = usePlanejamento();
  const [edicao, setEdicao] = useState<Edicao>(null);

  function mover(cursoId: number, itens: Item[], indice: number, sentido: number) {
    const ids = itens.map((i) => i.id);
    [ids[indice], ids[indice + sentido]] = [ids[indice + sentido], ids[indice]];
    executar(() => api.put(`${BASE}/cursos/${cursoId}/ordem`, { ids }));
  }
  const excluir = (caminho: string, pergunta: string) => confirm(pergunta) && executar(() => api.delete(BASE + caminho), "Excluído.");

  return (
    <div className="flex flex-col gap-4">
      <Titulo acoes={<Botao variante="neon" onClick={() => setEdicao({ o: "semestre" })}>+ Semestre</Botao>}>Semestres</Titulo>
      {estado.semestres.length === 0 && <Vazio>Nenhum semestre. Cadastre as turmas em Configurações e depois crie um semestre.</Vazio>}
      {estado.semestres.map((s) => (
        <Cartao key={s.id} className="flex flex-col gap-3">
          <Titulo acoes={<>
            <Botao onClick={() => setEdicao({ o: "curso", semestreId: s.id })}>+ Curso</Botao>
            <Botao onClick={() => setEdicao({ o: "semestre", semestre: s })}>Editar</Botao>
            <Botao variante="vermelho" onClick={() => excluir(`/semestres/${s.id}`, `Excluir o semestre ${s.nome}? As aulas ainda planejadas saem do calendário.`)}>Excluir</Botao>
          </>}>{s.nome}</Titulo>
          <p className="text-xs text-gray-400">Início {dataBr(s.inicio)} · Fim {dataBr(s.fim)}</p>
          {estado.cursos.filter((c) => c.semestreId === s.id).map((curso) => {
            const itens = estado.itens.filter((i) => i.cursoId === curso.id);
            const aulas = estado.aulas.filter((a) => a.cursoId === curso.id);
            const alem = s.fim ? aulas.filter((a) => a.data > s.fim!).length : 0;
            return (
              <details key={curso.id} className="border border-cyan/15 rounded p-3" open>
                <summary className="cursor-pointer text-white font-semibold">
                  {curso.nome} <span className="text-xs text-gray-400 font-normal">· {itens.length} no plano · {aulas.length} no calendário</span>
                </summary>
                <div className="flex flex-col gap-2 mt-3">
                  <div className="flex gap-2 flex-wrap items-center">
                    {estado.horarios.filter((h) => curso.horarioIds.includes(h.id)).map((h) => <Etiqueta key={h.id}>{rotuloHorario(h)}</Etiqueta>)}
                    <Botao onClick={() => setEdicao({ o: "lista", cursoId: curso.id })}>+ Aulas</Botao>
                    <Botao onClick={() => setEdicao({ o: "copiar", cursoId: curso.id })}>Copiar plano</Botao>
                    <Botao onClick={() => setEdicao({ o: "curso", semestreId: s.id, curso })}>Editar curso</Botao>
                    <Botao variante="vermelho" onClick={() => excluir(`/cursos/${curso.id}`, `Remover o curso "${curso.nome}"?`)}>Remover</Botao>
                  </div>
                  {(!curso.horarioIds.length || !(curso.inicio ?? s.inicio)) && (
                    <p className="text-xs text-yellow-400">Defina turmas e data de início para gerar o calendário.</p>
                  )}
                  {alem > 0 && <p className="text-xs text-yellow-400">{alem} aula(s) caem depois do fim do semestre.</p>}
                  {itens.map((item, i) => {
                    const datas = aulas.filter((a) => a.itemId === item.id).map((a) => dataBr(a.data).slice(0, 5)).join(", ");
                    return (
                      <div key={item.id} className={`flex items-center gap-2 flex-wrap text-sm border-t border-cyan/10 pt-2 ${item.ativo ? "" : "opacity-50"}`}>
                        <span className="text-gray-500 font-mono w-6">{i + 1}</span>
                        <span className="flex-1 min-w-[160px] text-gray-200">
                          {item.titulo}
                          {item.link && /^https?:\/\//i.test(item.link) && (
                            <a href={item.link} target="_blank" rel="noopener noreferrer" className="ml-2 text-cyan underline text-xs">link</a>
                          )}
                          <span className="block text-xs text-gray-500">{TIPOS_ITEM[item.tipo]}{datas ? ` · ${datas}` : ""}</span>
                        </span>
                        <Botao titulo="Subir" desativado={i === 0} onClick={() => mover(curso.id, itens, i, -1)}>↑</Botao>
                        <Botao titulo="Descer" desativado={i === itens.length - 1} onClick={() => mover(curso.id, itens, i, 1)}>↓</Botao>
                        <Botao onClick={() => setEdicao({ o: "item", item })}>Editar</Botao>
                        <Botao variante="vermelho" titulo="Excluir do plano" onClick={() => excluir(`/itens/${item.id}`, `Excluir "${item.titulo}" do plano?`)}>✕</Botao>
                      </div>
                    );
                  })}
                </div>
              </details>
            );
          })}
        </Cartao>
      ))}
      {edicao && <FormEdicao edicao={edicao} onFechar={() => setEdicao(null)} />}
    </div>
  );
}

export function Configuracoes() {
  const { estado, executar } = usePlanejamento();
  const [turma, setTurma] = useState<Horario | "nova" | null>(null);
  const [data, setData] = useState("");
  const [motivo, setMotivo] = useState("");

  const salvarDatas = (datas: { data: string; motivo: string }[]) =>
    executar(() => api.put(`${BASE}/datas-sem-aula`, { datas }), "Calendários reorganizados.");

  return (
    <div className="flex flex-col gap-3">
      <Titulo acoes={<Botao variante="neon" onClick={() => setTurma("nova")}>+ Turma</Botao>}>Turmas</Titulo>
      <p className="text-xs text-gray-500">Dias e horários usados no planejamento. Não mudam a matrícula dos alunos.</p>
      {estado.horarios.length === 0 && <Vazio>Nenhuma turma cadastrada.</Vazio>}
      {estado.horarios.map((h) => (
        <Cartao key={h.id} className="flex justify-between gap-2 flex-wrap !p-3">
          <span className="text-gray-200">{rotuloHorario(h)}</span>
          <span className="flex gap-2">
            <Botao onClick={() => setTurma(h)}>Editar</Botao>
            <Botao variante="vermelho" onClick={() => confirm("Excluir a turma? As aulas planejadas dela saem do calendário.") &&
              executar(() => api.delete(`${BASE}/horarios/${h.id}`), "Turma excluída.")}>Excluir</Botao>
          </span>
        </Cartao>
      ))}

      <Titulo>Datas sem aula</Titulo>
      <form className="flex gap-2 flex-wrap" onSubmit={async (e) => {
        e.preventDefault();
        if (await salvarDatas([...estado.datasSemAula, { data, motivo }])) { setData(""); setMotivo(""); }
      }}>
        <input aria-label="Data" type="date" required value={data} onChange={(e) => setData(e.target.value)} className={`${campoClasse} !w-auto`} />
        <input aria-label="Motivo" placeholder="Motivo (feriado…)" value={motivo} onChange={(e) => setMotivo(e.target.value)} className={`${campoClasse} !w-56`} />
        <Botao tipo="submit">Bloquear data</Botao>
      </form>
      {estado.datasSemAula.map((d) => (
        <Cartao key={d.data} className="flex justify-between !p-3">
          <span className="text-gray-200">{dataBr(d.data)} {d.motivo && `· ${d.motivo}`}</span>
          <Botao variante="vermelho" onClick={() => salvarDatas(estado.datasSemAula.filter((x) => x.data !== d.data))}>Liberar</Botao>
        </Cartao>
      ))}

      <Titulo>Planilhas para a coordenação</Titulo>
      <div>
        <Botao variante="neon" onClick={() => baixarPlanilhasDoSemestre().catch((e) => alert(mensagemDeErro(e)))}>
          Baixar planilhas (Excel)
        </Botao>
        <p className="text-xs text-gray-500 mt-1">
          Um arquivo com as abas Frequência, Alunos, Aulas e Robótica, de todas as aulas finalizadas. Para escolher
          um período, use Relatórios › Exportar Excel. O arquivo tem nomes e RGMs dos alunos: envie só à coordenação.
        </p>
      </div>

      <Titulo>Cópia dos dados</Titulo>
      <div>
        <Botao onClick={() => baixarArquivo(`${BASE}/exportar`, "aid-planejamento.json", true).catch((e) => alert(mensagemDeErro(e)))}>
          Exportar planejamento (JSON)
        </Botao>
        <p className="text-xs text-gray-500 mt-1">Não inclui os arquivos dos materiais nem alunos, presenças ou doações.</p>
      </div>

      {turma && (
        <Formulario titulo={turma === "nova" ? "Nova turma" : "Editar turma"} onFechar={() => setTurma(null)}
          inicial={turma === "nova" ? { diaSemana: "2" } : { ...turma, diaSemana: String(turma.diaSemana) }}
          campos={[
            { nome: "diaSemana", rotulo: "Dia da semana", tipo: "selecao", obrigatorio: true, opcoes: Object.fromEntries(DIAS.map((d, i) => [String(i), d])) },
            { nome: "inicio", rotulo: "Início", tipo: "hora" },
            { nome: "fim", rotulo: "Fim", tipo: "hora" },
            { nome: "rotulo", rotulo: "Nome da turma" },
          ]}
          onSalvar={(c) => {
            const corpo = { ...c, diaSemana: Number(c.diaSemana) };
            return executar(() => turma === "nova" ? api.post(`${BASE}/horarios`, corpo) : api.put(`${BASE}/horarios/${turma.id}`, corpo), "Turma salva.");
          }} />
      )}
    </div>
  );
}
