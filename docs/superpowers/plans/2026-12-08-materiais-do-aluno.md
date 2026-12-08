# Materiais para o aluno — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** biblioteca de materiais por módulo para o aluno, só com o que o admin liberar.

**Architecture:** um campo booleano em `PlanMaterial`; um módulo de rotas novo (`/materiais`), separado de `/planejamento`; uma página React.

**Spec:** `docs/superpowers/specs/2026-12-08-materiais-do-aluno-design.md`

## Global Constraints

- Nada escondido, nem outro dado do planejamento (objetivos, roteiro, observações, tags), chega ao aluno.
- Escondido e inexistente respondem igual (404). Migração só acrescenta.

## Review Focus

- Conta arquivada com token ainda válido: 403 na lista e no arquivo.
- Token de visitante: 401. Senha temporária: 403.
- Material visível sem arquivo: não aparece.
- Editar um material (trocar arquivo) sem enviar `visivelAluno`: continua como estava.
- Módulo que veio só pela aula ligada: agrupa nele.

### Task 1: servidor

**Files:** `prisma/schema.prisma`, `prisma/migrations/20261211000000_materiais_do_aluno/migration.sql`,
`src/modules/materiais/materiais.routes.ts` (novo), `src/modules/planejamento/{planejamento.schema,armazenamento,planejamento.routes}.ts`,
`src/app.ts`, `tests/materiais.test.ts` (novo).

**Produces:**
- campo `visivelAluno: boolean` (coluna `visivel_aluno`, padrão `false`), aceito em POST/PUT `/planejamento/materiais`;
- `GET /materiais` → `{ grupos: { id: number | null; nome: string; materiais: { id; nome; descricao; tipo; arquivoNome; tamanho; visualizavel }[] }[] }`,
  grupos na ordem dos módulos, "Gerais" (`id: null`) por último, só grupos não vazios;
- `GET /materiais/:id/arquivo[?baixar=1]`, mesmos cabeçalhos da rota de admin.

- [ ] Testes (os cinco itens do Review Focus, 404 para escondido, admin acessa) e vê-los falhar
- [ ] Implementar, `npm test` e `npm run typecheck` verdes, commit

### Task 2: telas

**Files:** `frontend/src/pages/Materiais.tsx` (novo), `App.tsx`, `components/Sidebar.tsx`,
`pages/planejamento/{Cadastros.tsx,tipos.ts}`.

- [ ] `/materiais` dentro de `ProtectedRoute`; item "Materiais" no menu do aluno
- [ ] Grupos recolhíveis com Ver/Baixar; vazio: "Ainda não há materiais disponíveis."
- [ ] Formulário: "Visível para alunos"; lista marca os visíveis e avisa quando falta arquivo; link "Ver como aluno"
- [ ] `npm run build`, conferir no navegador como admin e como aluno, commit

### Task 3: documentação

- [ ] `docs/publicacao.md` não existe nesta branch: anotar a rota em `backend/README.md` e `frontend/README.md`
