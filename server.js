const express = require('express');
const session = require('express-session');
const path = require('node:path');
const { OAuth2Client } = require('google-auth-library');

const app = express();
const port = Number(process.env.PORT) || 3000;
const googleClientId = process.env.GOOGLE_CLIENT_ID;
const sessionSecret = process.env.SESSION_SECRET;
const expectedOrigin = process.env.APP_ORIGIN;
const privilegedEmail = '2033gjohnson@johnstonschools.org';

if (!googleClientId) throw new Error('Set GOOGLE_CLIENT_ID to your Google OAuth web client ID.');
if (!sessionSecret || sessionSecret.length < 32) throw new Error('Set SESSION_SECRET to a random secret of at least 32 characters.');
if (process.env.NODE_ENV === 'production' && !expectedOrigin?.startsWith('https://')) {
  throw new Error('Set APP_ORIGIN to your HTTPS deployment origin in production.');
}

const googleClient = new OAuth2Client(googleClientId);
app.disable('x-powered-by');
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.use(express.json({ limit: '12kb' }));
app.use(session({
  name: 'gabeee.sid',
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 8 * 60 * 60 * 1000
  }
}));

app.get('/config', (_req, res) => res.json({ clientId: googleClientId }));
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));

function checkOrigin(req, res, next) {
  const origin = req.get('origin');
  if (origin && expectedOrigin && origin !== expectedOrigin) return res.status(403).json({ error: 'Request origin was not accepted.' });
  next();
}

function requireUser(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: 'Please sign in with Google again.' });
  next();
}

app.post('/auth/google', checkOrigin, async (req, res) => {
  const credential = req.body?.credential;
  if (typeof credential !== 'string' || credential.length > 10000) return res.status(400).json({ error: 'Missing Google sign-in credential.' });
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: googleClientId });
    const payload = ticket.getPayload();
    if (!payload?.email || payload.email_verified !== true || !payload.sub) {
      return res.status(401).json({ error: 'Google did not provide a verified email for this account.' });
    }
    const user = { email: payload.email.toLowerCase(), googleId: payload.sub };
    req.session.regenerate(error => {
      if (error) return res.status(500).json({ error: 'Could not create a sign-in session.' });
      req.session.user = user;
      req.session.save(saveError => {
        if (saveError) return res.status(500).json({ error: 'Could not save your sign-in session.' });
        res.json({ user: { email: user.email, canSimulateTransfers: user.email === privilegedEmail } });
      });
    });
  } catch (_error) {
    res.status(401).json({ error: 'Google sign-in could not be verified. Please try again.' });
  }
});

app.get('/api/me', (req, res) => {
  const user = req.session.user;
  if (!user) return res.status(401).json({ error: 'Not signed in.' });
  res.json({ user: { email: user.email, canSimulateTransfers: user.email === privilegedEmail } });
});

app.post('/api/demo-transfers', checkOrigin, requireUser, (req, res) => {
  const email = req.session.user.email;
  if (email !== privilegedEmail) return res.status(403).json({ error: 'This account has a $0 demo transfer allowance.' });
  const { recipient, amountCents } = req.body || {};
  if (typeof recipient !== 'string' || recipient.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return res.status(400).json({ error: 'Enter a valid recipient email address.' });
  }
  if (recipient.toLowerCase() === email) return res.status(400).json({ error: 'Choose a different recipient.' });
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return res.status(400).json({ error: 'Enter a positive amount within the supported numeric range.' });
  res.json({ simulated: true, message: 'No money was sent.' });
});

app.post('/auth/logout', checkOrigin, (req, res) => {
  req.session.destroy(error => {
    res.clearCookie('gabeee.sid', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' });
    if (error) return res.status(500).json({ error: 'Could not end the sign-in session.' });
    res.json({ signedOut: true });
  });
});

app.listen(port, () => console.log(`Gabeee Bank demo listening on port ${port}`));
