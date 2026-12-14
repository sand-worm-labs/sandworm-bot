# Sandworm bot

Sandworm on Telegram: check a token, see what is moving, and ask research questions.

## What it does

- **Token safety** (`/check`): a 0 to 100 score for a token on Solana, Base, Ethereum or BNB, with the reason for each check. Solana tokens are also checked for mint and freeze authority.
- **Discover** (`/trending`, `/new`): trending Solana tokens and today's launches.
- **Research** (`/ask`, `/research`): connect your Sandworm account and a Sandworm agent answers in a notebook.

## CoinGecko

Market data comes from CoinGecko's onchain API (Analyst plan):

| Feature | Endpoints |
| --- | --- |
| Safety score | `networks/{network}/tokens/{token}`, `.../info`, `.../pools` |
| Search | `search/pools` |
| Trending | `networks/solana/trending_pools` |
| New launches | `pools/megafilter` |

The score is in [`src/token-safety.ts`](src/token-safety.ts).

## Run it

Needs Node 22.13 or newer.

```bash
cp .env.example .env   # set BOT_TOKEN and COINGECKO_API_KEY
npm install
npm run dev
```

Sign-in returns to `http://127.0.0.1:8787`, so it works on the computer running the bot. When hosting it, set `SIGN_IN_URL` to its public https address.

Built on [bot-base/telegram-bot-template](https://github.com/bot-base/telegram-bot-template).
