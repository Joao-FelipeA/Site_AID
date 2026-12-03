-- Forum publico e conta de visitante. Migracao so aditiva: nada e removido.
-- Unica relaxacao: forum_mensagem.autor_rgm passa a aceitar nulo (visitante nao tem RGM).

-- CreateEnum
CREATE TYPE "TipoAutor" AS ENUM ('ALUNO', 'ADMIN', 'VISITANTE');

-- CreateTable
CREATE TABLE "visitante" (
    "uuid" TEXT NOT NULL,
    "google_sub" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "aceitou_regras_em" TIMESTAMP(3) NOT NULL,
    "bloqueado" BOOLEAN NOT NULL DEFAULT false,
    "dta_criacao" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dta_ultimo_acesso" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visitante_pkey" PRIMARY KEY ("uuid")
);

-- CreateIndex
CREATE UNIQUE INDEX "visitante_google_sub_key" ON "visitante"("google_sub");

-- AlterTable
ALTER TABLE "usuario" ADD COLUMN     "foto_publica" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "nome_exibicao" TEXT;

-- AlterTable
ALTER TABLE "forum_mensagem" ADD COLUMN     "autor_visitante_uuid" TEXT,
ADD COLUMN     "autor_tipo" "TipoAutor" NOT NULL DEFAULT 'ALUNO',
ALTER COLUMN "autor_rgm" DROP NOT NULL;

-- Mensagens antigas de administradores ganham o selo certo (as demais ficam ALUNO, o padrao).
UPDATE "forum_mensagem" SET "autor_tipo" = 'ADMIN' WHERE "autor_admin" = true;

-- CreateIndex
CREATE INDEX "forum_mensagem_autor_visitante_uuid_idx" ON "forum_mensagem"("autor_visitante_uuid");

-- AddForeignKey
ALTER TABLE "forum_mensagem" ADD CONSTRAINT "forum_mensagem_autor_visitante_uuid_fkey" FOREIGN KEY ("autor_visitante_uuid") REFERENCES "visitante"("uuid") ON DELETE SET NULL ON UPDATE CASCADE;
