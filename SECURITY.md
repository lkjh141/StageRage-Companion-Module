# Security policy

Report a vulnerability privately through GitHub: **Security > Report a vulnerability** on this repository. Do not open a public issue.

What this module does:

- It talks only to StageRage Bridges on the local network, each with its own key that the Bridge owner can revoke.
- Keys are stored as Companion secrets and are never written to logs or error messages.
- Actions that run a show (GO, output arm) only work when the Bridge owner has allowed them for that key; the Bridge enforces this.
- It can never start a network video sender.
