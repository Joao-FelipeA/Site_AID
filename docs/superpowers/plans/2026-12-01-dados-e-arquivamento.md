# Dados do aluno, arquivamento e importação sem apagar: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a importação da planilha deixa de apagar os alunos; quem sai da turma fica arquivado; admins ganham "Encerrar turma"; contas novas nascem com senha temporária aleatória.

**Architecture:** o modelo `Usuario` ganha campos de contato e `arquivado`. Arquivar = marcar `arquivado`, limpar dia de aula e horário de robótica e apagar a foto; como todas as consultas de matrícula já filtram por `diaAula`/`horarioRobotica`, o arquivado deixa de ocupar vaga sem mudar essas consultas. A importação passa a ser feita em duas etapas (prévia, depois aplicar) e atualiza pelo RGM.

**Tech Stack:** Express, Prisma 5, PostgreSQL, Zod, React 18, Tailwind 4, `node:test`. Nenhuma dependência nova.

**Spec:** `docs/superpowers/specs/2026-12-01-dados-e-inscricoes-design.md` (seções "Dados do aluno", "Importação e arquivamento", "Fim de turma" e "Falta decidir"). **Fora deste plano:** "Meu perfil" e foto (plano seguinte), inscrições de interessados e formulário de doadores (plano seguinte), fórum.

## Antes de começar
Trabalhar numa branch nova a partir de `main` (o `main` publica sozinho no Vercel e no Render; **não fazer merge nem `push` no `main`**). Cada task termina em commit local; a abertura de PR depende de autorização do usuário.

Testes: `cd backend && npm test` com `DATABASE_URL` e `DIRECT_URL` de um PostgreSQL local cujo banco termina em `_test` (os testes apagam o banco), `JWT_SECRET`, `FRONTEND_URL=http://localhost:5500` e `UPLOAD_DIR` temporário. Hoje: 70 passando.

## Global Constraints
- Campos novos do aluno, todos opcionais: telefone, e-mail, curso, período e foto. Curso e período têm o mesmo sigilo do telefone.
- Planilha: colunas `Nome | RGM | Dia1 | Dia2 | InteresseRobotica | HorarioRobotica` continuam valendo; ganha `Telefone | Email | Curso | Periodo` **no fim**, opcionais, para planilhas antigas funcionarem.
- Na importação, **o que o aluno já preencheu não é substituído**; a planilha completa só o que está vazio.
- A importação **nunca apaga** usuários. Pelo RGM: quem continua é **atualizado**, quem é novo é **criado**, quem voltou é **reativado**. Senha, foto e histórico de presença são mantidos.
- Antes de gravar, o admin vê uma **prévia** (criar, atualizar, reativar, arquivar) e pode **desmarcar** quem não deve ser arquivado; há a opção de **zerar a frequência** (contagem por semestre); o histórico de presenças fica.
- **Arquivado:** entra no site e vê o próprio perfil; **não ocupa vaga, não marca presença, não entra na planilha de frequência**; a foto é apagada; telefone e e-mail ficam, só para admins.
- Admin pode arquivar, reativar ou excluir de vez uma conta. **Administradores nunca são arquivados** (nem por importação, nem por Encerrar turma).
- **Encerrar turma:** arquiva todos os alunos ativos de uma vez, depois de mostrar quantos serão afetados e pedir confirmação. Nada é arquivado automaticamente por data.
- Telefone, e-mail, curso e período **nunca saem em respostas da API para outros alunos**; isso tem teste.
- **Senha temporária:** aleatória, por conta criada (importação, criação pelo admin e redefinição pelo admin); devolvida **uma vez** numa lista para o admin baixar; **nunca guardada nem registrada em log**. A conta nasce com `senhaAlterada = false` (a troca já é imposta pela API).
- Migração só acrescenta; contas existentes continuam ativas. Permissões conferidas no servidor.
- Mensagens da API sem acentos; interface em português com acentos, sem rótulos em caixa alta.

