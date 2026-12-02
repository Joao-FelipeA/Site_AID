# Foto do aluno e "Meu perfil" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O aluno envia a própria foto (cópias WebP sem metadados), a vê em miniatura ao lado do nome e em "Meu perfil", e edita ali seus dados de contato.

**Architecture:** O servidor valida o tipo pelos bytes, usa `sharp` para gerar `mini` (96 px) e `perfil` (512 px) quadradas e sem metadados, e guarda só elas no armazenamento existente (`planejamento/armazenamento.ts`), com a chave-base em `Usuario.fotoChave`. Rotas `/usuarios/me/foto` servem só ao dono, com sessão. O frontend baixa a imagem com o token e a mostra por URL temporária de `Blob`.

**Tech Stack:** Express 4 + TypeScript + Prisma + `sharp` (novo); React 18 + Vite + Tailwind; testes `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-02-foto-e-meu-perfil-design.md` (e, para limites e sigilo, `2026-12-01-dados-e-inscricoes-design.md`).

## Global Constraints
- Foto: PNG, JPG ou WebP, **até 5 MB** (`5 * 1024 * 1024`); tipo decidido por `tipoDaImagem` (bytes), nunca por nome ou Content-Type.
- Cópias: WebP quadrado, **mini 96 px**, **perfil 512 px**, qualidade 80, sem metadados; limite de entrada **40 megapixels** (`limitInputPixels: 40_000_000`).
- Chaves no armazenamento: `foto-<uuid>-mini.webp` e `foto-<uuid>-perfil.webp`; `fotoChave` guarda `foto-<uuid>`. Regex da chave-base: `/^foto-[0-9a-f-]{36}$/`.
- Foto só atrás de sessão; `GET` com `Cache-Control: private, max-age=300` e `X-Content-Type-Options: nosniff`; nunca expor `fotoChave` (só `temFoto: boolean`).
- Conta arquivada: não envia (403) e não vê foto (404).
- Textos de interface e erros em português, sem emoji; nome e RGM nunca editáveis pelo próprio aluno.
- Backend sem mudar a versão principal de dependências existentes; migração de banco **não** é necessária (`fotoChave` já existe).
- Testes: `cd backend && npm test` exige as variáveis de ambiente de teste e o Postgres `*_test` local; frontend: `cd frontend && npm run build`.

## Review Focus
- Arquivo com cabeçalho PNG/JPG válido mas corpo corrompido ou truncado: responde 400 em português, não 500, e nada é gravado.
- Imagem enorme em pixels (bomba de descompressão) e com cabeçalho de 5 MB válido: recusada com 400 sem estourar memória.
- Foto de celular com rotação EXIF: sai na orientação correta e sem EXIF.
- Troca de foto com falha no meio (armazenamento indisponível): a foto antiga continua valendo e não sobram cópias novas apontadas.
- Dois envios seguidos: só restam as cópias do último e `fotoChave` aponta para ele.
- Aluno A nunca alcança a foto do aluno B (as rotas só leem a chave do usuário da sessão).

---

### Task 1: Biblioteca `sharp`, processamento da foto e exposição segura

**Files:**
- Modify: `backend/package.json` (+ `package-lock.json`), `backend/src/modules/usuarios/usuarios.controller.ts` (`sanitizar`), `backend/src/modules/aulas/aulas.controller.ts` e `backend/src/modules/aulasRobotica/aulasRobotica.controller.ts` (os `sanitizarUsuario` locais)
- Create: `backend/src/modules/usuarios/foto.ts`
- Test: `backend/tests/foto.test.ts`

**Interfaces:**
- Produces: `processarFoto(bytes: Buffer): Promise<{ mini: Buffer; perfil: Buffer }>` — lança `AppError(400, "Envie uma imagem PNG, JPG ou WebP.")` se o tipo não é aceito e `AppError(400, "Nao foi possivel ler a imagem. Tente outra foto.")` se o `sharp` falhar ou passar do limite de pixels. `CHAVE_FOTO: RegExp`, `chavesDaFoto(base: string): { mini: string; perfil: string }`, `novaChaveDeFoto(): string` (`foto-<uuid>`), `LIMITE_FOTO = 5 * 1024 * 1024`.
- Produces: `sanitizar` (usuários) passa a remover `fotoChave` e incluir `temFoto: boolean`; os dois `sanitizarUsuario` de aulas também removem `fotoChave` e `faltasDesde`.

