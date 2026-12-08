# Fórum público e conta de visitante Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Leitura pública do fórum, conta de visitante com Google que publica e responde, foto do aluno pública só por escolha dele, e fórum indexável pelo Google.

**Architecture:** Tabela `visitante` e JWT próprio (`tipo: "visitante"`) aceito só nas rotas do fórum por um middleware novo; `autenticar` recusa esse token. Leitura do fórum sem sessão; foto do autor pública só com `foto_publica`. Login por ID token do Google validado no servidor (`google-auth-library`). Frontend com Google Identity Services, sessão de visitante separada e páginas novas.

**Tech Stack:** Express 4 + TypeScript + Prisma + Zod + `google-auth-library`; React 18 + Vite + Tailwind; testes `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-03-forum-publico-design.md` (e o fórum atual em `2026-12-02-forum-design.md`).

## Global Constraints
- Migração **só aditiva**: `20261209000000_forum_publico`: tabela `visitante`; colunas `usuario.foto_publica BOOLEAN NOT NULL DEFAULT false` e `usuario.nome_exibicao TEXT` (nulo); `forum_mensagem.autor_visitante_uuid` (FK `ON DELETE SET NULL`, nulo, com índice) e `forum_mensagem.autor_tipo` (enum `TipoAutor`: `ALUNO`, `ADMIN`, `VISITANTE`, padrão `ALUNO`; preencher as antigas com `ADMIN` quando `autor_admin`); `forum_mensagem.autor_rgm` passa a aceitar nulo. Nada é removido.
- Token do visitante: JWT com `{ sub: <uuid do visitante>, eAdmin: false, tipo: "visitante" }`, validade 8 h. **`autenticar` (todas as rotas atuais de aluno e admin) recusa** token com `tipo === "visitante"` (401). Só o middleware novo `autenticarForum` aceita os dois tipos, e **apenas** em rotas do fórum e em `/visitante/*`.
- Leitura pública (sem sessão, com sessão inválida tratada como anônima): `GET /forum/topicos`, `GET /forum/topicos/:uuid`, `GET /forum/autores/:uuid/foto`, `GET /forum/sitemap.xml`. Limite de **120 requisições por minuto por IP** (`lib/limitador.ts`). Sem sessão não há `minha`, nem `textoOriginal`, nem dados de contato.
- Resposta do fórum nunca contém `autor_rgm`, e-mail, identificador do Google, nem `autor_visitante_uuid` além do necessário para a foto do aluno (`autorUuid` só para `ALUNO`/`ADMIN`).
- Autor exibido: aluno = `nome_exibicao` do aluno (se houver) senão "Maria S."; visitante = apelido (2 a 40 caracteres, sem NUL, aparado); campo `autor.tipo` em toda resposta (`ALUNO` | `ADMIN` | `VISITANTE`) para o selo.
- Foto do autor: serve a **miniatura** se `foto_publica` for verdadeiro **ou** quem pede for o dono ou um admin; senão 404 igual aos outros 404. Anônimo/público: `Cache-Control: public, max-age=300`; com sessão: `private, max-age=300` + `Vary: Authorization`; `X-Content-Type-Options: nosniff`. Visitante nunca tem foto.
- Visitante: criar tópico/resposta, editar e apagar o que é seu, denunciar; limite de **4 criações a cada 5 minutos e 20 por dia**; bloqueado → 403 `"Voce nao pode escrever no forum."`; login Google limitado a **20 por hora por IP**; `aceitoRegras` obrigatório no primeiro login.
- Login Google: valida o ID token (`audience = GOOGLE_CLIENT_ID`, `email_verified`, expiração); sem `GOOGLE_CLIENT_ID` → `503 "Login com Google indisponivel."`; apelido inicial = primeiro nome do Google, cortado em 40.
- Apagar a conta do visitante: apaga a linha, apaga o texto das mensagens (estado `REMOVIDA`, nome do autor anonimizado para `"Visitante removido"`), exclui o tópico que ficar sem outras mensagens; tudo numa transação com o mesmo bloqueio de linha do tópico do fórum atual.
- Textos de interface e erros em português, sem emoji; frontend nunca usa `dangerouslySetInnerHTML`; o token do visitante fica em `localStorage` com chave própria (`aid_visitante_token`), separado do do aluno, com `try/catch`.
- Testes: `cd backend && npm test` (ambiente de teste e Postgres `*_test`) e `npm run typecheck`; frontend `cd frontend && npm run build`. Nunca `git add` a pasta `.superpowers`; sem bytes NUL (script Python) e LF no índice; restaurar `tsconfig*.tsbuildinfo` se o build alterar.

