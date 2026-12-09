import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Icone } from "./Icone";

export const MAXIMO_FOTOS = 3;
const LIMITE_BYTES = 5 * 1024 * 1024;
const LADO_MAXIMO = 1600;
const TIPOS = ["image/jpeg", "image/png", "image/webp"];

export interface FotoEscolhida {
  id: number;
  arquivo: Blob;
  previa: string;
}

/** Foto de celular costuma passar do limite: reduz no proprio aparelho antes de enviar. */
async function reduzir(arquivo: File): Promise<Blob> {
  try {
    const imagem = await createImageBitmap(arquivo);
    const escala = Math.min(1, LADO_MAXIMO / Math.max(imagem.width, imagem.height));
    const tela = document.createElement("canvas");
    tela.width = Math.round(imagem.width * escala);
    tela.height = Math.round(imagem.height * escala);
    tela.getContext("2d")!.drawImage(imagem, 0, 0, tela.width, tela.height);
    imagem.close();
    const menor = await new Promise<Blob | null>((pronto) => tela.toBlob(pronto, "image/jpeg", 0.85));
    return menor && menor.size < arquivo.size ? menor : arquivo;
  } catch {
    return arquivo;
  }
}

let proximoId = 0;

/** Campo opcional de fotos do formulario de doacao. */
export function FotosDaDoacao({
  fotos,
  onChange,
}: {
  fotos: FotoEscolhida[];
  onChange: (fotos: FotoEscolhida[]) => void;
}) {
  const [aviso, setAviso] = useState("");
  const atuais = useRef(fotos);
  atuais.current = fotos;
  // Libera as previas quando a pagina sai da tela.
  useEffect(() => () => atuais.current.forEach((f) => URL.revokeObjectURL(f.previa)), []);

  async function escolher(evento: ChangeEvent<HTMLInputElement>) {
    const escolhidos = Array.from(evento.target.files ?? []);
    evento.target.value = "";
    setAviso("");
    const novas: FotoEscolhida[] = [];
    for (const original of escolhidos) {
      if (atuais.current.length + novas.length >= MAXIMO_FOTOS) {
        setAviso(`São no máximo ${MAXIMO_FOTOS} fotos.`);
        break;
      }
      if (!TIPOS.includes(original.type)) {
        setAviso("Use uma foto JPG, PNG ou WebP.");
        continue;
      }
      const arquivo = await reduzir(original);
      if (arquivo.size > LIMITE_BYTES) {
        setAviso("Essa foto é grande demais. Tente outra.");
        continue;
      }
      proximoId += 1;
      novas.push({ id: proximoId, arquivo, previa: URL.createObjectURL(arquivo) });
    }
    if (novas.length) onChange([...atuais.current, ...novas]);
  }

  function tirar(foto: FotoEscolhida) {
    URL.revokeObjectURL(foto.previa);
    setAviso("");
    onChange(fotos.filter((f) => f.id !== foto.id));
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold text-gray-300">Fotos (opcional)</legend>
      <p className="text-sm text-gray-400">
        Até {MAXIMO_FOTOS} fotos dos equipamentos. Só os administradores do projeto as veem.
      </p>
      {fotos.length > 0 && (
        <ul className="flex flex-wrap gap-3">
          {fotos.map((foto, indice) => (
            <li key={foto.id} className="relative">
              <img src={foto.previa} alt={`Foto ${indice + 1} escolhida`}
                className="h-24 w-24 rounded-[10px] border border-cyan/30 object-cover" />
              <button type="button" aria-label={`Remover foto ${indice + 1}`} onClick={() => tirar(foto)}
                className="absolute -right-2 -top-2 grid h-8 w-8 place-items-center rounded-full border border-red-500/40 bg-panel text-red-300 hover:bg-red-900">
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {fotos.length < MAXIMO_FOTOS && (
        <label className="btn-outline-cyan flex cursor-pointer items-center gap-1.5 self-start rounded-[10px] px-3 py-2 text-sm font-semibold focus-within:ring-2 focus-within:ring-cyan">
          <Icone nome="add" className="text-[18px]" />
          Anexar foto
          <input type="file" accept={TIPOS.join(",")} multiple onChange={escolher} className="sr-only" />
        </label>
      )}
      {aviso && <p role="alert" className="text-sm text-yellow-300">{aviso}</p>}
    </fieldset>
  );
}
