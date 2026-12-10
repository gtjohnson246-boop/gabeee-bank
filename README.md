# Gabeee Bank demo

A small Node/Express app with Google sign-in, a searchable demo account directory, and simulated transfers. Every transfer is a demo response only; no money is moved.

## Run locally

```sh
npm install
npm start
```

Open `http://localhost:3000`. For local use, the API defaults to allowing `http://localhost:3000`.

## Deploy with GitHub Pages and Render

The frontend is static on GitHub Pages (currently configured to publish the `main` branch root); the Node API runs separately on Render.

1. In Render, create a **Blueprint** from this repository and deploy `render.yaml`.
2. Set `GOOGLE_CLIENT_ID` in the Render service environment. Create a Google OAuth 2.0 **Web application** client ID and add `https://gtjohnson246-boop.github.io` to its Authorized JavaScript origins. For local development, also add `http://localhost:3000`.
3. Set `api-config.js` to the Render service's public HTTPS origin (for example, `window.GABEEE_API_BASE_URL = 'https://gabeee-bank-api.onrender.com';`).
4. Publish the changes to `main`; GitHub Pages will deploy the static frontend from the configured branch root.

For local development, set `GOOGLE_CLIENT_ID` and run `npm start`; the API origin defaults to the same local server. On Pages, the Google ID token is held in memory and is cleared on sign-out or page reload. Only verified Google accounts that have used the running API appear in search. The account directory is in memory and is cleared when Render restarts the service.

## Important

This is not a bank or payment service. Google sign-in only identifies users for this demo; it does not create financial accounts. Transfers are simulated and no money is moved. Do not enter real financial, account, or personal information. It must not be used to handle real money.
