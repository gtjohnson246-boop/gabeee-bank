const express = require('express');
const path = require('node:path');
const { randomBytes, scrypt: scryptCallback, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');

const app = express();
const port = Number(process.env.PORT) || 3000;
const scrypt = promisify(scryptCallback);
const users = new Map();
const sessions = new Map();
const transactions = [];
const SESSION_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,20}$/;

app.disable('x-powered-by');
app.use(express.json({ limit: '12kb' }));
app.use(express.static(__dirname, { index: false }));
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));

function normalizeUsername(username) {
  return username.toLowerCase();
}

async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const key = await scrypt(password, salt, 64);
  return { salt, hash: key.toString('hex') };
}

function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `gabeee_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MAX_AGE / 1000}${secure}`);
}

function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `gabeee_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`);
}

function currentUser(req) {
  const cookie = req.headers.cookie || '';
  const match = cookie.match(/(?:^|;\s*)gabeee_session=([a-f0-9]+)/);
  if (!match) return null;
  const session = sessions.get(match[1]);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(match[1]);
    return null;
  }
  return users.get(session.username) || null;
}

function requireUser(req, res, next) {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Please sign in to continue.' });
  req.user = user;
  next();
}

function publicUser(user) {
  return { username: user.username, balanceCents: user.balanceCents };
}

function userActivity(username) {
  return transactions
    .filter(tx => tx.from === username || tx.to === username)
    .slice(-20)
    .reverse()
    .map(tx => ({
      username: tx.from === username ? tx.to : tx.from,
      direction: tx.from === username ? 'sent' : 'received',
      amountCents: tx.amountCents,
      createdAt: tx.createdAt
    }));
}

app.post('/api/register', async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || !USERNAME_PATTERN.test(username)) {
    return res.status(400).json({ error: 'Username must be 3–20 characters using letters, numbers, or underscores.' });
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: 'Password must be 8–128 characters.' });
  }
  const key = normalizeUsername(username);
  if (users.has(key)) return res.status(409).json({ error: 'That username is already taken.' });
  const credentials = await hashPassword(password);
  const user = { username, balanceCents: 0, ...credentials };
  users.set(key, user);
  const token = randomBytes(32).toString('hex');
  sessions.set(token, { username: key, expiresAt: Date.now() + SESSION_MAX_AGE });
  setSessionCookie(res, token);
  res.status(201).json({ user: publicUser(user), activity: [] });
});

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' || username.length > 64 || password.length > 128) {
    return res.status(400).json({ error: 'Enter a valid username and password.' });
  }
  const key = normalizeUsername(username);
  const user = users.get(key);
  if (!user) return res.status(401).json({ error: 'Incorrect username or password.' });
  const candidate = await scrypt(password, user.salt, 64);
  const expected = Buffer.from(user.hash, 'hex');
  if (candidate.length !== expected.length || !timingSafeEqual(candidate, expected)) {
    return res.status(401).json({ error: 'Incorrect username or password.' });
  }
  const token = randomBytes(32).toString('hex');
  sessions.set(token, { username: key, expiresAt: Date.now() + SESSION_MAX_AGE });
  setSessionCookie(res, token);
  res.json({ user: publicUser(user), activity: userActivity(key) });
});

app.post('/api/logout', (req, res) => {
  const cookie = req.headers.cookie || '';
  const match = cookie.match(/(?:^|;\s*)gabeee_session=([a-f0-9]+)/);
  if (match) sessions.delete(match[1]);
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/me', requireUser, (req, res) => {
  res.json({ user: publicUser(req.user), activity: userActivity(normalizeUsername(req.user.username)) });
});

app.get('/api/accounts', requireUser, (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  if (query.length > 20) return res.status(400).json({ error: 'Search must be 20 characters or fewer.' });
  const matches = [...users.values()]
    .filter(user => normalizeUsername(user.username) !== normalizeUsername(req.user.username)
      && normalizeUsername(user.username).includes(query))
    .slice(0, 10)
    .map(user => ({ username: user.username }));
  res.json({ accounts: matches });
});

app.post('/api/transfers', requireUser, (req, res) => {
  const { recipient, amountCents } = req.body || {};
  if (typeof recipient !== 'string' || recipient.length > 20) {
    return res.status(400).json({ error: 'Choose a valid recipient account.' });
  }
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    return res.status(400).json({ error: 'Enter a positive amount.' });
  }
  const fromKey = normalizeUsername(req.user.username);
  const toKey = normalizeUsername(recipient);
  const target = users.get(toKey);
  if (!target) return res.status(404).json({ error: 'That account could not be found.' });
  if (fromKey === toKey) return res.status(400).json({ error: 'You cannot send money to yourself.' });
  if (req.user.balanceCents < amountCents) return res.status(400).json({ error: 'Insufficient demo balance.' });
  if (!Number.isSafeInteger(target.balanceCents + amountCents)) {
    return res.status(400).json({ error: 'That transfer exceeds the supported balance limit.' });
  }

  req.user.balanceCents -= amountCents;
  target.balanceCents += amountCents;
  transactions.push({ from: fromKey, to: toKey, amountCents, createdAt: new Date().toISOString() });
  res.json({ user: publicUser(req.user), activity: userActivity(fromKey) });
});

async function start() {
  const credentials = await hashPassword('6655');
  users.set('gabeee', { username: 'gabeee', balanceCents: 100_000_000_000, ...credentials });
  app.listen(port, () => console.log(`Gabeee Bank demo listening on port ${port}`));
}

start().catch(error => {
  console.error('Unable to start Gabeee Bank demo:', error);
  process.exitCode = 1;
});
