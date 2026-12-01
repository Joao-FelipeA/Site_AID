import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Layout } from "../../components/Layout";
import { Banner } from "../../components/Banner";
import { CabecalhoPagina } from "../../components/CabecalhoPagina";
import { api } from "../../lib/api";
import { PlanejamentoContexto, mensagemDeErro } from "./base";
import { Calendario } from "./Calendario";
import { Painel } from "./Painel";
import { Aulas } from "./Aulas";
import { Atividades, Materiais, Modulos } from "./Cadastros";
import { Configuracoes, Semestres } from "./Semestres";
import { Historico, Pesquisa, Relatorios } from "./Consultas";
import type { Estado } from "./tipos";

const ABAS = {
  painel: ["Painel do projeto", "A próxima aula, o andamento dos módulos e os compromissos.", Painel],
  calendario: ["Calendário", "Aulas e compromissos por dia, semana ou mês. Clique em um dia para ver os detalhes.", Calendario],
  semestres: ["Semestres", "Monte o plano de cada curso; as datas saem do início do semestre e dos dias das turmas.", Semestres],
  aulas: ["Aulas", "Todas as aulas planejadas, avulsas ou geradas pelo plano.", Aulas],
  modulos: ["Módulos", "Conteúdos de cada módulo e quanto já foi trabalhado.", Modulos],
  atividades: ["Atividades práticas", "Atividades ligadas a aulas e o banco de ideias para usar depois.", Atividades],
  materiais: ["Materiais", "Arquivos e referências usados nas aulas.", Materiais],
  historico: ["Histórico", "O que aconteceu em cada aula e as alterações feitas.", Historico],
  relatorios: ["Relatórios", "Indicadores de um período, prontos para exportar em PDF.", Relatorios],
  pesquisa: ["Pesquisa", "Busque em aulas, módulos, atividades, materiais e compromissos.", Pesquisa],
  configuracoes: ["Configurações", "Turmas, datas sem aula e cópia dos dados.", Configuracoes],
} as const;

export function PlanejamentoPage() {
  const [params] = useSearchParams();
  const pedida = params.get("aba") ?? "painel";
  const aba = (Object.hasOwn(ABAS, pedida) ? pedida : "painel") as keyof typeof ABAS;
  const [titulo, descricao, Conteudo] = ABAS[aba];

  const [estado, setEstado] = useState<Estado | null>(null);
  const [mensagem, setMensagem] = useState<{ texto: string; tipo: "erro" | "sucesso" } | null>(null);
  useEffect(() => setMensagem(null), [aba]);

  const recarregar = useCallback(async () => setEstado(await api.get<Estado>("/planejamento/estado")), []);

  useEffect(() => {
    recarregar().catch((e) => setMensagem({ texto: mensagemDeErro(e), tipo: "erro" }));
  }, [recarregar]);

  const executar = useCallback(async (acao: () => Promise<unknown>, sucesso?: string) => {
    setMensagem(null);
    try {
      await acao();
      await recarregar();
      if (sucesso) setMensagem({ texto: sucesso, tipo: "sucesso" });
      return true;
    } catch (e) {
      const texto = mensagemDeErro(e);
      setMensagem({ texto, tipo: "erro" });
      // O aviso do topo fica atrás do modal aberto: avisa também em janela.
      if (document.querySelector(".fixed form")) alert(texto);
      return false;
    }
  }, [recarregar]);

  return (
    <Layout largura="max-w-[1400px]">
      <div className="w-full flex flex-col gap-4 mb-12">
        <CabecalhoPagina titulo={titulo} descricao={descricao} />
        <div className="print:hidden">
          <Banner texto={mensagem?.texto ?? null} tipo={mensagem?.tipo} />
        </div>
        {estado ? (
          <PlanejamentoContexto.Provider value={{ estado, executar }}>
            <div key={aba} className="anim-entrar">
              <Conteudo />
            </div>
          </PlanejamentoContexto.Provider>
        ) : (
          <div role="status" className="flex flex-col gap-3">
            <span className="sr-only">Carregando…</span>
            <div className="esqueleto h-24" />
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="esqueleto h-28" />
              <div className="esqueleto h-28" />
              <div className="esqueleto h-28" />
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
