-- CreateTable
CREATE TABLE "noticia_externa" (
    "id" SERIAL NOT NULL,
    "fonte" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "link" TEXT NOT NULL,
    "publicada_em" TIMESTAMP(3) NOT NULL,
    "oculta" BOOLEAN NOT NULL DEFAULT false,
    "coletada_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "noticia_externa_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "noticia_externa_link_key" ON "noticia_externa"("link");

-- CreateIndex
CREATE INDEX "noticia_externa_oculta_publicada_em_idx" ON "noticia_externa"("oculta", "publicada_em");

