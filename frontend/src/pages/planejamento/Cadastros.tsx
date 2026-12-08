// Módulos, atividades práticas e materiais.
import { useAnimado } from "../../lib/useAnimado";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api, baixarArquivo, enviarArquivo } from "../../lib/api";
import {
  Botao, Cartao, Etiqueta, Formulario, STATUS_ATIVIDADE, STATUS_MODULO, Selecao, TIPOS_MATERIAL, Titulo, Vazio,
  campoClasse, dataBr, mensagemDeErro, opcoesDe, usePlanejamento, useNovo, Situacao, type Campo,
} from "./base";
import type { Atividade, Material, Modulo } from "./tipos";

const BASE = "/planejamento";

/** % dos conteúdos do módulo marcados como trabalhados ou vistos em aula realizada. */
export function usarProgresso() {
  const { estado } = usePlanejamento();
  const vistos = new Set(estado.aulas.filter((a) => a.status === "realizada").flatMap((a) => a.conteudoIds));
  return (moduloId: number) => {
    const conteudos = estado.conteudos.filter((c) => c.moduloId === moduloId);
    const feitos = conteudos.filter((c) => c.trabalhado || vistos.has(c.id)).length;
    return { feitos, total: conteudos.length, percentual: conteudos.length ? Math.round((100 * feitos) / conteudos.length) : 0 };
  };
}

export function Barra({ percentual, cor = "var(--degrade)" }: { percentual: number; cor?: string }) {
  const largura = useAnimado(percentual);
  return (
    <div className="h-2 bg-white/10 rounded-full overflow-hidden print:border print:border-gray-400">
      <div className="h-full rounded-full transition-[width] duration-700 ease-out"
        style={{ width: `${largura}%`, background: cor }} />
    </div>
  );
}

function FormModulo({ modulo, onFechar }: { modulo?: Modulo; onFechar: () => void }) {
  const { executar } = usePlanejamento();
  return (
    <Formulario titulo={modulo ? "Editar módulo" : "Novo módulo"} onFechar={onFechar}
      inicial={modulo ?? { status: "planejamento", cor: "#14bd95" }}
      campos={[
        { nome: "nome", rotulo: "Nome", obrigatorio: true },
        { nome: "status", rotulo: "Status", tipo: "selecao", opcoes: STATUS_MODULO, obrigatorio: true },
        { nome: "cor", rotulo: "Cor", tipo: "cor" },
        { nome: "descricao", rotulo: "Descrição", tipo: "area" },
        { nome: "objetivos", rotulo: "Objetivos", tipo: "area" },
      ]}
      onSalvar={(corpo) => executar(
        () => modulo ? api.put(`${BASE}/modulos/${modulo.id}`, corpo) : api.post(`${BASE}/modulos`, corpo), "Módulo salvo.")}
    />
  );
}

