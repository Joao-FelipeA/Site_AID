# Projeto AID - Backend

API em TypeScript + Express + Prisma (PostgreSQL) para gestao de usuarios,
aulas/presenca (via QR code) e doacoes, com sincronizacao de planilhas no
Google Sheets.

## Stack

- Express + TypeScript
- Prisma ORM + PostgreSQL
- JWT para autenticacao
- Google Sheets API (googleapis) para importacao de alunos e exportacao de
  doacoes/frequencia
- zod para validacao de entrada

## Setup

```bash
npm install
cp .env.example .env
# preencha DATABASE_URL, JWT_SECRET e as credenciais do Google Sheets no .env
npx prisma migrate deploy   # aplica as migracoes (rode tambem a cada atualizacao)
npm run prisma:seed   # cria o primeiro administrador
npm run dev
```

Variavel opcional `PRESENCA_SECRET`: segredo usado para assinar os codigos
rotativos de presenca (QR). O valor e aparado (espacos nas pontas sao
ignorados), precisa ter **pelo menos 32 caracteres** e nao pode ser igual ao
`JWT_SECRET`; do contrario a API nao inicia. Se nao for definida ou ficar vazia, e derivado do `JWT_SECRET`.
Nunca e enviado nem registrado em log; trocar o valor invalida os codigos
em circulacao (eles duram so 20-40 s).

O seed cria um admin com RGM `0000000000` (ou `SEED_ADMIN_RGM`). A senha e a
de `SEED_ADMIN_SENHA`; sem ela, o seed gera uma senha aleatoria e a mostra uma
unica vez no terminal. Login usa RGM + senha - o sistema nao tem campo de
email - e o site pede a troca no primeiro acesso.

Bancos criados antes desta mudanca podem ainda ter a senha padrao antiga, que
foi publica: troque a senha desse admin.

## Google Sheets

Duas coisas separadas:

**Importar alunos** (`POST /usuarios/importar/previa` e `POST /usuarios/importar`) le uma planilha **publica**
direto (export CSV do Google Sheets), sem credencial nenhuma. O admin cola
o ID ou o link da planilha no painel a cada importacao. A planilha precisa
estar compartilhada como "Qualquer pessoa com o link" (Leitor). Colunas:
`Nome | RGM | Dia1 | Dia2 | InteresseRobotica | HorarioRobotica | Telefone | Email | Curso | Periodo`
a partir da linha 2 (`Dia1`/`Dia2` aceitam texto livre como
"Segunda-Feira", "terca", "QUI" etc. e sao as duas opcoes de dia do
aluno, nao os dias finais - ver regra abaixo; sexta nao e mais uma opcao
valida). As 2 ultimas colunas sao opcionais e independentes das demais:
`InteresseRobotica` aceita "sim"/"yes"/"true"/"1" (qualquer outra coisa,
incluindo vazio, conta como sem interesse - e nesse caso o valor de
`HorarioRobotica` e ignorado, mesmo que esteja preenchido);
`HorarioRobotica` aceita texto livre tipo "15:00", "15h" ou "H15". So as 15h
dao vaga: outro horario entra como sem robotica, exceto quando a conta ativa ja
tem ou pediu aquele mesmo horario antigo (a robotica dela fica como esta).
`Telefone`, `Email`, `Curso` e `Periodo` sao opcionais.

**Atencao: a importacao deixou de apagar alunos.** Fluxo em 2 passos:
`/importar/previa` devolve `{criar, atualizar, reativar, arquivar, invalidas,
semRobotica}` sem gravar nada (`semRobotica`: quem pediu um horario que nao e
mais oferecido e vai ficar sem robotica); `/importar` aplica (corpo: `spreadsheetIdOuUrl`,
`naoArquivar` = RGMs a manter ativos, `confirmarArquivar` = uuids da lista
`arquivar` vista na previa, `zerarFrequencia`). Se a lista de quem seria
arquivado mudou desde a previa, a resposta e 409 e nada e feito. A resposta
traz `criados`, `atualizados`, `reativados`, `arquivados`, `linhasInvalidas`,
`relatorio` e `credenciais` (`nome`, `rgm`, `senhaTemporaria` das contas
novas, mostradas so nessa resposta).

**Exportar doacoes/frequencia** (planilhas privadas, escritas pelo sistema)
precisam de uma conta de servico:
1. Crie um projeto no Google Cloud, ative a Google Sheets API e crie uma
   conta de servico. Baixe a chave JSON.
2. Preencha `GOOGLE_CLIENT_EMAIL` e `GOOGLE_PRIVATE_KEY` no `.env` com os
   dados dessa chave.
3. Compartilhe as planilhas de doacoes e frequencia com o email da conta
   de servico, dando permissao de Editor.
4. Preencha `GOOGLE_SHEET_DOACOES_ID` e `GOOGLE_SHEET_FREQUENCIA_ID` com o
   ID de cada planilha (trecho da URL entre `/d/` e `/edit`).

## Regras de negocio implementadas

- **Sem auto-cadastro**: usuarios comuns entram via importacao de uma
  planilha publica (`POST /usuarios/importar`, admin). Contas novas (importacao,
  criacao pelo admin) e redefinicoes recebem uma **senha temporaria
  aleatoria** (hash bcrypt), devolvida uma unica vez em `senhaTemporaria`.
  A importacao **nao apaga ninguem**: o RGM identifica a pessoa, quem ja
  existe e atualizado, quem estava arquivado e reativado e quem sumiu da
  planilha e arquivado (salvo `naoArquivar`). Em quem e atualizado, nome e
  dia vem da planilha, o slot de robotica e limpo se a celula estiver vazia
  ou invalida, e telefone/email/curso/periodo so preenchem campos vazios.
