// Where the agent's models run, and the credit each person starts with

// The AI credit a person starts with, in US dollars, as in Sandworm Stocks. Given once: it is the first limit of their key,
// which never resets.
export const FREE_CREDIT_USD = 0.5

// How a person's key is named on OpenRouter, ahead of their Telegram id
export const KEY_NAME_PREFIX = 'sandworm-bot-user-'

export const OPENROUTER_URL = 'https://openrouter.ai/api/v1'
export const OPENROUTER_KEYS_URL = `${OPENROUTER_URL}/keys`
export const APP_TITLE = 'Sandworm Research'
