# Gabeee Bank demo

A small Node/Express app with username/password accounts, a searchable demo account directory, virtual-balance transfers, and blackjack and slot-machine casino games. No real money is moved.

## Run locally

```sh
npm install
npm start
```

Open `http://localhost:3000`. New accounts start with a $0 virtual balance. For local use, the API defaults to allowing `http://localhost:3000`.

## Deploy with GitHub Pages and Render

The frontend is static on GitHub Pages (currently configured to publish the `main` branch root); the Node API runs separately on Render.

1. In Render, create a **Blueprint** from this repository and deploy `render.yaml`.
2. Set `GABEEE_PASSWORD` in the Render service environment to configure the seeded `gabeee` account. Its balance is $1 billion in virtual demo funds. The password is hashed server-side and is not stored in source code.
3. Set `api-config.js` to the Render service's public HTTPS origin (for example, `window.GABEEE_API_BASE_URL = 'https://gabeee-bank-api.onrender.com';`).
4. Publish the changes to `main`; GitHub Pages will deploy the static frontend from the configured branch root.

For local development, set `GABEEE_PASSWORD` and run `npm start`; the API origin defaults to the same local server. Passwords are hashed with scrypt. New accounts require a password of at least 8 characters; the seeded account password can be shorter for this demo. Sign-in is temporarily locked after repeated failed attempts. Sessions last up to 24 hours and account balances, accounts, and sessions are held in memory, so they reset when the server restarts.

Balances and bets use arbitrary-precision cents. In the slot machine, two 7s pay 2× the bet and three 7s pay 3× the bet; other spins pay nothing.

## Important

This is not a bank or payment service. All balances are virtual demo values and transfers only update the in-memory demo ledger; no money is moved. The seeded account passcode is weak and must only be used for this virtual demo account. Do not enter real financial, account, or personal information. It must not be used to handle real money.
