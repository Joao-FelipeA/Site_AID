import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Layout } from "../components/Layout";
import { Banner } from "../components/Banner";
import { Icone } from "../components/Icone";
import { api, ApiError, urlImagemNoticia } from "../lib/api";
import type { NoticiaCompleta } from "../lib/types";

const NAO_ENCONTRADA = "Notícia não encontrada.";

export function Noticia() {
  const { id = "" } = useParams();

  return (
    <Layout publica largura="max-w-3xl">
      <Link to="/" className="flex w-fit items-center gap-1.5 text-sm text-cyan hover:underline">
        <Icone nome="arrow_back" className="text-[18px]" />
        Voltar ao início
      </Link>
      {/* A chave reinicia o carregamento ao trocar de notícia. */}
      <Conteudo key={id} id={id} />
    </Layout>
  );
}

function Conteudo({ id }: { id: string }) {
  // Só números viram requisição: o resto não é endereço de notícia.
  const idValido = /^\d+$/.test(id);
  const [noticia, setNoticia] = useState<NoticiaCompleta | null>(null);
  const [erro, setErro] = useState<string | null>(idValido ? null : NAO_ENCONTRADA);

  useEffect(() => {
    if (!idValido) return;
    let atual = true;
    api
      .get<NoticiaCompleta>(`/noticias/${id}`)
      .then((resposta) => atual && setNoticia(resposta))
      .catch((falha) => {
        if (!atual) return;
        const sumiu = falha instanceof ApiError && falha.status === 404;
        setErro(sumiu ? NAO_ENCONTRADA : "Não foi possível carregar a notícia.");
      });
    return () => {
      atual = false;
    };
  }, [id, idValido]);

  if (erro) return <Banner texto={erro} />;
  if (!noticia) {
    return (
      <div role="status" className="flex flex-col gap-3">
        <span className="sr-only">Carregando notícia…</span>
        <div className="esqueleto h-10 w-3/4" />
        <div className="esqueleto h-64" />
        <div className="esqueleto h-24" />
      </div>
    );
  }

  return (
    <article className="anim-entrar flex flex-col gap-4 mb-10 [overflow-wrap:anywhere]">
      <header>
        <h1 className="font-headline text-[1.75rem] md:text-4xl leading-tight font-semibold text-ice">{noticia.titulo}</h1>
        <time dateTime={noticia.publicadaEm} className="mt-2 block text-sm text-gray-500">
          {new Date(noticia.publicadaEm).toLocaleDateString("pt-BR")}
        </time>
      </header>
      {noticia.temImagem && (
        <img
          src={urlImagemNoticia(noticia.id)}
          alt={noticia.imagemDescricao}
          className="w-full h-auto rounded-2xl border border-cyan/20"
        />
      )}
      <p className="whitespace-pre-wrap leading-relaxed text-gray-200">{noticia.texto}</p>
    </article>
  );
}