export function Modulos() {
  const { estado, executar } = usePlanejamento();
  const progresso = usarProgresso();
  const [editando, setEditando] = useState<Modulo | "novo" | null>(null);

  function adicionarConteudo(moduloId: number) {
    const titulo = prompt("Título do conteúdo:")?.trim();
    if (titulo) executar(() => api.post(`${BASE}/conteudos`, { moduloId, titulo }));
  }

  return (
    <div className="flex flex-col gap-3">
      <Titulo acoes={<Botao variante="neon" onClick={() => setEditando("novo")}>+ Módulo</Botao>}>Módulos</Titulo>
      {estado.modulos.length === 0 && <Vazio>Nenhum módulo cadastrado.</Vazio>}
      {estado.modulos.map((m) => {
        const p = progresso(m.id);
        return (
          <Cartao key={m.id} className="flex flex-col gap-2">
            <div className="flex justify-between gap-2 flex-wrap">
              <span className="flex gap-2 items-center">
                <strong style={{ color: m.cor }}>{m.nome}</strong><Situacao valor={m.status} opcoes={STATUS_MODULO} />
              </span>
              <span className="flex gap-2">
                <Botao onClick={() => adicionarConteudo(m.id)}>+ Conteúdo</Botao>
                <Botao onClick={() => setEditando(m)}>Editar</Botao>
                <Botao variante="vermelho" onClick={() => confirm(`Excluir o módulo "${m.nome}" e seus conteúdos?`) &&
                  executar(() => api.delete(`${BASE}/modulos/${m.id}`), "Módulo excluído.")}>Excluir</Botao>
              </span>
            </div>
            {m.descricao && <p className="text-sm text-gray-300 whitespace-pre-wrap">{m.descricao}</p>}
            {m.objetivos && <p className="text-xs text-gray-400 whitespace-pre-wrap">Objetivos: {m.objetivos}</p>}
            <Barra percentual={p.percentual} cor={m.cor} />
            <p className="text-xs text-gray-400">
              {p.feitos} de {p.total} conteúdos · {estado.aulas.filter((a) => a.moduloId === m.id).length} aulas ·{" "}
              {estado.materiais.filter((x) => x.moduloId === m.id).length} materiais
            </p>
            {estado.conteudos.filter((c) => c.moduloId === m.id).map((c) => (
              <div key={c.id} className="flex items-center gap-2 text-sm text-gray-300">
                <input type="checkbox" aria-label={`Trabalhado: ${c.titulo}`} className="accent-[#00d4ff]" checked={c.trabalhado}
                  onChange={(e) => executar(() => api.put(`${BASE}/conteudos/${c.id}`, { trabalhado: e.target.checked }))} />
                <span className="flex-1">{c.titulo}</span>
                <button aria-label={`Excluir conteúdo ${c.titulo}`} className="text-red-400 print:hidden"
                  onClick={() => confirm("Excluir este conteúdo?") && executar(() => api.delete(`${BASE}/conteudos/${c.id}`))}>✕</button>
              </div>
            ))}
          </Cartao>
        );
      })}
      {editando && <FormModulo modulo={editando === "novo" ? undefined : editando} onFechar={() => setEditando(null)} />}
    </div>
  );
}

export function FormAtividade({ atividade, aulaId, onFechar }: { atividade?: Atividade; aulaId?: number; onFechar: () => void }) {
  const { estado, executar } = usePlanejamento();
  return (
    <Formulario titulo={atividade ? "Editar atividade" : "Nova atividade"} onFechar={onFechar}
      inicial={atividade ?? { status: "a_planejar", aulaId }}
      campos={[
        { nome: "nome", rotulo: "Nome", obrigatorio: true },
        { nome: "status", rotulo: "Status", tipo: "selecao", opcoes: STATUS_ATIVIDADE, obrigatorio: true },
        { nome: "aulaId", rotulo: "Aula", tipo: "selecao", idNumerico: true, opcoes: opcoesDe(estado.aulas, (a) => `${dataBr(a.data)} · ${a.titulo}`),
          dica: "Sem aula, fica no banco de atividades." },
        { nome: "moduloId", rotulo: "Módulo", tipo: "selecao", idNumerico: true, opcoes: opcoesDe(estado.modulos, (m) => m.nome) },
        { nome: "duracaoMin", rotulo: "Duração (min)", tipo: "numero" },
        { nome: "objetivo", rotulo: "Objetivo", tipo: "area" },
        { nome: "descricao", rotulo: "Descrição", tipo: "area" },
        { nome: "materiais", rotulo: "Materiais necessários", tipo: "area" },
        { nome: "passos", rotulo: "Passo a passo", tipo: "area" },
        { nome: "observacoes", rotulo: "Observações", tipo: "area" },
        { nome: "registroExecucao", rotulo: "Registro de execução", tipo: "area" },
      ]}
      onSalvar={(corpo) => executar(
        () => atividade ? api.put(`${BASE}/atividades/${atividade.id}`, corpo) : api.post(`${BASE}/atividades`, corpo), "Atividade salva.")}
    />
  );
}