## Review Focus
- Token de visitante usado em **qualquer** rota que não seja do fórum ou `/visitante/*` (alunos, admin, presença, notícias admin, planejamento, exportação, inscrições, doações): recusado em todas.
- Anônimo nunca recebe `textoOriginal`, `minha`, e-mail, RGM, nem foto não pública; token inválido na leitura pública vira anônimo sem erro 500.
- Visitante bloqueado: lê, não escreve; apagar a conta continua permitido.
- ID token do Google falsificado, expirado, de outro cliente, com e-mail não verificado ou sem `sub`.
- Dois logins simultâneos do mesmo Google (um só visitante, sem violar a unicidade).
- Apagar conta enquanto chega uma resposta num tópico dele: sem tópico órfão, sem 500.
- Aluno que desmarca "foto pública": a foto deixa de ser servida a anônimos (cache de até 5 minutos documentado).
- Mensagens antigas (antes da migração) aparecem com o selo certo.

---

### Task 1: Banco, token de visitante e login com Google

**Files:**
- Create: `backend/prisma/migrations/20261209000000_forum_publico/migration.sql`, `backend/src/modules/visitantes/visitantes.{routes,controller,service,schema}.ts`, `backend/src/lib/google.ts`
- Modify: `backend/prisma/schema.prisma`, `backend/src/lib/jwt.ts` (campo `tipo`), `backend/src/middlewares/auth.ts` (`autenticar` recusa visitante; novo `autenticarForum` e `autenticarOpcional`), `backend/src/config/env.ts` (`googleClientId` opcional), `backend/src/app.ts` (`/auth/google` e `/visitante`), `backend/src/types` (tipagem de `req`), `backend/package.json` (+`google-auth-library`), `backend/README.md`
- Test: `backend/tests/visitantes.test.ts`

**Interfaces:**
- Produces: `verificarIdTokenGoogle(credential: string): Promise<{ sub: string; email: string; nome: string }>` em `lib/google.ts` (injetável nos testes por um ponto de substituição documentado); `POST /auth/google { credential: string, aceitoRegras?: boolean }` → `200 { token, visitante: { uuid, nome } }`; `GET /visitante/me` → `{ uuid, nome, email }`; `PUT /visitante/me { nome }` → idem; `DELETE /visitante/me` → `204` (a lógica de apagar mensagens fica pronta no serviço e é completada na Task 2).
- Produces (middlewares): `autenticarForum` define `req.visitante?: { uuid: string }` ou `req.usuario` (aluno/admin, com as mesmas regras de hoje); `autenticarOpcional` não falha sem token nem com token inválido (anônimo).

- [ ] **Step 1: Escrever os testes** (`usarServidor`, `criarConta`; o Google é substituído por um verificador de teste): login Google cria o visitante e devolve token; segundo login do mesmo `sub` não duplica (e atualiza `dta_ultimo_acesso`); duas chamadas simultâneas → um visitante só; sem `aceitoRegras` no primeiro login → 400; ID token inválido/expirado/audiência errada/e-mail não verificado/sem `sub` → 401; sem `GOOGLE_CLIENT_ID` → 503; limite de 20 por hora por IP (21º → 429, requisições inválidas não contam); visitante bloqueado → 403 no login; apelido validado (2 a 40, NUL, vazio); `GET`/`PUT /visitante/me`; token de visitante em rotas de aluno e de admin (`/usuarios/me`, `/aulas`, `/admin-inscricoes`, `/planejamento`, `/doacoes` GET, `/exportacao/...`, `/noticias`-admin, `/forum/admin/...`) → 401; token de aluno em `/visitante/me` → 401; migração aplicada em banco com mensagens antigas preenche `autor_tipo` (teste de SQL direto com uma mensagem de admin antiga).
- [ ] **Step 2: Rodar** `npm test`; os novos falham.
- [ ] **Step 3: Implementar** migração (SQL aditivo), models/enum, `prisma generate`, verificador do Google, serviço, controller, rotas e os middlewares; `GOOGLE_CLIENT_ID` opcional em `env.ts`.
- [ ] **Step 4: Rodar** `npm test` e `npm run typecheck`; passam. Documentar no `backend/README.md`.
- [ ] **Step 5: Commit** `feat: conta de visitante com login Google e token separado`

---

### Task 2: Fórum público, escrita do visitante e moderação de visitantes

