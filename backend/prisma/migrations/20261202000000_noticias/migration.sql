-- CreateTable
CREATE TABLE "noticia" (
    "id" SERIAL NOT NULL,
    "titulo" TEXT NOT NULL,
    "resumo" TEXT NOT NULL DEFAULT '',
    "texto" TEXT NOT NULL,
    "publicada" BOOLEAN NOT NULL DEFAULT false,
    "publicada_em" TIMESTAMP(3),
    "imagem_chave" TEXT,
    "imagem_descricao" TEXT NOT NULL DEFAULT '',
    "criada_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizada_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "noticia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "noticia_imagem_chave_key" ON "noticia"("imagem_chave");

-- CreateIndex
CREATE INDEX "noticia_publicada_publicada_em_idx" ON "noticia"("publicada", "publicada_em");

