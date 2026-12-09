import { useEffect, useState } from "react";
import { Banner } from "../components/Banner";
import { CabecalhoPagina } from "../components/CabecalhoPagina";
import { Icone } from "../components/Icone";
import { Layout } from "../components/Layout";
import { api, ApiError, baixarArquivo } from "../lib/api";
import { acentuar } from "../lib/erros";

interface Material {
  id: number;
  nome: string;
  descricao: string;
  tipo: string;
  arquivoNome: string | null;
  tamanho: number | null;
  visualizavel: boolean;
}

interface Grupo {
  id: number | null;
  nome: string;
  materiais: Material[];
}

const mensagem = (e: unknown, padrao: string) => (e instanceof ApiError ? acentuar(e.message) : padrao);

const tamanhoLegivel = (bytes: number) =>
  bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1).replace(".", ",")} MB`;

const BOTAO = "rounded-md border border-cyan/40 px-3 py-1.5 text-sm text-cyan hover:bg-cyan/10";

export function Materiais() {
  const [grupos, setGrupos] = useState<Grupo[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ grupos: Grupo[] }>("/materiais")
      .then((r) => setGrupos(r.grupos))
      .catch((e) => setErro(mensagem(e, "Não foi possível carregar os materiais.")));
  }, []);

  const abrir = (m: Material, baixar: boolean) => {
    setErro(null);
    baixarArquivo(`/materiais/${m.id}/arquivo`, m.arquivoNome ?? "arquivo", baixar).catch((e) =>
      setErro(mensagem(e, "Não foi possível abrir o arquivo.")),
    );
  };

  return (
    <Layout largura="max-w-3xl">
      <CabecalhoPagina titulo="Materiais" descricao="O que a equipe liberou para você, organizado por módulo." />
      <Banner texto={erro} />
      {!grupos && !erro && <p className="text-gray-400">Carregando…</p>}
      {grupos?.length === 0 && (
        <p className="cartao p-5 text-gray-400">
          Ainda não há materiais disponíveis. Eles aparecem aqui quando a equipe liberar.
        </p>
      )}
      {grupos?.map((grupo) => (
        <details key={grupo.id ?? "gerais"} open={grupos.length <= 3} className="cartao">
          <summary className="cursor-pointer px-4 py-4 font-headline text-lg font-semibold text-ice [overflow-wrap:anywhere]">
            {grupo.nome}{" "}
            <span className="font-body text-sm font-normal text-gray-400">
              {grupo.materiais.length} {grupo.materiais.length === 1 ? "arquivo" : "arquivos"}
            </span>
          </summary>
          <ul className="divide-y divide-cyan/10 border-t border-cyan/10">
            {grupo.materiais.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0 flex-1 basis-52 [overflow-wrap:anywhere]">
                  <p className="text-ice">{m.nome}</p>
                  <p className="text-xs text-gray-400">
                    {m.arquivoNome}
                    {m.tamanho ? ` · ${tamanhoLegivel(m.tamanho)}` : ""}
                  </p>
                  {m.descricao && <p className="mt-1 whitespace-pre-wrap text-sm text-gray-300">{m.descricao}</p>}
                </div>
                <div className="flex gap-2">
                  {m.visualizavel && (
                    <button type="button" className={BOTAO} onClick={() => abrir(m, false)} aria-label={`Ver ${m.nome}`}>
                      <Icone nome="visibility" className="mr-1 align-middle text-base" />
                      Ver
                    </button>
                  )}
                  <button type="button" className={BOTAO} onClick={() => abrir(m, true)} aria-label={`Baixar ${m.nome}`}>
                    <Icone nome="download" className="mr-1 align-middle text-base" />
                    Baixar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </Layout>
  );
}