**Files:**
- Modify: `backend/src/modules/forum/forum.{routes,controller,service,schema}.ts`, `backend/src/modules/forum/autor.ts`, `backend/src/modules/visitantes/visitantes.service.ts`
- Test: `backend/tests/forum.test.ts` (ajustar os testes de 401 de leitura e acrescentar), `backend/tests/visitantes.test.ts` (acrescentar)

**Interfaces:**
- Consumes: `autenticarForum`, `autenticarOpcional`, tipagem de `req.visitante` (Task 1).
- Produces: respostas do fórum ganham `autor: { nome, admin, tipo }` e `autorUuid` só para `ALUNO`/`ADMIN`; leitura pública das rotas listadas nas Global Constraints (limite 120/min por IP, `Cache-Control: public, max-age=60` nas listas anônimas); escrita (`POST /forum/topicos`, `/topicos/:uuid/mensagens`, `PUT/DELETE /forum/mensagens/:uuid`, `POST /forum/mensagens/:uuid/denunciar`) com `autenticarForum`; `exigirPodeEscrever` generalizado para aceitar o visitante; `GET /forum/sitemap.xml` (até 1.000 tópicos recentes: `<loc>${FRONTEND_URL}/forum/<uuid>`, `<lastmod>`); admin: `GET /forum/admin/visitantes` → `Array<{ uuid, nome, email, dtaCriacao, bloqueado, mensagens: number }>`, `POST /forum/admin/visitantes/:uuid/bloquear|desbloquear` (204, idempotentes), `DELETE /forum/admin/visitantes/:uuid` (mesma lógica de apagar a conta, 204); `bloquear-autor` passa a bloquear o visitante quando o autor da mensagem é visitante; `DELETE /visitante/me` completo.

- [ ] **Step 1: Escrever os testes:** leitura sem sessão devolve lista e tópico (sem `minha`, `textoOriginal`, RGM, e-mail), com sessão inválida também (anônimo), limite de 120/min por IP, `Cache-Control` público só para anônimos; visitante cria tópico e resposta (selo `VISITANTE`, `autorUuid` nulo), limites 4/5min e 20/dia, bloqueado → 403, edita e apaga só o seu, denuncia, não denuncia a própria; aluno e admin continuam como antes (todos os testes atuais do fórum seguem verdes, ajustando só os que esperavam 401 na leitura); mensagens antigas com selo `ALUNO`/`ADMIN`; `nome_exibicao` do aluno usado em mensagens novas e o nome antigo preservado nas antigas; moderação: `bloquear-autor` em mensagem de visitante bloqueia a conta; lista de visitantes só para admin (com e-mail) e nunca em rota pública; excluir visitante (admin) e `DELETE /visitante/me` apagam o texto e anonimizam as mensagens, excluem tópico sem outras mensagens, sem 500 numa corrida com resposta nova; sitemap com URLs válidas e sem tópicos apagados.
- [ ] **Step 2: Rodar** `npm test`; os novos falham.
- [ ] **Step 3: Implementar** serviço, controller, rotas e `autor.ts` reaproveitando a lógica de bloqueio, de apagar e de limite do fórum atual (não duplicar).
- [ ] **Step 4: Rodar** `npm test` e `npm run typecheck`; passam.
- [ ] **Step 5: Commit** `feat: forum publico para leitura e escrita de visitantes`

---

### Task 3: Foto pública, nome no fórum e foto para o admin

**Files:**
- Modify: `backend/src/modules/usuarios/usuarios.{routes,controller,service,schema}.ts`, `backend/src/modules/forum/forum.service.ts` (foto do autor), `backend/README.md`
- Test: `backend/tests/foto.test.ts` e `backend/tests/forum.test.ts` (acrescentar)

**Interfaces:**
- Produces: `PUT /usuarios/me/foto-publica { publica: boolean }` → usuário no formato de `GET /usuarios/me` (que passa a incluir `fotoPublica` e `nomeExibicao`); `PUT /usuarios/me` aceita `nomeExibicao` (2 a 40, sem NUL, vazio limpa); `GET /usuarios/:uuid/foto?tamanho=mini|perfil` (admin) → WebP; `GET /forum/autores/:uuid/foto` com a regra das Global Constraints (anônimo só se `foto_publica`).
- Regras: `fotoPublica` só pode ser ligada se o aluno tiver foto; apagar a foto desliga `fotoPublica`; conta arquivada nunca serve foto; a lista de usuários do admin (`GET /usuarios`) inclui `temFoto` e `fotoPublica`.

