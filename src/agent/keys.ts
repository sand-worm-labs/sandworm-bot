// Each person's own OpenRouter key, as in Sandworm Stocks: made the first time they talk to the agent, with the free credit
// as its limit, so what they use is theirs and stops when it is spent
import { FREE_CREDIT_USD, KEY_NAME_PREFIX, OPENROUTER_KEYS_URL } from '#root/agent/constants/openrouter.js'
import { WEB_TIMEOUT_MS } from '#root/agent/constants/web.js'
import { config } from '#root/config.js'
import { ModelKey } from '#root/db/entities.js'
import { db } from '#root/db/index.js'
import { z } from 'zod'

// The key itself is told once, here, and can't be read again
const createdSchema = z.object({ key: z.string().min(1), data: z.object({ hash: z.string().min(1) }) })

const keys = () => db.getRepository(ModelKey)

function headers(managementKey: string) {
  return { 'Authorization': `Bearer ${managementKey}`, 'Content-Type': 'application/json' }
}

async function createKey(managementKey: string, name: string) {
  const response = await fetch(OPENROUTER_KEYS_URL, {
    method: 'POST',
    headers: headers(managementKey),
    body: JSON.stringify({ name, limit: FREE_CREDIT_USD }),
    signal: AbortSignal.timeout(WEB_TIMEOUT_MS),
  })
  if (!response.ok)
    throw new Error(`OpenRouter would not make a key: ${response.status}`)
  const { key, data } = createdSchema.parse(await response.json())
  return { key, hash: data.hash }
}

async function deleteKey(managementKey: string, hash: string) {
  await fetch(`${OPENROUTER_KEYS_URL}/${hash}`, { method: 'DELETE', headers: headers(managementKey), signal: AbortSignal.timeout(WEB_TIMEOUT_MS) })
}

// Two first messages at once each make a key. The one kept first wins, and the other is removed, so nobody gets the free
// credit twice.
async function makeKey(managementKey: string, telegramId: number) {
  const made = await createKey(managementKey, `${KEY_NAME_PREFIX}${telegramId}`)
  await keys().createQueryBuilder().insert().values({ telegramId, hash: made.hash, key: made.key }).orIgnore().execute()
  const kept = await keys().findOneByOrFail({ telegramId })
  if (kept.hash !== made.hash)
    await deleteKey(managementKey, made.hash).catch(() => {})
  return kept.key
}

// Whether the agent can run at all: with a key per person, or a shared one for trying it out
export const isAgentOn = () => Boolean(config.openrouterManagementKey || config.openrouterApiKey)

// The key this person's AI runs on. Never a shared key in place of theirs: a key that can't be made is an error.
export async function keyFor(telegramId: number): Promise<string> {
  const { openrouterManagementKey, openrouterApiKey } = config
  if (!openrouterManagementKey)
    return openrouterApiKey!
  const kept = await keys().findOneBy({ telegramId })
  return kept?.key ?? makeKey(openrouterManagementKey, telegramId)
}
