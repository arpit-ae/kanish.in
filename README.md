# Rubaru
[Chat](https://kanish.in/rubaru) · [Owner dashboard](https://kanish.in/rubaru/owner)

This branch is an independent Cloudflare Workers application. Do not merge it into the domain homepage. Use Node 24 and npm.

    npm ci
    npm run build
    npm test

The client entry is client.jsx. The production Worker entry is edge.js. It strips incoming identity headers, serves compiled assets, checks email sessions and forwards WebSocket upgrades. The standalone deployment uses the root wrangler.toml. The framework preview and separate relay examples are retained for reference only.

## Configuration
Keep secret values outside Git. For a new environment use Wrangler secret put for each variable listed in .env.example. RUBARU_OWNER is a comma-separated list of SHA-256 hex digests of normalized owner Gmail addresses. RUBARU_VAULT is a base64-encoded random 32-byte AES key. LIVE_SIGN contains a JSON private P-256 JWK matching the public key in relay/live.mjs. RESEND_KEY is a sending-only key for the sender domain set in edge.js. The first request seals the sender configuration in the vault. To rotate a sender key, also replace that sealed configuration. Keep vault and signing keys stable across releases.

Run npm run build and npx wrangler deploy after reviewing routes and bindings. This project shares the kanish.in origin with other pages. Only trusted apps should run on that origin. Route changes are limited to the two patterns listed in wrangler.toml. GitHub pushes do not deploy automatically.

## Owner setup
Enable Google Drive API, create a dedicated Web OAuth client and register https://kanish.in/rubaru/drive-return as its exact redirect URI. Configure consent for the owner. Sign in with the owner email at /rubaru/owner, select the client JSON privately and authorize Drive. Never commit OAuth credentials. Confirm connection before inviting users. Test with two accounts and reload to check persistence. Only Gmail inbox verification is supported. Both owners use the public sign-in page.

## Storage
RubaruVault uses SQLite-backed Durable Object storage for OTP limits, account mappings, sealed sender settings and the encrypted OAuth grant. RubaruRoom handles WebSocket delivery. Chat history resides in a private Google Drive folder. See lib/rubaru/model.ts for Profile, Thread and Post fields, worker/drive.ts for file mapping and lib/rubaru/secure.ts for encryption. Profiles and room metadata are distinct from encrypted content. After Gmail verification the server can decrypt an account-specific AES-GCM backup to restore the messaging identity. This is not end-to-end encryption against the server. Existing profiles without a backup need one sign-in on the original device. No production records or private keys are included. D1 and R2 are not required.
