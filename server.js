import dns from 'node:dns';
import express from 'express';
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { MongoClient, ObjectId } from 'mongodb';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import * as E from './src/engine.js';
import * as AI from './src/ai.js';

dns.setServers(['8.8.8.8', '1.1.1.1']);
const { REDIS_URL, SIMULATOR } = process.env;
const { MONGO_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, PORT = 3000 } = process.env;
if (!MONGO_URL || !JWT_SECRET) throw new Error('Set MONGO_URL and JWT_SECRET');
const client = await new MongoClient(MONGO_URL).connect();
const db = client.db();
const [users, balls, preds, chats] = ['users', 'balls', 'predictions', 'chat'].map(n => db.collection(n));
await users.createIndex({ email: 1 }, { unique: true });
await balls.createIndex({ matchId: 1, seq: 1 }, { unique: true });
await preds.createIndex({ userId: 1, matchId: 1, innings: 1, over: 1 }, { unique: true });
if (ADMIN_EMAIL && ADMIN_PASSWORD) await users.updateOne({ email: ADMIN_EMAIL.toLowerCase() },
  { $set: { role: 'admin', name: 'Admin', password: await bcrypt.hash(ADMIN_PASSWORD, 10) } }, { upsert: true });

const hide = { projection: { _id: 0 } };
const M = 'demo';
let last = await balls.findOne({ matchId: M }, { sort: { seq: -1 }, ...hide });

const app = express();
app.use(express.json({ limit: '10kb' }), express.static('public'));
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
const send = (ws, data) => ws.readyState === 1 && ws.send(data);
function deliver(matchId, msg) {
  const data = JSON.stringify(msg);
  for (const ws of wss.clients) {
    if (ws.matchId !== matchId) continue;
    if (ws.queue) ws.queue.push(msg); else send(ws, data);
  }
}
let pub;
if (REDIS_URL) { // several instances share every message
  const { createClient } = await import('redis');
  pub = createClient({ url: REDIS_URL });
  const sub = pub.duplicate();
  for (const c of [pub, sub]) { c.on('error', console.error); await c.connect(); }
  await sub.subscribe('match', raw => {
    const m = JSON.parse(raw);
    if (SIMULATOR === 'off' && m.type === 'ball') last = m;
    deliver(m.matchId, m);
  });
}
function broadcast(matchId, msg) {
  if (pub) pub.publish('match', JSON.stringify({ matchId, ...msg })).catch(console.error);
  else deliver(matchId, msg);
}
wss.on('connection', async (ws, req) => {
  const q = new URL(req.url, 'http://x').searchParams;
  ws.matchId = q.get('matchId');
  ws.queue = []; // hold live messages until the replay is sent
  ws.on('error', () => { });
  try {
    let sent = Number(q.get('since')) || 0;
    const missed = await balls.find({ matchId: ws.matchId, seq: { $gt: sent } }, hide).sort({ seq: 1 }).toArray();
    for (const b of missed) { send(ws, JSON.stringify(b)); sent = b.seq; }
    for (const m of ws.queue) if (m.type !== 'ball' || m.seq > sent) send(ws, JSON.stringify(m));
    ws.queue = null;
  } catch { ws.close(1011); }
});

let busy = false, commenting = false;
async function bowl() {
  if (busy) return;
  busy = true;
  try {
    const b = { type: 'ball', matchId: M, ...E.nextBall(last, E.randomOutcome()) };
    b.commentary = AI.template(b);
    last = b; // closes predictions for this over before any await
    await balls.insertOne({ ...b });
    broadcast(M, b);
    if (b.overEnd || b.inningsOver) await score(b);
    if (b.inningsOver) summarise(b).catch(console.error);
    if (!commenting && wss.clients.size > 0) {
      commenting = true;
      AI.commentary(b).then(async text => {
        if (!text) return;
        await balls.updateOne({ matchId: M, seq: b.seq }, { $set: { commentary: text } });
        broadcast(M, { type: 'commentary', seq: b.seq, text });
      }).catch(console.error).finally(() => { commenting = false; });
    }
  } catch (e) {
    console.error(e);
    last = await balls.findOne({ matchId: M }, { sort: { seq: -1 }, ...hide }).catch(() => last);
  } finally { busy = false; }
}
async function summarise(b) {
  const rows = await balls.find({ matchId: M, innings: b.innings }, hide).toArray();
  const msg = { type: 'chat', matchId: M, name: 'Innings summary', text: await AI.summary(rows), at: Date.now(), id: String(new ObjectId()) };
  await chats.insertOne({ ...msg });
  broadcast(M, msg);
}
async function score(b) {
  const actual = E.bucketOf(b.overRuns);
  for (const bucket of E.BUCKETS) await preds.updateMany(
    { matchId: b.matchId, innings: b.innings, over: b.over, bucket },
    { $set: { points: E.points(bucket, actual), actual } });
  broadcast(b.matchId, { type: 'leaderboard' });
}

