// Calls one of Sandworm's agent tools (the ones Claude and Cursor use) as the signed-in user.
import { config } from '#root/config.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

export async function callTool<T>(token: string, name: string, args?: Record<string, unknown>): Promise<T> {
  const client = new Client({ name: 'sandworm-bot', version: '0.1.0' })
  // The skip header keeps the bot's lookups out of the notebook chat history
  await client.connect(new StreamableHTTPClientTransport(new URL(config.sandwormMcpUrl), {
    requestInit: { headers: { 'authorization': `Bearer ${token}`, 'x-sandworm-skip-tool-log': '1' } },
  }))
  try {
    const result = await client.callTool({ name, arguments: args })
    const [{ text }] = result.content as { text: string }[]
    if (result.isError)
      throw new Error(text)
    return JSON.parse(text) as T
  }
  finally {
    await client.close()
  }
}
