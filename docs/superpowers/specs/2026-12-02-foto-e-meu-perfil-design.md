# Foto do aluno e tela "Meu perfil" — desenho curto

Complementa `2026-12-01-dados-e-inscricoes-design.md` (já aprovado), que decidiu
os limites e o sigilo da foto. Este documento só fecha o como.

## Intenção
O aluno envia a própria foto e ela aparece em miniatura ao lado do nome dele e
em tamanho maior na aba "Meu perfil". Também em "Meu perfil" ele corrige os
próprios telefone, e-mail, curso e período.

## Objetivos
- Foto só para quem está logado; nunca por link público.
- Nada de metadados (localização) guardado.
- O aluno troca ou apaga a foto quando quiser.
- Foto apagada ao arquivar (já existe) e ao excluir a conta.

## Fora do escopo (agora)
- Ver a foto de **outras** pessoas (lista do admin, chamada, fórum).
- Admin trocar ou apagar a foto de um aluno.
- Recorte da foto pelo aluno; a imagem é só centralizada e cortada em quadrado.

## Antiobjetivos
- Guardar a imagem original.
- Qualquer URL de foto que funcione sem sessão.

## Abordagens consideradas
- **A. Servidor reduz e limpa (escolhida pelo usuário).** `sharp` gera duas cópias
  WebP quadradas e sem metadados: miniatura 96 px e perfil 512 px; só elas são
  guardadas. Custo: uma dependência nova.
- B. Navegador reduz, servidor só confere: sem dependência, mas o servidor não
  garante a limpeza para quem enviar direto pela API.
- C. Guardar original: simples, mas vaza localização e é pesado.

## Desenho

### Backend
- Rotas do próprio usuário (exigem sessão; ficam atrás do bloqueio de "trocar
  senha padrão", como as demais):
  - `PUT /usuarios/me/foto` — corpo `application/octet-stream`, até 5 MB. O tipo
    é decidido pelos bytes (`tipoDaImagem`, já existente). `sharp` aplica a
    rotação do EXIF, corta em quadrado ao centro e gera `mini` (96 px) e
    `perfil` (512 px) em WebP, sem metadados. Limite de pixels de entrada
    (ex.: 40 megapixels) para evitar bomba de descompressão. Salva as duas com
    chaves `foto-<uuid>-mini.webp` e `foto-<uuid>-perfil.webp` no armazenamento
    existente; grava `fotoChave` (prefixo `foto-<uuid>`); apaga as antigas
    depois de gravar as novas. Resposta: `{ temFoto: true }`.
  - `GET /usuarios/me/foto?tamanho=mini|perfil` — devolve o WebP, com
    `Cache-Control: private, max-age=300` e `X-Content-Type-Options: nosniff`.
    404 se não há foto.
  - `DELETE /usuarios/me/foto` — apaga as duas cópias e zera `fotoChave`.
  - `PUT /usuarios/me` — o aluno edita `telefone`, `email`, `curso`, `periodo`
    (mesmas validações do admin; nome, RGM e demais campos não mudam).
- `/usuarios/me` passa a devolver `temFoto` (booleano), nunca a chave.
- Prefixo `foto-` fica separado dos de notícias e planejamento (como `noticia-`
  já faz), e a leitura só aceita a chave registrada no próprio usuário.
- Excluir usuário apaga os arquivos depois da transação (como no arquivamento).
- Arquivado não envia nem vê foto (403 no PUT; GET devolve 404).

### Frontend
- Componente `Avatar` (foto ou círculo com a inicial do nome). Baixa a imagem
  com a sessão (`fetch` + URL temporária do navegador), guarda em memória e
  libera ao trocar de foto ou sair.
- Miniatura ao lado do nome no topo e no menu lateral.
- Página `/perfil` ("Meu perfil"): foto grande com Trocar e Remover (mostra o
  aviso "só quem está logado vê esta foto"), formulário de telefone, e-mail,
  curso e período, e acesso à troca de senha. Link no menu lateral.
- Erros em português dentro da própria tela (arquivo inválido, passou de 5 MB).

## Testes
- Backend: rejeita não imagem e imagem > 5 MB; gera duas cópias WebP quadradas
  nos tamanhos certos sem metadados (foto de teste com EXIF); troca apaga as
  antigas; DELETE zera; GET sem sessão 401; um aluno não lê a foto de outro;
  arquivado 403/404; `PUT /me` valida e-mail e não altera nome/RGM; `/me` não
  vaza `fotoChave`.
- Frontend: `npm run build`; conferência no navegador (envio, miniatura, troca,
  remoção, tela de 375 px).

## Deixado para quem constrói
- Qualidade WebP (sugestão 80) e limite exato de pixels.
- Texto das mensagens de erro e o visual da tela.

## Riscos
- `sharp` no Render: usa binários prontos para Linux; se a instalação falhar, o
  deploy quebra. Mitigação: rodar `npm ci` limpo e conferir antes de mesclar.
