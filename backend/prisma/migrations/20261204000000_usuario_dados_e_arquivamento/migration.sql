-- AlterTable
ALTER TABLE "usuario" ADD COLUMN     "arquivado" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "arquivado_em" TIMESTAMP(3),
ADD COLUMN     "curso" TEXT,
ADD COLUMN     "email" TEXT,
ADD COLUMN     "foto_chave" TEXT,
ADD COLUMN     "periodo" TEXT,
ADD COLUMN     "telefone" TEXT;
