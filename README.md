# Projeto AID

Sistema de gestão do **Projeto AID** (Apoio à Inclusão Digital): controle de
presença de alunos por QR code, matrícula automática por dia da semana com
capacidade limitada, e gestão de doações de equipamentos.

## Visão geral

- **Usuários** não se auto-cadastram: entram pela aba **Turma** (planilhas
  Excel), pela aprovação de inscrições ou pela importação de uma
  planilha pública do Google Sheets. Login é feito com **RGM** + senha
  (não há campo de email no sistema, pra evitar erro de digitação). Contas
  novas e senhas redefinidas recebem uma **senha temporária aleatória**,
  mostrada uma única vez ao admin, que a entrega à pessoa. No primeiro login
  (ou depois de um reset), o sistema força a troca de senha. Contas antigas
  que nunca trocaram a senha continuam com a que receberam.
- **Cada aluno fica matriculado em 1 dia da semana** (Segunda a Quinta),
  escolhido a partir de 2 opções que ele pediu na planilha: tenta a 1ª
  opção, depois a 2ª, e se as duas estiverem cheias (máx. 15 alunos/dia)
  realoca automaticamente pro dia com mais vaga. Sexta-feira é exclusiva
  para a robótica.
- **Robótica é opcional**: turma única às sextas, **às 15h**, com 8 vagas;
  sem vaga o aluno fica sem horário. Horários antigos (13h, 14h, 16h) já
  gravados continuam valendo.
  Presença também é por QR code, num fluxo paralelo ao das aulas normais.
- **Presença via QR code rotativo**: o professor clica em "Abrir chamada"
  na aula (ou no horário de robótica) e o sistema abre o telão numa nova
  aba, para projetar na sala (tela escura com o QR grande). O QR **muda a cada 20 segundos** e cada
  código vale por 20 a 40 s (o atual e o anterior); um link repassado a
  quem está fora da sala já chega vencido. O aluno escaneia, entra (se
  preciso) e a presença é confirmada sozinha, sem botão. O professor
  encerra pelo telão ou pelo botão "Encerrar chamada" da aba; finalizar a
  aula também encerra a chamada. Ao finalizar a aula, o sistema calcula
  quem veio e quem faltou, soma a frequência dos presentes, e sincroniza
  uma planilha de frequência (célula verde/vermelha por dia) para as aulas
  normais. Não há tabela nova: o código é derivado por HMAC do segredo, da
  aula e da janela de tempo. `PRESENCA_SECRET` é opcional (mínimo 32
  caracteres, diferente do `JWT_SECRET`); sem ela o segredo é derivado do
  `JWT_SECRET`. **Limite conhecido**: um aluno que está na sala pode
  mandar uma foto da tela a um colega ausente dentro dos 20 a 40 s; se
  isso virar problema, o próximo passo é somar checagem de Wi-Fi ou
  localização. As rotas antigas `GET .../qrcode` (QR fixo) foram removidas.
- **Doações**: qualquer pessoa registra uma doação (nome, contato,
  materiais) sem precisar de conta. Cada material vira um registro
  próprio. Toda alteração sincroniza uma planilha de doações.
- **Administradores** podem criar/editar/remover usuários, importar a
  planilha (com prévia; **não apaga mais ninguém**: quem some da planilha é
  arquivado), encerrar a turma, arquivar/reativar contas, gerenciar
  aulas/QR codes/finalização (normais e de robótica), gerenciar
  doações e publicar notícias.
- **Página inicial pública** (`/`, sem login): apresenta o projeto e lista
  as notícias publicadas, 10 por página; cada uma abre em `/noticias/:id`.
  O administrador escreve em Administração > Notícias: rascunho não
  aparece no site. Cada notícia pode ter uma imagem PNG, JPG ou WebP de
  até 5 MB, e o texto é exibido como texto puro (HTML não é interpretado).

## Arquitetura

```
Projeto_AID/
├── backend/    API REST (Express + TypeScript + Prisma + PostgreSQL)
└── frontend/   SPA (React + TypeScript + Vite + React Router)
```

| Camada | Stack |
| --- | --- |
| Backend | Express, TypeScript, Prisma ORM, PostgreSQL (Supabase), JWT, Zod, googleapis |
| Frontend | React, TypeScript, Vite, React Router, Tailwind CSS v4 |