export function Atividades() {
  const { estado, executar } = usePlanejamento();
  const [editando, setEditando] = useState<Atividade | "nova" | null>(null);
  useNovo("atividade", () => setEditando("nova"));
  const [status, setStatus] = useState("");
  const lista = estado.atividades.filter((a) => !status || a.status === status);
  return (
    <div className="flex flex-col gap-3">
      <Titulo acoes={<>
        <Selecao rotulo="Status" valor={status} onChange={setStatus} opcoes={STATUS_ATIVIDADE} vazio="Todos os status" />
        <Botao variante="neon" onClick={() => setEditando("nova")}>+ Atividade</Botao>
      </>}>Atividades práticas</Titulo>
      {lista.length === 0 && <Vazio>Nenhuma atividade encontrada.</Vazio>}
      {lista.map((a) => {
        const aula = estado.aulas.find((x) => x.id === a.aulaId);
        return (
          <Cartao key={a.id} className="flex justify-between gap-3 flex-wrap">
            <div>
              <p className="text-white font-semibold">{a.nome} <Situacao valor={a.status} opcoes={STATUS_ATIVIDADE} /></p>
              <p className="text-xs text-gray-400">
                {aula ? `${dataBr(aula.data)} · ${aula.titulo}` : "Banco de atividades"}{a.duracaoMin ? ` · ${a.duracaoMin} min` : ""}
              </p>
              {a.objetivo && <p className="text-sm text-gray-300 mt-1 whitespace-pre-wrap">{a.objetivo}</p>}
            </div>
            <span className="flex gap-2 items-start">
              <Botao onClick={() => setEditando(a)}>Editar</Botao>
              <Botao variante="vermelho" onClick={() => confirm(`Excluir "${a.nome}"?`) &&
                executar(() => api.delete(`${BASE}/atividades/${a.id}`), "Atividade excluída.")}>Excluir</Botao>
            </span>
          </Cartao>
        );
      })}
      {editando && <FormAtividade atividade={editando === "nova" ? undefined : editando} onFechar={() => setEditando(null)} />}
    </div>
  );
}

const VISUALIZAVEL = /\.(pdf|png|jpe?g|gif|webp|txt)$/;

export function AcoesArquivo({ material }: { material: Material }) {
  if (!material.arquivoChave) return null;
  const acao = (baixar: boolean) =>
    baixarArquivo(`${BASE}/materiais/${material.id}/arquivo`, material.arquivoNome ?? "arquivo", baixar)
      .catch((e) => alert(mensagemDeErro(e)));
  return (
    <span className="flex gap-2">
      {VISUALIZAVEL.test(material.arquivoChave) && <Botao onClick={() => acao(false)}>Ver</Botao>}
      <Botao onClick={() => acao(true)}>Baixar</Botao>
    </span>
  );
}

export function FormMaterial({ material, aulaId, onFechar }: { material?: Material; aulaId?: number; onFechar: () => void }) {
  const { estado, executar } = usePlanejamento();
  const campos: Campo[] = [
    { nome: "nome", rotulo: "Nome", obrigatorio: true },
    { nome: "tipo", rotulo: "Tipo", tipo: "selecao", opcoes: TIPOS_MATERIAL, obrigatorio: true },
    { nome: "moduloId", rotulo: "Módulo", tipo: "selecao", idNumerico: true, opcoes: opcoesDe(estado.modulos, (m) => m.nome) },
    { nome: "aulaId", rotulo: "Aula", tipo: "selecao", idNumerico: true, opcoes: opcoesDe(estado.aulas, (a) => `${dataBr(a.data)} · ${a.titulo}`) },
    { nome: "tags", rotulo: "Tags", dica: "Separadas por vírgula." },
    { nome: "descricao", rotulo: "Descrição", tipo: "area" },
    { nome: "arquivo", rotulo: material?.arquivoChave ? "Substituir arquivo" : "Arquivo", tipo: "arquivo",
      dica: `Até ${estado.arquivos.limiteMb} MB.` },
    { nome: "visivelAluno", rotulo: "Visível para alunos", tipo: "marcar",
      dica: "Aparece em Materiais para os alunos ativos, desde que tenha arquivo." },
  ];
  return (
    <Formulario titulo={material ? "Editar material" : "Novo material"} campos={campos} onFechar={onFechar}
      inicial={material ? { ...material, arquivo: undefined } : { tipo: "outro", aulaId }}
      onSalvar={({ arquivo, ...corpo }) => executar(async () => {
        const enviado = arquivo ? await enviarArquivo(arquivo as File) : undefined;
        const dados = { ...corpo, arquivo: enviado };
        return material ? api.put(`${BASE}/materiais/${material.id}`, dados) : api.post(`${BASE}/materiais`, dados);
      }, "Material salvo.")}
    />
  );
}