const auth = (req, res, next) => {
  try { req.user = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), JWT_SECRET); next(); }
  catch { res.status(401).json({ error: 'Please log in' }); }
};
const fail = (res, code, error) => res.status(code).json({ error });
const session = u => {
  const user = { id: String(u._id), email: u.email, name: u.name, role: u.role };
  return { token: jwt.sign(user, JWT_SECRET, { expiresIn: '1d' }), user };
};
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.post('/api/auth/signup', async (req, res) => {
  const { email, password, name } = req.body || {};
  if (![email, password, name].every(v => typeof v === 'string' && v.trim()) || !email.includes('@') || password.length < 6)
    return fail(res, 400, 'Name, valid email and a 6+ character password are required');
  const u = { email: email.toLowerCase().trim(), name: name.trim().slice(0, 30), role: 'fan', password: await bcrypt.hash(password, 10) };
  try { await users.insertOne(u); }
  catch (e) { if (e.code === 11000) return fail(res, 409, 'Email already registered'); throw e; }
  res.status(201).json(session(u));
});
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  const u = typeof email === 'string' && await users.findOne({ email: email.toLowerCase().trim() });
  if (!u || typeof password !== 'string' || !await bcrypt.compare(password, u.password)) return fail(res, 401, 'Wrong email or password');
  res.json(session(u));
});
app.param('id', (req, res, next, id) => id === M ? next() : fail(res, 404, 'Match not found'));
app.get('/api/matches', (req, res) => res.json({ matches: [{ id: M, title: E.TEAMS.map(t => t.name).join(' vs '), status: 'live', state: last, open: E.openOver(last) }] }));
app.get('/api/matches/:id/balls', async (req, res) => res.json({
  balls:
    await balls.find({ matchId: M, seq: { $gt: Number(req.query.since) || 0 } }, hide).sort({ seq: 1 }).toArray()
}));
app.post('/api/matches/:id/predictions', auth, async (req, res) => {
  const { innings, over, bucket } = req.body || {};
  if (!E.BUCKETS.includes(bucket)) return fail(res, 400, 'Invalid bucket');
  const open = E.openOver(last);
  if (innings !== open.innings || over !== open.over) return fail(res, 409, 'That over is locked or not open yet');
  try { await preds.insertOne({ userId: req.user.id, name: req.user.name, matchId: M, innings, over, bucket, points: 0 }); }
  catch (e) { if (e.code === 11000) return fail(res, 409, 'You already predicted this over'); throw e; }
  res.status(201).json({ innings, over, bucket });
});
app.get('/api/matches/:id/leaderboard', async (req, res) => res.json({
  leaderboard: await preds.aggregate([
    { $match: { matchId: M } }, { $group: { _id: '$userId', name: { $first: '$name' }, points: { $sum: '$points' } } },
    { $sort: { points: -1, name: 1 } }, { $limit: 10 }]).toArray()
}));
app.get('/api/matches/:id/chat', async (req, res) => res.json({
  messages:
    (await chats.find({ matchId: M }, hide).sort({ at: -1 }).limit(30).toArray()).reverse()
}));
const hits = new Map();
app.post('/api/matches/:id/chat', auth, async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 200) return fail(res, 400, 'Message must be 1-200 characters');
  const now = Date.now(), recent = (hits.get(req.user.id) || []).filter(t => now - t < 10000);
  if (recent.length >= 5) return fail(res, 429, 'Slow down: 5 messages per 10 seconds');
  hits.set(req.user.id, [...recent, now]);
  if (await AI.isAbusive(text)) return fail(res, 422, 'Message blocked by moderation');
  const msg = { type: 'chat', matchId: M, name: req.user.name, text, at: now, id: String(new ObjectId()) };
  await chats.insertOne({ ...msg });
  broadcast(M, msg);
  res.status(201).json(msg);
});
app.post('/api/matches/:id/ask', auth, async (req, res) => {
  const q = req.body?.question;
  if (typeof q !== 'string' || !q.trim() || q.length > 200) return fail(res, 400, 'Ask a question under 200 characters');
  const rows = last ? await balls.find({ matchId: M, innings: last.innings }, hide).sort({ seq: 1 }).toArray() : [];
  res.json({ answer: await AI.ask(q, rows) });
});
app.post('/api/matches/:id/simulate', auth, async (req, res) => {
  if (req.user.role !== 'admin') return fail(res, 403, 'Admins only');
  if (SIMULATOR === 'off') return fail(res, 409, 'Simulator runs on the other instance');
  await bowl();
  res.json({ ball: last });
});
app.use((err, req, res, next) => { console.error(err); fail(res, err.status || 500, 'Something went wrong'); });
server.listen(PORT, () => console.log(`http://localhost:${PORT}`));
if (SIMULATOR !== 'off') setInterval(bowl, 2900);
