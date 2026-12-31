# Coroa Partida

Jogo medieval em primeira pessoa, de mundo aberto e infinito, desenhado só com caracteres ASCII. Online, os jogadores se veem andando no mesmo mundo; cada um tem os próprios monstros e a própria história.

## Jogar no seu computador

- Sozinho: abra `index.html` no navegador.
- Com o servidor: `npm install`, depois `npm start`, e abra http://localhost:8765
- Testes do servidor: `npm test`

## Colocar na internet (Render)

1. Crie uma conta em https://render.com e ligue ao seu GitHub.
2. Escolha **New > Blueprint** e selecione este repositório. O arquivo `render.yaml` já traz a configuração.
3. Ao terminar, o Render mostra o endereço do jogo. É só mandar aos amigos.

No plano gratuito, o servidor dorme depois de 15 minutos sem uso e leva cerca de um minuto para acordar.

Qualquer hospedagem com Node 20 ou mais novo e WebSocket serve: rode `npm ci` e `npm start`, com a porta na variável `PORT`.

## Como funciona

- Quem digita a mesma palavra em "Mundo online" entra no mesmo mundo (até 40 jogadores em cada, 200 no total).
- O servidor só repassa nome, nível e posição. Não guarda nada: o progresso fica no navegador de cada um.
- Não há senha nem chat. A palavra do mundo não é um segredo forte: qualquer pessoa que a souber pode entrar.
