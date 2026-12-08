# Check-in da imersão — desenho

Data: 08/12/2026

## Para quê

A faculdade manda um Excel com os candidatos. Quem não vai à imersão é eliminado.
Hoje a equipe precisa anotar quem foi e os dias de cada um. O candidato passa a
fazer isso pelo próprio celular, na sala.

## Objetivos

- Presença, dias e robótica informados pelo candidato.
- Link do grupo do WhatsApp entregue só a quem confirmou.
- A equipe continua podendo corrigir antes de confirmar a turma.

**Fora desta etapa:** conferência por telefone ou documento, envio automático de
mensagens, criação de conta no check-in (continua em Confirmar).

**Seria uma falha:** confirmar presença sem ter visto o telão aberto, expor dados
dos candidatos, ou eliminar quem esteve lá sem chance de a equipe corrigir.

## Caminhos considerados

1. **QR e RGM** (escolhido). Rápido e só precisa de nome e RGM. Quem sabe o RGM
   de um colega pode confirmar por ele, estando na sala.
2. QR, RGM e fim do telefone. Mais difícil de burlar, mas depende de telefone
   atualizado na planilha.
3. Check-in pela equipe. Sem página pública, mas forma fila.

## Equipe (aba Turma)

- Depende de uma seleção com a planilha de candidatos enviada.
- Quadro **Check-in da imersão**: campo do link do grupo, **Abrir check-in**
  (abre o telão com o QR numa nova aba), contador de confirmados e **Encerrar**.
- Os confirmados aparecem como presentes, com os dias, e marcados como
  "Check-in". Tudo continua editável.
- Enviar a lista da reunião continua possível; o aviso explica que ela substitui
  as presenças, inclusive as do check-in.

## Candidato (página pública, sem login)

1. Escaneia o telão.
2. Digita o RGM e confere o nome abreviado ("Maria S.").
3. Escolhe 1ª e 2ª opção de dia (segunda a quinta, diferentes) e se quer
   robótica (sexta, 15h).
4. Confirma e vê o link do grupo do WhatsApp.

- RGM fora da planilha: "Procure a equipe."
- RGM já confirmado em outro aparelho: "Presença já confirmada. Procure a
  equipe." (sem o link).
- Check-in encerrado ou QR vencido: a página explica e não aceita nada.

## Regras

- O QR muda a cada 20 segundos, como o da chamada.
- Nada sobre os candidatos sai sem um QR válido. Só o nome abreviado é mostrado.
- Cada RGM confirma uma vez; mudanças passam pela equipe.
- Limite de tentativas por IP e por leitura do QR, com folga para a rede do
  campus, que divide o mesmo IP.
- Confirmar ou descartar a seleção apaga também o link e os dados do check-in.
- Migração que só acrescenta campos.

## Decisões minhas (confira)

- Depois de escanear, a pessoa tem **5 minutos** para preencher, mesmo que o QR
  do telão já tenha mudado.
- Recarregar a página no mesmo aparelho mostra o link de novo.
- Se a planilha não tiver o telefone da pessoa, a página pede (opcional), para a
  equipe conseguir enviar o acesso depois.
- O link do grupo precisa começar com `https://chat.whatsapp.com/`.

## A cargo de quem implementar

Nomes de rotas e campos, reaproveitamento do telão da chamada e testes (que
precisam cobrir cada recusa acima).
