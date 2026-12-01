# Página inicial e notícias do AID: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/` passa a ser uma página pública com as notícias que os admins publicam.

**Architecture:** Tabela nova `noticia`, um router público de leitura (`/noticias`) e um de administração (`/admin-noticias`) no Express. A imagem reaproveita `modules/planejamento/armazenamento.ts`, mas só sai sem login pela rota da notícia publicada. No React, duas páginas públicas e uma seção no painel de admin.

**Tech Stack:** Express, Prisma 5, PostgreSQL, Zod, React 18, React Router 6, Tailwind 4, `node:test`. Nenhuma dependência nova.

**Spec:** `docs/superpowers/specs/2026-12-01-noticias-e-forum-design.md` (seções "Página inicial" e "Etapa 1")

## Antes de começar
O trabalho anterior (segurança, planejamento e visual) está sem commit na branch `feat/seguranca-e-planejamento`. **Peça autorização para commitá-lo antes da Task 1**, para os commits abaixo não se misturarem com ele. Os passos de commit só valem com essa autorização. Nunca fazer `push` nem tocar em banco real.

Testes: `cd backend && npm test`, com `DATABASE_URL` e `DIRECT_URL` de um PostgreSQL local cujo banco termina em `_test` (os testes apagam o banco), `JWT_SECRET`, `FRONTEND_URL=http://localhost:5500` e `UPLOAD_DIR` temporário. Hoje: 34 passando.

## Global Constraints
- Título obrigatório; texto simples obrigatório; resumo; uma imagem opcional em **PNG, JPG ou WebP, até 5 MB**, com descrição.
- Público vê só as publicadas, **da mais nova para a mais antiga, 10 por vez**; cada uma abre em `/noticias/:id`.
- O texto é exibido **sem interpretar HTML** (nunca `dangerouslySetInnerHTML`).
- Só imagem de notícia publicada é acessível sem login; materiais do planejamento continuam privados.
- `/` é pública: apresentação curta, "Quero doar", "Entrar". Depois do login o destino não muda. Links de presença por QR code não mudam.
- Só a parte "Do AID" aparece: nada de abas ou avisos de "Pelo mundo" e "Fórum".
- Migração só acrescenta. Permissões conferidas no servidor.
- Textos da interface em português com acentos; mensagens da API sem acentos, como no resto do backend.

## Review Focus
1. Arquivo que não é imagem com nome `.png` (ex.: HTML): recusado com 400 (Task 2).
2. Visitante pede por id uma notícia ou imagem em rascunho: 404, igual a uma inexistente (Task 2).
3. `/noticias/abc`, id enorme ou `?pagina=-1`: 404 para id inválido; página inválida vira 1; nunca 500 (Task 1).
4. Trocar ou excluir a imagem: o arquivo antigo é apagado e não sobra acessível (Task 2).
5. Backend fora do ar: a página inicial ainda mostra apresentação e botões, com aviso no lugar das notícias (Task 3).

---

### Task 1: Notícias na API (sem imagem)

**Files:**
- Modify: `backend/prisma/schema.prisma`, `backend/src/app.ts`
- Create: `backend/prisma/migrations/20261202000000_noticias/migration.sql`
- Create: `backend/src/modules/noticias/noticias.{schema,service,routes}.ts`
- Test: `backend/tests/noticias.test.ts`

**Interfaces:**
- Consumes: `autenticar`, `exigirAdmin` (`middlewares/auth`), `asyncHandler`, `AppError`; em testes, `usarServidor`, `criarConta`, `chamar` (`tests/helpers`).
- Produces: modelo `Noticia { id Int, titulo, resumo, texto, publicada Boolean, publicadaEm DateTime?, imagemChave String? @unique, imagemDescricao, criadaEm, atualizadaEm }` mapeado para a tabela `noticia`; `noticiasRouter` (`/noticias`) e `adminNoticiasRouter` (`/admin-noticias`).
- Respostas: `GET /noticias?pagina=n` → `{ itens: Resumo[], pagina, totalPaginas }`, com `Resumo = { id, titulo, resumo, publicadaEm, temImagem, imagemDescricao }`; `GET /noticias/:id` → `Resumo & { texto }`. Admin: `GET /`, `POST /` (201), `PUT /:id`, `DELETE /:id`, devolvendo a notícia completa (`DELETE`: `{ removidas: 1 }`).
- Limites: título 150, resumo 300, texto 10.000, descrição da imagem 200; todos com `trim`.

- [ ] **Step 1: Escrever os testes** (`usarServidor()`; `admin` e `aluno` por `criarConta`)

