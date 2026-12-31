// npm test: sobe o servidor numa porta livre e confere o modo online (uns 8 segundos)
const { spawn } = require('child_process'), WebSocket = require('ws'), assert = require('assert');
const P = 8799, base = `http://127.0.0.1:${P}`, dorme = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn(process.execPath, [__dirname + '/servidor.js'], { env: { ...process.env, PORT: P, HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'] });
function cliente(sala, nome, origem = base) {
  return new Promise((ok, erro) => {
    const ws = new WebSocket(`ws://127.0.0.1:${P}/ws`, { origin: origem }), c = { ws, m: [], bytes: 0, manda: o => ws.send(typeof o === 'string' ? o : JSON.stringify(o)), de: t => c.m.filter(x => x.t === t) };
    ws.on('open', () => { if (sala) c.manda({ t: 'oi', sala, nome }); ok(c); });
    ws.on('message', d => { c.bytes += d.length; c.m.push(JSON.parse(d)); }); ws.on('close', () => { c.fechou = true; }); ws.on('error', e => { c.fechou = true; erro(e); });
  });
}
const casos = {
  async 'página e estado'() {
    const h = await fetch(base + '/'), t = await h.text(); assert(t.includes('window.ONLINE=1') && h.headers.get('content-security-policy'));
    for (const u of ['/servidor.js', '/../package.json', '/package.json']) assert.equal((await fetch(base + u)).status, 404);
    assert.equal(typeof (await (await fetch(base + '/estado')).json()).jogadores, 'number');
  },
  async 'dois jogadores se veem, outra sala não'() {
    const a = await cliente('Reino', 'Ana'), b = await cliente('reino', 'Bia'), c = await cliente('outra', 'Caio'); await dorme(100);
    a.manda({ t: 'p', x: 10.5, y: 20, a: 1, f: 0, lv: 3 }); b.manda({ t: 'p', x: 12, y: 20, a: 2, f: 2, lv: 1 }); c.manda({ t: 'p', x: 11, y: 20, a: 0, f: 0, lv: 1 }); await dorme(400);
    const v = b.de('p').at(-1).j; assert.deepEqual(v.map(o => o.slice(1)), [[10.5, 20, 1, 0]]); assert.equal(c.de('p').length, 0);
    assert.equal(a.de('e')[0].nome, 'Bia'); b.ws.close(); await dorme(200); assert.equal(a.de('s')[0].nome, 'Bia'); a.ws.close(); c.ws.close();
  },
  async 'longe não recebe posição, mas aparece na lista'() {
    const a = await cliente('longe', 'A'), b = await cliente('longe', 'B'); await dorme(100);
    a.manda({ t: 'p', x: 0, y: 0, a: 0, f: 0, lv: 1 }); b.manda({ t: 'p', x: 900, y: 0, a: 0, f: 0, lv: 1 }); await dorme(2400);
    assert.equal(a.de('p').length, 0); assert(a.de('l').at(-1).j.some(o => o[2] === 900)); a.ws.close(); b.ws.close();
  },
  async 'dados ruins não derrubam nem passam'() {
    const a = await cliente('ruim', '<img src=x onerror=1>\u202e'), b = await cliente('ruim', 'B'); await dorme(100);
    for (const m of ['', '{', 'null', '[]', '5', '{"t":"p","x":"1","y":null,"a":{}}', '{"t":"p","x":1e999,"y":0,"a":0}', '{"t":"oi","sala":"ruim"}']) a.manda(m); await dorme(300);
    assert.equal(b.de('p').length, 0); assert(!/[<>=\u202e]/.test(b.de('l').at(-1).j[0][1])); assert(!a.fechou);
    a.manda('x'.repeat(5000)); await dorme(200); assert(a.fechou); b.ws.close();
  },
  async 'outro site é recusado e excesso de mensagens desconecta'() {
    await assert.rejects(cliente('x', 'x', 'https://outro.example'));
    const a = await cliente('flood', 'F'); for (let i = 0; i < 600; i++) a.manda({ t: 'p', x: i, y: 0, a: 0, f: 0, lv: 1 }); await dorme(300); assert(a.fechou);
  },
  async 'sala cheia recusa o 41º; 40 jogadores juntos por 4 s'() {
    const l = await Promise.all(Array.from({ length: 40 }, (_, i) => cliente('cheia', 'J' + i))); await dorme(200);
    const x = await cliente('cheia', 'Extra'); await dorme(200); assert.equal(x.de('cheio').length, 1); assert(x.fechou);
    for (const c of l) c.bytes = 0; const t0 = Date.now();
    for (let k = 0; k < 40; k++) { l.forEach((c, i) => c.manda({ t: 'p', x: i % 8 + k / 10, y: i / 8 | 0, a: 0, f: 0, lv: 1 })); await dorme(100); }
    const s = (Date.now() - t0) / 1000, n = l[0].de('p').length / s; console.log(`   ${n.toFixed(1)} atualizações/s, ${(l[0].bytes / s / 1024).toFixed(1)} KB/s por jogador`); assert(n > 7); assert.equal(l[0].de('p').at(-1).j.length, 39); l.forEach(c => c.ws.close());
  },
};
srv.stdout.once('data', async () => {
  // os casos usam salas diferentes, então rodam ao mesmo tempo
  const r = await Promise.allSettled(Object.values(casos).map(f => f())); let mal = 0;
  Object.keys(casos).forEach((n, i) => { const bom = r[i].status === 'fulfilled'; if (!bom) mal++; console.log(bom ? 'ok   ' : 'FALHA', n, bom ? '' : r[i].reason); });
  srv.kill(); process.exit(mal ? 1 : 0);
});
