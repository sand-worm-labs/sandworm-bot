// CoinGecko's own MCP server, run beside the bot with our key, for research. It covers CoinGecko's whole API (coins,
// exchanges, categories, NFTs, on-chain pools, trades and holders) with two tools: one searches its docs, the other runs
// TypeScript against its SDK in a Deno sandbox that can reach only CoinGecko. Too open for the cheap chat model, which
// keeps the fixed tools; the research model writes the code.
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import { config } from '#root/config.js'
import { raceAbort } from '#root/agent/abort.js'
import { logger } from '#root/logger.js'
import { MCPClient } from '@mastra/mcp'

const require = createRequire(import.meta.url)
const SERVER = require.resolve('@coingecko/coingecko-mcp/index.js')
// Deno comes as a package; its command sits in the bot's own node_modules/.bin
const BINARIES = path.resolve(path.dirname(require.resolve('deno/package.json')), '..', '.bin')

let client: MCPClient | undefined
let tools: Promise<Record<string, object>> | undefined

function connect() {
  client = new MCPClient({
    id: 'coingecko',
    servers: {
      coingecko: {
        command: process.execPath,
        args: [SERVER],
        env: {
          COINGECKO_PRO_API_KEY: config.coingeckoApiKey,
          COINGECKO_ENVIRONMENT: 'pro',
          PATH: `${BINARIES}${path.delimiter}${process.env.PATH ?? ''}`,
        },
      },
    },
  })
  return client.listTools()
}

// Its tools, connected once and kept. None when the server can't start: research then reads the fixed tools only.
export async function coingeckoMcpTools(signal?: AbortSignal): Promise<Record<string, object>> {
  tools ??= connect()
  const connecting = tools
  try {
    return await raceAbort(connecting, signal)
  }
  catch (error) {
    logger.warn({ error: error instanceof Error ? error.message : String(error) }, 'CoinGecko MCP server did not start')
    if (tools === connecting) {
      tools = undefined
      await client?.disconnect().catch(() => {})
    }
    return {}
  }
}

export async function closeCoingeckoMcp() {
  await client?.disconnect().catch(() => {})
}
