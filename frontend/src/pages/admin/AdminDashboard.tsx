import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CabecalhoPagina } from "../../components/CabecalhoPagina";
import { Icone } from "../../components/Icone";
import { Layout } from "../../components/Layout";
import { Banner } from "../../components/Banner";
import { UsuariosTab } from "./UsuariosTab";
import { AulasTab } from "./AulasTab";
import { AulaRoboticaTab } from "./AulaRoboticaTab";
import { InscricoesTab } from "./InscricoesTab";
import { TurmaTab } from "./TurmaTab";
import { DoacoesTab } from "./DoacoesTab";
import { NoticiasTab } from "./NoticiasTab";
import { NumerosAdmin } from "./NumerosAdmin";
import { AntesDepoisAdmin } from "./AntesDepoisAdmin";
import { ForumTab } from "./ForumTab";
import { api, ApiError } from "../../lib/api";
import type { Usuario } from "../../lib/types";

type Aba = "usuarios" | "aulas" | "robotica" | "inscricoes" | "turma" | "doacoes" | "noticias" | "forum";
const SECOES: Record<Aba, [titulo: string, descricao: string]> = {
  usuarios: ["Usuários", "Alunos e administradores: cadastro, importação da planilha e senhas."],
  aulas: ["Presença", "Aulas com QR code, lista de presença e fechamento."],
  robotica: ["Robótica", "Aulas de sexta-feira por horário, com QR code próprio."],
  inscricoes: ["Inscrições", "Pedidos de quem quer participar: abrir, aprovar e avisar por WhatsApp."],
  turma: ["Turma", "Nova turma a partir das planilhas da instituição: reunião, dias de aula e entrega do acesso."],
  doacoes: ["Doações", "Quem doou e o que foi doado."],
  noticias: ["Notícias", "O que aparece na página inicial do site."],
  forum: ["Fórum", "Denúncias, tópicos, bloqueios e visitantes do fórum."],
};
export type MostrarMensagem = (texto: string, tipo?: "erro" | "sucesso") => void;

export function AdminDashboard() {
  const [params] = useSearchParams();
  const pedida = params.get("aba") ?? "usuarios";
  const aba = (Object.hasOwn(SECOES, pedida) ? pedida : "usuarios") as Aba;
  const [mensagem, setMensagem] = useState<{ texto: string; tipo: "erro" | "sucesso" } | null>(null);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);

  const mostrarMensagem: MostrarMensagem = (texto, tipo = "erro") => setMensagem({ texto, tipo });

  async function recarregarUsuarios() {
    const dados = await api.get<Usuario[]>("/usuarios");
    setUsuarios(dados);
  }

  useEffect(() => setMensagem(null), [aba]);

  useEffect(() => {
    recarregarUsuarios().catch((e) =>
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao carregar usuários."),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ativos = usuarios.filter((u) => !u.arquivado);
  const totalAdmins = ativos.filter((u) => u.eAdmin).length;
  const totalFrequencia = ativos.reduce((soma, u) => soma + u.frequencia, 0);

  return (
    <Layout largura="max-w-[1400px]">
      <div className="w-full flex flex-col gap-5 mb-12">
        <CabecalhoPagina titulo={SECOES[aba][0]} descricao={SECOES[aba][1]} />
        <Banner texto={mensagem?.texto ?? null} tipo={mensagem?.tipo} />

        {aba === "usuarios" && (
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <Metrica valor={ativos.length} label="Usuários ativos" icone="group" />
            <Metrica valor={totalAdmins} label="Administradores" icone="shield_person" />
            <Metrica valor={totalFrequencia} label="Presenças somadas" icone="how_to_reg" />
          </div>
        )}

        {aba === "usuarios" && totalAdmins === 1 && (
          <p role="note" className="rounded-md border border-yellow-500 bg-yellow-500/10 px-3 py-2 text-sm text-yellow-200">
            Há só um administrador ativo. Se essa pessoa perder o acesso, ninguém consegue redefinir a senha pelo site.
            Cadastre um segundo administrador.
          </p>
        )}

        {aba === "usuarios" && (
          <UsuariosTab usuarios={usuarios} recarregar={recarregarUsuarios} mostrarMensagem={mostrarMensagem} />
        )}
        {aba === "aulas" && <AulasTab usuarios={ativos} mostrarMensagem={mostrarMensagem} />}
        {aba === "robotica" && <AulaRoboticaTab usuarios={ativos} mostrarMensagem={mostrarMensagem} />}
        {aba === "inscricoes" && <InscricoesTab mostrarMensagem={mostrarMensagem} />}
        {aba === "turma" && <TurmaTab recarregarUsuarios={recarregarUsuarios} />}
        {aba === "doacoes" && <DoacoesTab mostrarMensagem={mostrarMensagem} />}
        {aba === "noticias" && <NoticiasTab mostrarMensagem={mostrarMensagem} />}
        {aba === "noticias" && <NumerosAdmin mostrarMensagem={mostrarMensagem} />}
        {aba === "noticias" && <AntesDepoisAdmin mostrarMensagem={mostrarMensagem} />}
        {aba === "forum" && <ForumTab mostrarMensagem={mostrarMensagem} />}
      </div>
    </Layout>
  );
}

function Metrica({ valor, label, icone }: { valor: number; label: string; icone: string }) {
  return (
    <div className="cartao p-3 sm:p-4 flex items-center gap-4">
      <span className="hidden sm:grid place-items-center w-12 h-12 rounded-xl border border-cyan/20 bg-cyan/10 text-cyan">
        <Icone nome={icone} className="text-[24px]" />
      </span>
      <span>
        <span className="block font-headline text-3xl font-bold leading-none">{valor}</span>
        <span className="block mt-1 text-xs sm:text-sm text-gray-400">{label}</span>
      </span>
    </div>
  );
}
