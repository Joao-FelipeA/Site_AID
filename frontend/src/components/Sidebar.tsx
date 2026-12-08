import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import Avatar from "./Avatar";
import { Icone } from "./Icone";
import { Marca } from "./Marca";

type Entrada = [rotulo: string, icone: string, destino: string];
interface Grupo {
  titulo?: string;
  entradas: Entrada[];
}

const planejamento = (aba: string) => `/planejamento?aba=${aba}`;

const MENU_ADMIN: Grupo[] = [
  {
    titulo: "Planejamento",
    entradas: [
      ["Painel", "dashboard", planejamento("painel")],
      ["Calendário", "calendar_month", planejamento("calendario")],
      ["Semestres", "event_note", planejamento("semestres")],
      ["Aulas", "co_present", planejamento("aulas")],
      ["Módulos", "layers", planejamento("modulos")],
      ["Atividades práticas", "build", planejamento("atividades")],
      ["Materiais", "folder", planejamento("materiais")],
      ["Histórico", "history", planejamento("historico")],
      ["Relatórios", "bar_chart", planejamento("relatorios")],
      ["Configurações", "tune", planejamento("configuracoes")],
    ],
  },
  {
    titulo: "Administração",
    entradas: [
      ["Usuários", "group", "/admin?aba=usuarios"],
      ["Presença", "qr_code_2", "/admin?aba=aulas"],
      ["Robótica", "smart_toy", "/admin?aba=robotica"],
      ["Inscrições", "how_to_reg", "/admin?aba=inscricoes"],
      ["Turma", "groups", "/admin?aba=turma"],
      ["Doações", "volunteer_activism", "/admin?aba=doacoes"],
      ["Notícias", "newspaper", "/admin?aba=noticias"],
      ["Fórum", "forum", "/admin?aba=forum"],
    ],
  },
  { entradas: [["Meu perfil", "account_circle", "/perfil"]] },
];

const MENU_ALUNO: Grupo[] = [
  {
    entradas: [
      ["Meu painel", "dashboard", "/dashboard"],
      ["Materiais", "folder", "/materiais"],
      ["Meu perfil", "account_circle", "/perfil"],
    ],
  },
];

const MENU_SITE: Grupo = {
  titulo: "Site",
  entradas: [
    ["Início", "home", "/"],
    ["Fórum", "forum", "/forum"],
    ["Registrar doação", "recycling", "/doacao"],
    ["Quem nós somos", "diversity_3", "/quem-somos"],
    ["Fale conosco", "chat", "/fale-conosco"],
  ],
};

/** A aba padrão de cada página vale quando a URL não traz "aba". */
const ABA_PADRAO: Record<string, string> = { "/planejamento": "painel", "/admin": "usuarios" };

export function Sidebar({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const { usuario, logout } = useAuth();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const grupos = [...(usuario?.eAdmin ? MENU_ADMIN : MENU_ALUNO), MENU_SITE];
  const abaAtual = new URLSearchParams(search).get("aba") ?? ABA_PADRAO[pathname] ?? "";

  const ativo = (destino: string) => {
    const [caminho, consulta] = destino.split("?");
    return pathname === caminho && (!consulta || new URLSearchParams(consulta).get("aba") === abaAtual);
  };

  // Denuncias abertas no forum: conferidas a cada mudanca de tela, para ninguem
  // depender de lembrar de abrir a fila.
  const [denuncias, setDenuncias] = useState(0);
  const moderador = Boolean(usuario?.eAdmin && usuario.senhaAlterada);
  useEffect(() => {
    if (!moderador) return;
    let valido = true;
    api
      .get<unknown[]>("/forum/admin/denuncias")
      .then((lista) => valido && setDenuncias(lista.length))
      .catch(() => {});
    return () => {
      valido = false;
    };
  }, [moderador, pathname, search]);

  useEffect(() => {
    if (!aberto) return;
    const fechar = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [aberto, onFechar]);

  return (
    <>
      {aberto && <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={onFechar} />}
      <aside
        className={`print:hidden fixed inset-y-0 left-0 z-50 w-64 flex flex-col border-r border-cyan/15 bg-[linear-gradient(180deg,#00100b,#01271e)] transition-[translate,visibility] duration-200 lg:translate-x-0 lg:visible ${
          aberto ? "translate-x-0 visible" : "-translate-x-full invisible"
        }`}
      >
        <div className="px-5 pt-5 pb-4 border-b border-cyan/15">
          <Marca />
        </div>
        <nav aria-label="Menu principal" className="flex-1 overflow-y-auto px-3 py-3">
          {grupos.map((grupo, i) => (
            <div key={grupo.titulo ?? i} className="mb-3">
              {grupo.titulo && <p className="px-3 py-1 text-xs text-gray-500 font-sub">{grupo.titulo}</p>}
              {grupo.entradas.map(([rotulo, icone, destino]) => (
                <Link
                  key={destino}
                  to={destino}
                  onClick={onFechar}
                  aria-current={ativo(destino) ? "page" : undefined}
                  className={`relative flex items-center gap-3 rounded-[10px] px-3 py-2 text-[0.92rem] font-medium transition-colors ${
                    ativo(destino)
                      ? "text-ice bg-[linear-gradient(90deg,rgba(20,189,149,0.22),rgba(12,94,206,0.1))] before:absolute before:-left-3 before:inset-y-2 before:w-[3px] before:rounded-r before:bg-cyan"
                      : "text-gray-400 hover:text-ice hover:bg-cyan/10"
                  }`}
                >
                  <Icone nome={icone} className={`text-[19px] ${ativo(destino) ? "text-cyan" : ""}`} />
                  {rotulo}
                  {destino === "/admin?aba=forum" && moderador && denuncias > 0 && (
                    <span className="ml-auto rounded-full bg-yellow-400 px-2 text-xs font-bold text-black">
                      {denuncias}
                      <span className="sr-only"> {denuncias === 1 ? "denúncia aberta" : "denúncias abertas"}</span>
                    </span>
                  )}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="border-t border-cyan/15 p-4 flex items-center gap-3">
          <Avatar tamanho="mini" />
          <span className="flex-1 min-w-0">
            <span className="block truncate text-sm text-ice">{usuario?.nome}</span>
            <span className="block text-xs text-gray-500">{usuario?.eAdmin ? "Administração" : "Aluno"}</span>
          </span>
          <button
            onClick={() => {
              logout();
              navigate("/login");
            }}
            className="flex items-center gap-1.5 rounded-lg border border-red-500/30 px-3 py-1.5 text-sm text-red-300 hover:bg-red-500/15"
          >
            <Icone nome="logout" className="text-[17px]" />
            Sair
          </button>
        </div>
      </aside>
    </>
  );
}
