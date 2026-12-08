# Projeto AID - Frontend

SPA em React + TypeScript + Vite + React Router. Identidade em verde,
agua-marinha e azul (tema em `src/index.css`, Tailwind v4): quem esta
logado navega pelo menu lateral. Consome a API do [backend](../backend)
via fetch + JWT.

## Rodando localmente

```bash
npm install
npm run dev
```

Acesse `http://localhost:5500`. Garanta que:

- O backend esteja rodando (`npm run dev` em `backend/`). A URL da API
  fica em `src/lib/api.ts` (`API_BASE_URL`, com fallback pra
  `http://localhost:3000`) - pode sobrescrever criando um `.env` com
  `VITE_API_BASE_URL=...`.
- Para o botao **Entrar com Google** (conta de visitante do forum), defina
  `VITE_GOOGLE_CLIENT_ID=...` no `.env` (localmente) ou nas variaveis do
  projeto publicado, com o mesmo valor de `GOOGLE_CLIENT_ID` do backend. Sem a
  variavel o botao nao aparece e o script do Google nao e carregado. O valor
  entra no build: depois de mudar, gere o build de novo.
- A variavel `FRONTEND_URL` do backend aponte pra essa mesma URL
  (`http://localhost:5500` por padrao), pois e ela que fica embutida no
  link do QR code de presenca.

## Build de producao

```bash
npm run build     # gera dist/
npm run preview   # serve o build de producao localmente (porta 5500)
```

O Vite ja cuida do fallback de SPA (todas as rotas servem `index.html`)
tanto no dev server quanto no preview - nao precisa de config extra tipo
`serve.json`.

## Rotas

| Rota | Descricao |
| --- | --- |
| `/` | Pagina inicial publica: apresentacao e noticias (`?pagina=`) |
| `/noticias/:id` | Uma noticia publicada - acesso publico |
| `/login` | Login (RGM + senha) |
| `/trocar-senha` | Forcado no primeiro login / senha redefinida por admin |
| `/dashboard` | Painel do aluno: dia de aula, frequencia |
| `/materiais` | Materiais liberados para o aluno, por modulo |
| `/presenca-confirmar?aula=&token=` | Aberta ao escanear o QR code da aula |
| `/presenca-confirmar-robotica?aula=&token=` | Aberta ao escanear o QR code da aula de robotica |
| `/quero-participar` | Inscricao de quem quer participar - acesso publico |
| `/imersao?c=` | Check-in da imersao, aberto pelo QR do telao - acesso publico |
| `/forum`, `/forum/:uuid` | Forum: leitura publica |
| `/perfil` | Meu perfil: foto e dados de contato |
| `/chamada/:tipo/:uuid` | Telao do QR code da chamada (so admins) |
| `/doacao` | Registrar doacao (doador + materiais) - acesso publico, sem login |
| `/admin?aba=` | Administracao: usuarios, presenca (aulas), robotica, turma, inscricoes, doacoes, noticias, forum |
| `/planejamento?aba=` | Planejamento pedagogico (so admins) |
| `/quem-somos`, `/fale-conosco` | Paginas institucionais estaticas |
| `/minha-conta` | So visitante: apelido, e-mail da propria conta e apagar conta e mensagens |
| `/privacidade` | Aviso de privacidade do visitante - publica, texto **provisorio** |

## Estrutura

- `src/lib/api.ts` - cliente fetch tipado com JWT + tratamento de erro
- `src/lib/auth.tsx` - `AuthContext`/`useAuth`, sessao em localStorage (aluno:
  `aid_token`; visitante: `aid_visitante_token`; nunca as duas ao mesmo tempo)
- `src/lib/google.ts` e `src/lib/visitante.ts` - Google Identity Services e
  chamadas da conta de visitante (botao em `components/EntrarComGoogle.tsx`)
- `src/lib/types.ts` - tipos dos dados retornados pelo backend
- `src/lib/diasSemana.ts` - labels dos dias da semana (espelha o backend)
- `src/lib/horarioRobotica.ts` - labels dos horarios de robotica + helper
  pra data da proxima sexta (espelha o backend)
- `src/components/` - `Header`, `Layout`, `Modal`, `Banner`, `HudContainer`,
  `SelectDiaSemana`, `SelectHorarioRobotica`, `RouteGuards`
  (`ProtectedRoute`/`AdminRoute`)
- `src/pages/` - uma pasta/arquivo por rota; `pages/admin/` tem as abas
  do painel (`UsuariosTab`, `AulasTab`, `AulaRoboticaTab`, `TurmaTab`,
  `InscricoesTab`, `DoacoesTab`, `NoticiasTab`, `ForumTab`)

Antes de subir o backend depois de uma atualizacao, rode
`npx prisma migrate deploy` em `backend/`.

## Logo

`public/assets/logo-aid-degrade.png` e a marca usada no menu lateral e no
cabecalho publico (`Marca.tsx`); `logo-aid.png` continua como icone da aba.