- [ ] **Step 1: Escrever os testes:** anônimo vê a foto só com `foto_publica`; aluno comum logado (outro) **não** vê sem marcar; dono e admin veem sempre; arquivada/excluída/sem foto → o mesmo 404; ligar sem foto → 409; apagar a foto desliga a marca; cabeçalhos de cache por caso (público vs privado com `Vary`); `GET /usuarios/:uuid/foto` só admin (aluno 403, sem sessão 401); `nomeExibicao` validado e usado só nas mensagens novas; `PUT /usuarios/me/foto-publica` bloqueado enquanto a senha padrão não foi trocada; nenhuma resposta pública traz RGM/e-mail.
- [ ] **Step 2: Rodar** `npm test`; os novos falham.
- [ ] **Step 3: Implementar** as rotas e a regra de acesso, reaproveitando `chavesDaFoto` e `lerArquivo`.
- [ ] **Step 4: Rodar** `npm test` e `npm run typecheck`; passam.
- [ ] **Step 5: Commit** `feat: foto publica por escolha do aluno, nome no forum e foto para o admin`

---

### Task 4: Frontend — sessão de visitante, login Google, Minha conta e privacidade

**Files:**
- Create: `frontend/src/lib/google.ts`, `frontend/src/lib/visitante.ts`, `frontend/src/components/EntrarComGoogle.tsx`, `frontend/src/pages/MinhaConta.tsx`, `frontend/src/pages/Privacidade.tsx`
- Modify: `frontend/src/lib/{api,auth,types}.tsx|ts` (sessão do visitante separada: `aid_visitante_token` e `aid_visitante`; `useAuth()` passa a expor `visitante`, `loginVisitante`, `logoutVisitante`; o token certo vai no `Authorization` conforme a rota: rotas do fórum e `/visitante/*` usam o do visitante quando não há sessão de aluno), `frontend/src/components/Header.tsx` e `Layout.tsx` (menu do visitante: apelido, "Minha conta", Sair), `frontend/src/App.tsx` (`/minha-conta`, `/privacidade`), `README.md`, `backend/README.md`

**Interfaces:**
- Consumes: `POST /auth/google`, `GET/PUT/DELETE /visitante/me`.
- Produces: `<EntrarComGoogle onEntrou />` (carrega `https://accounts.google.com/gsi/client` só quando `VITE_GOOGLE_CLIENT_ID` existe; sem ele, o componente não renderiza nada), modal de primeiro acesso com as regras do fórum, o link para `/privacidade` e a caixa "Li e aceito" que envia `aceitoRegras: true`.

- [ ] **Step 1: Sessão e API:** separar as sessões (aluno e visitante nunca ao mesmo tempo: entrar como um limpa o outro), `401` do visitante limpa só a sessão dele e **não** redireciona para `/login`; `limparCacheFotos` continua sendo chamado nas trocas de sessão.
- [ ] **Step 2: Botão e modal** "Entrar com Google" (acessível, estados de carregando/erro, mensagens para 403 bloqueado, 429 e 503), apelido editável na primeira entrada.
- [ ] **Step 3: Minha conta** (`/minha-conta`, só visitante): apelido (salvar com validação), e-mail mostrado só para a própria pessoa, "Apagar minha conta e minhas mensagens" com `Modal` de confirmação que explica o que será apagado; ao apagar, limpa a sessão e volta ao fórum.
- [ ] **Step 4: Privacidade** (`/privacidade`, pública, texto provisório sobre quais dados do visitante são guardados — identificador do Google, e-mail e apelido —, para que servem, quem os vê (e-mail só administradores), como apagar, prazo a confirmar pela instituição) e o link no rodapé do modal.
- [ ] **Step 5: Header/menu:** visitante vê o apelido com menu (Minha conta, Fórum, Sair); aluno e visitante nunca aparecem juntos.
- [ ] **Step 6: Verificar** `cd frontend && npm run build` e `git diff --check`; conferência no navegador por quem coordena (com o ID token do Google simulado ou um cliente real de teste).
- [ ] **Step 7: Commit** `feat: login de visitante com Google, Minha conta e privacidade`

---

### Task 5: Frontend — fórum público, perfil do aluno e admin de visitantes

**Files:**
- Modify: `frontend/src/pages/Forum.tsx`, `ForumTopico.tsx`, `frontend/src/components/AvatarAutor.tsx`, `frontend/src/components/ForumPecas.tsx`, `frontend/src/pages/Perfil.tsx`, `frontend/src/pages/admin/ForumTab.tsx`, `frontend/src/pages/admin/UsuariosTab.tsx`, `frontend/src/lib/{api,types}.ts`, `README.md`

