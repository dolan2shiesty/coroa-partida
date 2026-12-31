// Coroa Partida: entrega o jogo e repassa a posição dos jogadores.
// Local: npm install && npm start -> http://localhost:8765
// O servidor não guarda nada: o progresso de cada um fica no próprio navegador.
const fs = require('fs'), path = require('path'), http = require('http');
const { WebSocketServer } = require('ws');

const PORTA = +process.env.PORT || 8765;
// numa hospedagem (que define PORT) aceita conexões de fora; no seu PC, só dele mesmo
const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const DIA = 300000;            // duração de um dia do jogo, em ms (igual à do jogo)
const MAX_SALA = 40, MAX_TOTAL = 200, PERTO = 64, MSGS_POR_SEGUNDO = 25;

// a marca ONLINE liga o modo online só quando o jogo vem deste servidor
const pagina = () => fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').replace('<head>', '<head>\n<script>window.ONLINE=1</script>');
let cache = null;

const salas = new Map();       // nome da sala -> Map(id -> jogador)
let proximo = 1;
const total = () => { let n = 0; for (const s of salas.values()) n += s.size; return n; };

const servidor = http.createServer((q, r) => {
  const url = q.url.split('?')[0];
  if (q.method !== 'GET' && q.method !== 'HEAD') { r.writeHead(405); return r.end(); }
  if (url === '/estado') {
    r.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return r.end(JSON.stringify({ jogadores: total() }));
  }
  if (url !== '/' && url !== '/index.html') { r.writeHead(404); return r.end('Nada aqui.'); }
  if (!cache || !process.env.PORT) cache = pagina();
  r.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  });
  r.end(cache);
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 512, perMessageDeflate: false });
servidor.on('upgrade', (q, soquete, cabeca) => {
  soquete.on('error', () => {});
  let mesmoSite = false;
  try { mesmoSite = new URL(q.headers.origin).host === q.headers.host; } catch {}
  if (q.url !== '/ws' || !mesmoSite || wss.clients.size >= MAX_TOTAL) return soquete.destroy();
  wss.handleUpgrade(q, soquete, cabeca, ws => conectar(ws));
});

const limpo = (v, max) => String(v ?? '').normalize('NFC').replace(/[^\p{L}\p{N} _.'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max);
const num = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null);
const manda = (ws, m) => { if (ws.readyState === 1 && ws.bufferedAmount < 65536) ws.send(JSON.stringify(m)); };
const paraSala = (sala, m, menos) => { for (const p of sala.values()) if (p.id !== menos) manda(p.ws, m); };
const lista = sala => ({ t: 'l', j: [...sala.values()].map(p => [p.id, p.nome, Math.round(p.x), Math.round(p.y), p.lv]) });

function conectar(ws) {
  let eu = null, sala = null, janela = 0, conta = 0;
  ws.vivo = true;
  ws.on('pong', () => { ws.vivo = true; });
  ws.on('error', () => {});
  const espera = setTimeout(() => { if (!eu) ws.terminate(); }, 10000);
  ws.on('message', (dado, binario) => {
    const s = Math.floor(Date.now() / 1000);
    if (s !== janela) { janela = s; conta = 0; }
    if (++conta > MSGS_POR_SEGUNDO) { if (conta > MSGS_POR_SEGUNDO * 8) ws.terminate(); return; }
    if (binario) return;
    let m; try { m = JSON.parse(dado); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'oi' && !eu) {
      const nomeSala = limpo(m.sala, 24).toLowerCase() || 'reino';
      sala = salas.get(nomeSala);
      if (sala && sala.size >= MAX_SALA) { manda(ws, { t: 'cheio' }); sala = null; return ws.close(); }
      if (!sala) salas.set(nomeSala, sala = new Map());
      eu = { id: proximo++, nome: limpo(m.nome, 14) || 'Viajante', x: 0, y: 0, a: 0, f: 0, lv: 1, ws, pronto: false };
      sala.nome = nomeSala; sala.set(eu.id, eu);
      manda(ws, { t: 'oi', id: eu.id, h: (Date.now() / DIA) % 1 });
      paraSala(sala, { t: 'e', nome: eu.nome }, eu.id);
      paraSala(sala, lista(sala));
    } else if (m.t === 'p' && eu) {
      const x = num(m.x, -1e6, 1e6), y = num(m.y, -1e6, 1e6), a = num(m.a, -1e3, 1e3);
      if (x === null || y === null || a === null) return;
      eu.x = x; eu.y = y; eu.a = a; eu.f = (m.f | 0) & 3; eu.lv = num(m.lv, 1, 999) | 0 || 1; eu.pronto = true;
    }
  });
  ws.on('close', () => {
    clearTimeout(espera);
    if (!eu) return;
    sala.delete(eu.id);
    if (sala.size) paraSala(sala, { t: 's', id: eu.id, nome: eu.nome }); else salas.delete(sala.nome);
  });
}

// dez vezes por segundo: quem está perto; a cada dois segundos: a lista da sala, para o mapa
let batida = 0;
const r2 = v => Math.round(v * 100) / 100;
setInterval(() => {
  const todos = ++batida % 20 === 0;
  for (const sala of salas.values()) {
    if (sala.size < 2 && !todos) continue;
    const l = todos && lista(sala);
    for (const p of sala.values()) {
      if (l) manda(p.ws, l);
      const j = [];
      for (const o of sala.values()) if (o !== p && o.pronto && Math.abs(o.x - p.x) < PERTO && Math.abs(o.y - p.y) < PERTO) j.push([o.id, r2(o.x), r2(o.y), r2(o.a), o.f]);
      if (j.length) manda(p.ws, { t: 'p', j });
    }
  }
}, 100);
setInterval(() => { for (const ws of wss.clients) { if (!ws.vivo) { ws.terminate(); continue; } ws.vivo = false; ws.ping(); } }, 30000);

servidor.listen(PORTA, HOST, () => console.log(`Coroa Partida em http://localhost:${PORTA}`));
