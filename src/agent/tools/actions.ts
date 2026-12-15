import type { Turn } from '#root/agent/tools/tool.js'
// What the agent does for the person beyond reading the market: their Solana wallets and alerts, and the buttons it leaves
// under its answer (replies they might send, a token's card, a deep research report)
import type { Rules } from '#root/alerts/rules.js'
import { MAX_SUGGESTION_CHARS, MAX_SUGGESTIONS, MAX_TOKEN_BUTTONS } from '#root/agent/constants/buttons.js'
import { WALLET_TRANSACTIONS } from '#root/agent/constants/limits.js'
import { NO_RULE, SHOWN } from '#root/agent/constants/replies.js'
import { tool } from '#root/agent/tools/tool.js'
import { mainPool } from '#root/alerts/engine.js'
import { describe, LIMITS } from '#root/alerts/rules.js'
import { countWatches, findWatch, saveWatch, watchesOf } from '#root/alerts/watches.js'
import { NETWORKS } from '#root/market/token-safety.js'
import { walletReport } from '#root/wallet/report.js'
import { z } from 'zod'

export interface TokenRef { network: string, address: string, symbol: string }

// What one answer leaves under it, filled in by the tools as the agent works
export interface Extras {
  suggestions: string[]
  tokens: TokenRef[]
  deepResearch?: string
}

export const newExtras = (): Extras => ({ suggestions: [], tokens: [] })

const network = z.enum(Object.keys(NETWORKS) as [string, ...string[]])
const percent = (max: number) => z.number().min(1).max(max).optional()

export function actionTools(turn: Turn, telegramId: number, extras: Extras) {
  return {
    wallet: tool(turn, {
      id: 'wallet',
      description: `A Solana wallet: what it holds and its value, and its last ${WALLET_TRANSACTIONS} transactions as priced buys and sells, with profit taken and on open positions. Takes about 20 seconds. Solana only.`,
      input: z.object({ address: z.string().min(32).max(44) }),
      run: ({ address }) => walletReport(address, WALLET_TRANSACTIONS),
    }),

    my_alerts: tool(turn, {
      id: 'my_alerts',
      description: 'The tokens and wallets the person is watching, and what each alert listens for.',
      input: z.object({}),
      run: async () => (await watchesOf(telegramId)).map(watch => ({ kind: watch.kind, label: watch.label, network: watch.network, address: watch.address, listensFor: describe(watch.rules) })),
    }),

    watch_token: tool(turn, {
      id: 'watch_token',
      description: 'Set or change an alert on a DEX token, when the person asks for one. Give only the rules they asked for, with their numbers: fall/jump are % within an hour, drain is % of liquidity pulled, sell is the dollar size of one sell, holder (1) is a top-20 holder selling. It replaces the token\'s earlier rules. If they named none, ask what they want to hear about.',
      input: z.object({
        network,
        address: z.string().min(20),
        symbol: z.string().min(1),
        rules: z.object({ fall: percent(90), jump: percent(1000), drain: percent(90), sell: z.number().min(100).optional(), holder: z.literal(1).optional() }),
      }),
      run: async ({ network, address, symbol, rules }) => {
        const chosen = Object.fromEntries(Object.entries(rules).filter(([, value]) => value !== undefined)) as Rules
        if (!Object.keys(chosen).length)
          return NO_RULE
        const isNew = !await findWatch(telegramId, 'token', network, address)
        if (isNew && await countWatches(telegramId, 'token') >= LIMITS.token)
          return `They already watch ${LIMITS.token} tokens, the most there can be. They can remove one with /alerts.`
        const pool = await mainPool(network, address).catch(() => null)
        await saveWatch({ telegramId, kind: 'token', network, address, label: symbol, pool, rules: chosen, cursor: null })
        return `Saved. They'll hear when ${describe(chosen)}. /alerts lists and changes them.`
      },
    }),

    show_token: tool(turn, {
      id: 'show_token',
      description: `Put buttons under your answer for a DEX token you talked about: its full safety card and setting an alert. Call it once for each token that matters, at most ${MAX_TOKEN_BUTTONS}.`,
      input: z.object({ network, address: z.string().min(20), symbol: z.string().min(1) }),
      run: async (token) => {
        if (extras.tokens.length < MAX_TOKEN_BUTTONS && !extras.tokens.some(kept => kept.address === token.address))
          extras.tokens.push(token)
        return SHOWN
      },
    }),

    offer_deep_research: tool(turn, {
      id: 'offer_deep_research',
      description: 'Offer a deep research report as a button: Sandworm builds a notebook with on-chain data, charts and a write-up, in about 5 to 15 minutes. Offer it when the question needs more than you can find here (history over many days, on-chain flows, comparisons with numbers, a backtest). Write the question as the report\'s title, and say in one line what the report would add.',
      input: z.object({ question: z.string().min(5).max(300) }),
      run: async ({ question }) => {
        extras.deepResearch = question
        return SHOWN
      },
    }),

    suggest_replies: tool(turn, {
      id: 'suggest_replies',
      description: `Offer up to ${MAX_SUGGESTIONS} things the person might say next, as buttons. Each as they would say it, in at most eight words. Only what you can really answer. Call it at most once, just before your answer, and not at all when nothing is worth offering. They show as buttons, so don't list them in your answer.`,
      input: z.object({ suggestions: z.array(z.string()) }),
      run: async ({ suggestions }) => {
        const usable = suggestions.map(each => each.trim()).filter(each => each && each.length <= MAX_SUGGESTION_CHARS)
        extras.suggestions = [...new Set(usable)].slice(0, MAX_SUGGESTIONS)
        return SHOWN
      },
    }),
  }
}