- [ ] **Step 1: Instalar** `sharp` (`cd backend && npm install sharp`), confirmar que `npm ci` limpo funciona e anotar a versão instalada no commit.
- [ ] **Step 2: Escrever os testes** em `foto.test.ts` (as imagens de teste são geradas com o próprio `sharp({ create: ... })`):
  - `gera mini 96 e perfil 512 quadradas em WebP`: entrada 800x400 JPG → `sharp(mini).metadata()` tem `format: "webp"`, `width: 96`, `height: 96`; `perfil` 512x512.
  - `remove EXIF`: entrada JPG com EXIF (`.withExif({ IFD0: { Copyright: "x" } })`) → metadados das saídas sem `exif`.
  - `respeita a rotacao EXIF`: JPG 200x100 com orientação 6 → saída quadrada cujo conteúdo foi girado (compare um pixel de cor conhecida em canto esperado).
  - `rejeita nao imagem`: texto → 400 "Envie uma imagem PNG, JPG ou WebP."
  - `rejeita corrompida`: cabeçalho PNG válido seguido de lixo → 400 "Nao foi possivel ler a imagem. Tente outra foto."
  - `rejeita pixels demais`: PNG 10000x10000 de cor única (comprime pouco) → 400, sem demorar mais de poucos segundos.
  - `sanitizar`: `GET /usuarios/me` de uma conta com `fotoChave` preenchida devolve `temFoto: true` e nenhuma propriedade `fotoChave`; uma conta sem foto devolve `temFoto: false`. Listas de aulas e robótica (rota de detalhes que devolve usuários) não trazem `fotoChave` nem `faltasDesde`.
- [ ] **Step 3: Rodar** `npm test` e ver os novos falharem.
- [ ] **Step 4: Implementar** `foto.ts` (rotação com `.rotate()`, `.resize(n, n, { fit: "cover", position: "centre" })`, `.webp({ quality: 80 })`, sem `withMetadata`; `limitInputPixels: 40_000_000`; `failOn: "error"`) e ajustar os três `sanitizar*`.
- [ ] **Step 5: Rodar** `npm test` e `npm run typecheck`; tudo passa.
- [ ] **Step 6: Commit** `feat: processamento da foto do aluno com sharp e temFoto no perfil`

---

### Task 2: Rotas de foto, `PUT /usuarios/me` e limpeza ao excluir

**Files:**
- Modify: `backend/src/modules/usuarios/usuarios.{routes,controller,service,schema}.ts`
- Test: `backend/tests/foto.test.ts` (acrescentar), `backend/tests/helpers.ts` (acrescentar um `chamarBruto(metodo, caminho, { token, corpo: Buffer })` que envia `application/octet-stream` e devolve `{ status, corpo, headers, bytes }`)

**Interfaces:**
- Consumes: `processarFoto`, `chavesDaFoto`, `novaChaveDeFoto`, `LIMITE_FOTO` (Task 1); `salvarArquivo`, `lerArquivo`, `removerArquivo` de `modules/planejamento/armazenamento.ts`.
- Produces (rotas, todas após `autenticar`, antes de qualquer `/:uuid`):
  - `PUT /usuarios/me/foto` — `express.raw({ type: "application/octet-stream", limit: LIMITE_FOTO })` → `{ temFoto: true }`.
  - `GET /usuarios/me/foto?tamanho=mini|perfil` (padrão `perfil`; `v` é ignorado) → WebP.
  - `DELETE /usuarios/me/foto` → 204.
  - `PUT /usuarios/me` — corpo `{ telefone?, email?, curso?, periodo? }` (mesmas regras de `camposContato`, `.strict()` para recusar `nome`/`rgm`/`eAdmin`) → usuário sanitizado.
