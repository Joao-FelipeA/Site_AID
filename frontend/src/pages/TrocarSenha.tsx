import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Layout } from "../components/Layout";
import { HudContainer } from "../components/HudContainer";
import { Banner } from "../components/Banner";
import { api, ApiError } from "../lib/api";
import { useAuth, paginaInicialParaUsuario } from "../lib/auth";
import { destinoSeguro } from "../lib/redirecionar";
import type { Usuario } from "../lib/types";

export function TrocarSenha() {
  const { usuario, atualizarUsuario } = useAuth();
  // Quem chega pelo "Meu perfil" já trocou a senha inicial: o aviso de obrigação não vale para essa pessoa.
  const primeiroAcesso = !usuario?.senhaAlterada;
  const [mostrar, setMostrar] = useState(false);
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [senhaAtual, setSenhaAtual] = useState("");
  const [novaSenha, setNovaSenha] = useState("");
  const [confirmarSenha, setConfirmarSenha] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setErro(null);

    if (novaSenha !== confirmarSenha) {
      setErro("A nova senha e a confirmação não são iguais.");
      return;
    }

    setCarregando(true);
    try {
      const usuarioAtualizado = await api.put<Usuario>("/usuarios/me/senha", { senhaAtual, novaSenha });
      atualizarUsuario(usuarioAtualizado);
      navigate(destinoSeguro(params.get("redirect"), paginaInicialParaUsuario(usuarioAtualizado)));
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : "Falha ao trocar a senha.");
      setCarregando(false);
    }
  }

  return (
    <Layout>
      <Banner texto={erro} tipo="erro" />

      <HudContainer>
        <div className="flex flex-col items-center mb-4">
          <div className="mb-1.5 text-cyan ">
            <span className="material-symbols-outlined text-[36px]">lock_reset</span>
          </div>
          <h1 className="font-headline text-xl font-semibold text-white mb-1 text-center">
            Troque sua senha
          </h1>
          <p className="font-body text-sm text-gray-400 max-w-[90%] leading-relaxed text-center">
            {primeiroAcesso
              ? "Você ainda está usando a senha inicial. Crie uma senha nova para continuar."
              : "Digite a senha atual e escolha a nova."}
          </p>
        </div>

        <form onSubmit={salvar} className="w-full flex flex-col gap-4">
          <Campo label="Senha atual" mostrar={mostrar} valor={senhaAtual} onChange={setSenhaAtual} />
          <Campo label="Nova senha (mínimo de 8 caracteres)" mostrar={mostrar} valor={novaSenha} onChange={setNovaSenha} minLength={8} />
          <Campo label="Repita a nova senha" mostrar={mostrar} valor={confirmarSenha} onChange={setConfirmarSenha} minLength={8} />
          <label className="flex items-center gap-2 text-sm text-gray-300">
            <input type="checkbox" checked={mostrar} onChange={(e) => setMostrar(e.target.checked)} className="h-4 w-4 accent-cyan" />
            Mostrar as senhas
          </label>

          <button
            type="submit"
            disabled={carregando}
            className="w-full mt-2 btn-neon-fill rounded-md py-[8px] flex justify-center items-center"
          >
            <span className="font-headline font-bold text-[0.95rem] text-white">
              Salvar nova senha
            </span>
          </button>
        </form>
      </HudContainer>
    </Layout>
  );
}

function Campo({
  label,
  mostrar,
  valor,
  onChange,
  minLength,
}: {
  label: string;
  mostrar: boolean;
  valor: string;
  onChange: (valor: string) => void;
  minLength?: number;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <div className="flex justify-between items-center px-1">
        <span className="font-body text-xs text-gray-300 font-semibold">
          {label}
        </span>
      </div>
      <div className="relative w-full rounded-md input-glow-border bg-sunken flex items-center px-3 py-2.5">
        <input
          type={mostrar ? "text" : "password"}
          required
          minLength={minLength}
          value={valor}
          onChange={(e) => onChange(e.target.value)}
          className="w-full bg-transparent border-none text-gray-400 text-base focus:outline-none focus:ring-0 p-0"
        />
      </div>
    </label>
  );
}