**Interfaces:**
- Consumes: as rotas das Tasks 1 a 3.
- Produces: leitura do fórum **sem login** (lista e tópico), convite "Entrar para escrever" (aluno por RGM ou visitante por Google) só ao tentar escrever; selos Aluno/Admin/Visitante ao lado do nome; `AvatarAutor` baixa a foto pública sem token quando não há sessão e com token para dono/admin, com cache por `autorUuid` e fallback para a inicial; "Meu perfil": caixa "Mostrar minha foto no fórum e para o público" (desabilitada sem foto, com aviso do que isso significa) e campo "Nome no fórum"; admin: aba Fórum ganha **Visitantes** (nome, e-mail, criação, mensagens, Bloquear/Desbloquear/Excluir com confirmação) e `UsuariosTab` mostra a miniatura de quem tem foto (via `GET /usuarios/:uuid/foto` com token do admin, com o mesmo cache e limpeza).

- [ ] **Step 1: Fórum sem login:** lista e tópico carregam sem sessão (sem erro 401), sem botões de editar/apagar/denunciar para anônimos, botões de escrever levam ao convite; tópicos e mensagens de visitante com selo e sem foto; estados de carregando/erro/vazio e limite de 120/min tratado com mensagem amigável.
- [ ] **Step 2: Escrita do visitante:** criar tópico, responder, editar, apagar e denunciar com o token do visitante; mensagens de limite (4/5 min, 20/dia) e de bloqueio em português; regras do fórum antes da primeira mensagem (já existente) continuam valendo também para visitante.
- [ ] **Step 3: Perfil do aluno:** foto pública e nome no fórum, com explicação clara e confirmação ao ligar.
- [ ] **Step 4: Admin:** seção **Visitantes** na aba Fórum e miniaturas na lista de usuários; "Bloquear autor" funcionando para mensagens de visitantes; o texto avisa que o e-mail do visitante só aparece para admins.
- [ ] **Step 5: Verificar** `npm run build` e `git diff --check`; conferência no navegador por quem coordena (leitura anônima, visitante escrevendo, foto pública ligando e desligando, admin vendo a foto de quem não marcou, 375 px).
- [ ] **Step 6: Commit** `feat: forum publico no frontend, foto publica e visitantes no admin`

---

### Task 6: Indexação, documentação e roteiro do Google

**Files:**
- Create: `frontend/public/robots.txt`, `docs/roteiro-google-oauth.md`
- Modify: `frontend/vercel.json` (rewrite de `/sitemap.xml` para `${backend}/forum/sitemap.xml`, mantendo o rewrite do SPA depois dele), `frontend/src/pages/ForumTopico.tsx` e `Forum.tsx` (título e `<meta name="description">` por página, sem dados pessoais além do que já é público), `README.md`, `backend/README.md`, `docs/checklist-do-responsavel.md`

**Interfaces:**
- Produces: `robots.txt` liberando `/forum` e apontando para o sitemap; roteiro passo a passo para criar o cliente OAuth no Google Cloud (projeto, tela de consentimento externa com os escopos `openid`, `email`, `profile`, URL da política de privacidade `${site}/privacidade`, origens JavaScript autorizadas com o domínio do Vercel e `http://localhost:5500`, ID do cliente → `GOOGLE_CLIENT_ID` no Render e `VITE_GOOGLE_CLIENT_ID` no Vercel, como testar, cuidados com menores e com publicação da tela de consentimento); o checklist ganha os itens novos (variáveis, política de privacidade e de idade, moderação mais frequente, indexação com a ressalva de SPA).

- [ ] **Step 1: robots, sitemap e metadados:** título e descrição por tópico definidos no navegador; `rewrite` do sitemap ordenado antes do coringa do SPA.
- [ ] **Step 2: Roteiro do Google e docs:** escrever `docs/roteiro-google-oauth.md` e atualizar os READMEs (fluxo do visitante, limites, rotas, variáveis `GOOGLE_CLIENT_ID`/`VITE_GOOGLE_CLIENT_ID`, migração `20261209000000_forum_publico` só aditiva, retenção, moderação) e o checklist.
- [ ] **Step 3: Verificar** `npm run build`, `git diff --check`; conferir que `/robots.txt` e `/sitemap.xml` são servidos antes do coringa na configuração.
- [ ] **Step 4: Commit** `feat: indexacao do forum, roteiro do Google e documentacao`
