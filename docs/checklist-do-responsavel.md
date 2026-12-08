# Checklist do responsável pelo AID

O que **só uma pessoa com acesso às contas e à instituição** pode fazer para o
site funcionar por completo e com segurança. Tudo que é código já está no ar
(último `main`: fórum, inscrições, presença por QR, foto, topo novo etc.).

A exceção é o **fórum público com conta de visitante**: vale a partir do merge
desta versão no `main`.

Marque cada item quando concluir. Os itens estão na ordem em que eu faria.

## 1. Servidor (Render) e banco

- [ ] **Backup do banco** (Supabase) antes de qualquer abertura de recurso novo.
      Já foram aplicadas 5 migrações novas desde o início do trabalho
      (notícias de fora, dados e arquivamento, faltas, chamada aberta,
      inscrições, fórum); todas só acrescentam.
- [ ] **Migração `20261209000000_forum_publico`**: **antes do merge, CONFIRME
      que a migração do banco de produção roda na publicação** (as publicações
      anteriores aplicaram as migrações sozinhas). Se não rodar, aplique antes com
      `npx prisma migrate deploy`, depois do backup. Só acrescenta (tabela `visitante` e colunas
      novas; o RGM do autor da mensagem passa a poder ficar vazio).
- [ ] **`FRONTEND_URL=https://site-aid.vercel.app`** no Render: além de liberar
      o site, é o endereço escrito no sitemap.
- [ ] **Login com Google** (opcional; sem isso fica desligado): seguir
      `docs/roteiro-google-oauth.md` e definir `GOOGLE_CLIENT_ID` no Render e
      `VITE_GOOGLE_CLIENT_ID` no Vercel, publicando os dois de novo.
- [ ] **`TRUST_PROXY=1`** nas variáveis do serviço no Render. Sem isso, o
      limite de envios por IP trata o site inteiro como uma pessoa só. Depois
      de publicar, abra os logs: a linha `TRUST_PROXY=1` aparece no início do
      servidor; confira também que dois acessos de redes diferentes não
      dividem o mesmo limite. Ele vale também para a leitura pública do fórum
      sem sessão (300 por minuto por IP) e para o login com Google (20 por hora por IP).
- [ ] **Node 22** no Render (o `package.json` do backend declara `22.x`).
      No log do último build, confira que o pacote de imagens (`sharp`)
      instalou sem erro (`@img/sharp-linux-x64`).
- [ ] **Armazenamento de arquivos (Supabase Storage)**: confirmar as variáveis
      `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` e `SUPABASE_BUCKET` no Render e
      que o bucket existe e é **privado**. Sem isso, as fotos dos alunos e as
      imagens de notícias ficam no disco do servidor e **se perdem a cada
      publicação**.
- [ ] **Saída para a internet** no Render, para ler os feeds das notícias de
      fora. Se a seção "Tecnologia e hardware pelo mundo" ficar vazia, é aqui.
- [ ] Opcionais (têm padrão): `PRESENCA_SECRET` (mínimo 32 caracteres e
      diferente do `JWT_SECRET`; sem ela o sistema deriva do `JWT_SECRET`),
      `FALTAS_LIMITE` (padrão 3), `CAPACIDADE_MAXIMA_POR_DIA` (padrão 15),
      `CAPACIDADE_MAXIMA_ROBOTICA` (padrão 8; se já estiver definida na
      hospedagem com 15, ajuste), `JWT_EXPIRES_IN`.
- [ ] **Senha do administrador**: trocar a senha padrão se ainda for a original.
- [ ] Planilhas do Google (doações e frequência): conferir
      `GOOGLE_CLIENT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `GOOGLE_SHEET_DOACOES_ID` e
      `GOOGLE_SHEET_FREQUENCIA_ID` se quiser a sincronização. A frequência dos
      arquivados sai da planilha na próxima finalização de aula ou no
      "Encerrar turma".

## 2. Decisões da instituição (texto e prazos)

- [ ] **Texto de privacidade do formulário "Quero participar"** (página
      `/quero-participar`): aprovar ou corrigir. Hoje é um texto neutro,
      provisório.
- [ ] **Aviso do formulário de doação**: o telefone e o e-mail do doador vão
      para a planilha do Google; confirmar que isso é aceitável e mencionar no
      aviso.
- [ ] **Regras de uso do fórum** (`frontend/src/lib/forum.ts`,
      `REGRAS_DO_FORUM`): aprovar o texto provisório.
- [ ] **Prazo de guarda**: por quanto tempo ficam (a) as inscrições pendentes
      (hoje, até alguém responder), (b) as mensagens do fórum e os nomes e
      RGMs guardados de contas excluídas ou de formados, (c) os dados de
      contato de contas arquivadas. Hoje: inscrições respondidas são apagadas
      após 90 dias, automaticamente.
- [ ] **Pedidos de apagar dados (LGPD)**: definir quem atende e como. O admin
      já consegue remover uma mensagem do fórum, excluir um tópico, excluir ou
      arquivar uma conta e excluir uma inscrição.
- [ ] **Menores de idade**: se há alunos menores, decidir se é preciso
      consentimento do responsável ou política de idade para o fórum (nome e
      foto aparecem) e para as inscrições.

- [ ] **Política de privacidade do fórum** (página `/privacidade`): aprovar ou
      corrigir o texto provisório. O link vai também para a tela de
      consentimento do Google.
- [ ] **Política de idade**: o site não confere idade. Definir a idade mínima
      para visitantes e o consentimento para menores.
- [ ] **Dados do visitante e retenção**: guardamos identificador do Google,
      e-mail (só admins veem) e apelido, até a pessoa apagar a conta ou um admin
      excluí-la. Definir o prazo de guarda e atualizar o texto.
- [ ] **Foto pública é escolha do aluno**: só aparece para o público se ele
      marcar "Mostrar minha foto no fórum e para o público" em Meu perfil. Ao
      desmarcar, cópias em cache podem durar até 5 minutos. Decidir sobre alunos
      menores.

## 3. Antes de abrir cada recurso

- [ ] **Inscrições**: continuam **fechadas** (padrão). Abra em
      Administração › Inscrições › "Abrir inscrições" só depois de aprovar o
      texto de privacidade e de conferir o `TRUST_PROXY`.
- [ ] **Fórum**: a **leitura é pública** (qualquer pessoa, sem login) assim
      que esta versão for publicada, inclusive para as mensagens antigas. Antes
      do merge, aprove as regras e a privacidade, revise as mensagens que já
      existem e defina quem modera. Escrita de visitantes só depois de
      configurar o login com Google. As mensagens escritas antes de o fórum ficar
      público passam a ser públicas com esta versão.
- [ ] **Bloqueio por RGM não alcança visitantes**: um aluno bloqueado pelo RGM
      ainda pode abrir uma conta de visitante com o Google. Se acontecer,
      bloqueie também essa conta em Administração › Fórum.
- [ ] **Busca no Google**: depois de publicar, abra
      `https://site-aid.vercel.app/robots.txt` e
      `https://site-aid.vercel.app/sitemap.xml` (deve listar os tópicos) e, se
      quiser, envie o sitemap no Google Search Console. Ressalva: o site é um
      SPA (a página é montada no navegador), então a indexação pode demorar ou
      ficar incompleta, sem garantia de aparecer na busca.
