import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import Avatar from "./Avatar";
import { Icone } from "./Icone";
import { Marca } from "./Marca";

const NOVOS: [rotulo: string, icone: string, aba: string, novo: string][] = [
  ["Aula", "co_present", "aulas", "aula"],
  ["Compromisso", "flag", "calendario", "compromisso"],
  ["Atividade prática", "build", "atividades", "atividade"],
  ["Material", "upload_file", "materiais", "material"],
];

/** Barra do topo: menu (telas pequenas), pesquisa geral e atalho "Novo". */
export function Topbar({ onAbrirMenu }: { onAbrirMenu: () => void }) {
  const { usuario } = useAuth();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const parametros = new URLSearchParams(search);
  const naPesquisa = pathname === "/planejamento" && parametros.get("aba") === "pesquisa";
  const [termo, setTermo] = useState(naPesquisa ? (parametros.get("q") ?? "") : "");
  const [novoAberto, setNovoAberto] = useState(false);
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const atalho = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNovoAberto(false);
      const digitando = (e.target as HTMLElement).closest("input, textarea, select, [contenteditable]");
      if (e.key === "/" && !digitando) {
        e.preventDefault();
        campo.current?.focus();
      }
    };
    window.addEventListener("keydown", atalho);
    return () => window.removeEventListener("keydown", atalho);
  }, []);

  function pesquisar(evento: FormEvent) {
    evento.preventDefault();
    navigate(`/planejamento?aba=pesquisa&q=${encodeURIComponent(termo.trim())}`);
  }

  return (
    <header className="print:hidden sticky top-0 z-30 flex items-center gap-3 px-4 md:px-7 py-3 border-b border-cyan/15 bg-[#011913]/80 backdrop-blur-md min-h-[64px]">
      <button
        onClick={onAbrirMenu}
        aria-label="Abrir menu"
        className="lg:hidden flex rounded-lg border border-cyan/25 p-2 text-cyan"
      >
        <Icone nome="menu" />
      </button>
      {/* O menu lateral (com o logo) só existe em telas grandes. */}
      <span className="lg:hidden">
        <Marca compacta />
      </span>

      {usuario?.eAdmin ? (
        <>
          <form onSubmit={pesquisar} role="search" className="hidden sm:flex flex-1 max-w-xl items-center gap-2 rounded-[10px] border border-cyan/20 bg-black/35 px-3 focus-within:border-cyan">
            <Icone nome="search" className="text-[19px] text-gray-500" />
            <input
              ref={campo}
              type="search"
              value={termo}
              onChange={(e) => setTermo(e.target.value)}
              placeholder="Pesquisar no planejamento"
              aria-label="Pesquisar no planejamento"
              title="Atalho: tecla /"
              className="w-full min-w-0 bg-transparent py-2 text-sm focus:outline-none placeholder:text-gray-500"
            />
          </form>
          <Link
            to="/planejamento?aba=pesquisa"
            aria-label="Pesquisar no planejamento"
            className="sm:hidden ml-auto flex rounded-lg border border-cyan/25 p-2 text-cyan"
          >
            <Icone nome="search" />
          </Link>
          <div className="relative sm:ml-auto">
            <button
              onClick={() => setNovoAberto((a) => !a)}
              aria-expanded={novoAberto}
              className="btn-neon-fill flex items-center gap-1.5 rounded-[10px] px-4 py-2 text-sm font-semibold"
            >
              <Icone nome="add" className="text-[19px] text-white" />
              <span>Novo</span>
            </button>
            {novoAberto && (
              <>
                <div className="fixed inset-0" onClick={() => setNovoAberto(false)} />
                <div className="anim-menu absolute right-0 mt-2 w-52 cartao !bg-panel p-1.5 shadow-xl">
                  {NOVOS.map(([rotulo, icone, aba, novo]) => (
                    <Link
                      key={novo}
                      to={`/planejamento?aba=${aba}&novo=${novo}`}
                      onClick={() => setNovoAberto(false)}
                      className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-gray-200 hover:bg-cyan/15"
                    >
                      <Icone nome={icone} className="text-[18px] text-cyan" />
                      {rotulo}
                    </Link>
                  ))}
                </div>
              </>
            )}
          </div>
        </>
      ) : (
        <span className="font-sub text-ice">Projeto AID</span>
      )}

      <Link
        to="/perfil"
        aria-label="Meu perfil"
        title={usuario?.nome}
        className={`lg:hidden flex items-center shrink-0 ${usuario?.eAdmin ? "" : "ml-auto"}`}
      >
        <Avatar tamanho="mini" />
      </Link>
    </header>
  );
}
