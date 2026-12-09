-- Fotos opcionais anexadas pelo doador. Os arquivos ficam no armazenamento privado.
CREATE TABLE "doacao_foto" (
    "uuid" TEXT NOT NULL,
    "doacao_id" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "dta_criacao" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "doacao_foto_pkey" PRIMARY KEY ("uuid")
);
CREATE INDEX "doacao_foto_doacao_id_idx" ON "doacao_foto"("doacao_id");
ALTER TABLE "doacao_foto" ADD CONSTRAINT "doacao_foto_doacao_id_fkey" FOREIGN KEY ("doacao_id") REFERENCES "doacao"("uuid") ON DELETE CASCADE ON UPDATE CASCADE;