```ts
it("so admin gerencia", async () => {
  assert.equal((await chamar("GET", "/admin-noticias")).status, 401);
  assert.equal((await chamar("POST", "/admin-noticias", { token: aluno, corpo: { titulo: "t", texto: "x" } })).status, 403);
});
it("rascunho nao aparece; publicada aparece; despublicada some", async () => {
  const n = (await chamar("POST", "/admin-noticias", { token: admin, corpo: { titulo: "T", texto: "<b>x</b>" } })).corpo;
  assert.equal(n.publicada, false);
  assert.equal((await chamar("GET", `/noticias/${n.id}`)).status, 404);
  await chamar("PUT", `/admin-noticias/${n.id}`, { token: admin, corpo: { publicada: true } });
  const publica = await chamar("GET", `/noticias/${n.id}`);
  assert.equal(publica.corpo.texto, "<b>x</b>");
  assert.equal("imagemChave" in publica.corpo, false);
  await chamar("PUT", `/admin-noticias/${n.id}`, { token: admin, corpo: { publicada: false } });
  assert.equal((await chamar("GET", `/noticias/${n.id}`)).status, 404);
});
it("republicar mantem a data da primeira publicacao", ...); // publicadaEm igual apos despublicar e publicar
it("10 por vez, da mais nova para a mais antiga", ...); // 11 publicadas via prisma com publicadaEm crescente: pagina 1 tem 10 e comeca pela ultima; pagina 2 tem 1; totalPaginas 2
it("entrada invalida nao derruba", async () => {
  for (const c of ["/noticias/abc", "/noticias/999999999999", "/noticias/0"]) assert.equal((await chamar("GET", c)).status, 404, c);
  for (const p of ["-1", "0", "abc", "1.5"]) assert.equal((await chamar("GET", `/noticias?pagina=${p}`)).corpo.pagina, 1, p);
});
it("exige titulo e texto, inclusive so com espacos", ...); // {}, {titulo:"  ",texto:"x"}, {titulo:"t",texto:"  "}, titulo com 151 → 400
```
Os dois testes abreviados com `...` devem ser escritos com as asserções do comentário.

- [ ] **Step 2: Rodar `npm test`.** Esperado: os testes novos falham (rota inexistente).
- [ ] **Step 3: Modelo e migração.** Gerar o SQL com `npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script`; conferir que só há criação da tabela e dos índices (`@@index([publicada, publicadaEm])`); `npx prisma migrate deploy` e `npx prisma generate`.
- [ ] **Step 4: Implementar schema, service e routes.** `publicadaEm` é gravado só na primeira publicação. Id válido: inteiro entre 1 e 2147483647, senão `AppError(404)`. Ordem: `publicadaEm desc, id desc`. A resposta pública é montada campo a campo.
- [ ] **Step 5: `npm test` e `npm run typecheck`.** Esperado: tudo passa.
- [ ] **Step 6: Commit** `feat: noticias do AID na API`

### Task 2: Imagem da notícia

**Files:**
- Create: `backend/src/modules/noticias/imagem.ts`
- Modify: `backend/src/modules/noticias/noticias.{schema,service,routes}.ts`, `backend/tests/helpers.ts`
- Test: `backend/tests/noticias.test.ts`

**Interfaces:**
- Consumes: `salvarArquivo(chave, Buffer)`, `lerArquivo(chave)`, `removerArquivo(chave)`, `tipoVisualizavel(chave)` de `modules/planejamento/armazenamento`.
- Produces: `tipoDaImagem(bytes: Buffer): "png" | "jpg" | "webp" | null`, pelos bytes iniciais (nome e Content-Type do cliente são ignorados); `POST /admin-noticias/imagens` (corpo `application/octet-stream`) → 201 `{ chave }`, com chave `noticia-<uuid>.<ext>`; `imagemChave: string | null` aceito em `POST`/`PUT` (regex `^noticia-[0-9a-f-]{36}\.(png|jpg|webp)$`; `null` remove); `GET /noticias/:id/imagem` (só publicada) e `GET /admin-noticias/:id/imagem`.
- Em testes: `enviarBytes(caminho: string, bytes: Buffer, token?: string)` → `{ status, corpo }`.

- [ ] **Step 1: Escrever os testes**

```ts
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
// - enviarBytes com PNG: aluno 403, sem token 401, admin 201 e chave /^noticia-.*\.png$/
// - Buffer.from("<script>alert(1)</script>") → 400; PNG preenchido ate 5 * 1024 * 1024 + 1 bytes → 413
// - rascunho com imagem: GET publico /noticias/:id/imagem → 404; GET admin → 200
// - publicada: publico → 200, content-type "image/png"
// - trocar a imagem e depois enviar imagemChave null: lerArquivo(chaveAntiga) rejeita; publico → 404
// - excluir a noticia: lerArquivo(chave) rejeita
// - imagemChave de um material ("<uuid>.png") ou "../../.env" → 400
// - mesma chave em duas noticias → 409
```
Cada linha vira um `it` com essas asserções.

