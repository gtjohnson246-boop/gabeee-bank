const express = require('express');
const { randomBytes, randomInt, scrypt: scryptCallback, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const path = require('node:path');

const app = express();
const port = Number(process.env.PORT) || 3000;
const scrypt = promisify(scryptCallback);
const accounts = new Map();
const sessions = new Map();
const blackjackGames = new Map();
const pendingUsernames = new Set();
const loginFailures = new Map();
const sessionLifetimeMs = 24 * 60 * 60 * 1000;
const maxLoginFailures = 5;
const loginLockoutMs = 15 * 60 * 1000;
const gabeeePassword = process.env.GABEEE_PASSWORD;
const gabeeeBalanceCents = 100_000_000_000n;
let dummyPasswordRecord;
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

function normalizeUsername(value) {
  return value.trim().toLowerCase();
}

async function createPasswordRecord(password) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return { salt, hash };
}

async function matchesPassword(password, record) {
  const hash = await scrypt(password, record.salt, 64);
  return timingSafeEqual(hash, record.hash);
}

function publicAccount(account) {
  return { username: account.username, balanceCents: String(account.balanceCents) };
}

function parseCents(value) {
  if (typeof value === 'string' && /^\d+$/.test(value)) return BigInt(value);
  if (Number.isSafeInteger(value)) return BigInt(value);
  return null;
}

function createSession(account) {
  const now = Date.now();
  for (const [token, session] of sessions) {
    if (session.expiresAt <= now) sessions.delete(token);
  }
  const token = randomBytes(32).toString('base64url');
  sessions.set(token, { username: account.username, expiresAt: now + sessionLifetimeMs });
  return { sessionToken: token, user: publicAccount(account) };
}

function requireSignIn(req, res, next) {
  const authorization = req.get('Authorization') || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice('Bearer '.length) : '';
  const session = token && sessions.get(token);
  if (!session) return res.status(401).json({ error: 'Sign in to continue.' });
  if (session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return res.status(401).json({ error: 'Your session expired. Please sign in again.' });
  }
  const account = accounts.get(session.username);
  if (!account) {
    sessions.delete(token);
    return res.status(401).json({ error: 'Your account is no longer available. Please sign in again.' });
  }
  req.sessionToken = token;
  req.currentAccount = account;
  next();
}

app.get('/api/config', (_req, res) => {
  res.json({ gabeeeAccountAvailable: Boolean(gabeeePassword) });
});

app.post('/api/auth/register', async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || !/^[a-zA-Z0-9_]{3,24}$/.test(username)) {
    return res.status(400).json({ error: 'Choose a username with 3–24 letters, numbers, or underscores.' });
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: 'Choose a password between 8 and 128 characters.' });
  }

  const normalizedUsername = normalizeUsername(username);
  if (normalizedUsername === 'gabe' || normalizedUsername === 'gabeee') {
    return res.status(409).json({ error: 'That username is reserved for the seeded demo account.' });
  }
  if (accounts.has(normalizedUsername) || pendingUsernames.has(normalizedUsername)) {
    return res.status(409).json({ error: 'That username is already taken.' });
  }

  pendingUsernames.add(normalizedUsername);
  try {
    const passwordRecord = await createPasswordRecord(password);
    const account = {
      username: normalizedUsername,
      passwordSalt: passwordRecord.salt,
      passwordHash: passwordRecord.hash,
      balanceCents: 0n
    };
    accounts.set(normalizedUsername, account);
    res.status(201).json(createSession(account));
  } finally {
    pendingUsernames.delete(normalizedUsername);
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' || username.length > 24 || password.length > 128) {
    return res.status(400).json({ error: 'Enter a valid username and password.' });
  }
  const normalizedUsername = normalizeUsername(username);
  const account = accounts.get(normalizedUsername);
  const failureState = loginFailures.get(normalizedUsername);
  if (failureState?.lockedUntil > Date.now()) {
    return res.status(429).json({ error: 'Too many sign-in attempts. Try again in 15 minutes.' });
  }

  const passwordRecord = account
    ? { salt: account.passwordSalt, hash: account.passwordHash }
    : dummyPasswordRecord;
  const passwordMatches = await matchesPassword(password, passwordRecord);
  if (!account || !passwordMatches) {
    if (account) {
      const failures = (failureState && failureState.lockedUntil === 0 ? failureState.failures : 0) + 1;
      loginFailures.set(normalizedUsername, {
        failures,
        lockedUntil: failures >= maxLoginFailures ? Date.now() + loginLockoutMs : 0
      });
    }
    return res.status(401).json({ error: 'Username or password is incorrect.' });
  }

  loginFailures.delete(normalizedUsername);
  res.json(createSession(account));
});

app.get('/api/me', requireSignIn, (req, res) => {
  res.json({ user: publicAccount(req.currentAccount) });
});

app.post('/api/auth/logout', requireSignIn, (req, res) => {
  sessions.delete(req.sessionToken);
  res.json({ signedOut: true });
});