- **Arquivamento**: conta arquivada ainda faz login (perfil e historico), mas
  nao ocupa vaga, nao marca presenca, nao recebe dia/robotica ate ser
  reativada e fica fora das listas e exportacoes; o historico e mantido.
  `POST /usuarios/:uuid/arquivar` e `/reativar`; `GET`/`POST
  /usuarios/encerrar-turma` (o POST exige `{ confirmar: true }`) arquiva
  todos os alunos, sem afetar administradores.
- **Capacidade por dia, 1 dia final por aluno**: cada dia util (Seg-Qui;
  sexta e exclusiva para robotica, nao entra na alocacao de aula normal)
  comporta no maximo `CAPACIDADE_MAXIMA_POR_DIA` (padrao 15) alunos. Cada
  aluno pede 2 opcoes de dia na planilha (Dia1, Dia2) mas fica matriculado
  em UM UNICO dia final: tenta a 1a opcao, senao a 2a, senao realoca pra
  qualquer outro dia com vaga. O resultado da importacao traz um
  relatorio opcoes-pedidas-vs-dia-final por aluno
  (`src/services/alocacaoDias.ts`).
- **Robotica (opcional, exclusiva de sexta-feira, so as 15h)**: turma unica
  com `CAPACIDADE_MAXIMA_ROBOTICA` vagas (padrao 8). Cadastro, troca de
  horario, inscricoes e selecao de turma aceitam so `H15` (400 para os
  outros); sem vaga o horario fica null, sem realocar
  (`src/services/alocacaoRobotica.ts`). `H13`, `H14` e `H16` ja gravados
  continuam validos e listados, e editar outros dados nao os apaga; uma
  inscricao antiga pendente com outro horario e aprovada nas 15h
  (`REALOCADO`). Aulas de robotica ainda podem ser criadas em qualquer
  horario, por causa desses alunos. Sem interesse, os campos de
  robotica ficam null e o aluno nao aparece em nenhum horario. Um aluno
  pode desistir/entrar depois via `PUT /usuarios/:uuid/robotica`; com as 15h
  lotadas, quem ja tem um horario recebe 409 e continua nele.
  Aulas de robotica (`aula_robotica`) so podem ser criadas numa data que
  caia numa sexta-feira; tem QR code, presenca e frequencia proprios,
  espelhando o fluxo de `aula` mas sem sincronizar planilha (a robotica
  nao tem planilha de frequencia dedicada).
- **Chamada com QR rotativo**: `POST /aulas` cria uma aula para uma data
  especifica (o dia da semana e derivado da data). O professor abre a
  chamada com `POST /aulas/:uuid/chamada/abrir` (so em aula nao finalizada)
  e a encerra com `.../chamada/fechar`; finalizar a aula tambem fecha. Com
  a chamada aberta, `GET /aulas/:uuid/chamada/codigo` (admin) devolve
  `{ url, expiraEm, janelaSegundos: 20, agora, presentes, aberta }`; o
  telao (`/chamada/aula/:uuid` no frontend) desenha o QR no navegador e
  pede o codigo novo a cada janela. Com a chamada fechada responde 409.
  O codigo e derivado (HMAC-SHA256 do segredo, do uuid da aula e da janela
  de 20 s), sem tabela nova; vale a janela atual e a anterior (20-40 s).
  O aluno chama `POST /aulas/:uuid/presenca` com `{ token }`; erros:
  409 "A chamada nao esta aberta.", 400 "QR vencido. Escaneie o QR da tela
  de novo.", 400 "QR code invalido para esta aula.", 409 presenca ja
  registrada, 403 (conta/aluno fora do dia) e 429 (limite de tentativas por
  aluno). As rotas antigas `GET .../qrcode` (QR fixo) foram removidas; a
  coluna `qr_code_presenca` continua no banco, sem uso na validacao.
  Limite conhecido: um aluno dentro da sala pode mandar uma foto da tela a
  um ausente dentro dos 20-40 s. O mesmo vale em `/aulas-robotica`.
  `POST /aulas/:uuid/finalizar` fecha a aula,
  calcula quem compareceu/faltou, soma a frequencia dos presentes e
  sincroniza a planilha de frequencia. A planilha ganha 1 coluna nova por
  aula finalizada (nao por dia da semana fixo), entao o historico
  completo fica visivel a medida que as aulas acontecem: celula da aula
  verde = presente, vermelha = faltou, em branco = a aula nao e do dia
  matriculado do aluno; celula do nome verde = 0 faltas acumuladas no dia
  dele, amarela = 1-2 faltas, vermelha = 3+ faltas. A planilha inteira e
  limpa e reescrita a cada sincronizacao.
- **Presenca manual pelo admin**: `PUT /aulas/:uuid/presenca-admin` (e o
  equivalente `/aulas-robotica/:uuid/presenca-admin`) deixa o admin
  marcar/desmarcar a presenca de um aluno direto no painel, sem QR code.
  Funciona tanto numa aula ainda aberta quanto numa ja finalizada - nesse
  segundo caso, ajusta a frequencia acumulada do aluno na hora (e
  resincroniza a planilha de frequencia, se a aula finalizada for uma
  aula normal).
- **Doacoes**: `POST /doacoes` e publico (o doador nao tem conta no
  sistema) e cria o doador junto com a lista de materiais doados (cada
  material com UUID proprio na tabela `MaterialDoado`). Gerenciar doacoes
  ja registradas (listar, editar, remover, adicionar/remover material)
  exige conta de admin. Toda alteracao sincroniza a planilha de doacoes (Nome,
  Contato, materiais concatenados).
  O corpo do `POST /doacoes` e `{ nome, telefone, email?, materiais? }`:
  telefone obrigatorio (salvo se vier o campo antigo `contato`) e e-mail
  opcional, ambos com os validadores de contato dos usuarios. `telefone` e
  `email` sao colunas novas e nulas em `doacao`; nas doacoes novas `contato`
  recebe o mesmo valor do telefone (a planilha nao muda). Doacoes antigas
  continuam listando, sem telefone/e-mail. A resposta publica do POST devolve
  so `uuid`, `nome` e `materiais`: telefone e e-mail so aparecem nas rotas de
  admin.
