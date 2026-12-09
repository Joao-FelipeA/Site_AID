-- Categoria e topico fixado no forum. Topicos existentes ficam em GERAL.
CREATE TYPE "CategoriaForum" AS ENUM ('HARDWARE', 'PROGRAMAS', 'ROBOTICA', 'AVISOS', 'GERAL');
ALTER TABLE "forum_topico" ADD COLUMN "categoria" "CategoriaForum" NOT NULL DEFAULT 'GERAL';
ALTER TABLE "forum_topico" ADD COLUMN "fixado" BOOLEAN NOT NULL DEFAULT false;
