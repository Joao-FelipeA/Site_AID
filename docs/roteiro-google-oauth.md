# Roteiro: ligar o "Entrar com Google" dos visitantes do fórum

Para quem tem acesso à conta Google da instituição, ao Render e ao Vercel.
Leva de 20 a 30 minutos. Enquanto este roteiro não for feito, o fórum já pode
ser lido por qualquer pessoa, alunos entram com o RGM normalmente e o botão do
Google simplesmente não aparece.

Endereços usados aqui:

- Site: `https://site-aid.vercel.app`
- API: `https://site-aid.onrender.com`
- Desenvolvimento local: `http://localhost:5500`

> Os nomes de menus e botões do Google Cloud mudam com frequência e dependem do
> idioma da conta. Se não achar um nome exatamente como está escrito, procure o
> equivalente (por exemplo, pela busca no topo do console).

## Antes de começar

- [ ] A instituição aprovou o texto da página
      `https://site-aid.vercel.app/privacidade` (hoje é **provisório**).
- [ ] A instituição decidiu a idade mínima e o que fazer com menores (ver
      "Cuidados" no fim).
- [ ] Está definido quem modera o fórum e com que frequência.
- [ ] Use uma conta Google da instituição, não uma pessoal que possa ser
      perdida. Adicione um segundo responsável ao projeto.

## 1. Criar o projeto

1. Abra <https://console.cloud.google.com>.
2. No seletor de projetos (topo), escolha **Novo projeto**.
3. Nome: `Projeto AID` (ou parecido). Crie e deixe esse projeto selecionado.

O login com Google em si não exige cartão nem faturamento. Se já existe um
projeto da conta de serviço das planilhas, pode usá-lo, mas o cliente criado
aqui é **outra credencial**.

## 2. Tela de consentimento

Menu **Google Auth Platform** (em contas antigas: **APIs e serviços > Tela de
consentimento OAuth**). Clique em **Começar**, se aparecer.

1. **Nome do app:** `Projeto AID`.
2. **E-mail de suporte ao usuário:** um e-mail da instituição que alguém leia.
3. **Público (Audience):** **Externo** (External). "Interno" só aceitaria contas
   da própria organização.
4. **Dados de contato do desenvolvedor:** o e-mail do responsável.
5. Aceite a política de dados do Google e crie.

Depois, em **Branding** (Marca):

- **Página inicial do app:** `https://site-aid.vercel.app`
- **Link da política de privacidade:** `https://site-aid.vercel.app/privacidade`
- **Domínios autorizados:** `site-aid.vercel.app` (sem `https://` e sem barra).
- **Logotipo:** deixe em branco por enquanto. Enviar um logotipo costuma exigir
  a verificação da marca pelo Google antes de valer.

Em **Acesso a dados** (Data Access / Escopos), adicione somente:

- `openid`
- `.../auth/userinfo.email` (`email`)
- `.../auth/userinfo.profile` (`profile`)

Não adicione outros escopos: o site não precisa deles, e escopos sensíveis
exigem revisão do Google.

## 3. Criar o cliente OAuth

Menu **Clientes** (ou **APIs e serviços > Credenciais**) >
**Criar cliente** / **Criar credenciais > ID do cliente OAuth**.

1. **Tipo de aplicativo:** **Aplicativo da Web** (Web application).
2. **Nome:** `Projeto AID - site`.
3. **Origens JavaScript autorizadas** (sem barra no final):
   - `https://site-aid.vercel.app`
   - `http://localhost:5500` (para testes no computador)
   - `http://localhost` (o Google recomenda incluir junto com a anterior)
4. **URIs de redirecionamento autorizados:** deixe **vazio**. O site usa o
   Google Identity Services, que entrega um ID token direto à página, sem
   redirecionamento.
5. Crie e copie o **ID do cliente** (termina em
   `.apps.googleusercontent.com`).

Se o site ganhar um domínio próprio, acrescente-o aqui (com e sem `www`), nos
domínios autorizados e em `FRONTEND_URL`/`CORS_ORIGINS` no Render.

### O que é público e o que é segredo

- O **ID do cliente** é público: ele vai dentro do site publicado.
- A **chave secreta do cliente** (client secret), se o Google mostrar uma,
  **não é usada** neste site. Não a coloque em variável nenhuma, não envie por
  mensagem e **nunca** a grave no repositório. O mesmo vale para arquivos
  `.env` e para o JSON de credenciais baixado do console.

## 4. Publicar o app (sair do modo de teste)

Em **Público (Audience)**, o app começa como **Teste** (Testing): só os usuários
de teste cadastrados conseguem entrar. Para abrir ao público, clique em
**Publicar app** e confirme; o status deve ficar **Em produção**.

