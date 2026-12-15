# Sandworm bot

Sandworm on Telegram: check a token, read a wallet, get alerts, run your notebooks and ask research questions.

## What it does

- **Token safety** (`/check`): a 0 to 100 score for a token on Solana, Base, Ethereum or BNB, with the reason for each check. Solana tokens are also checked for mint and freeze authority.
- **Discover** (`/trending`, `/new`): trending Solana tokens and today's launches.
- **Research** (`/ask`, `/research`): the chat agent researches with market tools and its researcher, checker and writer, then replies here. `/stop` ends notebook runs.
- **Wallets** (`/wallet`, or paste a Solana address): what the wallet holds, its recent trades with the price paid, and how they have done since: buys now up or down, sells before a rise or a fall, profit on tokens it bought and sold, and what it still holds of its buys.
- **Alerts** (`/alerts`, or 🔔 on a token or wallet): a token's price falling or jumping within an hour, liquidity pulled, a single large sell, a top-20 holder selling, or a watched wallet trading. Each alert links to the check, the chart, the transaction and a one-tap "why?" research.
- **Long work**: the chat agent hands deeper research to its researcher, checker and writer, then replies in Telegram. Notebook runs can still be started from `/notebooks`; each new run's results are sent to the chat.
- **Notebooks** (`/notebooks`): your Sandworm notebooks. Run one, read its latest results, schedule it (`/timezone` sets your zone), and get each new run's results in the chat.

Everyone can use the Sandworm account linked to their Telegram the first time they write. To connect an existing Sandworm website account instead, send `/login`, sign in in the browser, then send the one-time code back to the bot. `/logout` switches back to the Telegram-linked account. The bot never sees the website password; it uses OAuth with PKCE. The API must have the same Telegram bot token as `TELEGRAM_BOT_TOKEN`. The chat agent uses each person's OpenRouter key; set `OPENROUTER_MANAGEMENT_KEY` to create one with a $0.50 limit for each person.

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


## Hosting

It runs on the Stocks server as its own container beside the Stocks stack; only the OAuth return page at `https://stocks.sandwormlab.xyz/telegram/callback` is public. The bot polls Telegram, and Postgres runs on a private network. See [`deploy/docker-compose.yml`](deploy/docker-compose.yml). Set `POSTGRES_PASSWORD` in `/opt/sandworm-bot/.env` (`openssl rand -hex 24`). To update it, copy the source to `/opt/sandworm-bot/app` and run `docker compose up -d --build` in `/opt/sandworm-bot`.

Only one copy of the bot may run at a time: Telegram hands each message to one poller, so stop the server copy before running `npm run dev` with the same token.

Built on [bot-base/telegram-bot-template](https://github.com/bot-base/telegram-bot-template).