app.get('/api/accounts', requireSignIn, (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  if (query.length < 2) return res.json({ accounts: [] });
  if (query.length > 24) return res.status(400).json({ error: 'Search text must be 24 characters or fewer.' });

  const results = [...accounts.values()]
    .filter(account => account.username !== req.currentAccount.username)
    .filter(account => account.username.includes(query))
    .slice(0, 8)
    .map(({ username }) => ({ username }));
  res.json({ accounts: results });
});

app.post('/api/demo-transfers', requireSignIn, (req, res) => {
  const { recipientUsername, amountCents } = req.body || {};
  const normalizedRecipient = typeof recipientUsername === 'string' ? normalizeUsername(recipientUsername) : '';
  const recipient = accounts.get(normalizedRecipient);
  if (!recipient || recipient.username === req.currentAccount.username) {
    return res.status(400).json({ error: 'Choose another registered demo account as the recipient.' });
  }
  const amount = parseCents(amountCents);
  if (amount === null || amount <= 0n) {
    return res.status(400).json({ error: 'Enter a positive amount in cents.' });
  }
  if (req.currentAccount.balanceCents < amount) {
    return res.status(409).json({ error: 'Your demo balance is too low for this transfer.' });
  }

  req.currentAccount.balanceCents -= amount;
  recipient.balanceCents += amount;
  res.json({
    simulated: true,
    recipient: { username: recipient.username },
    balanceCents: String(req.currentAccount.balanceCents),
    message: 'No real money was sent.'
  });
});

function demoWithdrawal(req, res) {
  const { amountCents } = req.body || {};
  const amount = parseCents(amountCents);
  if (amount === null || amount <= 0n) {
    return res.status(400).json({ error: 'Enter a positive amount in cents.' });
  }
  if (req.currentAccount.balanceCents < amount) {
    return res.status(409).json({ error: 'Your demo balance is too low for this withdrawal.' });
  }

  req.currentAccount.balanceCents -= amount;
  res.json({
    simulated: true,
    balanceCents: String(req.currentAccount.balanceCents),
    withdrawnCents: String(amount),
    message: 'No real money was withdrawn.'
  });
}

app.post('/api/demo-withdrawals', requireSignIn, demoWithdrawal);
app.post('/api/withdraw', requireSignIn, demoWithdrawal);

app.post('/api/demo-deposits', requireSignIn, (req, res) => {
  if (req.currentAccount.username !== 'gabe' && req.currentAccount.username !== 'gabeee') {
    return res.status(403).json({ error: 'Only the seeded Gabeee demo accounts can add virtual funds.' });
  }

  const { amountCents } = req.body || {};
  const amount = parseCents(amountCents);
  if (amount === null || amount <= 0n) {
    return res.status(400).json({ error: 'Enter a positive amount in cents.' });
  }

  req.currentAccount.balanceCents += amount;
  res.json({
    simulated: true,
    balanceCents: String(req.currentAccount.balanceCents),
    depositedCents: String(amount),
    message: 'No real money was added.'
  });
});