## Review Focus
1. Importar a mesma planilha duas vezes: segunda vez não cria nem arquiva ninguém, não troca senhas nem frequência e o histórico de presença permanece (Task 5).
2. RGM com espaços, repetido ou de administrador: espaços são aparados, repetido é linha inválida, RGM de administrador é linha inválida e o admin nunca é alterado nem arquivado (Task 5).
3. Planilha sem nenhuma linha válida: recusada com 400 e **ninguém é arquivado** (hoje é o que protege contra a planilha errada) (Task 5).
4. Conta arquivada que ainda tem token válido: entra e vê `/usuarios/me`, mas leva 403 ao marcar presença e não aparece em contagens de matriculados nem na planilha de frequência (Task 2).
5. A lista de senhas temporárias não aparece em nenhuma consulta posterior, nem em `GET /usuarios` (Task 4).

---

### Task 1: Campos novos e migração

**Files:**
- Modify: `backend/prisma/schema.prisma`, `backend/src/modules/usuarios/usuarios.schema.ts`, `backend/src/modules/usuarios/usuarios.service.ts` (`criarUsuario`, `atualizarUsuario`)
- Create: `backend/prisma/migrations/<timestamp>_usuario_dados_e_arquivamento/migration.sql` (gerada)
- Test: `backend/tests/dados.test.ts`

**Interfaces:**
- Consumes: `criarConta`, `chamar`, `usarServidor` (`tests/helpers`).
- Produces: colunas de `Usuario`: `telefone String?`, `email String?`, `curso String?`, `periodo String?`, `fotoChave String?`, `arquivado Boolean @default(false)`, `arquivadoEm DateTime?`, mapeadas para snake_case como as demais. `criarUsuarioSchema` e `atualizarUsuarioSchema` aceitam `telefone`, `email`, `curso`, `periodo` (todos opcionais; vazio vira `null`; `trim`; limites: telefone 20, e-mail 120 e formato válido, curso 80, período 20; sem caractere nulo).

- [ ] **Step 1: Escrever os testes** (`usarServidor()`; `admin`, `aluno` via `criarConta`)
  - `admin grava e le os dados novos`: `POST /usuarios` com os 4 campos → 201 e `GET /usuarios/:uuid` os devolve; `PUT /usuarios/:uuid` com `telefone: ""` → campo volta `null`.
  - `valida os campos`: e-mail `"a@"`, telefone com 21 caracteres, curso com 81, texto com `\u0000` → 400 cada.
  - `aluno ve os proprios dados e nenhum outro`: dar telefone e e-mail a dois alunos; `GET /usuarios/me` do primeiro devolve os dele; `GET /usuarios`, `GET /usuarios/:uuidDoOutro`, `GET /aulas`, `GET /aulas-robotica` e `GET /doacoes` com o token do aluno → 403 e o corpo não contém o telefone do outro.
- [ ] **Step 2: Rodar `npm test`.** Esperado: os novos falham.
- [ ] **Step 3: Modelo e migração.** Gerar o SQL com `npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script`; conferir que só há `ALTER TABLE ... ADD COLUMN` (nenhum `DROP`/`ALTER COLUMN`); `npx prisma migrate deploy` e `npx prisma generate`.
- [ ] **Step 4: Implementar** os campos nos schemas Zod e em `criarUsuario`/`atualizarUsuario` (vazio → `null`).
- [ ] **Step 5: `npm test` e `npm run typecheck`.** Esperado: tudo passa.
- [ ] **Step 6: Commit** `feat: dados de contato do aluno e campo de arquivamento`

### Task 2: Arquivar, reativar e efeitos de conta arquivada

**Files:**
- Modify: `backend/src/modules/usuarios/usuarios.{service,controller,routes}.ts`, `backend/src/modules/aulas/aulas.service.ts` (`marcarPresenca`, `definirPresencaAdmin`), `backend/src/modules/aulasRobotica/aulasRobotica.service.ts` (idem), `backend/src/services/frequenciaSheetService.ts`
- Test: `backend/tests/arquivamento.test.ts`