- [ ] **Step 2: Rodar `npm test`.** Esperado: os novos falham.
- [ ] **Step 3: Implementar.** `express.raw` com `limit: 5 * 1024 * 1024`. Assinaturas: PNG `89 50 4E 47 0D 0A 1A 0A`; JPG `FF D8 FF`; WebP `RIFF` em 0 e `WEBP` em 8. Resposta com `Cache-Control: no-store`. O arquivo antigo é removido depois que o banco confirmar a troca.
- [ ] **Step 4: `npm test` e `npm run typecheck`.** Esperado: tudo passa.
- [ ] **Step 5: Commit** `feat: imagem nas noticias`

### Task 3: Página inicial e página da notícia

**Files:**
- Create: `frontend/src/pages/Inicio.tsx`, `frontend/src/pages/Noticia.tsx`
- Modify: `frontend/src/App.tsx`, `frontend/src/components/Header.tsx`, `frontend/src/components/Sidebar.tsx`, `frontend/src/lib/api.ts`, `frontend/src/lib/types.ts`

**Interfaces:**
- Consumes: respostas da Task 1; `Layout`, `CabecalhoPagina`, `Icone`, `Banner`, classes `cartao` e `btn-neon-fill`.
- Produces: tipos `NoticiaResumo` e `NoticiaCompleta`; `urlImagemNoticia(id: number): string`.

O frontend não tem testes automáticos; a verificação é compilação e navegador.

- [ ] **Step 1: Rotas.** `/` → `<Inicio />` e `/noticias/:id` → `<Noticia />`, fora dos guards. `*` continua indo para `/login`.
- [ ] **Step 2: `Inicio`.** Destaque com o título "Tecnologia para quem mais precisa", o parágrafo de apresentação de `QuemSomos.tsx`, "Quero doar" (`/doacao`) e "Entrar" (`/login`; logado, "Meu painel", com `paginaInicialParaUsuario`). Abaixo, "Notícias do AID": cartões com imagem (se houver), título, data (`pt-BR`) e resumo, com paginação "Mais novas" e "Mais antigas" via `?pagina=`. Vazio: "Nenhuma notícia publicada ainda." Falha: "Não foi possível carregar as notícias.", mantendo o destaque.
- [ ] **Step 3: `Noticia`.** Título, data, imagem com `alt` igual à descrição, texto em `whitespace-pre-wrap`, link "Voltar ao início". Em 404: "Notícia não encontrada."
- [ ] **Step 4: Menus.** Item "Início" (`/`, ícone `home`) primeiro no grupo "Site" da `Sidebar` e no cabeçalho público.
- [ ] **Step 5: Verificar.** `npm run build` sem erros. No navegador, a 1280 px e 375 px: deslogado em `/` sem rolagem horizontal; com o backend parado aparece o aviso e os botões; um link `/presenca-confirmar?aula=x&token=y` deslogado ainda leva ao login com `redirect`; após o login o destino é o de antes.
- [ ] **Step 6: Commit** `feat: pagina inicial publica com noticias`

### Task 4: Administração das notícias e documentação

**Files:**
- Create: `frontend/src/pages/admin/NoticiasTab.tsx`
- Modify: `frontend/src/pages/admin/AdminDashboard.tsx`, `frontend/src/components/Sidebar.tsx`, `frontend/src/lib/api.ts`, `README.md`, `backend/README.md`, `frontend/README.md`

**Interfaces:**
- Consumes: rotas de admin das Tasks 1 e 2; `MostrarMensagem`, `Modal`, `baixarArquivo`.
- Produces: `enviarImagemNoticia(arquivo: File): Promise<{ chave: string }>`; seção `noticias` em `SECOES` (`["Notícias", "O que aparece na página inicial do site."]`).

- [ ] **Step 1: `NoticiasTab`.** Lista com título, situação ("Publicada" ou "Rascunho") e ações Editar, Publicar/Despublicar, Excluir (com confirmação). Formulário com os campos da Task 1, arquivo de imagem (`accept="image/png,image/jpeg,image/webp"`, recusa acima de 5 MB antes de enviar), "Remover imagem" e caixa "Publicar". Erros aparecem dentro do formulário, que não fecha.
- [ ] **Step 2: Menu.** `["Notícias", "newspaper", "/admin?aba=noticias"]` no grupo "Alunos e doações", que passa a se chamar "Administração".
- [ ] **Step 3: Documentar** `/`, as rotas novas e `npx prisma migrate deploy`. Registrar que, sem Supabase Storage, as imagens vão para o disco local e podem se perder numa publicação.
- [ ] **Step 4: Verificar no navegador.** Criar rascunho com imagem (não aparece em `/`), publicar (aparece com imagem), editar, despublicar, excluir; como aluno, a seção não aparece no menu. `npm run build`, `npm test` e `git diff --check` limpos.
- [ ] **Step 5: Commit** `feat: admin publica noticias na pagina inicial`
