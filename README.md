# Projeto AID

[![Testes](https://github.com/Joao-FelipeA/Site_AID/actions/workflows/testes.yml/badge.svg)](https://github.com/Joao-FelipeA/Site_AID/actions/workflows/testes.yml)

Site e sistema de gestão do **Projeto AID** (Apoio à Inclusão Digital), projeto
de extensão do UNIPÊ: página pública com notícias e fórum, seleção de turma,
presença por QR code, planejamento pedagógico e doação de equipamentos.

**No ar:** <https://site-aid.vercel.app>

## O que o site faz

| Quem | O que pode fazer |
| --- | --- |
| **Qualquer pessoa** | Ler notícias e o fórum, pedir para participar (`/quero-participar`) e registrar uma doação |
| **Visitante** (entra com o Google) | Escrever no fórum |
| **Aluno** | Confirmar presença pelo QR code, ver frequência, baixar os materiais liberados, editar o perfil e a foto, usar o fórum |
| **Administrador** | Gerenciar usuários, turma, inscrições, aulas, robótica, doações, notícias, fórum e o planejamento pedagógico |

### Regras principais

- **Ninguém cria a própria conta de aluno.** Ela nasce na aba Turma, na
  aprovação de uma inscrição, na importação de planilha ou no cadastro manual.
- **Login com RGM (só números) e senha.** Contas novas e senhas redefinidas
  recebem uma senha temporária aleatória, mostrada uma única vez ao
  administrador, e o site exige a troca no primeiro acesso.
- **Um dia de aula por aluno**, de segunda a quinta, com até 15 alunos por dia.
- **Robótica é opcional:** sextas às 15h, 8 vagas.
- **Presença por QR code que muda a cada 20 segundos**, projetado na sala.

O passo a passo de cada tela está no
**[guia do administrador](docs/guia-do-admin.md)**.

## Tecnologias

| Parte | Stack | Onde roda |
| --- | --- | --- |
| `frontend/` | React, TypeScript, Vite, React Router, Tailwind CSS 4 | Vercel |
| `backend/` | Node 22, Express, TypeScript, Prisma, Zod, JWT | Render |
| Banco e arquivos | PostgreSQL e Storage | Supabase |

## Rodando no seu computador

Você precisa do **Node 22** e de um **PostgreSQL** (local ou do
[Supabase](https://supabase.com)).

Backend, na porta 3000:

```bash
cd backend
npm install
cp .env.example .env      # preencha DATABASE_URL, DIRECT_URL e JWT_SECRET
npx prisma migrate deploy
npm run prisma:seed       # cria o primeiro administrador
npm run dev
```

Frontend, na porta 5500, em outro terminal:

```bash
cd frontend
npm install
npm run dev
```

Abra <http://localhost:5500>. O administrador criado pelo seed tem o RGM
`0000000000`. A senha é a de `SEED_ADMIN_SENHA`; sem essa variável, o seed gera
uma senha aleatória e a mostra **uma única vez** no terminal.

No Supabase, `DIRECT_URL` é a conexão direta (porta 5432) e `DATABASE_URL` pode
ser a do pooler (porta 6543). Todas as variáveis estão explicadas em
[`backend/.env.example`](backend/.env.example).

## Testes

```bash
cd backend && npm test && npm run typecheck
cd frontend && npm run build
```

> **Os testes apagam o banco.** Eles só rodam com um `DATABASE_URL` local cujo
> nome termina em `_test`, já migrado. Defina também `JWT_SECRET` e
> `FRONTEND_URL=http://localhost:5500`.

O GitHub Actions roda esses comandos em todo pull request e no `main`.

## Publicação

**Juntar no `main` publica o site automaticamente.** Trabalhe numa branch, abra
um pull request e só junte com os testes verdes. Antes de publicar mudanças no
banco ou em variáveis de ambiente, siga o
**[guia de publicação](docs/publicacao.md)**.

Outro fluxo (`.github/workflows/site-no-ar.yml`) confere a cada 30 minutos se o
site e a API respondem; quando falha, o GitHub avisa conforme as notificações
da conta.

## Documentação

| Documento | Para quê |
| --- | --- |
| [Guia do administrador](docs/guia-do-admin.md) | Usar o painel: turma, inscrições, presença, fórum, usuários |
| [Guia de publicação](docs/publicacao.md) | Colocar no ar, variáveis, segurança e pendências |
| [Backend](backend/README.md) | Regras de negócio, rotas da API e armazenamento |
| [Frontend](frontend/README.md) | Páginas, estrutura de pastas e build |
| [Login com Google](docs/roteiro-google-oauth.md) | Configurar o botão no Google Cloud, Render e Vercel |
| [Checklist do responsável](docs/checklist-do-responsavel.md) | Decisões que dependem do responsável pelo AID |
