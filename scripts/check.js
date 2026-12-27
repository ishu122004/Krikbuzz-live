const BASE = process.env.BASE || 'http://localhost:3000';
let bad = 0;
const check = (name, ok) => { console.log(ok ? 'PASS' : 'FAIL', name); if (!ok) bad++; };
const api = async (path, body, token) => {
  const r = await fetch(BASE + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) } : {});
  return { s: r.status, d: await r.json() };
};
const m = '/api/matches/demo';
const wait = ms => new Promise(r => setTimeout(r, ms));
const user = async n => {
  const c = { email: `t${n}${Date.now()}@test.com`, password: 'secret123', name: 'Tester' };
  check(`signup ${n}`, !!(await api('/api/auth/signup', c)).d.token);
  return (await api('/api/auth/login', c)).d.token;
};

check('health', (await api('/api/health')).d.status === 'ok');
const a = await user(1), b = await user(2);
check('balls since', (await api(`${m}/balls?since=0`)).d.balls.length > 0);
const { open } = (await api('/api/matches')).d.matches[0];
const p = { ...open, bucket: '0-5' };
check('prediction saved', (await api(`${m}/predictions`, p, a)).s === 201);
check('double prediction refused', (await api(`${m}/predictions`, p, a)).s === 409);
check('leaderboard', Array.isArray((await api(`${m}/leaderboard`)).d.leaderboard));
check('abuse blocked (422)', (await api(`${m}/chat`, { text: 'you idiot' }, a)).s === 422);
const sent = await Promise.all([...Array(6)].map(() => api(`${m}/chat`, { text: 'nice shot' }, b)));
check('rate limit (429)', sent.filter(r => r.s === 429).length === 1);
check('ask', !!(await api(`${m}/ask`, { question: 'What is the score?' }, a)).d.answer);
check('fan cannot simulate', (await api(`${m}/simulate`, {}, a)).s === 403);

const ws = since => {
  const c = { got: new Map(), order: [] };
  c.sock = new WebSocket(`${BASE.replace('http', 'ws')}/ws?matchId=demo&since=${since}`);
  c.sock.onmessage = e => { const x = JSON.parse(e.data); if (x.type === 'ball') { c.got.set(x.seq, Date.now()); c.order.push(x.seq); } };
  return c;
};
const start = (await api('/api/matches')).d.matches[0].state.seq;
const fans = [...Array(50)].map(() => ws(start));
await wait(10000);
const seqs = [...fans[0].got.keys()].slice(0, -1);
check('50 clients got every ball', seqs.length > 1 && fans.every(f => seqs.every(s => f.got.has(s))));
const spread = Math.max(...seqs.map(s => { const t = fans.map(f => f.got.get(s)); return Math.max(...t) - Math.min(...t); }));
check(`fan-out spread ${spread} ms`, spread < 1000);
fans.forEach(f => f.sock.close());
await wait(7000);
const back = ws(seqs.at(-1));
await wait(5000);
check('reconnect replay in order, no gaps', back.order.length > 2 && back.order.every((s, i) => s === seqs.at(-1) + 1 + i));
back.sock.close();
console.log(bad ? `${bad} failed` : 'All passed');
process.exit(bad ? 1 : 0);