- **Banco das inscricoes** (migracao `20261207000000_inscricoes_e_doadores`,
  so aditiva): tabelas `inscricao` (status `PENDENTE`/`APROVADA`/`RECUSADA`) e
  `configuracao_inscricao` (linha unica `id = 1`, `aberta = false`, inserida
  pela propria migracao). O indice unico parcial
  `inscricao_rgm_pendente_uidx ON inscricao (rgm) WHERE status = 'PENDENTE'`
  (uma pendente por RGM) existe so no SQL da migracao, pois o Prisma nao o
  expressa; `prisma migrate diff` nao acusa divergencia. Nao o remova em
  migracoes futuras.
- **Inscricoes publicas** (`POST /inscricoes`, sem login): limite de **30
  envios validos por hora por IP** (envios invalidos nao contam; contador em
  memoria, some ao reiniciar). **Em producao (Render) defina `TRUST_PROXY=1`**:
  sem isso `req.ip` e o IP do proxy e o site inteiro divide um unico limite
  (e, com um valor maior que o real, o IP pode ser forjado por
  `X-Forwarded-For`). Tambem ha teto de 500 pendentes (503) e campo de isca
  `site`.
- **Administradores**: todo `POST/PUT/DELETE` em `/usuarios` exige
  `e_admin = true` no token. Admins podem criar contas comuns ou admin e
  editar qualquer usuario.
- **Noticias**: a leitura publica so enxerga noticias publicadas (rascunho
  responde 404, como se nao existisse); criar, editar e excluir exige
  admin. A data de publicacao e gravada na primeira publicacao. A imagem e
  enviada antes, como corpo `application/octet-stream` (PNG, JPG ou WebP
  de ate 5 MB, conferidos pelos bytes do arquivo), e a `chave` devolvida
  vai em `imagemChave` ao salvar. Na edicao, omitir `imagemChave` mantem a
  imagem e `null` a remove; envie o campo so quando a imagem mudar. A
  imagem substituida ou removida e apagada do armazenamento. A imagem de
  noticia publicada e guardada pelo navegador por 5 minutos
  (`Cache-Control: public, max-age=300`): despublicar, trocar ou excluir
  leva ate isso para deixar de aparecer em quem ja a carregou. A rota do
  admin e as respostas de erro nunca ficam em cache.

- **Faltas**: falta = aula (ou horario de robotica) finalizada do aluno, a partir
  de `faltasDesde` (ou do dia em que a conta dele existe, se nulo), sem registro
  de presenca. `faltasDesde` e interno (nao vai ao cliente) e e marcado ao
  reativar, trocar dia/robotica, zerar frequencia na importacao e arquivar. `GET /usuarios/me`
  e a lista do admin trazem `faltas` com a contagem de aulas e de robotica
  (separadas), o `limite` (`FALTAS_LIMITE`, padrao 3) e o `nivel`: `ok`,
  `atencao` (falta uma para o limite), `limite` ou `excedido`. O aluno so ve a
  propria.

- **Exportacao para a coordenacao**: `GET /exportacao/semestre.xlsx` (admin;
  `?de=AAAA-MM-DD&ate=AAAA-MM-DD` opcionais) devolve um Excel com as abas
  Frequencia (aluno x aula, P/F, totais), Alunos (resumo e situacao de faltas),
  Aulas e Robotica, so com aulas finalizadas. Tem nome e RGM dos alunos.

- **Noticias de fora**: manchetes de tecnologia e hardware (so titulo, fonte, data e
  link; nunca o texto) coletadas de feeds RSS publicos (Adrenaline, Hardware.com.br,
  Tecnoblog, Canaltech, Olhar Digital e TecMundo; lista em
  `src/modules/noticiasExternas/coleta.ts`). Nao ha tarefa agendada: a coleta e
  disparada por quem abre a pagina, no maximo a cada 30 minutos (a primeira, com a
  tabela vazia, espera). Filtros: so https do dominio da fonte, fora propaganda,
  jogos/cinema/esportes e assuntos sensiveis; guarda 30 dias. Rotas: `GET
  /noticias-externas` (publico) e, para admin, `GET /admin-noticias-externas`,
  `PUT /admin-noticias-externas/:id` (`{ oculta }`) e `POST
  /admin-noticias-externas/coletar`. Uma oculta pelo admin continua oculta.
  O filtro nao e perfeito: o admin pode ocultar o que nao servir.

## Armazenamento de arquivos

Materiais do planejamento e imagens das noticias usam o mesmo
armazenamento: o Supabase Storage (bucket **privado**), quando
`SUPABASE_URL` e `SUPABASE_SERVICE_KEY` estao definidos; senao, o disco
local (`UPLOAD_DIR`). **Sem o Supabase Storage, os arquivos podem se perder
numa publicacao**, porque muita hospedagem apaga o disco a cada deploy.

### Foto de perfil

A foto usa o mesmo armazenamento acima. O envio (corpo binario, ate 5 MB) e
reencodado com a biblioteca `sharp` (dependencia do backend) em dois WebP
quadrados: `mini` (96 px) e `perfil` (512 px); os bytes originais e os
metadados nunca sao guardados. O proprio usuario e o administrador veem a foto
(`/usuarios/me/foto` e `/usuarios/:uuid/foto`). No forum, a miniatura aparece
para o dono e para o admin sempre; para os demais (outros alunos, visitantes e
anonimos) so se o dono marcar a foto como publica (`usuario.foto_publica`,
padrao desligado). Enviar uma foto nova desliga a marca (a nova imagem exige novo consentimento); remover a foto ou arquivar a
conta desliga a marca. Trocar ou remover a foto apaga os arquivos antigos, e
arquivar ou excluir o usuario tambem apaga a foto. Uma miniatura que ja foi
publica pode continuar em cache (navegador ou intermediario) por ate 5 minutos
depois de desmarcada.

