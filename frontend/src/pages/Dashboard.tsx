import { CabecalhoPagina } from "../components/CabecalhoPagina";
import { Icone } from "../components/Icone";
import { useEffect, useState } from "react";
import { Layout } from "../components/Layout";
import { Banner } from "../components/Banner";
import { AvisoFaltas } from "../components/AvisoFaltas";
import { api, ApiError } from "../lib/api";
import { labelDiaSemana, labelOrigemDiaAula } from "../lib/diasSemana";
import { labelHorarioRobotica, labelOrigemRobotica } from "../lib/horarioRobotica";
import type { Usuario } from "../lib/types";

export function Dashboard() {
  const [perfil, setPerfil] = useState<Usuario | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<Usuario>("/usuarios/me")
      .then(setPerfil)
      .catch((e) => setErro(e instanceof ApiError ? e.message : "Falha ao carregar o dashboard."));
  }, []);

  return (
    <Layout largura="max-w-3xl">
      <CabecalhoPagina
        titulo={perfil ? `Olá, ${perfil.nome.split(" ")[0]}` : "Meu painel"}
        descricao="Seu dia de aula e sua frequência no projeto."
      />
      <Banner texto={erro} tipo="erro" />
      <AvisoFaltas faltas={perfil?.faltas} />

      <section className="relative overflow-hidden rounded-2xl border border-cyan/35 p-6 flex flex-wrap items-center justify-between gap-5 bg-[radial-gradient(520px_220px_at_100%_0%,rgba(12,94,206,0.38),transparent_70%),linear-gradient(135deg,rgba(18,77,62,0.95),rgba(1,39,30,0.96))]">
        <div>
          <p className="flex items-center gap-2 font-sub text-cyan">
            <Icone nome="calendar_month" className="text-[18px]" />
            Seu dia de aula
          </p>
          <p className="mt-2 font-headline text-3xl font-semibold">
            {!perfil ? "Carregando…" : perfil.diaAula ? labelDiaSemana(perfil.diaAula) : "Ainda sem dia atribuído"}
          </p>
          {perfil?.diaAula && perfil.origemDiaAula && (
            <p className="mt-2 inline-block rounded-full border border-amber-300/40 bg-amber-300/10 px-3 py-0.5 text-sm text-amber-200">
              {labelOrigemDiaAula(perfil.origemDiaAula)}
            </p>
          )}
        </div>
        <div className="rounded-xl border border-cyan/20 bg-black/30 px-6 py-4 text-center">
          <p className="font-headline text-4xl font-bold">{perfil?.frequencia ?? 0}</p>
          <p className="mt-1 text-sm text-gray-400">aulas com presença</p>
        </div>
      </section>

      {perfil?.interesseRobotica && (
        <div className="cartao p-5 flex items-center gap-4">
          <span className="grid place-items-center w-12 h-12 shrink-0 rounded-xl bg-violet-400/10 text-violet-300">
            <Icone nome="smart_toy" className="text-[26px]" />
          </span>
          <div>
            <p className="font-sub text-ice">Robótica</p>
            <p className="text-gray-300">
              {perfil.horarioRobotica
                ? `Sexta-feira, ${labelHorarioRobotica(perfil.horarioRobotica)}`
                : "Nenhum horário de robótica atribuído ainda."}
            </p>
            {perfil.horarioRobotica && perfil.origemHorarioRobotica === "REALOCADO" && (
              <p className="text-sm text-amber-200">{labelOrigemRobotica(perfil.origemHorarioRobotica)}</p>
            )}
          </div>
        </div>
      )}

      <p className="flex items-center gap-3 rounded-xl border border-dashed border-cyan/25 p-4 text-sm text-gray-400">
        <Icone nome="qr_code_scanner" className="text-[24px] text-cyan" />
        Para marcar presença, escaneie o QR code mostrado na aula.
      </p>
    </Layout>
  );
}
