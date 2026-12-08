import { useEffect, useState } from "react";
import { fotoAutorEmCache } from "../lib/fotos";

interface AvatarAutorProps {
  autorUuid: string | null;
  nome: string;
}

/** Miniatura do autor no forum; sem foto (autorUuid nulo, 404 ou falha), o circulo com a inicial. */
export default function AvatarAutor({ autorUuid, nome }: AvatarAutorProps) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!autorUuid) return;
    let ativo = true;
    let criada: string | null = null;
    fotoAutorEmCache(autorUuid)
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
  }, [autorUuid]);

  const base = "size-9 shrink-0 rounded-full border border-[var(--linha-forte)] bg-sunken overflow-hidden";

  if (url && autorUuid) return <img src={url} alt="" className={`${base} object-cover anim-aparecer`} />;

  return (
    <span aria-hidden="true" className={`${base} inline-flex items-center justify-center text-sm font-headline font-semibold text-neon`}>
      {(Array.from(nome.trim())[0] ?? "").toUpperCase()}
    </span>
  );
}