**Interfaces:**
- Consumes: `removerArquivo(chave)` de `modules/planejamento/armazenamento`; `Tx` de `modules/planejamento/semestres.service`.
- Produces: `arquivarUsuarios(tx: Tx, uuids: string[]): Promise<number>` (exportada): para cada conta **não administradora e ainda ativa** marca `arquivado = true`, `arquivadoEm = now()`, limpa `diaPedido1/2`, `diaAula`, `origemDiaAula`, `interesseRobotica`, `horarioRoboticaPedido`, `horarioRobotica`, `origemHorarioRobotica`, `fotoChave = null` (apagando o arquivo depois que a transação confirmar); devolve quantas foram arquivadas. `reativarUsuario(uuid: string)`: `arquivado = false`, `arquivadoEm = null` (o dia de aula é atribuído depois). Rotas admin: `POST /usuarios/:uuid/arquivar`, `POST /usuarios/:uuid/reativar` → o usuário sem `senha`. `GET /usuarios/me` e `GET /usuarios` passam a incluir `arquivado` e `arquivadoEm`.

- [ ] **Step 1: Escrever os testes**
  - `arquivar libera vaga e limpa matricula`: aluno com `diaAula: "TERCA"` e robótica `H14`; arquivar; `GET /usuarios/:uuid` mostra `arquivado: true`, `diaAula`, `horarioRobotica` e `fotoChave`... nulos; `prisma.usuario.count({ where: { diaAula: "TERCA" } })` caiu em 1.
  - `administrador nao e arquivado`: `POST /usuarios/<uuid de admin>/arquivar` → 400 e `arquivado` continua `false`; arquivar duas vezes e reativar uma conta ativa não dão erro (200, sem mudança).
  - `arquivado entra e ve o perfil, mas nao marca presenca`: login do arquivado → 200; `GET /usuarios/me` → 200 com `arquivado: true`; `POST /aulas/:uuid/presenca` com o token correto do QR → 403 com mensagem contendo "arquivada".
  - `arquivado nao entra em contagens nem na planilha`: criar `Aula` de terça depois de arquivar → `qtdAluno` não o conta; `finalizarAula` não o lista em `ausentes`; a consulta de usuários da planilha de frequência não o devolve (testar a função de seleção exportada ou o resultado de `finalizarAula`).
  - `reativar devolve o acesso sem vaga`: depois de reativar, `arquivado: false` e `diaAula` ainda `null`.
  - `so admin arquivam`: aluno → 403.
- [ ] **Step 2: Rodar `npm test`.** Esperado: os novos falham (rotas inexistentes).
- [ ] **Step 3: Implementar** `arquivarUsuarios`, `reativarUsuario`, rotas e controller. Em `marcarPresenca` e `definirPresencaAdmin` (normal e robótica), antes da checagem de dia: conta arquivada → `AppError(403, "Conta arquivada: nao participa das aulas.")`. Em `frequenciaSheetService`, acrescentar `arquivado: false` ao `where` dos usuários.
- [ ] **Step 4: `npm test` e `npm run typecheck`.** Esperado: tudo passa.
- [ ] **Step 5: Commit** `feat: arquivar e reativar contas`

### Task 3: Encerrar turma

**Files:**
- Modify: `backend/src/modules/usuarios/usuarios.{service,controller,routes}.ts`
- Test: `backend/tests/arquivamento.test.ts`

**Interfaces:**
- Consumes: `arquivarUsuarios` (Task 2); `sincronizarPlanilhaFrequencia()` de `services/frequenciaSheetService`.
- Produces: `contarAtivosParaEncerrar(): Promise<number>` (alunos não administradores e não arquivados) e `encerrarTurma(): Promise<number>`. Rotas admin, declaradas **antes** de `/:uuid`: `GET /usuarios/encerrar-turma` → `{ total }`; `POST /usuarios/encerrar-turma` com corpo `{ confirmar: true }` → `{ arquivados, avisoPlanilha? }`; sem `confirmar: true` → 400. `avisoPlanilha` repete o padrão de `finalizar`: falha ao sincronizar a planilha não desfaz o arquivamento.