function createDeck() {
  const suits = ['spades', 'hearts', 'diamonds', 'clubs'];
  const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const deck = [];
  for (const suit of suits) {
    for (const rank of ranks) {
      deck.push({ rank, suit });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomBytes(2).readUInt16BE(0) % (i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function cardValue(card) {
  if (card.rank === 'A') return 11;
  if (['K', 'Q', 'J'].includes(card.rank)) return 10;
  return Number(card.rank);
}

function handValue(cards) {
  let total = cards.reduce((sum, card) => sum + cardValue(card), 0);
  let aces = cards.filter(card => card.rank === 'A').length;
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return total;
}

function blackjackView(game, revealDealer = false) {
  return {
    status: game.status,
    betCents: String(game.betCents),
    player: game.player,
    playerValue: handValue(game.player),
    dealer: revealDealer ? game.dealer : game.dealer.slice(0, 1),
    dealerValue: revealDealer ? handValue(game.dealer) : cardValue(game.dealer[0]),
    message: game.message || '',
    outcome: game.outcome || null
  };
}

function settleBlackjack(req, res, game) {
  game.status = 'finished';
  const playerValue = handValue(game.player);
  const dealerValue = handValue(game.dealer);
  const playerBlackjack = game.player.length === 2 && playerValue === 21;
  const dealerBlackjack = game.dealer.length === 2 && dealerValue === 21;
  let winningsCents = 0n;

  if (playerBlackjack && !dealerBlackjack) {
    winningsCents = game.betCents + (game.betCents * 3n) / 2n;
    game.outcome = 'blackjack';
    game.message = 'Blackjack! You win.';
  } else if (dealerBlackjack && !playerBlackjack) {
    game.outcome = 'dealer-blackjack';
    game.message = 'Dealer blackjack.';
  } else if (playerBlackjack && dealerBlackjack) {
    winningsCents = game.betCents;
    game.outcome = 'push';
    game.message = 'Both have blackjack. Push.';
  } else if (playerValue > 21) {
    game.outcome = 'bust';
    game.message = 'Bust. Dealer wins.';
  } else if (dealerValue > 21) {
    winningsCents = game.betCents * 2n;
    game.outcome = 'win';
    game.message = 'Dealer busts. You win.';
  } else if (playerValue > dealerValue) {
    winningsCents = game.betCents * 2n;
    game.outcome = 'win';
    game.message = 'You win.';
  } else if (playerValue < dealerValue) {
    game.outcome = 'lose';
    game.message = 'Dealer wins.';
  } else {
    winningsCents = game.betCents;
    game.outcome = 'push';
    game.message = 'Push.';
  }

  if (winningsCents > 0n) {
    req.currentAccount.balanceCents += winningsCents;
  }
  blackjackGames.set(req.currentAccount.username, game);
  res.json({
    game: blackjackView(game, true),
    balanceCents: String(req.currentAccount.balanceCents)
  });
}

app.post('/api/blackjack/start', requireSignIn, (req, res) => {
  const { betCents } = req.body || {};
  const bet = parseCents(betCents);
  if (bet === null || bet <= 0n) {
    return res.status(400).json({ error: 'Choose a positive bet.' });
  }
  if (req.currentAccount.balanceCents < bet) {
    return res.status(409).json({ error: 'Your demo balance is too low for this bet.' });
  }
  req.currentAccount.balanceCents -= bet;
  const deck = createDeck();
  const game = {
    deck,
    betCents: bet,
    player: [deck.pop(), deck.pop()],
    dealer: [deck.pop(), deck.pop()],
    status: 'playing',
    message: '',
    outcome: null
  };

  const playerValue = handValue(game.player);
  const dealerValue = handValue(game.dealer);
  if (playerValue === 21 || dealerValue === 21) {
    return settleBlackjack(req, res, game);
  }
  blackjackGames.set(req.currentAccount.username, game);
  res.json({
    game: blackjackView(game),
    balanceCents: String(req.currentAccount.balanceCents)
  });
});

app.post('/api/blackjack/hit', requireSignIn, (req, res) => {
  const game = blackjackGames.get(req.currentAccount.username);
  if (!game || game.status !== 'playing') {
    return res.status(409).json({ error: 'Start a new blackjack hand first.' });
  }
  game.player.push(game.deck.pop());
  if (handValue(game.player) > 21) {
    return settleBlackjack(req, res, game);
  }
  if (handValue(game.player) === 21) {
    while (handValue(game.dealer) < 17) game.dealer.push(game.deck.pop());
    return settleBlackjack(req, res, game);
  }
  blackjackGames.set(req.currentAccount.username, game);
  res.json({
    game: blackjackView(game),
    balanceCents: String(req.currentAccount.balanceCents)
  });
});

app.post('/api/blackjack/stand', requireSignIn, (req, res) => {
  const game = blackjackGames.get(req.currentAccount.username);
  if (!game || game.status !== 'playing') {
    return res.status(409).json({ error: 'Start a new blackjack hand first.' });
  }
  while (handValue(game.dealer) < 17) game.dealer.push(game.deck.pop());
  return settleBlackjack(req, res, game);
});

const slotSymbols = ['🍒', '🍋', '🍊', '🍇', '7'];

app.post('/api/slots/spin', requireSignIn, (req, res) => {
  const { betCents } = req.body || {};
  const bet = parseCents(betCents);
  if (bet === null || bet <= 0n) {
    return res.status(400).json({ error: 'Choose a positive bet.' });
  }
  if (req.currentAccount.balanceCents < bet) {
    return res.status(409).json({ error: 'Your demo balance is too low for this bet.' });
  }

  req.currentAccount.balanceCents -= bet;
  const reels = Array.from({ length: 3 }, () => slotSymbols[randomInt(slotSymbols.length)]);
  const sevens = reels.filter(symbol => symbol === '7').length;
  const multiplier = sevens === 3 ? 3 : sevens === 2 ? 2 : 0;
  const payoutCents = bet * BigInt(multiplier);
  req.currentAccount.balanceCents += payoutCents;

  res.json({
    reels,
    sevens,
    multiplier,
    payoutCents: String(payoutCents),
    balanceCents: String(req.currentAccount.balanceCents)
  });
});

async function startServer() {
  dummyPasswordRecord = await createPasswordRecord(randomBytes(32).toString('hex'));
  if (gabeeePassword) {
    if (gabeeePassword.length < 4 || gabeeePassword.length > 128) {
      throw new Error('GABEEE_PASSWORD must be between 4 and 128 characters.');
    }
    const passwordRecord = await createPasswordRecord(gabeeePassword);
    for (const username of ['gabe', 'gabeee']) {
      accounts.set(username, {
        username,
        passwordSalt: passwordRecord.salt,
        passwordHash: passwordRecord.hash,
        balanceCents: gabeeeBalanceCents
      });
    }
  }
  app.listen(port, () => console.log(`Gabeee Bank demo listening on port ${port}`));
}

startServer().catch(error => {
  console.error('Unable to start Gabeee Bank demo:', error);
  process.exitCode = 1;
});