## Endpoints principais

| Metodo | Rota | Acesso | Descricao |
| --- | --- | --- | --- |
| POST | /auth/login | publico | login (RGM + senha) -> JWT |
| POST | /auth/esqueci-senha | publico | solicita reset de senha via RGM (fica pendente pro admin resolver) |
| GET | /usuarios/me | autenticado | perfil proprio |
| PUT | /usuarios/me | autenticado | edita telefone, e-mail, curso, periodo e `nomeExibicao` (nome no forum, 2 a 40 caracteres; sem caracteres de controle ou invisiveis; vazio limpa; vale so para mensagens novas); devolve o usuario completo (inclui `fotoPublica` e `nomeExibicao`) |
| GET | /usuarios/me/foto?tamanho=mini\|perfil | autenticado | a foto do proprio usuario (WebP); 404 se nao tem |
| PUT | /usuarios/me/foto | autenticado | envia a foto (PNG, JPG ou WebP, ate 5 MB); responde `{ temFoto: true }` |
| DELETE | /usuarios/me/foto | autenticado | remove a foto (e desliga `fotoPublica`); 409 se a foto for trocada durante a remocao |
| DELETE | /usuarios/:uuid/foto | admin | remove a foto de qualquer conta (as duas copias) e desliga `fotoPublica`; 204, idempotente; 404 se a conta nao existe; 409 se a foto for trocada durante a remocao |
| PUT | /usuarios/me/foto-publica | autenticado (com a senha ja trocada) | `{ publica: boolean }`; devolve o mesmo corpo do `GET /usuarios/me`; ligar sem foto: 409 |
| GET | /usuarios/:uuid/foto?tamanho=mini\|perfil | admin | foto de qualquer conta (WebP, `private, max-age=300`, `Vary: Authorization`); 404 se nao tem. A lista `GET /usuarios` traz `temFoto` e `fotoPublica` |
| GET | /materiais | aluno ativo ou admin | materiais liberados (`visivelAluno` e com arquivo), agrupados por modulo |
| GET | /materiais/:id/arquivo | aluno ativo ou admin | o arquivo (`?baixar=1` forca o download); escondido e inexistente respondem 404 |
| GET/POST | /usuarios | admin | listar / criar usuario |
| GET/PUT/DELETE | /usuarios/:uuid | admin | detalhe / editar / remover |
| PUT | /usuarios/:uuid/dias-aula | admin | trocar o dia de aula do aluno (recebe as 2 opcoes) |
| PUT | /usuarios/:uuid/robotica | admin | trocar interesse/horario de robotica do aluno |
| POST | /usuarios/importar/previa | admin | simula a importacao da planilha publica, sem gravar |
| POST | /usuarios/importar | admin | aplica a importacao (cria/atualiza/reativa/arquiva; nao apaga) |
| POST | /usuarios/:uuid/arquivar, /reativar | admin | arquivar / reativar conta |
| GET/POST | /usuarios/encerrar-turma | admin | contar / arquivar todos os alunos (`{ confirmar: true }`) |
| POST | /usuarios/:uuid/resetar-senha | admin | nova senha temporaria aleatoria (devolvida uma vez) |
| GET/POST | /aulas | admin | listar / criar aula |
| GET/PUT/DELETE | /aulas/:uuid | admin | detalhe / editar / remover |
| POST | /aulas/:uuid/chamada/abrir | admin | abre a chamada (aula nao finalizada) |
| POST | /aulas/:uuid/chamada/fechar | admin | encerra a chamada |
| GET | /aulas/:uuid/chamada/codigo | admin | codigo da janela atual, `expiraEm`, `agora` do servidor e presentes (409 se fechada) |
| POST | /aulas/:uuid/presenca | autenticado | aluno marca presenca com o codigo do QR (`{ token }`) |
| PUT | /aulas/:uuid/presenca-admin | admin | marca/desmarca presenca de um aluno sem QR (antes ou depois de finalizada) |
| POST | /aulas/:uuid/finalizar | admin | fecha a aula e sincroniza frequencia |
| POST | /aulas/sincronizar-frequencia | admin | forca resincronizar a planilha de frequencia sem finalizar aula |
| GET/POST | /aulas-robotica | admin | listar / criar aula de robotica (data precisa ser sexta) |
| GET/PUT/DELETE | /aulas-robotica/:uuid | admin | detalhe / editar / remover |
| POST | /aulas-robotica/:uuid/chamada/abrir | admin | abre a chamada da aula de robotica |
| POST | /aulas-robotica/:uuid/chamada/fechar | admin | encerra a chamada |
| GET | /aulas-robotica/:uuid/chamada/codigo | admin | codigo da janela atual (como em /aulas) |
| POST | /aulas-robotica/:uuid/presenca | autenticado | aluno marca presenca com o codigo do QR (`{ token }`) |
| PUT | /aulas-robotica/:uuid/presenca-admin | admin | marca/desmarca presenca de um aluno sem QR (antes ou depois de finalizada) |
| POST | /aulas-robotica/:uuid/finalizar | admin | fecha a aula de robotica |
| GET | /inscricoes/status | publico | `{ aberta }`: se as inscricoes estao abertas |
| POST | /inscricoes | publico | envia uma inscricao (201 neutro; 409 fechadas; 429 limite de 30/hora por IP; 503 teto de 500 pendentes) |
| GET | /admin-inscricoes?status= | admin | lista (PENDENTE/APROVADA/RECUSADA) com `contaExistente` |
| GET/PUT | /admin-inscricoes/config | admin | ler / abrir e fechar as inscricoes (`{ aberta }`) |
| POST | /admin-inscricoes/aprovar | admin | aprova em lote (`{ uuids }`): cria/reativa contas e devolve senhas temporarias (`no-store`) |
| POST | /admin-inscricoes/recusar | admin | recusa em lote (`{ uuids }`) |
| DELETE | /admin-inscricoes/:uuid | admin | exclui uma inscricao |
| POST | /doacoes | publico | criar doacao + materiais (sem login); `telefone` obrigatorio, `email` opcional (`contato` antigo ainda aceito) |
| GET | /doacoes | admin | listar doacoes (com telefone e e-mail) |
| GET/PUT/DELETE | /doacoes/:uuid | admin | detalhe / editar / remover |
| POST/DELETE | /doacoes/:uuid/materiais(/:materialUuid) | admin | gerenciar materiais |
| GET | /noticias?pagina= | publico | noticias publicadas, 10 por pagina, sem o texto |
| GET | /noticias/:id | publico | noticia publicada com o texto |
| GET | /noticias/:id/imagem | publico | imagem de noticia publicada |
| GET/POST | /admin-noticias | admin | listar todas (com rascunhos) / criar |
| PUT/DELETE | /admin-noticias/:id | admin | editar, publicar ou despublicar / excluir |
| POST | /admin-noticias/imagens | admin | enviar imagem; devolve `{ chave }` |
| GET | /admin-noticias/:id/imagem | admin | imagem de qualquer noticia, inclusive rascunho |
| GET | /forum/topicos?pagina= | publico (sessao opcional) | topicos por atividade recente, 20 por pagina, com `autor: { nome, admin, tipo }` (`tipo`: `ALUNO` \| `ADMIN` \| `VISITANTE`), respostas e `autorUuid` (so de aluno/admin com conta ativa e foto visivel para quem le: publica, ou o leitor e o proprio autor ou um admin). 300 leituras por minuto por IP (429) sem sessao valida; com sessao valida nao ha esse limite. Sem token: `Cache-Control: public, max-age=60`; com token: `private, no-store` (`Vary: Authorization`) |
| POST | /forum/topicos | aluno ativo, admin ou visitante, nao bloqueado | cria topico + mensagem inicial (`{ titulo, texto }`; titulo ate 150, texto ate 5.000) |
| GET | /forum/topicos/:uuid?pagina= | publico (sessao opcional) | mensagens em ordem, 50 por pagina; ocultas/removidas viram texto de aviso. Anonimo (ou token invalido) nao recebe `minha` nem `textoOriginal`; logado recebe `minha` (aluno, admin ou visitante) e o admin recebe `textoOriginal` das ocultas. Mesmos limite e cache da lista |
| POST | /forum/topicos/:uuid/mensagens | aluno ativo, admin ou visitante, nao bloqueado | responde (`{ texto }`); topico fechado: 409 |
| PUT | /forum/mensagens/:uuid | autor (aluno, admin ou visitante) ativo, nao bloqueado | edita (`{ texto }`) |
| DELETE | /forum/mensagens/:uuid | o autor (inclusive visitante), mesmo arquivado ou bloqueado | apaga a propria mensagem (funciona em topico fechado) |
| POST | /forum/mensagens/:uuid/denunciar | aluno ativo, admin ou visitante, nao bloqueado | denuncia (uma por pessoa; repetir e aceito em silencio, mas se a denuncia anterior dessa pessoa ja foi resolvida pelo admin ela e reaberta); a propria: 400 |
| GET | /forum/sitemap.xml | publico | `<urlset>` com `${FRONTEND_URL}/forum` e ate 1.000 topicos mais recentes (`<loc>${FRONTEND_URL}/forum/<uuid>` e `<lastmod>` ISO), `application/xml`, `Cache-Control: public, max-age=300`; sem dados pessoais; conta no limite de 300 leituras/min por IP |
| GET | /forum/autores/:uuid/foto | publico (sessao opcional) | so a miniatura (96 px), mesmo com `?tamanho=perfil`. Anonimo, visitante e outros alunos so se a foto e publica; o dono e o admin sempre. Mesmo 404 para nao publica, sem foto, arquivado, excluido ou inexistente. Sem conta de aluno/admin: `public, max-age=300`; com conta: `private, max-age=300` + `Vary: Authorization`. Limite proprio de 600 por minuto por IP (429), separado das leituras |
| GET | /forum/admin/denuncias | admin | fila de denuncias abertas (com o texto original) |
| POST | /forum/admin/mensagens/:uuid/ocultar \| restaurar | admin | oculta (resolve denuncias) / restaura ou descarta denuncias |
| POST | /forum/admin/mensagens/:uuid/remover | admin | apaga o texto (REMOVIDA, nome mantido, denuncias resolvidas); mensagem inicial sem respostas exclui o topico; repetir: 204 |
| POST | /forum/admin/mensagens/:uuid/bloquear-autor | admin | bloqueia o autor: aluno pelo RGM guardado na mensagem (nunca devolvido); visitante pela conta (`visitante.bloqueado`; conta ja apagada: 409); admin: 400; idempotente (204) |
| GET | /forum/admin/visitantes | admin | `[{ uuid, nome, email, dtaCriacao, bloqueado, mensagens }]` (o e-mail so existe aqui) |
| POST | /forum/admin/visitantes/:uuid/bloquear \| desbloquear | admin | 204, idempotentes; 404 se a conta nao existe. Desbloquear um registro de conta ja apagada o remove |
| DELETE | /forum/admin/visitantes/:uuid | admin | apaga a conta e o que ela escreveu, por completo mesmo se bloqueada; 204; 404 se nao existe |
| POST/DELETE | /forum/admin/topicos/:uuid (`/fechar`, `/abrir`) | admin | fecha, abre / exclui o topico com tudo |
| GET/POST/DELETE | /forum/admin/bloqueios(/:rgm) | admin | lista, bloqueia (`{ rgm }`, responde `200 { contaExiste }` para a tela avisar erro de digitacao; o bloqueio e criado mesmo sem conta) e desbloqueia por RGM |
| POST | /auth/google | publico | `{ credential, aceitoRegras? }`: valida o ID token do Google e devolve `200 { token, visitante: { uuid, nome } }` (JWT de visitante, 8 h). 1o login exige `aceitoRegras: true` (400); sem `GOOGLE_CLIENT_ID`: 503; token invalido/expirado/de outro cliente/e-mail nao verificado: 401; conta bloqueada: 403; 20 por hora por IP (so corpos validos contam) |
| GET/PUT/DELETE | /visitante/me | so visitante | `{ uuid, nome, email, temFotoGoogle, fotoPublica }` (nunca o id do Google nem o endereco da foto); `PUT /visitante/me/foto-publica { mostrar }` liga ou desliga a foto do Google no forum (comeca desligada; o servidor baixa a miniatura, migracao `20261213000000_foto_do_visitante`); `PUT { nome }` (2 a 40, aparado, sem caracteres de controle ou invisiveis); `DELETE` apaga a conta e as mensagens (204; veja "Apagar a conta") |