Documentação detalhada de cada parte: [backend/README.md](backend/README.md)
e [frontend/README.md](frontend/README.md).

## Rodando o projeto

Precisa de dois processos rodando ao mesmo tempo (backend na porta 3000,
frontend na porta 5500).

```bash
# Backend
cd backend
npm install
cp .env.example .env
# preencha DATABASE_URL/DIRECT_URL, JWT_SECRET etc. no .env
npx prisma migrate deploy
npm run prisma:seed     # cria o primeiro admin
npm run dev

# Frontend (em outro terminal)
cd frontend
npm install
npm run dev
```

Acesse `http://localhost:5500`. O admin criado pelo seed tem o RGM
`0000000000`. A senha é a de `SEED_ADMIN_SENHA`; sem essa variável, o seed
gera uma senha aleatória e a mostra uma única vez no terminal. O site pede a
troca no primeiro acesso.

## Banco de dados

Funciona com qualquer PostgreSQL (local ou [Supabase](https://supabase.com)).
No Supabase, o Prisma Migrate precisa da **conexão direta** (porta 5432),
não do pooler (porta 6543) — por isso o schema usa `DIRECT_URL` separado
de `DATABASE_URL`. Veja `backend/.env.example` para o formato de cada uma.

## Modelo de dados

| Tabela | Descrição |
| --- | --- |
| `usuario` | Alunos e admins. Guarda as 2 opções de dia pedidas, o dia final atribuído e a origem (1ª opção / 2ª opção / realocado), além do interesse/horário de robótica (opcional) |
| `aula` | Uma sessão de aula normal numa data específica, com chamada por QR rotativo |
| `presenca` | Registro de quem confirmou presença em qual aula |
| `aula_robotica` | Uma sessão de robótica numa sexta-feira, num dos 4 horários, com chamada por QR rotativo |
| `presenca_robotica` | Registro de quem confirmou presença em qual aula de robótica |
| `doacao` | Dados do doador |
| `material_doado` | Cada item doado, vinculado a uma doação |
| `noticia` | Notícias da página inicial: texto, situação (publicada ou rascunho) e a chave da imagem |

## Planilhas do Google Sheets

- **Importar alunos**: lê uma planilha **pública** direto (export CSV),
  sem credencial nenhuma — o admin cola o ID/link no painel. Colunas:
  `Nome | RGM | Dia1 | Dia2 | InteresseRobotica | HorarioRobotica | Telefone | Email | Curso | Periodo`
  (da 5ª coluna em diante são opcionais: se ausentes/inválidas ou se
  `InteresseRobotica` não for "sim", o aluno é importado sem robótica).
  **A importação deixou de apagar alunos.** Ela segue 2 passos: uma
  **prévia** (quem será criado, atualizado, reativado ou arquivado) e a
  aplicação. O RGM identifica a pessoa: quem já existe é atualizado (nome e
  dia vêm da planilha; telefone, e-mail, curso e período só preenchem o que
  estiver vazio; o horário de robótica é limpo se a célula estiver vazia ou
  inválida), quem estava arquivado é reativado e quem não aparece na
  planilha é **arquivado** (o admin pode marcar "Manter ativa"). Há a opção
  "Zerar a frequência (início de semestre)". Contas novas recebem uma
  **senha temporária aleatória**, mostrada uma única vez numa lista que o
  admin baixa em CSV.
- **Encerrar turma**: arquiva todos os alunos de uma vez (administradores
  não são afetados). Conta arquivada ainda entra no sistema (perfil e histórico), mas não tem
  vaga, não marca presença e fica fora das listas e exportações; dá para
  reativar. As faltas recomeçam do zero na reativação, na troca de dia e ao
  zerar a frequência. A tela de usuários filtra Ativos / Arquivados / Todos.
- **Exportar doações/frequência**: planilhas privadas, escritas pelo
  sistema via conta de serviço do Google (credenciais em `.env`,
  opcional — o app funciona sem isso, só não sincroniza essas planilhas).

Detalhes em [backend/README.md](backend/README.md#google-sheets).

## Turma nova pelas planilhas (aba Turma)

Administração > **Turma** (`/admin?aba=turma`) monta a turma a partir de duas
planilhas `.xlsx` da instituição: a de candidatos e a de quem foi à reunião. A
seleção fica salva no servidor (pode fechar a página e voltar), uma por vez.

1. **Candidatos:** envie o `.xlsx`. A tela mostra quantos foram lidos e as
   linhas que ficaram de fora.
2. **Reunião:** envie a lista de quem compareceu (cruzada pelo RGM). Quem só
   está nela entra com a marca **Só na reunião**. Enviar de novo pede
   confirmação, porque substitui a presença marcada à mão.
3. **Presença e dias:** corrija a presença e marque, para cada presente, 1ª e 2ª
   opção de dia e, se quiser, robótica (sexta, 15h). Cada mudança é salva na
   hora; se falhar, o aviso aparece na própria pessoa. As vagas contam também os
   alunos já ativos.
4. **Distribuir:** preenche o dia final e a vaga de robótica só onde estiver
   vazio. Quem ficar **A decidir** é resolvido à mão (a tela diz quanto passa do
   limite). Para redistribuir alguém, volte o campo para "A decidir".
5. **Confirmar:** mostra quantas contas serão criadas, reativadas e atualizadas
   e quem será ignorado (RGM de administrador ou ambíguo). Conta ativa mantém a
   senha e recebe os dias novos; sem robótica marcada, a robótica dela não muda
   (para tirar, use a aba Usuários). Ao concluir, os dados de quem não virou
   aluno são apagados.
6. **Entregar o acesso:** por pessoa, **WhatsApp**, **E-mail** (abre o programa
   de e-mail do computador) e **Copiar**, além de "Baixar lista de senhas". O
   site não envia nada sozinho e **as senhas aparecem só nessa janela**. Os
   links levam a senha na mensagem e podem ficar no histórico do navegador.

**Cuidados com a planilha:**

- Só a **primeira aba visível** é lida, com os nomes das colunas na linha 1.
  `Nome` e `RGM` são obrigatórias; `Telefone`, `Email`, `Curso` e `Periodo`
  são opcionais.
- **Formate a coluna RGM como texto** antes de digitar, para não perder zeros à
  esquerda nem virar notação científica.
- **Células mescladas** só preenchem a primeira linha do bloco; desfaça a
  mesclagem e repita o valor em cada linha.
- Até 5 MB e 1.000 linhas.

## Planejamento pedagogico (so administradores)

Area `/planejamento`: painel, calendario com compromissos, semestres com
calendario automatico, aulas (com sequencias), modulos e conteudos,
atividades, materiais, historico, relatorios (PDF pela impressao do
navegador), pesquisa, turmas, datas sem aula e exportacao em JSON. Na aula
planejada, "Abrir presenca desta data" cria (ou reaproveita) a aula de
presenca por QR code daquele dia.

## Foto de perfil e "Meu perfil"

Cada usuario logado (aluno ou admin) tem a pagina `/perfil` ("Meu perfil" no
menu): trocar ou remover a foto e editar telefone, e-mail, curso e periodo
(nome e RGM so aparecem). A miniatura aparece ao lado do nome no menu lateral
e na barra do topo.

- Rotas: `GET /usuarios/me/foto?tamanho=mini|perfil`, `PUT /usuarios/me/foto`,
  `DELETE /usuarios/me/foto`, `PUT /usuarios/me/foto-publica` e `PUT /usuarios/me`
  (dados de contato e nome no forum).
- Limites: PNG, JPG ou WebP de ate 5 MB. O servidor reencoda a imagem em WebP
  quadrado (96 px para a miniatura e 512 px para a pagina) e descarta o
  original e os metadados.
- Privacidade: so o proprio usuario e os administradores veem a foto, a menos que ele
  marque **Mostrar minha foto no forum e para o publico** (pede confirmacao; trocar a
  foto desliga a opcao; desligar pode levar ate 5 minutos por causa do cache).
- Admin: a lista de usuarios mostra a miniatura de quem tem foto e a acao **Remover foto**.
- Depende do pacote `sharp` no backend (processamento da imagem).
- A foto e apagada quando o usuario e arquivado e quando e excluido.

## Inscricoes e aprovacao (lista de espera)

Quem quer participar abre `/quero-participar` (botao "Quero participar" na
pagina inicial), sem login, e preenche nome, RGM, telefone (obrigatorio),
e-mail, curso, periodo, duas opcoes de dia e, se quiser, robotica com horario.
A resposta e sempre neutra ("Recebemos sua inscricao. O AID entrara em
contato."): nao revela se o RGM ja existe.

- **Abrir/fechar**: aba **Inscricoes** do painel admin (`/admin?aba=inscricoes`).
  Fechadas, o formulario mostra o aviso de "inscricoes fechadas".
- **Aprovar**: o admin marca as pendentes e aprova em lote. Cada aprovada vira
  uma conta com senha temporaria (troca obrigatoria no primeiro acesso), com o
  dia de aula e o horario de robotica distribuidos pela ocupacao atual. Conta
  ativa com o mesmo RGM e ignorada; conta arquivada e reativada (vale a senha de
  antes); sem vaga continua pendente. Recusar e Excluir tambem pedem confirmacao.
- **WhatsApp**: na janela de resultado, cada pessoa tem **Abrir WhatsApp**
  (abre `wa.me` com a mensagem pronta: RGM, senha temporaria e endereco do site;
  para contas reativadas, sem senha) e **Copiar mensagem**. Telefone com menos
  de 10 digitos desabilita o botao do WhatsApp. **A senha aparece so naquela
  janela**: ha tambem "Baixar lista de senhas" (CSV); nada e guardado no navegador.
- **Limites**: 30 envios validos por hora por IP (margem para a rede do campus, que divide o IP) e teto de 500 inscricoes
  pendentes. O limite por IP exige `TRUST_PROXY=1` no Render (ver "Antes de
  publicar esta versao").
- **Retencao**: inscricoes aprovadas e recusadas sao apagadas apos 90 dias, de
  forma automatica (ao iniciar o servidor, a cada 24 h, e ao listar/aprovar).
  Inscricoes pendentes **nao** sao apagadas sozinhas: ficam ate serem respondidas.
  Os dados da pessoa ficam na conta criada.
- **WhatsApp e historico**: o link `wa.me` leva a senha temporaria na
  mensagem e fica no historico do navegador do admin; use o seu proprio perfil
  de navegador (nao um computador compartilhado).
- **Doacoes**: o formulario pede telefone (obrigatorio) e e-mail (opcional); a
  aba de doacoes do admin mostra os dois.
- **Texto de privacidade provisorio**: o aviso exibido no formulario publico
  ("O que fazemos com seus dados") e provisorio. Antes de publicar, confirme com o
  responsavel da instituicao o texto, o prazo de guarda (90 dias) e o caso de
  menores de idade.

## Forum

Espaco de conversa entre quem participa do projeto: `/forum` (lista de topicos) e
`/forum/:uuid` (mensagens). Item **Forum** no topo do site e no menu lateral.

- **Quem le e quem escreve:** qualquer pessoa le, sem login; o convite para entrar
  (RGM ou Google) so aparece quando alguem sem sessao tenta escrever. Escreve o aluno
  com conta ativa e RGM nao bloqueado (administradores ignoram bloqueios) e o visitante
  nao bloqueado; conta arquivada ou bloqueada continua lendo e pode apagar as proprias
  mensagens, mas nao editar nem denunciar. Cada mensagem mostra o selo Aluno, Admin ou
  Visitante.
- **O que se pode fazer:** criar topico, responder, editar e apagar as proprias
  mensagens (inclusive em topico fechado) e denunciar as dos outros. Apagar a
  mensagem inicial de um topico com respostas deixa "Mensagem removida."; sem
  respostas, o topico some.
- **Moderacao (admin):** aba **Forum** em `/admin?aba=forum`: denuncias (Ocultar,
  Manter, Bloquear autor), fechar/abrir/excluir topicos, remover mensagem, bloquear o autor de uma
  mensagem e bloqueio por RGM (vale mesmo se a conta for excluida e recriada; a tela
  avisa quando nao existe conta com o RGM digitado). Se quem denunciou denunciar de
  novo depois de o admin resolver, a denuncia volta para a fila. No proprio topico o admin tambem pode Ocultar, Remover (apaga o texto
  para sempre) e Bloquear autor, e Restaurar o que foi ocultado. Mensagem ocultada aparece como "Mensagem ocultada pela
  moderacao" e so admins veem o original.
- **Privacidade:** o forum mostra o "Nome no forum" escolhido em Meu perfil (ou "Maria S.";
  vale para mensagens novas) e a miniatura da foto so se a pessoa a tornou publica (o forum
  nunca serve a foto grande); RGM, telefone, e-mail, curso e periodo nunca saem.
- **Visitantes (admin):** na aba Forum, lista com apelido, e-mail (so admins veem), data,
  numero de mensagens e as acoes Bloquear, Desbloquear e Excluir.
- **Limites:** titulo ate 150 e mensagem ate 5.000 caracteres; 6 criacoes
  (topicos + respostas) a cada 5 minutos por pessoa (visitante: 4 a cada 5 minutos e 20
  por dia); 300 leituras por minuto por IP para quem le sem sessao (com sessao valida nao ha esse limite); 20 topicos por pagina e 50 mensagens por
  pagina de topico.
- **Migracao:** `20261208000000_forum` (so acrescenta tabelas e enums; a chave
  estrangeira existe apenas na tabela nova; excluir um usuario atualiza
  `forum_mensagem`, por isso ha indice em `autor_uuid`). Detalhes das rotas em `backend/README.md`.
- **A confirmar com a equipe:** o texto das regras de uso (hoje **provisorio**,
  mostrado antes da primeira mensagem de cada pessoa) e o **prazo de guarda das
  mensagens** (ainda nao definido; hoje ficam ate serem apagadas).

## Indexacao no Google

- `frontend/public/robots.txt` libera `/forum`, pede para nao percorrer as paginas de
  conta e de administracao e aponta o sitemap.
- `https://site-aid.vercel.app/sitemap.xml` e repassado pelo `frontend/vercel.json` para
  `https://site-aid.onrender.com/forum/sitemap.xml` (a regra precisa ficar **antes** da
  regra geral do SPA). Os enderecos dentro dele usam `FRONTEND_URL` do backend. Se o
  dominio do site ou da API mudar, ajuste `vercel.json`, `robots.txt` e `FRONTEND_URL`.
- Titulo e descricao de `/forum` e de cada topico sao definidos no navegador.
- **Ressalva:** o site e um SPA, sem renderizacao no servidor. O Google costuma executar o
  JavaScript, mas a indexacao pode demorar ou ficar incompleta (API lenta ou fora do ar,
  limite de leituras), e previas de links em outros servicos nao veem titulo por topico.

## Conta de visitante (Google)

Quem e de fora do projeto pode entrar com o Google no forum e ganha uma conta de
**visitante**, separada da de aluno: apelido editavel, pagina `/minha-conta`
(trocar o apelido, ver o proprio e-mail, apagar a conta e as mensagens) e aviso em
`/privacidade` (texto **provisorio**, a confirmar pela instituicao, inclusive o prazo
de guarda e o caso de menores). Para ligar, use o mesmo ID de cliente OAuth em
`GOOGLE_CLIENT_ID` (backend) e `VITE_GOOGLE_CLIENT_ID` (frontend); sem eles o botao
nao aparece. Passo a passo no Google Cloud, Render e Vercel:
[docs/roteiro-google-oauth.md](docs/roteiro-google-oauth.md).

- **Fluxo:** quem nao tem sessao le o forum; ao tentar escrever, o convite oferece o
  botao do Google; no primeiro acesso aceita as regras e confere o apelido. A sessao vale
  8 horas e so serve para o forum e `/minha-conta`.
- **Limites:** 20 logins por hora por IP; 4 criacoes a cada 5 minutos e 20 por dia.
- **Moderacao e retencao:** com o forum aberto, as denuncias precisam ser vistas com mais
  frequencia (nada avisa sozinho). Os dados do visitante ficam ate ele apagar a conta ou
  um admin exclui-la; o prazo de guarda e a idade minima ainda dependem da instituicao.
- **Bloqueio:** se um visitante bloqueado apaga a propria conta, ficam so o identificador do
  Google e o bloqueio, para ele nao voltar. Excluir pelo admin (ou Desbloquear esse registro)
  remove tudo. O bloqueio por RGM nao alcanca a conta de visitante: um aluno bloqueado ainda
  pode abrir uma com o Google (bloqueie-a tambem, se acontecer).

## Seguranca

- Doacoes (exceto o registro publico) e a leitura de aulas sao so de admin.
- A conta e conferida no banco a cada requisicao.
- Quem ainda usa a senha padrao so consegue ver o perfil e trocar a senha.
  A nova senha precisa de 8+ caracteres e nao pode ser a padrao.
- Limite de tentativas no login e no "esqueci a senha" (em memoria, por
  processo: zera quando o servidor reinicia).
- A API so aceita chamadas do navegador vindas de `FRONTEND_URL` e
  `CORS_ORIGINS`.
- A importacao e recusada se a planilha nao tiver nenhum aluno valido.

## Antes de publicar esta versao

**Antes do merge no `main`, CONFIRME que a migracao do banco de producao roda na
publicacao.** As publicacoes anteriores aplicaram as migracoes sozinhas; se nao for o
caso, rode `npx prisma migrate deploy` antes. As mensagens escritas antes de o forum ficar
publico passam a ser publicas com esta versao.

1. Faca backup do banco e teste a migracao numa copia.
2. No backend, confira `FRONTEND_URL`: precisa ser o endereco exato do
   frontend publicado. **Se estiver errado, o site inteiro para de falar
   com a API.** Outros enderecos vao em `CORS_ORIGINS`.
   **Todo endereco por onde o frontend e aberto precisa estar em
   `FRONTEND_URL` ou em `CORS_ORIGINS`** (o da `vercel.app` e os dominios
   proprios, com e sem `www`); o endereco que faltar perde a API inteira.
   Escreva cada um completo, com `https://`, separados por virgula: uma
   entrada mal formada (ou sem `http://`/`https://`) em `CORS_ORIGINS` impede
   o servidor de iniciar.
3. Defina `TRUST_PROXY` (em hospedagem gerenciada, normalmente `1`); precisa
   ser um numero inteiro (0 ou mais), senao o servidor nao inicia.
   **No Render use `TRUST_PROXY=1`**: sem isso o limite de inscricoes por IP
   (30 envios por hora) passa a valer para o site inteiro, pois todos aparecem
   com o IP do proxy.
4. Para os materiais e as imagens das noticias, crie um bucket **privado**
   no Supabase Storage e defina `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`,
   `SUPABASE_BUCKET` e `MAX_UPLOAD_MB` (conforme o limite do plano; vale
   para os materiais, as imagens tem limite fixo de 5 MB). **Sem o Supabase
   Storage, os arquivos vao para o disco local do backend e podem se perder
   numa publicacao** (muita hospedagem apaga o disco a cada deploy).
5. Antes da publicacao, teste com o bucket real do Supabase: **enviar, ver,
   substituir e excluir** uma imagem de noticia e um material (os testes
   automaticos nao passam pelo Supabase).
6. Rode `npx prisma migrate deploy` no backend. Esse comando ja inclui a
   migracao das noticias, alem da do planejamento (as duas so criam tabelas
   novas; a das inscricoes esta no passo 7).
7. Confira a migracao `20261207000000_inscricoes_e_doadores` (aditiva: adiciona
   tabelas, colunas, enum, indices e a linha de configuracao; nao apaga nem altera
   dados existentes); ela vem no mesmo `migrate deploy`.
8. Com `TRUST_PROXY=1` no Render, confira nos logs (`TRUST_PROXY=1` impresso na
   inicializacao) e teste que dois IPs diferentes tem limites separados.
9. Ordem de publicacao: faca o merge num horario tranquilo. O Vercel costuma
   terminar antes do Render; durante alguns minutos o novo formulario de Doacao
   pode receber 400 do backend antigo. Repita o envio depois.

10. Forum publico: a leitura fica aberta a qualquer pessoa assim que publicar. Antes,
    aprove a politica de privacidade e de idade e defina quem modera. A migracao
    `20261209000000_forum_publico` e so aditiva (tabela `visitante`, colunas novas e
    `forum_mensagem.autor_rgm` passa a aceitar nulo) e vem no mesmo `migrate deploy`.
11. `TRUST_PROXY` tambem define os limites da leitura publica sem sessao (300 por minuto por IP; 600
    para miniaturas) e do login Google: errado, todos os leitores dividem o mesmo limite.
12. Login de visitantes: `GOOGLE_CLIENT_ID` (Render) e `VITE_GOOGLE_CLIENT_ID` (Vercel),
    conforme [docs/roteiro-google-oauth.md](docs/roteiro-google-oauth.md). Sem elas fica
    desligado.

## Testes do backend

`npm test` em `backend/`. Os testes **apagam o banco**: so rodam com
`DATABASE_URL` local cujo nome termina em `_test` (ja migrado). Defina
tambem `JWT_SECRET`, `FRONTEND_URL=http://localhost:5500` e, se quiser,
`UPLOAD_DIR` para uma pasta temporaria.
