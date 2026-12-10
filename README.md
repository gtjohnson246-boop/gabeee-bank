# Gabeee Bank

A small browser-based banking **demo** with a sample account for `2033gjohnson@johnstonschools.org`. It lets you enter a recipient email and amount, validates the amount against a sample balance, and displays simulated transfers.

## Run it

Open `index.html` in a browser. No build step or dependencies are required.

## Important limitations

This is a front-end prototype only. It does **not** authenticate the account owner, store a real balance, connect to a bank, or send money. The balance and transfer history exist only in the current page and reset on reload. The displayed email address is not proof of identity or authorization.

Do not use this prototype to handle real funds or sensitive financial information. A real money-transfer service requires a secure server-side identity and authorization system, a tamper-resistant ledger, validated transfer limits and recipient details, audit logs, abuse monitoring, and integration with a properly licensed payment/banking provider. Never put authorization rules or payment-provider secrets in browser code.