## Inscricoes no frontend

Pagina publica `/quero-participar` e aba **Inscricoes** do admin
(`/admin?aba=inscricoes`): abrir/fechar, aprovar, recusar, excluir, e na janela
de resultado "Abrir WhatsApp" / "Copiar mensagem" por pessoa e "Baixar lista de
senhas". As senhas temporarias so existem na memoria da pagina. Retencao de 90
dias para inscricoes decididas (automatica ao iniciar, a cada 24 h e ao listar/aprovar; pendentes nao sao apagadas).
O link `wa.me` deixa a senha no historico do navegador do admin: use o seu proprio perfil.
`POST /inscricoes` aceita 30 envios validos por hora por IP e ha teto de 500 pendentes.
`POST /doacoes` aceita 20 envios validos por hora por IP.
**Defina `TRUST_PROXY=1` no Render** para o limite por IP valer
por visitante. O texto de privacidade do formulario e **provisorio** e precisa
ser confirmado com a instituicao (texto, prazo de guarda e menores).

## Forum (backend)

Modulo `modules/forum`. **Ler e publico** (`GET /forum/topicos`, `/forum/topicos/:uuid`,
`/forum/sitemap.xml` e a miniatura `/forum/autores/:uuid/foto` (limite proprio de 600/min); sessao ausente ou invalida = anonimo, nunca erro 500; 300 leituras
por minuto por IP, contadas so sem sessao valida). O resto exige sessao: **escrever, editar,
apagar e denunciar** aceitam aluno/admin **ou visitante** (`autenticarForum`); as rotas de
admin continuam so para admin (token de visitante: 401). Le tambem
conta arquivada ou bloqueada; escreve so conta ativa cujo RGM nao esta em
`forum_bloqueio` (administradores ignoram bloqueios, para a moderacao nunca ficar de fora; senao 403: "Conta arquivada: nao pode escrever no forum." ou
"Voce nao pode escrever no forum."). Texto sempre devolvido como texto puro.
Limite: aluno/admin 6 criacoes (topicos + respostas) a cada 5 minutos por conta; visitante
4 a cada 5 minutos **e** 20 por dia (429; contado so depois de a requisicao ser valida,
com a mesma regra "verificar antes, consumir depois" nos dois). Visitante bloqueado
(`visitante.bloqueado`): leitura liberada, escrita 403 "Voce nao pode escrever no forum.",
mas apagar as proprias mensagens e a propria conta continua permitido. Cada mensagem guarda um instantaneo do autor
(`autor_nome`, `autor_rgm`, `autor_admin`, `autor_tipo`): o RGM existe so no banco e nunca
sai em resposta. Nome do aluno = `usuario.nome_exibicao` se houver, senao "Maria S."
(so vale para mensagens novas); nome do visitante = apelido; `autor.tipo` (`ALUNO` \|
`ADMIN` \| `VISITANTE`) e o selo. Mensagem de visitante: `autor_visitante_uuid` preenchido,
`autor_uuid` e `autor_rgm` nulos; `autorUuid` na resposta so existe para aluno/admin. `autor_uuid` tem chave estrangeira `ON DELETE SET NULL`:
excluir a conta atualiza `forum_mensagem` (autor_uuid vira nulo) e mantem a mensagem, com o nome exibido e sem foto; ha indice em `autor_uuid` para essa operacao. Conta arquivada ou bloqueada nao edita nem denuncia, mas ainda apaga as proprias mensagens. Migracao
`20261208000000_forum` (so acrescenta tabelas e enums: `forum_topico`, `forum_mensagem`,
`forum_denuncia`, `forum_bloqueio`).

