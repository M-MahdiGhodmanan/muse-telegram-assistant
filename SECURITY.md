# Security Policy

Report vulnerabilities privately to the repository owner through GitHub (Security tab / private vulnerability reporting if enabled). Do not open a public issue with exploit details, tokens, or IDs.

Deployers: set your own webhook path/secret and pull secret, keep `config.json` out of git (mode 600), store the bot token only as a Worker secret, and rotate token/secrets if they were ever shared. Bot username/ID are public identifiers; owner ID exposure enables targeting, so never publish yours. Missing/placeholder owner config must fail closed (owner id 0 denies everyone).
