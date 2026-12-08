# Guia de publicação

[← Voltar ao README](../README.md)

O frontend roda na **Vercel** (<https://site-aid.vercel.app>), a API no **Render**
(<https://site-aid.onrender.com>) e o banco no **Supabase**. Juntar no `main`
publica sozinho.

## Antes de juntar no `main`

1. Testes verdes no pull request.
2. Se houver migração nova: faça **backup do banco**, teste numa cópia e confirme
   que ela roda na publicação. Se não rodar, execute `npx prisma migrate deploy`
   no backend.
3. Se houver variável nova, crie-a no Render ou na Vercel. As da Vercel entram no
   build: depois de mudar, faça **Redeploy**.
4. Publique num horário tranquilo: a Vercel costuma terminar antes do Render, e
   por alguns minutos um formulário novo pode ser recusado pela API antiga.

## Variáveis que mais causam problema

| Variável | Onde | Cuidado |
| --- | --- | --- |
| `FRONTEND_URL` | Render | Endereço exato do site publicado. **Errado, o site inteiro para de falar com a API.** Também monta os links do QR code e do sitemap |
| `CORS_ORIGINS` | Render | Outros endereços do site (domínio próprio, com e sem `www`), completos, com `https://`, separados por vírgula. Entrada mal formada impede o servidor de iniciar |
| `TRUST_PROXY` | Render | Use `1`. Sem isso, todos aparecem com o mesmo IP e dividem os mesmos limites. Precisa ser inteiro |
| `CAPACIDADE_MAXIMA_ROBOTICA` | Render | `8`, ou não definir |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_BUCKET`, `MAX_UPLOAD_MB` | Render | Bucket **privado**. Sem eles os arquivos vão para o disco e **podem se perder a cada publicação** |
| `GOOGLE_CLIENT_ID` | Render | Login de visitantes ([roteiro](roteiro-google-oauth.md)) |
| `VITE_GOOGLE_CLIENT_ID` | Vercel | Mesmo valor do anterior; sem ele o botão não aparece |

A lista completa está em [`backend/.env.example`](../backend/.env.example).

Depois de mexer no armazenamento, teste com o bucket real **enviar, ver,
substituir e excluir** uma imagem de notícia e um material: os testes
automáticos não passam pelo Supabase.

## Depois de publicar

- Abra o site, entre e confira a tela que mudou.
- Nos logs do Render, confira a linha com `TRUST_PROXY=1`.

## Segurança

- A conta é conferida no banco a cada requisição.
- Doações (exceto o registro público) e a leitura de aulas são só de admin.
- Quem ainda usa senha temporária só consegue ver o perfil e trocar a senha. A
  nova precisa de 8 caracteres ou mais.
- Limite de tentativas no login e no "Esqueci minha senha" (em memória: zera
  quando o servidor reinicia).
- A API só aceita chamadas do navegador vindas de `FRONTEND_URL` e
  `CORS_ORIGINS`.
- A importação é recusada se a planilha não tiver nenhum aluno válido.
- **Nunca** publique `.env`, chaves ou senhas no repositório (ele é público).

## Indexação no Google

- `frontend/public/robots.txt` libera `/forum`, pede para não percorrer as
  páginas de conta e de administração e aponta o sitemap.
- `frontend/vercel.json` repassa `/sitemap.xml` para
  `/forum/sitemap.xml` da API (a regra precisa ficar **antes** da regra geral).
- Se o domínio do site ou da API mudar, ajuste `vercel.json`, `robots.txt` e
  `FRONTEND_URL`.
- O site não é renderizado no servidor: a indexação pode demorar ou ficar
  incompleta.

## Pendências com a instituição

- O texto de privacidade das inscrições, o prazo de guarda (90 dias) e o caso de
  menores de idade.
- O aviso de privacidade do visitante (`/privacidade`), hoje **provisório**.
- As regras de uso do fórum (**provisórias**) e o prazo de guarda das mensagens.
- Quem modera o fórum, que é aberto à leitura de qualquer pessoa.

Veja também o [checklist do responsável](checklist-do-responsavel.md).
