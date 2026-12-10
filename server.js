const express = require('express');
const { OAuth2Client } = require('google-auth-library');
const path = require('node:path');

const app = express();
const port = Number(process.env.PORT) || 3000;
const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClient = new OAuth2Client(googleClientId);
const accounts = new Map();
const allowedOrigins = new Set(
  (process.env.ALLOWED_ORIGINS || 'http://localhost:3000')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean)
);

app.disable('x-powered-by');
app.use((req, res, next) => {
  const origin = req.get('Origin');
  if (!origin) return next();
  if (!allowedOrigins.has(origin)) return res.status(403).json({ error: 'This origin is not allowed to use the demo API.' });
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: '12kb' }));
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));

app.get('/api/config', (_req, res) => {
  res.json({ googleClientId: googleClientId || null });
});

app.post('/api/auth/google', async (req, res) => {
  const { credential } = req.body || {};
  if (!googleClientId) return res.status(503).json({ error: 'Google sign-in is not configured for this demo.' });
  if (typeof credential !== 'string' || credential.length > 12000) {
    return res.status(400).json({ error: 'A valid Google credential is required.' });
  }

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: googleClientId });
    payload = ticket.getPayload();
  } catch {
    return res.status(401).json({ error: 'Google sign-in could not be verified. Please try again.' });
  }

  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    return res.status(401).json({ error: 'Use a Google account with a verified email address.' });
  }

  const user = {
    id: payload.sub,
    email: payload.email,
    name: payload.name || payload.email,
    picture: payload.picture || null
  };
  accounts.set(user.id, user);
  res.json({ user });
});

async function requireSignIn(req, res, next) {
  if (!googleClientId) return res.status(503).json({ error: 'Google sign-in is not configured for this demo.' });
  const authorization = req.get('Authorization') || '';
  const credential = authorization.startsWith('Bearer ') ? authorization.slice('Bearer '.length) : '';
  if (!credential || credential.length > 12000) return res.status(401).json({ error: 'Sign in with Google to continue.' });

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: googleClientId });
    payload = ticket.getPayload();
  } catch {
    return res.status(401).json({ error: 'Your Google sign-in has expired. Please sign in again.' });
  }
  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    return res.status(401).json({ error: 'Use a Google account with a verified email address.' });
  }

  req.currentUser = {
    id: payload.sub,
    email: payload.email,
    name: payload.name || payload.email,
    picture: payload.picture || null
  };
  accounts.set(req.currentUser.id, req.currentUser);
  next();
}

app.get('/api/accounts', requireSignIn, (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim().toLocaleLowerCase() : '';
  if (query.length < 2) return res.json({ accounts: [] });
  if (query.length > 80) return res.status(400).json({ error: 'Search text must be 80 characters or fewer.' });

  const results = [...accounts.values()]
    .filter(account => account.id !== req.currentUser.id)
    .filter(account => account.name.toLocaleLowerCase().includes(query) || account.email.toLocaleLowerCase().includes(query))
    .slice(0, 8)
    .map(({ id, name, email }) => ({ id, name, email }));
  res.json({ accounts: results });
});

app.post('/api/demo-transfers', requireSignIn, (req, res) => {
  const { recipientId, amountCents } = req.body || {};
  const recipient = typeof recipientId === 'string' ? accounts.get(recipientId) : null;
  if (!recipient || recipient.id === req.currentUser.id) {
    return res.status(400).json({ error: 'Choose another signed-in demo account as the recipient.' });
  }
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return res.status(400).json({ error: 'Enter a positive amount within the supported numeric range.' });
  res.json({ simulated: true, recipient: { name: recipient.name, email: recipient.email }, message: 'No money was sent.' });
});

app.listen(port, () => console.log(`Gabeee Bank demo listening on port ${port}`));