- Produces (serviço): `trocarFoto(uuid, bytes): Promise<void>`, `lerFoto(uuid, tamanho): Promise<Buffer>`, `apagarFoto(uuid): Promise<void>`, `atualizarPerfilProprio(uuid, dados)`.
- `deletarUsuario` passa a ler `fotoChave` antes e apagar as duas cópias **depois** de excluir a linha.

- [ ] **Step 1: Escrever os testes** (acrescentar a `foto.test.ts`; usar `usarServidor`, `criarConta`, helpers):
  - `PUT foto sem sessao` → 401; `GET foto sem sessao` → 401.
  - `PUT foto grava e GET devolve`: PUT de JPG válido → 200 `{ temFoto: true }`; `GET ?tamanho=mini` devolve `image/webp` 96x96 com `Cache-Control: private, max-age=300` e `X-Content-Type-Options: nosniff`; `GET` sem tamanho devolve 512; `GET /usuarios/me` mostra `temFoto: true`.
  - `GET sem foto` → 404.
  - `PUT recusa nao imagem, corrompida e > 5 MB` (400 e 413 conforme o `express.raw`; o corpo do erro em português), e nada é gravado (`fotoChave` continua `null`).
  - `troca apaga as cópias antigas só depois de gravar as novas`: dois PUT seguidos → `fotoChave` mudou; as chaves antigas não existem mais no armazenamento (`lerArquivo` lança 404) e as novas existem.
  - `falha ao gravar mantem a foto antiga`: simular falha do armazenamento no segundo PUT (ex.: stub temporário de `salvarArquivo` via variável de ambiente de teste ou injeção, escolha do implementador) → resposta 502, `fotoChave` e arquivos antigos intactos.
  - `DELETE zera e remove os arquivos`; repetir o DELETE → 204.
  - `isolamento`: aluno A sobe foto; aluno B (`GET /usuarios/me/foto`) → 404; não há rota com uuid para ler foto alheia (`GET /usuarios/<uuidDeA>/foto` → 404/403).
  - `arquivado`: PUT → 403 "Conta arquivada..." ; GET → 404.
  - `troca de senha pendente`: conta com `senhaAlterada: false` → PUT/GET foto → 403 "Troque a senha padrao antes de continuar."
  - `PUT /me atualiza contato`: define telefone, e-mail, curso, período; e-mail inválido → 400; corpo com `nome`, `rgm` ou `eAdmin` → 400 e nada muda; string vazia limpa o campo (mesma regra do admin).
  - `excluir usuario apaga a foto`: admin exclui aluno com foto → arquivos somem.
- [ ] **Step 2: Rodar** `npm test`; os novos falham.
- [ ] **Step 3: Implementar** serviço, controller, schema (`atualizarPerfilSchema = z.object(camposContato).strict()`) e rotas (declarar `/me/foto` e `PUT /me` junto de `/me`). Ordem em `trocarFoto`: processar → salvar `mini` e `perfil` novos → gravar `fotoChave` → só então remover as cópias antigas; em falha ao salvar, remover as cópias novas parcialmente gravadas e deixar o registro como estava. Resposta de erro do armazenamento já é `AppError(502)` em `salvarArquivo`.
- [ ] **Step 4: Rodar** `npm test` e `npm run typecheck`; tudo passa.
- [ ] **Step 5: Commit** `feat: rotas da foto do aluno e edicao do proprio contato`

---

### Task 3: Frontend — componente `Avatar` e funções de API

**Files:**
- Create: `frontend/src/components/Avatar.tsx`
- Modify: `frontend/src/lib/api.ts` (funções novas), `frontend/src/lib/types.ts` (`Usuario.temFoto: boolean`; remover o que não existir mais)