Telas no frontend: `/forum`, `/forum/:uuid` e aba **Forum** do admin. Pendencias para
a equipe confirmar: o texto das regras de uso (provisorio, mostrado antes da primeira
mensagem de cada pessoa e aceito por usuario no `localStorage`) e o prazo de guarda das
mensagens (hoje nao ha apagamento automatico).

## Conta de visitante (login com Google)

Quem e de fora do projeto entra com o Google e vira **visitante**, uma conta separada
de aluno/admin (tabela `visitante`: `google_sub` unico, `email`, `nome` = apelido de 2 a
40 caracteres, `aceitou_regras_em`, `bloqueado`, `dta_criacao`, `dta_ultimo_acesso`).
Nada de senha. O apelido inicial e o primeiro nome do Google (ate 40; menos de 2
caracteres vira "Visitante") e pode ser trocado em `PUT /visitante/me`.

- **Variavel**: `GOOGLE_CLIENT_ID` (ID do cliente OAuth "Aplicativo da Web" do Google
  Cloud). Vazia ou ausente, `POST /auth/google` responde 503 `Login com Google
  indisponivel.` e o resto do sistema segue igual. Nao confundir com
  `GOOGLE_CLIENT_EMAIL` (conta de servico das planilhas).
- **Validacao**: `lib/google.ts` usa `google-auth-library` (`OAuth2Client.verifyIdToken`,
  `audience = GOOGLE_CLIENT_ID`) e exige `sub` e `email_verified`. Para testes,
  `verificadorGoogle.verificar` e o ponto de substituicao (a suite nunca chama o
  Google); `verificarComCliente` testa a regra com um cliente simulado.