- [ ] **Notícias**: a lista do AID está vazia. Publique a primeira em
      Administração › Notícias. As notícias de fora já aparecem sozinhas;
      depois da primeira coleta, olhe em Administração › Notícias › Notícias de
      fora e oculte o que não combinar.

## 4. Testes reais com login (10 minutos)

Faça uma vez, com contas reais:

- [ ] **Presença por QR, em aula**: Administração › Presença › "Abrir
      chamada". O telão abre em outra aba. Escaneie com o celular de um aluno
      do dia, confirme a presença, veja o número de presentes subir e clique em
      "Encerrar chamada". Repita na aba **Robótica**.
- [ ] **QR vencido**: espere ~1 minuto com uma foto do QR e tente abrir o
      link: deve aparecer "QR vencido. Escaneie o QR da tela de novo."
- [ ] **Foto do aluno**: entre como aluno, "Meu perfil", envie uma foto; ela
      aparece em miniatura ao lado do nome. Confirme que ficou salva depois de
      uma nova publicação do site (prova de que o Supabase Storage funciona).
- [ ] **Importação da planilha**: com a planilha do semestre, "Importar
      planilha", confira a prévia (criar, atualizar, reativar, arquivar), use
      "Manter ativa" se quiser e aplique; baixe a lista de senhas.
- [ ] **Inscrição de teste** (depois de abrir as inscrições): envie uma pelo
      site, aprove no painel, use "Abrir WhatsApp" ou "Copiar mensagem" e
      entre com a senha temporária; depois recuse/exclua o teste.
- [ ] **Fórum**: crie um tópico, responda com outra conta, denuncie e, como
      admin, oculte, restaure e (se quiser) bloqueie a conta de teste.

- [ ] **Fórum público**: numa janela anônima, leia um tópico; entre com uma
      conta Google de teste, publique, bloqueie e desbloqueie como admin e
      apague a conta em "Minha conta".
- [ ] **Foto pública**: marque a opção numa conta de teste, confira na janela
      anônima, desmarque e confira de novo após 5 minutos.

- [ ] **Robótica com 8 vagas**: no Render, `CAPACIDADE_MAXIMA_ROBOTICA` precisa
      ser `8` ou não existir (o padrão é 8).
- [ ] **Aba Turma com a planilha de verdade**: antes do semestre, envie em
      Administração › Turma a planilha real da instituição (candidatos e
      reunião), confira se nomes, RGMs (inclusive zeros à esquerda), telefones
      e e-mails vieram certos e use **Descartar seleção** no fim do teste, sem
      confirmar. Só a primeira aba visível é lida; a coluna RGM deve ser texto
      e não pode haver células mescladas.

## 5. Rotina

- [ ] **Quem confere as denúncias do fórum e com que frequência.** Nada avisa
      automaticamente; elas aparecem em Administração › Fórum. Com o fórum
      público e visitantes, a conferência precisa ser **mais frequente** (de
      preferência diária no começo), incluindo a lista de visitantes.
- [ ] **Início de cada semestre**: aba **Turma** (planilhas Excel) ou
      "Importar planilha" (marcando "Zerar a frequência"), em vez de apagar;
      **fim do semestre**: "Encerrar turma" e,
      se quiser, a exportação em Excel (Relatórios) para a coordenação.
- [ ] Senhas temporárias: entregar logo; quem não entrar fica com a senha
      temporária válida (elas não expiram sozinhas).
- [ ] Lembrar que o link do WhatsApp deixa a senha temporária no histórico do
      navegador do admin: use um perfil próprio do navegador.

## 6. Itens técnicos adiados (não bloqueiam nada)

Se quiser contratar ou pedir depois: limite de envios compartilhado entre
instâncias, aviso automático de novas denúncias, expiração das senhas
temporárias, bloqueio contra mudanças simultâneas na capacidade por dia entre
importação e aprovação, o ícone de ajuda "?" e a acessibilidade de teclado das
janelas (`Modal`), e a rotação de IPs contra o teto de 500 inscrições
pendentes.
