# Sandworm bot

Sandworm on Telegram: check a token, read a wallet, get alerts, run your notebooks and ask research questions.

## What it does

- **Token safety** (`/check`): a 0 to 100 score for a token on Solana, Base, Ethereum or BNB, with the reason for each check. Solana tokens are also checked for mint and freeze authority.
- **Discover** (`/trending`, `/new`): trending Solana tokens and today's launches.
- **Research** (`/ask`, `/research`): connect your Sandworm account and a Sandworm agent answers in a notebook. `/stop` ends it.
- **Wallets** (`/wallet`, or paste a Solana address): what the wallet holds, its recent trades with the price paid, and how they have done since: buys now up or down, sells before a rise or a fall, profit on tokens it bought and sold, and what it still holds of its buys.
- **Alerts** (`/alerts`, or 🔔 on a token or wallet): a token's price falling or jumping within an hour, liquidity pulled, a single large sell, a top-20 holder selling, or a watched wallet trading. Each alert links to the check, the chart, the transaction and a one-tap "why?" research.
- **Long work**: deep research and notebook runs open with a picture of the steps ahead, a 👀 Watch it live button (the notebook in Sandworm, being built) and the promise of a message when done. That message is new, so Telegram alerts you: a picture of the main finding and its key numbers, a 📖 Read the report link (unlisted: anyone with the link, listed nowhere) and ✏️ Open editable.
- **Notebooks** (`/notebooks`): your Sandworm notebooks. Run one, read its latest results, schedule it (`/timezone` sets your zone), and get each new run's results in the chat.

Everyone gets a Sandworm account through their Telegram account the first time they write: the bot signs them in the way Telegram's login widget does, with its own token, so Sandworm's API must have the same token as `TELEGRAM_BOT_TOKEN`. Someone who already has a Sandworm account can switch to it from /login (OAuth), and /logout goes back.

## CoinGecko

Market data comes from CoinGecko's onchain API (Analyst plan):

| Feature | Endpoints |
| --- | --- |
| Safety score | `networks/{network}/tokens/{token}`, `.../info`, `.../pools` |
| Search | `search/pools` |
| Trending | `networks/solana/trending_pools` |
| New launches | `pools/megafilter` |
| Wallet values, symbols, pools | `networks/solana/tokens/multi/{tokens}` |
| Price paid at the time of a trade | `networks/solana/pools/{pool}/ohlcv/hour` |
| Price and liquidity alerts | `simple/networks/{network}/token_price/{tokens}` |
| Sell alerts | `networks/{network}/pools/{pool}/trades` |
| Top-holder alerts | `networks/{network}/tokens/{token}/top_holders` |

Calls are spaced to stay under 400 a minute. Alerts cost the most: one price call per minute for all watched tokens of a network, and one trades call per token every 5 minutes.

## Solana

Wallet holdings and trades are read from Solana itself (`getTokenAccountsByOwner`, `getSignaturesForAddress`, `getTransaction`). The public address is rate limited, so a wallet takes about 20 seconds; set `SOLANA_RPC_URL` to a provider's address (Helius, Triton, QuickNode) to make it fast. Wallets are Solana only.

## Pictures

Token checks, wallets, trending lists, alerts, notebook reports and the welcome come with a picture in Sandworm's style, drawn as SVG and turned into PNG with [resvg](https://github.com/yisibl/resvg-js) (`src/images`). The text stays in the caption. The fonts are open-licence stand-ins for the app's own: Hanken Grotesk and Azeret Mono (SIL Open Font License, in `assets/fonts`).

## State

Everything the bot keeps (sign-ins, research in progress, alerts, reports, time zones) is in Postgres, through [TypeORM](https://typeorm.io): the tables are in [`src/db/entities.ts`](src/db/entities.ts) and change only through migrations in [`src/db/migrations`](src/db/migrations), which run when the bot starts. Add a new migration for each change; never edit one that has shipped. The database holds Sandworm sign-ins, so keep it private.

The bot used to keep all this in an SQLite file. If `data/bot.db` is still there when the bot starts, its rows are copied into Postgres once and the file is renamed `data/bot.db.imported`.

The score is in [`src/token-safety.ts`](src/token-safety.ts).

## Run it

Needs Node 22.13 or newer.

```bash
cp .env.example .env   # set BOT_TOKEN and COINGECKO_API_KEY
docker compose up -d   # Postgres on port 5433, as DATABASE_URL expects
npm install
npm run dev
```

`npm test` runs the tests.

Sign-in returns to `http://127.0.0.1:8787`, so it works on the computer running the bot. When hosting it, set `SIGN_IN_URL` to its public https address.

## Hosting

It runs on the Stocks server as its own container, beside the Stocks stack and behind its Traefik proxy: see [`deploy/docker-compose.yml`](deploy/docker-compose.yml). Only the sign-in return page is public, at `https://stocks.sandwormlab.xyz/telegram/callback`; the bot polls Telegram. Postgres runs beside it in the same compose file, on a network of its own, with its data in the `postgres` volume; set `POSTGRES_PASSWORD` in `/opt/sandworm-bot/.env` (`openssl rand -hex 24`). To update it, copy the source to `/opt/sandworm-bot/app` and run `docker compose up -d --build` in `/opt/sandworm-bot`.

Only one copy of the bot may run at a time: Telegram hands each message to one poller, so stop the server copy before running `npm run dev` with the same token.

Built on [bot-base/telegram-bot-template](https://github.com/bot-base/telegram-bot-template).