- **Token**: JWT `{ sub: <uuid do visitante>, eAdmin: false, tipo: "visitante" }`, 8 h
  fixas. `autenticar` (todas as rotas de aluno e de admin) **recusa** `tipo` presente
  com 401. `autenticarForum` aceita aluno/admin (mesmas regras de `autenticar`,
  inclusive a trava da senha padrao e a releitura da conta) **ou** visitante (relido do
  banco; apagado = 401) e define `req.usuario` ou `req.visitante`.
  `autenticarOpcional` nunca falha: sem token ou com qualquer token invalido a
  requisicao segue anonima. Esses dois so sao usados nas rotas do forum e em
  `/visitante/*`.
- **Concorrencia**: dois primeiros logins simultaneos do mesmo Google criam uma conta
  so (a violacao de unicidade e tratada como login normal).
- **Migracao** `20261209000000_forum_publico` (so aditiva): tabela `visitante`;
  `usuario.foto_publica` (padrao `false`) e `usuario.nome_exibicao`;
  `forum_mensagem.autor_visitante_uuid` (FK `ON DELETE SET NULL`, com indice) e
  `autor_tipo` (`ALUNO` | `ADMIN` | `VISITANTE`, padrao `ALUNO`; mensagens antigas de
  admin viram `ADMIN`); `forum_mensagem.autor_rgm` passa a aceitar nulo.
- **Apagar a conta** (`DELETE /visitante/me` e `DELETE /forum/admin/visitantes/:uuid`, mesma
  funcao `apagarRastrosDoVisitante`), numa transacao: trava a linha da conta (`FOR UPDATE`),
  depois os topicos onde ele escreveu, em ordem fixa (o mesmo bloqueio de linha de
  `responder`); exclui os topicos que ficam sem outra mensagem (mensagem inicial sem
  respostas); nas demais, texto apagado, estado `REMOVIDA`, `autor_nome` "Visitante
  removido" e `autor_visitante_uuid` nulo, com as denuncias resolvidas; o titulo dos topicos
  que ele criou e que ficam vira "Tópico de visitante removido"; por fim apaga a
  conta. Excecao: se a propria pessoa apaga uma conta bloqueada, a linha fica so com
  `google_sub` e `bloqueado` (`email` vazio, nome "Visitante removido"): os tokens dela
  levam 401 e `POST /auth/google` responde 403. Quem escreve como visitante trava a propria linha (`FOR KEY SHARE`) antes do
  topico: uma escrita que perde a corrida recebe 401, nunca 500 nem texto que sobreviva
  a conta. As denuncias que o visitante fez continuam na fila (so guardam um id sem dados).

No frontend, o botao usa `VITE_GOOGLE_CLIENT_ID` com o mesmo valor de `GOOGLE_CLIENT_ID`;
as origens do site precisam estar autorizadas no cliente OAuth do Google (passo a passo em
[../docs/roteiro-google-oauth.md](../docs/roteiro-google-oauth.md)).

- **Limites** (em memoria, por processo; os por IP dependem de `TRUST_PROXY`): leitura
  publica 120/min e miniaturas 600/min por IP; login Google 20/hora por IP; escrita do
  visitante 4 a cada 5 minutos e 20 por dia por conta.
- **Retencao e moderacao**: nao ha apagamento automatico de contas nem de mensagens de
  visitante (prazo a definir pela instituicao); a moderacao e manual, na aba Forum do
  admin, e nada avisa sobre denuncias novas.
- **Sitemap**: o site expoe `/sitemap.xml` repassando para `/forum/sitemap.xml` (regra no
  `frontend/vercel.json`); os enderecos usam `FRONTEND_URL`, que precisa ser o do site
  publicado. Como o frontend e um SPA, a indexacao depende de o buscador executar o
  JavaScript.

## Selecao de turma (backend)

Modulo `modules/turma`, so admin, com `Cache-Control: no-store`. Banco: migracao
`20261210000000_selecao_de_turma` (so aditiva), tabelas `turma_selecao` (no
maximo uma aberta) e `turma_candidato` (RGM unico na selecao), separadas de
`usuario`: as contas so nascem na confirmacao.

| Metodo | Rota | O que faz |
|---|---|---|
| GET | /admin-turma | `{ selecao, candidatos, vagas }` (`selecao: null` se nao houver) |
| POST | /admin-turma/candidatos | corpo = o `.xlsx`; abre a selecao -> `{ lidos, problemas }` (409 se ja houver uma) |
| POST | /admin-turma/reuniao | corpo = o `.xlsx` da reuniao -> `{ presentes, faltaram, novos, problemas }` (404 sem selecao) |
| PUT | /admin-turma/candidatos/:uuid | `{ presente?, diaPedido1?, diaPedido2?, robotica?, diaAula?, horarioRobotica? }` -> candidato |
| POST | /admin-turma/distribuir | preenche dia e robotica dos presentes -> `{ alocados, aDecidir: [{ uuid, nome, motivo }], semOpcoes: [{ uuid, nome }] }` |
| POST | /admin-turma/confirmar | cria, reativa ou atualiza as contas e conclui -> `{ pessoas, ignoradas }` |
| DELETE | /admin-turma | descarta a selecao e apaga os candidatos (204) |
| POST | /admin-turma/checkin/abrir | `{ linkGrupo }` (`https://chat.whatsapp.com/...`); marca a presenca como recebida |
| POST | /admin-turma/checkin/encerrar | fecha o check-in; obrigatorio antes de confirmar |
| GET | /admin-turma/checkin/codigo | QR do telao (409 se fechado) |

