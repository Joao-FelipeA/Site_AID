import { useEffect, useState } from "react";
import { fotoEmCache, manterSoFotosDe } from "../lib/fotos";
import { useAuth } from "../lib/auth";

interface AvatarProps {
  tamanho: "mini" | "perfil";
  classe?: string;
}

const MEDIDA = { mini: "size-9 text-sm", perfil: "size-32 text-5xl" } as const;

/** Foto do usuario logado; sem foto (ou se falhar), o circulo com a inicial do nome. */
export default function Avatar({ tamanho, classe = "" }: AvatarProps) {
  const { usuario } = useAuth();
  const uuid = usuario?.uuid;
  const temFoto = usuario?.temFoto ?? false;
  const versao = uuid ? `${uuid}:${usuario?.dtaAtualizacao}` : null;
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (uuid) manterSoFotosDe(uuid);
  }, [uuid]);

  useEffect(() => {
    if (!versao || !temFoto) return;
    let ativo = true;
    let criada: string | null = null;
    fotoEmCache(versao, tamanho)
      .then((blob) => {
        if (!ativo || !blob) return;
        criada = URL.createObjectURL(blob);
        setUrl(criada);
      })
      .catch(() => {});
    return () => {
      ativo = false;
      if (criada) URL.revokeObjectURL(criada);
      setUrl(null);
    };
  }, [versao, temFoto, tamanho]);

  const base = `${MEDIDA[tamanho]} shrink-0 rounded-full border border-[var(--linha-forte)] bg-sunken overflow-hidden`;

  if (url && temFoto) {
    return (
      <img
        src={url}
        alt={tamanho === "perfil" ? "Sua foto de perfil" : ""}
        className={`${base} object-cover anim-aparecer ${classe}`}
      />
    );
  }

  const inicial = usuario?.nome.trim().charAt(0).toUpperCase() ?? "";
  return (
    <span
      aria-hidden="true"
      className={`${base} inline-flex items-center justify-center font-headline font-semibold text-neon ${classe}`}
    >
      {inicial}
    </span>
  );
}
