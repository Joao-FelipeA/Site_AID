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
  const { atualizarUsuario } = useAuth();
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
          <h2 className="font-headline text-xl font-semibold text-white mb-1 text-center">
            Troque sua senha
          </h2>
          <p className="font-body text-[0.8rem] text-gray-400 max-w-[90%] leading-relaxed font-light text-center">
            Você ainda está usando a senha padrão. Por segurança, defina uma senha nova antes de continuar.
          </p>
        </div>

        <form onSubmit={salvar} className="w-full flex flex-col gap-4">
          <Campo label="Senha Atual" valor={senhaAtual} onChange={setSenhaAtual} />
          <Campo label="Nova Senha" valor={novaSenha} onChange={setNovaSenha} minLength={8} />
          <Campo label="Confirmar Nova Senha" valor={confirmarSenha} onChange={setConfirmarSenha} minLength={8} />

          <button
            type="submit"
            disabled={carregando}
            className="w-full mt-2 btn-neon-fill rounded-md py-[8px] flex justify-center items-center"
          >
            <span className="font-headline font-bold text-[0.95rem] text-white">
              Salvar Nova Senha
            </span>
          </button>
        </form>
      </HudContainer>
    </Layout>
  );
}

function Campo({
  label,
  valor,
  onChange,
  minLength,
}: {
  label: string;
  valor: string;
  onChange: (valor: string) => void;
  minLength?: number;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between items-center px-1">
        <span className="font-body text-xs text-gray-300 font-semibold">
          {label}
        </span>
      </div>
      <div className="relative w-full rounded-md input-glow-border bg-sunken flex items-center px-3 py-2.5">
        <input
          type="password"
          required
          minLength={minLength}
          value={valor}
          onChange={(e) => onChange(e.target.value)}
          className="w-full bg-transparent border-none text-gray-400 text-base focus:outline-none focus:ring-0 p-0"
        />
      </div>
    </div>
  );
}