**Check-in da imersao** (publico, sem login, migracao
`20261212000000_checkin_da_imersao`): `POST /imersao/entrar { codigo }` troca o QR
(janela de 20 s) por um passe de 5 min; `POST /imersao/buscar { passe, rgm }`
devolve o nome abreviado (8 tentativas por passe); `POST /imersao/confirmar`
grava uma unica vez presenca, dias e robotica e devolve o link do grupo e um
recibo; `POST /imersao/recibo { recibo }` mostra o link de novo.

- **Arquivo:** `Content-Type: application/octet-stream`, ate **5 MB** (413),
  **1000 linhas** de dados (400), nada abaixo da linha 20000 (400) e 8 MB
  descompactado (400). Vale a primeira
  aba visivel; cabecalho na linha 1, sem diferenciar maiusculas e acentos. Nome (`nome`,
  `nome completo`, `aluno`) e RGM (`rgm`, `matricula`) sao obrigatorios;
  opcionais: `telefone`/`celular`/`whatsapp`/`contato`, `email`/`e-mail`,
  `curso`, `periodo`. Contato invalido vira vazio. Formulas sao lidas pelo valor
  salvo. RGM em celula numerica so mantem zeros a esquerda se a celula tiver
  formato `000...`; o ideal e a coluna ser texto. RGM em texto como `3,8E+10`
  ou `123.0` e invalido.
- **Leitor** (`modules/turma/xlsx.ts`, `jszip` + `saxes`; o `exceljs` nao abre
  arquivo enviado): so le o workbook, suas relacoes, os textos compartilhados,
  os estilos (formato do numero: zeros e datas) e a primeira aba visivel na
  ordem do workbook, qualquer que seja o nome do arquivo dela. Zip com mais de
  500 partes ou zip64 e recusado (400) antes de ser aberto. Considera as 50 primeiras
  colunas; formulas valem pelo resultado salvo; XML mal formado ou com DOCTYPE e
  recusado (400). Uma planilha e lida por vez.
- **Problemas** (`{ linha, motivo }`): sem nome, sem RGM, RGM invalido ou
  repetido, nome longo demais. As demais linhas entram. Se nenhuma linha for
  valida, a planilha de candidatos nao abre selecao e a da reuniao da 400.
- **Reuniao:** vale a ultima lista enviada (quem nao esta nela fica ausente,
  inclusive se tinha sido marcado a mao). Quem so esta nela entra com
  `soNaReuniao: true`. Dias ja preenchidos sao mantidos. RGM que so difere por
  zeros a esquerda e a mesma pessoa quando ha um unico candidato e uma unica
  linha assim; fica gravada a forma com mais zeros.
- **Correcao manual:** dias de segunda a quinta, opcoes diferentes entre si,
  robotica so `H15`; `null` limpa. Trocar uma opcao de dia limpa o `diaAula`.
- **`conta`:** `"ativa"`, `"arquivada"`, `"admin"`, `"ambigua"` ou `null`. A
  conta e a de RGM igual ou, na falta, a unica que so difere por zeros a
  esquerda. `"ambigua"`: ha mais de uma assim, ou mais de um candidato para a
  mesma conta; a pessoa nao e distribuida nem recebe conta.
- **Distribuicao:** na ordem da planilha, 1a opcao se houver vaga, senao a 2a,
  senao o dia fica vazio ("a decidir"); nunca um dia nao pedido. Robotica: 15h
  enquanto houver vaga. So preenche campos vazios: escolha manual (mesmo acima
  do limite) ou de uma distribuicao anterior nao muda; para redistribuir
  alguem, limpe o `diaAula`/`horarioRobotica`. `alocados` conta os presentes
  com as duas opcoes e dia definido.
- **Confirmacao:** exige de cada presente (fora os ignorados) duas opcoes
  diferentes, dia e, se marcou robotica, horario; senao `409` com `{ erro,
  pendencias: [{ uuid, nome, falta }] }` (`falta`: `"opcoes de dia"`, `"dia"`,
  `"robotica"`). `409` tambem sem nenhum presente a tratar; `404` sem selecao
  (inclusive no segundo clique). Nao confere limite de vagas. Tudo numa
  transacao. `pessoas`: `{ nome, rgm, telefone, email, tipo, diaAula,
  horarioRobotica, senhaTemporaria? }`:
  - `criada`: conta nova; `senhaTemporaria` so existe nesta resposta (se ela se
    perder, use a redefinicao de senha).
  - `reativada`: conta arquivada; mantem nome e senha.
  - `atualizada`: conta ativa; mantem nome e senha e recebe os dias da
    selecao. Com robotica marcada, fica nas 15h; sem robotica marcada, a
    robotica da conta nao e tocada (para tirar, use a aba Usuarios).
  - Nas contas existentes o contato so preenche campos vazios.
  - `ignoradas`: `{ rgm, motivo }` (administrador ou conta ambigua).
  - Concluida a selecao, todos os candidatos sao apagados.
- **Vagas** (`dias` de segunda a quinta e `robotica` das 15h, `{ usadas, limite }`):
  alunos ativos mais os presentes da selecao; o ativo que esta presente conta
  uma vez so, pelo dia marcado nela. Na robotica, sem marcacao vale o horario
  que a conta ja tem; com marcacao, quem ja esta nas 15h continua com a vaga.
- **`contaRobotica`:** horario de robotica atual da conta ativa do candidato
  (`H13` a `H16`), ou `null`.

## Scripts

- `npm run dev` - servidor com hot-reload
- `npm run build` / `npm start` - build de producao
- `npm run typecheck` - checagem de tipos
- `npm run prisma:studio` - explorar o banco
- `npm run prisma:migrate` - criar/aplicar migrations
