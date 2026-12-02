-- CreateEnum
CREATE TYPE "StatusTopico" AS ENUM ('ABERTO', 'FECHADO');

-- CreateEnum
CREATE TYPE "EstadoMensagem" AS ENUM ('VISIVEL', 'OCULTA', 'REMOVIDA');

-- CreateTable
CREATE TABLE "forum_topico" (
    "uuid" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "status" "StatusTopico" NOT NULL DEFAULT 'ABERTO',
    "dta_criacao" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dta_ultima_atividade" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "forum_topico_pkey" PRIMARY KEY ("uuid")
);

-- CreateTable
CREATE TABLE "forum_mensagem" (
    "uuid" TEXT NOT NULL,
    "topico_uuid" TEXT NOT NULL,
    "autor_uuid" TEXT,
    "autor_rgm" TEXT NOT NULL,
    "autor_nome" TEXT NOT NULL,
    "autor_admin" BOOLEAN NOT NULL DEFAULT false,
    "texto" TEXT NOT NULL,
    "eh_primeira" BOOLEAN NOT NULL DEFAULT false,
    "estado" "EstadoMensagem" NOT NULL DEFAULT 'VISIVEL',
    "dta_criacao" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dta_edicao" TIMESTAMP(3),

    CONSTRAINT "forum_mensagem_pkey" PRIMARY KEY ("uuid")
);

-- CreateTable
CREATE TABLE "forum_denuncia" (
    "uuid" TEXT NOT NULL,
    "mensagem_uuid" TEXT NOT NULL,
    "denunciante_uuid" TEXT NOT NULL,
    "dta_criacao" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvida" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "forum_denuncia_pkey" PRIMARY KEY ("uuid")
);

-- CreateTable
CREATE TABLE "forum_bloqueio" (
    "rgm" TEXT NOT NULL,
    "dta_criacao" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "bloqueado_por" TEXT NOT NULL,

    CONSTRAINT "forum_bloqueio_pkey" PRIMARY KEY ("rgm")
);

-- CreateIndex
CREATE INDEX "forum_topico_dta_ultima_atividade_idx" ON "forum_topico"("dta_ultima_atividade" DESC);

-- CreateIndex
CREATE INDEX "forum_mensagem_topico_uuid_dta_criacao_idx" ON "forum_mensagem"("topico_uuid", "dta_criacao");

-- CreateIndex
CREATE INDEX "forum_mensagem_autor_uuid_idx" ON "forum_mensagem"("autor_uuid");

-- CreateIndex
CREATE UNIQUE INDEX "forum_denuncia_mensagem_uuid_denunciante_uuid_key" ON "forum_denuncia"("mensagem_uuid", "denunciante_uuid");

-- AddForeignKey
ALTER TABLE "forum_mensagem" ADD CONSTRAINT "forum_mensagem_topico_uuid_fkey" FOREIGN KEY ("topico_uuid") REFERENCES "forum_topico"("uuid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forum_mensagem" ADD CONSTRAINT "forum_mensagem_autor_uuid_fkey" FOREIGN KEY ("autor_uuid") REFERENCES "usuario"("uuid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forum_denuncia" ADD CONSTRAINT "forum_denuncia_mensagem_uuid_fkey" FOREIGN KEY ("mensagem_uuid") REFERENCES "forum_mensagem"("uuid") ON DELETE CASCADE ON UPDATE CASCADE;

