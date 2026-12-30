-- Pares de fotos (como o equipamento chegou e como foi entregue) da pagina inicial.
CREATE TABLE "antes_depois" (
    "id" SERIAL NOT NULL,
    "legenda" TEXT NOT NULL DEFAULT '',
    "antes_chave" TEXT NOT NULL,
    "depois_chave" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "antes_depois_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "antes_depois_antes_chave_key" ON "antes_depois"("antes_chave");
CREATE UNIQUE INDEX "antes_depois_depois_chave_key" ON "antes_depois"("depois_chave");