- [ ] **Step 1: Escrever os testes**
  - `previa conta so alunos ativos`: 3 alunos (1 já arquivado), 1 admin → `GET` devolve `total: 2`.
  - `exige confirmacao`: `POST` sem corpo, com `{ confirmar: false }` e com `{ confirmar: "true" }` → 400 e nenhum arquivado.
  - `arquiva todos os ativos e poupa administradores`: depois do `POST`, `arquivados: 2`, admins com `arquivado: false`; o histórico de presença dos arquivados continua (`prisma.presenca.count` igual ao de antes).
  - `repetir nao muda nada`: segundo `POST` → `arquivados: 0`.
  - `so admin`: aluno → 403 nas duas rotas.
- [ ] **Step 2: Rodar `npm test`.** Esperado: os novos falham.
- [ ] **Step 3: Implementar** serviço, controller e rotas. A rota `GET /usuarios/encerrar-turma` não pode ser capturada por `/:uuid`.
- [ ] **Step 4: `npm test` e `npm run typecheck`.** Esperado: tudo passa.
- [ ] **Step 5: Commit** `feat: encerrar turma arquiva os alunos ativos`

### Task 4: Senha temporária aleatória

**Files:**
- Modify: `backend/src/lib/senha.ts`, `backend/src/modules/usuarios/usuarios.{service,controller}.ts`, `frontend/src/pages/admin/UsuariosTab.tsx` (onde `senhaPlana` é exibida)
- Test: `backend/tests/senhaTemporaria.test.ts`

**Interfaces:**
- Produces: `gerarSenhaTemporaria(): string` — 10 caracteres, de um alfabeto sem caracteres ambíguos (`0 O 1 l I`), via `crypto.randomInt`. `criarUsuario` sem `senha` gera uma temporária e a devolve; `resetarSenhaParaPadrao` passa a gerar uma temporária. A resposta de `POST /usuarios` e de `POST /usuarios/:uuid/resetar-senha` traz o campo **`senhaTemporaria`** (e **não** mais `senhaPlana`). `gerarSenhaPadrao` continua existindo só para a regra "a nova senha não pode ser a padrão".
- Todo usuário criado assim fica com `senhaAlterada = false`.

- [ ] **Step 1: Escrever os testes**
  - `gerarSenhaTemporaria`: 200 chamadas têm 10 caracteres, só do alfabeto permitido, e há mais de 190 valores distintos.
  - `criar sem senha devolve temporaria que faz login e exige troca`: `POST /usuarios` → corpo com `senhaTemporaria`; login com ela → 200; `GET /usuarios` (admin) **não** contém a senha nem o hash dela em nenhum campo.
  - `criar com senha escolhida pelo admin`: sem `senhaTemporaria` na resposta.
  - `resetar devolve temporaria diferente a cada vez e zera o pedido de reset`: duas chamadas dão valores diferentes; `resetSenhaSolicitado` volta a `false`; a senha antiga deixa de funcionar.
- [ ] **Step 2: Rodar `npm test`.** Esperado: os novos falham.
- [ ] **Step 3: Implementar** o gerador e o uso nos dois serviços; no `UsuariosTab`, trocar `senhaPlana` por `senhaTemporaria` nos textos que mostram a senha ao admin, com o aviso "Mostrada só agora; entregue à pessoa".
- [ ] **Step 4: `npm test`, `npm run typecheck` e `cd frontend && npm run build`** (restaurar `frontend/tsconfig.app.tsbuildinfo` com `git checkout`, nunca commitar). Esperado: tudo passa.
- [ ] **Step 5: Commit** `feat: senha temporaria aleatoria em contas novas e redefinicoes`

### Task 5: Importação em duas etapas, sem apagar

