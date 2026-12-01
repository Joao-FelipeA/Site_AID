import { api } from "../../lib/api";
import { Botao, Etiqueta, Formulario, TIPOS_COMPROMISSO, dataBr, faixaHoraria, hoje, usePlanejamento } from "./base";
import type { Compromisso } from "./tipos";

export function FormCompromisso({ compromisso, data, onFechar }: { compromisso?: Compromisso; data?: string; onFechar: () => void }) {
  const { executar } = usePlanejamento();
  return (
    <Formulario titulo={compromisso ? "Editar compromisso" : "Novo compromisso"} onFechar={onFechar}
      inicial={compromisso ?? { data: data ?? hoje(), tipo: "reuniao" }}
      campos={[
        { nome: "titulo", rotulo: "Título", obrigatorio: true },
        { nome: "tipo", rotulo: "Tipo", tipo: "selecao", opcoes: TIPOS_COMPROMISSO, obrigatorio: true },
        { nome: "data", rotulo: "Data", tipo: "data", obrigatorio: true },
        { nome: "inicio", rotulo: "Início", tipo: "hora" },
        { nome: "fim", rotulo: "Fim", tipo: "hora" },
        { nome: "descricao", rotulo: "Descrição", tipo: "area" },
        { nome: "concluido", rotulo: "Concluído", tipo: "marcar" },
      ]}
      onSalvar={(corpo) => executar(
        () => compromisso ? api.put(`/planejamento/compromissos/${compromisso.id}`, corpo) : api.post("/planejamento/compromissos", corpo),
        "Compromisso salvo.")}
    />
  );
}

export function ItemCompromisso({ compromisso: c, onEditar }: { compromisso: Compromisso; onEditar: () => void }) {
  const { executar } = usePlanejamento();
  return (
    <div className="flex flex-col gap-1.5 border-t border-cyan/15 pt-2 first:border-t-0">
      <p className={c.concluido ? "line-through opacity-60" : ""}>
        <span className="block font-semibold text-ice">{c.titulo}</span>
        <span className="block text-sm text-gray-400">{dataBr(c.data)} {faixaHoraria(c.inicio, c.fim)}</span>
      </p>
      <div className="flex gap-2 items-center flex-wrap">
        <Etiqueta cor="#b39cff">{TIPOS_COMPROMISSO[c.tipo]}</Etiqueta>
        <span className="ml-auto flex gap-2">
          <Botao onClick={onEditar}>Editar</Botao>
          <Botao variante="vermelho" titulo={`Excluir ${c.titulo}`} onClick={() => confirm(`Excluir "${c.titulo}"?`) &&
            executar(() => api.delete(`/planejamento/compromissos/${c.id}`))}>✕</Botao>
        </span>
      </div>
    </div>
  );
}
