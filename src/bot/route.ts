// What a typed message is asking for. Decided by what it takes to answer, not by how long it is, and without an AI.
export type Route =
  | { kind: 'token', query: string }
  | { kind: 'account' | 'trending' | 'new' | 'alerts' | 'notebooks' | 'help' | 'research' }

const PHRASES = [
  ['account', /^(?:am i|are we) (?:signed|logged) ?in$|^(?:sign|log) ?in$|^my account$/],
  ['trending', /^(?:what(?:'s| is) )?trending(?: tokens?| now| today)?$/],
  ['new', /^(?:what(?:'s| is) new|new (?:tokens?|launches|coins?))$/],
  ['alerts', /^(?:my )?alerts$/],
  ['notebooks', /^(?:my )?(?:notebooks|dashboards|reports)$/],
  ['help', /^(?:help|hi|hello|hey|gm|what can you do)$/],
] as const

// Questions the safety card already answers
const TOKEN_QUESTIONS = [
  /^is \$?(\S+) (?:safe|legit|a scam|a rug)$/i,
  /^(?:check|price of|price) \$?(\S+)$/i,
  /^\$?(\S+) price$/i,
]

export const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
export const EVM_ADDRESS = /^0x[0-9a-f]{40}$/i
const NAME = /^\$?[\p{L}\p{N}._-]{1,20}(?: [\p{L}\p{N}._-]{1,20})?$/u

const ASKING = /^(?:why|what|who|how|when|where|which|is|are|am|can|could|should|will|would|did|does|do|has|have|show|tell|find|compare|analy[sz]e|research|explain|list|give|any)\b/i

export function route(message: string): Route {
  const text = message.trim().replace(/[?!.\s]+$/, '')
  for (const [kind, pattern] of PHRASES) {
    if (pattern.test(text.toLowerCase()))
      return { kind }
  }
  for (const pattern of TOKEN_QUESTIONS) {
    const query = text.match(pattern)?.[1]
    if (query)
      return { kind: 'token', query }
  }
  // An address (check tells a wallet from a token), or one or two words that do not read as a question
  if (SOLANA_ADDRESS.test(text) || EVM_ADDRESS.test(text) || (NAME.test(text) && !ASKING.test(text) && !message.includes('?')))
    return { kind: 'token', query: text.replace(/^\$/, '') }
  return { kind: 'research' }
}