**Files:**
- Modify: `backend/src/modules/usuarios/usuarios.{service,controller,schema,routes}.ts`, `backend/tests/seguranca.test.ts` (o teste que chama `importarLinhas`)
- Test: `backend/tests/importacao.test.ts`

**Interfaces:**
- Consumes: `arquivarUsuarios` (Task 2), `gerarSenhaTemporaria` (Task 4), `alocarDias` e `alocarHorariosRobotica` (`services/alocacao*.ts`), `baixarPlanilhaPublicaComoCsv`.
- Produces (no serviço): `analisarImportacao(linhas: string[][]): Promise<PreviaImportacao>` e `aplicarImportacao(linhas: string[][], opcoes: { naoArquivar?: string[]; zerarFrequencia?: boolean }): Promise<ResultadoImportacao>`, mais as variantes `...DaPlanilha(spreadsheetIdOuUrl, ...)`. Tipos:
  - `PreviaImportacao = { criar: Pessoa[]; atualizar: Pessoa[]; reativar: Pessoa[]; arquivar: (Pessoa & { uuid: string })[]; invalidas: { linha: number; motivo: string }[] }` com `Pessoa = { nome: string; rgm: string }`.
  - `ResultadoImportacao = { criados: number; atualizados: number; reativados: number; arquivados: number; credenciais: { nome: string; rgm: string; senhaTemporaria: string }[]; linhasInvalidas: { linha: number; motivo: string }[]; relatorio: RelatorioImportacaoUsuario[] }` (o `relatorio` mantém o formato atual).
- Rotas admin: `POST /usuarios/importar/previa` com `{ spreadsheetIdOuUrl }` → `PreviaImportacao`; `POST /usuarios/importar` com `{ spreadsheetIdOuUrl, naoArquivar?: string[], zerarFrequencia?: boolean }` → `ResultadoImportacao`. A prévia não grava nada.
- Regras: RGM é aparado (espaços), mantém zeros à esquerda e é a chave; RGM repetido na planilha, RGM de administrador e linha sem nome/RGM/dias válidos são **linhas inválidas**. Arquivar = ativos não administradores cujo RGM não está na planilha, **menos** os de `naoArquivar`. Planilha sem nenhuma linha válida → `AppError(400, "A planilha nao tem nenhum aluno valido. Nada foi alterado.")` e nada é arquivado. Alocação: todos os alunos da planilha, na ordem dela, com a ocupação inicial vinda dos ativos mantidos por `naoArquivar` que não estão na planilha. Dados de contato: preenche só campos vazios. Senha: só para quem é **criado** (temporária, `senhaAlterada = false`); atualizados e reativados mantêm a senha. `zerarFrequencia` zera `frequencia` e `frequenciaRobotica` de todos os ativos; sem a opção, ficam como estão. Tudo numa transação com `timeout: 30_000`; o `hash` das senhas é calculado antes dela.
- Colunas novas lidas por posição: 7 = Telefone, 8 = Email, 9 = Curso, 10 = Periodo (opcionais).

- [ ] **Step 1: Escrever os testes**
  - `previa nao grava e classifica`: banco com A (na planilha), B (ausente), C (arquivado, na planilha); planilha com A, C e D novo → `criar: [D]`, `atualizar: [A]`, `reativar: [C]`, `arquivar: [B]`; contagem de usuários inalterada.
  - `aplicar cria, atualiza, reativa e arquiva sem apagar`: depois de aplicar, B tem `arquivado: true` e `prisma.presenca` de B continua; D existe com `senhaAlterada: false` e uma credencial na resposta que faz login; A manteve a senha.
  - `importar duas vezes e idempotente`: segunda aplicação → `criados: 0`, `arquivados: 0`, `credenciais: []`; senhas e `frequencia` iguais.
  - `nao substitui o que o aluno preencheu`: A com `telefone` já preenchido e planilha com outro telefone → continua o antigo; campo vazio recebe o da planilha.
  - `naoArquivar poupa quem foi marcado`: B listado em `naoArquivar` continua ativo e ocupa vaga na alocação.
  - `zerarFrequencia`: com a opção, `frequencia` dos ativos vira 0 e o histórico de `presenca` não muda; sem a opção, não muda.
  - `rgm`: `" 123 "` vira `"123"`; `"00123"` mantém os zeros; repetido → inválida; RGM de administrador → inválida e o admin não é alterado nem arquivado (mesmo ausente da planilha).
  - `planilha sem linha valida` (substitui o teste antigo de `importarLinhas` em `seguranca.test.ts`): `analisarImportacao` e `aplicarImportacao` rejeitam com `/nenhum aluno/i` e ninguém é arquivado.
  - `so admin`: aluno → 403 nas duas rotas.
