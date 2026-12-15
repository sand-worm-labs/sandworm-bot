import process from 'node:process'
import { API_CONSTANTS } from 'grammy'
import * as v from 'valibot'

const baseConfigSchema = v.object({
  debug: v.optional(v.pipe(v.string(), v.transform(JSON.parse), v.boolean()), 'false'),
  logLevel: v.optional(v.pipe(v.string(), v.picklist(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent'])), 'info'),
  botToken: v.pipe(v.string(), v.regex(/^\d+:[\w-]+$/, 'Invalid token')),
  coingeckoApiKey: v.pipe(v.string(), v.minLength(1, 'COINGECKO_API_KEY is missing')),
  // postgres://user:password@host:5432/database
  databaseUrl: v.pipe(v.string(), v.minLength(1, 'DATABASE_URL is missing')),
  botAllowedUpdates: v.optional(v.pipe(v.string(), v.transform(JSON.parse), v.array(v.picklist(API_CONSTANTS.ALL_UPDATE_TYPES))), '[]'),
  sandwormUrl: v.optional(v.pipe(v.string(), v.url()), 'https://app.sandwormlab.xyz'),
  sandwormMcpUrl: v.optional(v.pipe(v.string(), v.url()), 'https://mcp.sandwormlab.xyz/mcp'),
  // Where the bot's own small web server listens. In a container, set SERVER_HOST=0.0.0.0.
  serverHost: v.optional(v.string(), '127.0.0.1'),
  serverPort: v.optional(v.pipe(v.string(), v.transform(Number), v.number()), '8787'),
  // OpenRouter models for research in the Sandworm workspace, which Sandworm pays for: a cheap Claude model for a quick
  // answer, the best one for deep research. The workspace's own model (/settings) is never used for them.
  quickModel: v.optional(v.string(), 'anthropic/claude-haiku-5.5'),
  deepModel: v.optional(v.string(), 'anthropic/claude-fable-5.2'),
  // The chat agent, as in Sandworm Stocks: each person gets an OpenRouter key of their own, with free credit, made with the
  // management key. OPENROUTER_API_KEY is a shared key for trying it locally. With neither, typed questions go to Sandworm.
  openrouterManagementKey: v.optional(v.string()),
  openrouterApiKey: v.optional(v.string()),
  // Two models, each among the cheapest that can call tools, paid by the bot on the person's key: one talks with the
  // person, one digs into a question without a notebook. Qwen 3.7 Flash ($0.03/$0.13 per M tokens) and GPT-5 nano
  // ($0.05/$0.40) cost a third to a half of Haiku 5.5 (OpenRouter prices, 2026-12-15).
  chatModel: v.optional(v.string(), 'qwen/qwen3.7-flash'),
  researchModel: v.optional(v.string(), 'openai/gpt-5-nano'),
  // The most tokens one message may use, the chat agent's and its research sub-agents' together. It is the only limit on a
  // message: there is no step count and no clock.
  agentMaxTokens: v.optional(v.pipe(v.string(), v.transform(Number), v.number(), v.minValue(1)), '1000000'),
  // Web search for the agent's research; without it, research reads market data only
  exaApiKey: v.optional(v.string()),
  // Where people are sent when their free AI credit is spent
  discordUrl: v.optional(v.pipe(v.string(), v.url()), 'https://discord.gg/pftQtpcjK2'),
  // Solana's public address works but is rate limited; a provider's address (Helius, Triton, QuickNode) is faster
  solanaRpcUrl: v.optional(v.pipe(v.string(), v.url()), 'https://api.mainnet-beta.solana.com'),
  // How often alerts look: prices and liquidity, large sells, and watched wallets
  alertPriceSeconds: v.optional(v.pipe(v.string(), v.transform(Number), v.number(), v.minValue(30)), '60'),
  alertTradeSeconds: v.optional(v.pipe(v.string(), v.transform(Number), v.number(), v.minValue(60)), '300'),
  alertWalletSeconds: v.optional(v.pipe(v.string(), v.transform(Number), v.number(), v.minValue(30)), '60'),
  botAdmins: v.optional(v.pipe(v.string(), v.transform(JSON.parse), v.array(v.number())), '[]'),
})

const configSchema = v.variant('botMode', [
  // polling config
  v.pipe(
    v.object({
      botMode: v.literal('polling'),
      ...baseConfigSchema.entries,
    }),
    v.transform(input => ({
      ...input,
      isDebug: input.debug,
      isWebhookMode: false as const,
      isPollingMode: true as const,
    })),
  ),
  // webhook config
  v.pipe(
    v.object({
      botMode: v.literal('webhook'),
      ...baseConfigSchema.entries,
      botWebhook: v.pipe(v.string(), v.url()),
      botWebhookSecret: v.pipe(v.string(), v.minLength(12)),
    }),
    v.transform(input => ({
      ...input,
      isDebug: input.debug,
      isWebhookMode: true as const,
      isPollingMode: false as const,
    })),
  ),
])

export type Config = v.InferOutput<typeof configSchema>
export type PollingConfig = v.InferOutput<typeof configSchema['options'][0]>
export type WebhookConfig = v.InferOutput<typeof configSchema['options'][1]>

export function createConfig(input: v.InferInput<typeof configSchema>) {
  return v.parse(configSchema, input)
}

export const config = createConfigFromEnvironment()

function createConfigFromEnvironment() {
  type CamelCase<S extends string> = S extends `${infer P1}_${infer P2}${infer P3}`
    ? `${Lowercase<P1>}${Uppercase<P2>}${CamelCase<P3>}`
    : Lowercase<S>

  type KeysToCamelCase<T> = {
    [K in keyof T as CamelCase<string & K>]: T[K] extends object ? KeysToCamelCase<T[K]> : T[K]
  }

  function toCamelCase(str: string): string {
    return str.toLowerCase().replace(/_([a-z])/g, (_match, p1) => p1.toUpperCase())
  }

  function convertKeysToCamelCase<T>(obj: T): KeysToCamelCase<T> {
    const result: any = {}
    for (const key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        const camelCaseKey = toCamelCase(key)
        result[camelCaseKey] = obj[key]
      }
    }
    return result
  }

  try {
    process.loadEnvFile()
  }
  catch {
    // No .env file found
  }

  try {
    // @ts-expect-error create config from environment variables
    const config = createConfig(convertKeysToCamelCase(process.env))

    return config
  }
  catch (error) {
    throw new Error('Invalid config', {
      cause: error,
    })
  }
}
