# Gabeee Bank demo

A small Node/Express app with demo sign-in, searchable usernames, and simulated account-to-account transfers. New accounts start at $0. The demo account `gabeee` / `6655` starts with a simulated balance of $1,000,000,000.

## Run locally

```sh
npm install
npm start
```

Open `http://localhost:3000`.

## Important

This is a toy demo, not a bank or payment service. Balances, accounts, sessions, and transfers are kept in server memory and reset when the app restarts. Passwords are hashed while the server is running, but the demo account credentials are intentionally public and this app is not suitable for real accounts, sensitive information, or real money. Do not enter real financial or personal information.