- [ ] **Step 2: Rodar `npm test`.** Esperado: os novos falham; o teste antigo de `seguranca.test.ts` já atualizado falha também.
- [ ] **Step 3: Implementar** análise, aplicação, rotas e schemas Zod (`naoArquivar` com no máximo 2.000 itens; cada RGM com no máximo 40 caracteres). Remover o `deleteMany` da importação. Manter `importarUsuariosDaPlanilha` apenas se algo ainda o usar; senão remover.
- [ ] **Step 4: `npm test` e `npm run typecheck`.** Esperado: tudo passa.
- [ ] **Step 5: Commit** `feat: importacao atualiza pelo RGM, com previa, sem apagar alunos`

### Task 6: Telas de administração e documentação

**Files:**
- Modify: `frontend/src/pages/admin/UsuariosTab.tsx`, `frontend/src/lib/types.ts`, `README.md`, `backend/README.md`
- Create: `frontend/src/lib/credenciais.ts`

**Interfaces:**
- Consumes: as rotas das Tasks 2 a 5.
- Produces: `baixarCredenciais(lista: { nome: string; rgm: string; senhaTemporaria: string }[]): void` — gera um CSV (`nome,rgm,senha_temporaria`, com aspas e escape de vírgula) e o baixa pelo navegador; nada é guardado no armazenamento local. Tipo `Usuario` ganha `arquivado`, `telefone`, `email`, `curso`, `periodo`.

O frontend não tem testes automáticos; a verificação é compilação e navegador (a cargo de quem coordena).

- [ ] **Step 1: Importar.** O botão passa a abrir primeiro a **prévia**: quatro listas (criar, atualizar, reativar, arquivar) com contagens; na lista de arquivar, cada pessoa tem uma caixa "Manter ativa"; caixa "Zerar a frequência (início de semestre)"; botão "Aplicar". Depois de aplicar, mostrar o resumo e, se houver `credenciais`, o botão "Baixar lista de senhas" com o aviso "Esta lista aparece só agora". Linhas inválidas aparecem com o motivo.
- [ ] **Step 2: Encerrar turma.** Botão "Encerrar turma" (cor de alerta) abre janela com "Serão arquivados N alunos. Os administradores não são afetados." e confirmação; erro aparece dentro da janela.
- [ ] **Step 3: Lista de usuários.** Selo "Arquivado"; filtro Ativos / Arquivados / Todos (padrão Ativos); ações Arquivar, Reativar e Excluir; telefone, e-mail, curso e período aparecem só aqui (admin) e na edição.
- [ ] **Step 4: Documentar** no README raiz e no do backend: o novo fluxo de importação, o fim de turma, o arquivamento, as colunas novas da planilha e a senha temporária; avisar que a **importação deixou de apagar alunos**.
- [ ] **Step 5: Verificar.** `cd frontend && npm run build` sem erros e `git diff --check` limpo. No navegador, com um banco descartável: importar duas vezes a mesma planilha, desmarcar uma pessoa na prévia, aplicar com e sem zerar frequência, baixar a lista de senhas e entrar com uma delas, encerrar turma, ver os arquivados, reativar um.
- [ ] **Step 6: Commit** `feat: previa de importacao, encerrar turma e arquivados na administracao`