export function Materiais() {
  const { estado, executar } = usePlanejamento();
  const [editando, setEditando] = useState<Material | "novo" | null>(null);
  useNovo("material", () => setEditando("novo"));
  const [tipo, setTipo] = useState("");
  const [busca, setBusca] = useState("");
  const lista = estado.materiais.filter((m) =>
    (!tipo || m.tipo === tipo) && `${m.nome} ${m.tags} ${m.arquivoNome ?? ""}`.toLowerCase().includes(busca.toLowerCase()));
  return (
    <div className="flex flex-col gap-3">
      <Titulo acoes={<>
        <input aria-label="Buscar material" placeholder="Nome ou tag" value={busca} onChange={(e) => setBusca(e.target.value)} className={`${campoClasse} !w-44`} />
        <Selecao rotulo="Tipo" valor={tipo} onChange={setTipo} opcoes={TIPOS_MATERIAL} vazio="Todos os tipos" />
        <Link to="/materiais" className="self-center text-sm text-cyan underline">Ver como aluno</Link>
        <Botao variante="neon" onClick={() => setEditando("novo")}>+ Material</Botao>
      </>}>Materiais</Titulo>
      {!estado.arquivos.permanente && (
        <p className="text-xs text-yellow-400 border border-yellow-500/40 rounded p-2">
          Os arquivos estão sendo salvos no disco do servidor, que em muitas hospedagens é apagado a cada atualização.
          Configure o Supabase Storage no backend antes de usar com arquivos reais.
        </p>
      )}
      {lista.length === 0 && <Vazio>Nenhum material encontrado.</Vazio>}
      {lista.map((m) => (
        <Cartao key={m.id} className="flex justify-between gap-3 flex-wrap">
          <div>
            <p className="text-white font-semibold">{m.nome} <Etiqueta>{TIPOS_MATERIAL[m.tipo] ?? m.tipo}</Etiqueta>
              {m.visivelAluno && <> <Etiqueta>{m.arquivoChave ? "Visível para alunos" : "Falta o arquivo para os alunos verem"}</Etiqueta></>}
            </p>
            <p className="text-xs text-gray-400">
              {m.arquivoNome ? `${m.arquivoNome} (${((m.tamanho ?? 0) / 1048576).toFixed(1)} MB)` : "Sem arquivo"}
              {m.tags ? ` · ${m.tags}` : ""}
            </p>
            {m.descricao && <p className="text-sm text-gray-300 mt-1 whitespace-pre-wrap">{m.descricao}</p>}
          </div>
          <span className="flex gap-2 items-start flex-wrap">
            <AcoesArquivo material={m} />
            <Botao onClick={() => setEditando(m)}>Editar</Botao>
            <Botao variante="vermelho" onClick={() => confirm(`Excluir "${m.nome}" e o arquivo?`) &&
              executar(() => api.delete(`${BASE}/materiais/${m.id}`), "Material excluído.")}>Excluir</Botao>
          </span>
        </Cartao>
      ))}
      {editando && <FormMaterial material={editando === "novo" ? undefined : editando} onFechar={() => setEditando(null)} />}
    </div>
  );
}
