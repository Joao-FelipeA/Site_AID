import { useEffect, useState } from "react";
import { baixarArquivo, buscarFotoDeDoacao } from "../../lib/api";

/** Miniatura de uma foto de doacao: o arquivo e privado, entao vem com o token. */
export function FotoDoada({
  doacaoUuid,
  fotoUuid,
  rotulo,
  aoRemover,
  aoFalhar,
}: {
  doacaoUuid: string;
  fotoUuid: string;
  rotulo: string;
  aoRemover: () => void;
  aoFalhar: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let endereco: string | null = null;
    let saiu = false;
    buscarFotoDeDoacao(doacaoUuid, fotoUuid)
      .then((blob) => {
        if (saiu || !blob) return;
        endereco = URL.createObjectURL(blob);
        setUrl(endereco);
      })
      .catch(() => undefined);
    return () => {
      saiu = true;
      if (endereco) URL.revokeObjectURL(endereco);
    };
  }, [doacaoUuid, fotoUuid]);

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`Abrir ${rotulo}`}
        onClick={() => baixarArquivo(`/doacoes/${doacaoUuid}/fotos/${fotoUuid}`, "doacao.webp", false).catch(aoFalhar)}
        className="grid h-20 w-20 place-items-center overflow-hidden rounded-md border border-cyan/30 bg-black/25 text-xs text-gray-500"
      >
        {url ? <img src={url} alt={rotulo} className="h-full w-full object-cover" /> : "Foto"}
      </button>
      <button
        type="button"
        aria-label={`Remover ${rotulo}`}
        onClick={aoRemover}
        className="absolute -right-2 -top-2 grid h-7 w-7 place-items-center rounded-full border border-red-500/40 bg-panel text-xs text-red-300 hover:bg-red-900"
      >
        ✕
      </button>
    </div>
  );
}