Com apenas `openid`, `email` e `profile`, em geral não há revisão demorada. Se o
console pedir verificação da marca ou comprovação do domínio (pelo Google Search
Console), siga o que ele indicar.

Para testar antes de publicar, adicione o seu e-mail em **Usuários de teste**.

## 5. Configurar o Render e o Vercel

Use o **mesmo** ID do cliente nos dois lugares.

**Render** (backend), em **Environment**:

- `GOOGLE_CLIENT_ID` = o ID do cliente
- Confira também `FRONTEND_URL=https://site-aid.vercel.app` e `TRUST_PROXY=1`.

Salve e publique de novo (**Manual Deploy**, se o Render não fizer sozinho).
Não confunda com `GOOGLE_CLIENT_EMAIL`, que é a conta de serviço das planilhas.

**Vercel** (frontend), em **Settings > Environment Variables**:

- `VITE_GOOGLE_CLIENT_ID` = o mesmo ID do cliente (ambiente **Production**)

Depois faça **Redeploy** da última publicação. O Vite grava a variável no site
na hora de gerar os arquivos: salvar a variável sem publicar de novo não muda
nada.

**No computador** (opcional): `GOOGLE_CLIENT_ID=...` em `backend/.env` e
`VITE_GOOGLE_CLIENT_ID=...` em `frontend/.env.local` (os dois arquivos ficam
fora do Git); reinicie os dois servidores.

## 6. Testar

1. Abra uma janela anônima em `https://site-aid.vercel.app/forum`.
2. Sem entrar, abra um tópico: a leitura deve funcionar.
3. Clique em **Novo tópico**: no convite deve aparecer o botão do Google.
4. Entre com uma conta Google. No primeiro acesso, aceite as regras e confira o
   apelido.
5. Publique uma mensagem de teste; veja o selo **Visitante**.
6. Em `/minha-conta`, troque o apelido.
7. Como administrador, em **Administração > Fórum**, confira o visitante na
   lista; teste **Bloquear** e **Desbloquear**.
8. Volte à conta de teste e use **Apagar minha conta e minhas mensagens**.

## 7. Se algo der errado

| O que aparece | O que conferir |
| --- | --- |
| Nenhum botão do Google | `VITE_GOOGLE_CLIENT_ID` no Vercel e **Redeploy**; você não pode estar já conectado (aluno ou visitante); o botão fica no convite que aparece ao tentar escrever |
| "Não foi possível carregar o login do Google." | Bloqueador de anúncios ou rede que bloqueia `accounts.google.com`; tente outro navegador e **Tentar novamente** |
| Botão aparece, mas o Google recusa a origem (`origin_mismatch` ou aviso no console do navegador) | A origem exata em "Origens JavaScript autorizadas"; a mudança pode levar de alguns minutos a algumas horas |
| "Login com Google indisponivel." | `GOOGLE_CLIENT_ID` ausente no Render, ou o serviço não foi publicado de novo |
| Erro ao entrar depois de escolher a conta | Os IDs do Render e do Vercel precisam ser iguais, sem espaços; e-mail da conta Google precisa estar verificado |
| Só o seu e-mail consegue entrar | O app ainda está em modo **Teste** (passo 4) |
| Nada carrega no fórum (erro de CORS no console) | `FRONTEND_URL`/`CORS_ORIGINS` no Render |

Endereços de pré-visualização do Vercel (um por branch) não estão autorizados:
neles o login com Google não funciona. Teste no endereço principal.

**Para desligar** o login de visitantes: apague `GOOGLE_CLIENT_ID` no Render e
`VITE_GOOGLE_CLIENT_ID` no Vercel e publique os dois de novo. As mensagens já
publicadas continuam. Quem já estava conectado como visitante segue com a sessão
até ela vencer (até 8 horas): para barrar antes, bloqueie a conta no painel.

## Cuidados

- **Menores de idade:** qualquer pessoa com conta Google pode tentar se
  cadastrar, e o site **não confere idade**. A instituição precisa definir a
  idade mínima, se exige consentimento do responsável e incluir isso nas regras
  e na política de privacidade antes de abrir.
- **Moderação:** com o fórum aberto, qualquer pessoa pode escrever e tudo fica
  público, inclusive em buscadores. Nada avisa sobre denúncias: alguém precisa
  olhar **Administração > Fórum** com frequência (de preferência todo dia no
  começo).
- **Dados pessoais:** o site guarda o identificador do Google, o e-mail e o
  apelido do visitante. Defina o prazo de guarda e quem atende pedidos de
  exclusão.
- **Apagado no site não some na hora dos buscadores:** cópias em cache podem
  continuar aparecendo por um tempo.
