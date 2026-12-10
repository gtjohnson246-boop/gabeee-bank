# Gabeee Bank demo

A small Node/Express app with **Google sign-in** and a simulated transfer screen. Sign-in requires a Google OAuth client ID and a server-side session secret. Only a Google-verified account matching `2033gjohnson@johnstonschools.org` is allowed to create simulated transfer entries; the server enforces that rule independently of the browser UI.

## Configure Google sign-in

1. In Google Cloud Console, create or select a project and configure the OAuth consent screen.
2. Create an OAuth client ID of type **Web application**.
3. Add the app origin under **Authorized JavaScript origins** (for local development: `http://localhost:3000`; for deployment, use your HTTPS site origin). This app uses Google Identity Services and does not need an authorized redirect URI.
4. Copy `.env.example` to `.env`; set the OAuth client ID and a unique, random session secret. Never commit `.env` or put secrets in `index.html`.
5. Install and start:

   ```sh
   npm install
   npm start
   ```

6. Open `http://localhost:3000`. Google OAuth apps in testing mode may only allow accounts added as test users. Configure and publish the OAuth consent screen as appropriate before broader use.

For production, deploy behind HTTPS, configure `APP_ORIGIN` to the exact HTTPS origin, set `NODE_ENV=production`, and use a persistent session store. The default Express in-memory session store is for local/demo use only.

## Set up environment variables

See `.env.example`. `SESSION_SECRET` should be generated privately, for example with `openssl rand -base64 48`. Do not share it or commit it.

## Important: this is not a bank

Google sign-in verifies identity; it does not provide banking authorization or payment processing. The transfer endpoint only records a simulated success response and does **not** debit, credit, or send funds. Do not enter real financial or account information. A real financial service requires a secure ledger, appropriate legal/compliance review, licensed financial/payment-provider integration, fraud controls, auditability, and production-grade authentication/session management. Never treat a client-side UI rule as security.
