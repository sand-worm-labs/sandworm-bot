// What a watch can listen for, the levels a person picks from, and how each is said
import { usd } from '#root/bot/helpers/format.js'

export type TokenRule = 'fall' | 'jump' | 'drain' | 'sell' | 'holder'
export type WalletRule = 'trade'
export type RuleKey = TokenRule | WalletRule
export type Rules = Partial<Record<RuleKey, number>>

interface Rule {
  label: string
  options: number[]
  option: (value: number) => string
  // Shown when the label is tapped
  hint: string
  says: (value: number) => string
}

const percent = (value: number) => `${value}%`

export const RULES: Record<RuleKey, Rule> = {
  fall: { label: '📉 Falls', options: [5, 10, 20], option: percent, hint: 'The price drops this much within an hour', says: v => `it falls ${v}% in an hour` },
  jump: { label: '📈 Jumps', options: [10, 25, 50], option: percent, hint: 'The price rises this much within an hour', says: v => `it jumps ${v}% in an hour` },
  drain: { label: '💧 Liquidity', options: [20, 40, 60], option: percent, hint: 'This share of the money in its pools is pulled out within an hour', says: v => `${v}% of its liquidity is pulled` },
  sell: { label: '🐋 Sells', options: [10_000, 50_000, 250_000], option: usd, hint: 'One sell is bigger than this', says: v => `someone sells over ${usd(v)}` },
  holder: { label: '👥 Holders', options: [1], option: () => 'On', hint: 'One of the 20 biggest holders sells', says: () => 'a top-20 holder sells' },
  trade: { label: '💱 Trades', options: [1, 1000, 10_000], option: v => (v === 1 ? 'Any' : usd(v)), hint: 'The wallet buys or sells at least this much', says: v => (v === 1 ? 'it trades' : `it trades over ${usd(v)}`) },
}

export const TOKEN_RULES: TokenRule[] = ['fall', 'jump', 'drain', 'sell', 'holder']
export const WALLET_RULES: WalletRule[] = ['trade']

// Smallest sale the holder rule looks at, so a top holder's dust is not news
export const HOLDER_MIN_USD = 500
export const LIMITS = { token: 30, wallet: 10 }

// "it falls 10% in an hour, someone sells over $10K or a top-20 holder sells"
export function describe(rules: Rules) {
  const parts = Object.entries(rules).map(([key, value]) => RULES[key as RuleKey].says(value!))
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} or ${parts.at(-1)}` : parts.join('')
}
