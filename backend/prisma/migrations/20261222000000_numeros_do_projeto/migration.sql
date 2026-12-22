-- Numeros do projeto mostrados na pagina inicial, preenchidos pelo admin (linha unica).
CREATE TABLE "numeros_projeto" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "computadores" INTEGER,
    "pessoas" INTEGER,
    "alunos" INTEGER,
    CONSTRAINT "numeros_projeto_pkey" PRIMARY KEY ("id")
);