**Interfaces:**
- Produces em `api.ts`: `buscarFoto(tamanho: "mini" | "perfil", versao: string): Promise<Blob | null>` (`GET /usuarios/me/foto?tamanho=...&v=...` com `Authorization`; `null` em 404; outro erro lança `ApiError`), `enviarFoto(arquivo: File): Promise<void>` (corpo cru `application/octet-stream`), `removerFoto(): Promise<void>`, `atualizarPerfil(dados: { telefone?: string; email?: string; curso?: string; periodo?: string }): Promise<Usuario>`.
- Produces: `<Avatar tamanho="mini" | "perfil" classe? />` — usa `useAuth()`; sem foto mostra círculo com a inicial do nome (`aria-hidden`, o nome já está ao lado); com foto baixa o `Blob` uma vez por (`usuario.uuid`, `usuario.dtaAtualizacao`, tamanho), mantém em cache de módulo (`Map`), cria `URL.createObjectURL` e libera com `revokeObjectURL` ao trocar/desmontar; `alt` vazio quando decorativa (miniatura) e "Sua foto de perfil" no tamanho `perfil`; falha de rede cai no círculo com inicial.

- [ ] **Step 1: Implementar** os tipos, as funções de API e o `Avatar` (círculo de 36 px para `mini`, 128 px para `perfil`, borda e fundo no padrão dos tokens do tema em `index.css`; animação de entrada só com as classes `anim-*` existentes e respeitando `prefers-reduced-motion`).
- [ ] **Step 2: Verificar** `cd frontend && npm run build` sem erros e `git diff --check` limpo.
- [ ] **Step 3: Commit** `feat: componente Avatar e chamadas de API da foto`

---

### Task 4: Frontend — página "Meu perfil", miniatura ao lado do nome e documentação

**Files:**
- Create: `frontend/src/pages/Perfil.tsx`
- Modify: `frontend/src/App.tsx` (rota `/perfil` dentro de `ProtectedRoute`, para aluno e admin), `frontend/src/components/Sidebar.tsx` (item "Meu perfil" nos menus e `Avatar mini` ao lado do nome no rodapé), `frontend/src/components/Topbar.tsx` (`Avatar mini` ao lado do nome do usuário, visível também em telas pequenas), `README.md`, `backend/README.md`

**Interfaces:**
- Consumes: `Avatar`, `buscarFoto`, `enviarFoto`, `removerFoto`, `atualizarPerfil` (Task 3), `useAuth().atualizarUsuario`, componentes `CabecalhoPagina`, `Banner`, `Modal` existentes.

- [ ] **Step 1: Página `Perfil.tsx`:**
  - Foto grande (`Avatar perfil`), botão "Trocar foto" (input `file` `accept="image/png,image/jpeg,image/webp"`, escondido, acionado pelo botão), "Remover foto" (com confirmação em `Modal`, não `confirm()`), aviso fixo "Só quem está logado vê esta foto." Antes de enviar, recusa no navegador arquivo > 5 MB com a mensagem "A imagem passa de 5 MB. Escolha uma menor." e mostra erros do servidor dentro da tela (`role="alert"`). Botões desabilitados durante o envio. Após enviar/remover, chama `atualizarUsuario` com o usuário atualizado (`GET /usuarios/me`) para que `temFoto` e `dtaAtualizacao` mudem e a miniatura recarregue.
  - Formulário de telefone, e-mail, curso e período (rótulos `htmlFor`, valores iniciais do usuário, "Salvar" desabilitado sem mudanças), nome e RGM só exibidos; link "Trocar senha" para `/trocar-senha`.
  - Layout confere em 375 px sem rolagem horizontal.
- [ ] **Step 2: Miniatura e menu:** adicionar o `Avatar mini` ao lado do nome na Sidebar e na Topbar; item "Meu perfil" (`ícone account_circle`) no menu do aluno e do admin, destacado como ativo em `/perfil`.
- [ ] **Step 3: Docs:** nos dois READMEs, descrever as rotas novas, os tamanhos e limites da foto, que só o próprio usuário vê a sua foto por enquanto, a dependência `sharp` e que a foto é apagada ao arquivar e ao excluir.
- [ ] **Step 4: Verificar** `npm run build` e `git diff --check`. A conferência no navegador (envio, miniatura, troca, remoção, contato, 375 px) fica a cargo de quem coordena.
- [ ] **Step 5: Commit** `feat: pagina Meu perfil, miniatura ao lado do nome e documentacao da foto`
