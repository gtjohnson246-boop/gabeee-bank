const express = require('express');
const path = require('node:path');

const app = express();
const port = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');
app.use(express.json({ limit: '12kb' }));
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));

app.post('/api/demo-transfers', (req, res) => {
  const { recipient, amountCents } = req.body || {};
  if (typeof recipient !== 'string' || recipient.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return res.status(400).json({ error: 'Enter a valid recipient email address.' });
  }
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return res.status(400).json({ error: 'Enter a positive amount within the supported numeric range.' });
  res.json({ simulated: true, message: 'No money was sent.' });
});

app.listen(port, () => console.log(`Gabeee Bank demo listening on port ${port}`));
