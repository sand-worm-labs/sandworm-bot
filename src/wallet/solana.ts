// Reads Solana itself. Works on the public network address; a provider's address (SOLANA_RPC_URL) makes it faster and less limited.
import { setTimeout as wait } from 'node:timers/promises'
import { config } from '#root/config.js'

export const SOL = 'So11111111111111111111111111111111111111112'
const TOKEN_PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']
// Below this, a change in SOL is fees and account rent, not a trade
const DUST_SOL = 0.005

const PUBLIC_RPC = 'https://api.mainnet-beta.solana.com'
// The public address allows about 40 transaction reads in 10 seconds; a provider allows far more
const SPACING_MS = config.solanaRpcUrl === PUBLIC_RPC ? 260 : 20
let nextSlot = 0
let id = 0

async function slot() {
  const at = Math.max(Date.now(), nextSlot)
  nextSlot = at + SPACING_MS
  await wait(Math.max(0, at - Date.now()))
}

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    await slot()
    const response = await fetch(config.solanaRpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
      signal: AbortSignal.timeout(20_000),
    })
    const busy = response.status === 429 || response.status >= 500
    if (busy && attempt < 5) {
      const asked = Number(response.headers.get('retry-after'))
      await wait(asked > 0 ? asked * 1000 : 1000 * 2 ** attempt)
      continue
    }
    if (!response.ok)
      throw new Error(`Solana ${response.status} on ${method}`)
    const body = await response.json() as { result: T, error?: { message: string } }
    if (body.error)
      throw new Error(`Solana: ${body.error.message}`)
    return body.result
  }
}

// Runs work on every item, a few at a time, keeping the order
async function inBatches<T, R>(items: T[], size: number, work: (item: T) => Promise<R>) {
  const results: R[] = []
  for (let start = 0; start < items.length; start += size)
    results.push(...await Promise.all(items.slice(start, start + size).map(work)))
  return results
}

// A token's mint account belongs to a token program; a wallet does not
export async function isMint(address: string) {
  const { value } = await rpc<{ value: { owner: string, data: { parsed?: { type?: string } } } | null }>(
    'getAccountInfo',
    [address, { encoding: 'jsonParsed' }],
  )
  return Boolean(value && TOKEN_PROGRAMS.includes(value.owner) && value.data.parsed?.type === 'mint')
}

export async function holdings(owner: string) {
  const [{ value: lamports }, ...programs] = await Promise.all([
    rpc<{ value: number }>('getBalance', [owner]),
    ...TOKEN_PROGRAMS.map(programId => rpc<{ value: { account: { data: { parsed: { info: { mint: string, tokenAmount: { uiAmount: number | null } } } } } }[] }>(
      'getTokenAccountsByOwner',
      [owner, { programId }, { encoding: 'jsonParsed' }],
    )),
  ])
  const amounts = new Map<string, number>()
  for (const { value } of programs) {
    for (const { account } of value) {
      const { mint, tokenAmount } = account.data.parsed.info
      if (tokenAmount.uiAmount)
        amounts.set(mint, (amounts.get(mint) ?? 0) + tokenAmount.uiAmount)
    }
  }
  return { sol: lamports / 1e9, tokens: amounts }
}

interface Balance { owner?: string, mint: string, uiTokenAmount: { uiAmountString?: string } }
interface Transaction {
  blockTime: number | null
  meta: { err: unknown, fee: number, preBalances: number[], postBalances: number[], preTokenBalances?: Balance[], postTokenBalances?: Balance[] } | null
  transaction: { message: { accountKeys: { pubkey: string }[] } }
}

// What one transaction did to the wallet: each token's change, with SOL and wrapped SOL counted together under SOL
export interface Movement { signature: string, time: number, changes: Map<string, number> }

function movement(owner: string, signature: string, tx: Transaction): Movement | null {
  if (!tx.meta || tx.meta.err || !tx.blockTime)
    return null
  const changes = new Map<string, number>()
  const add = (mint: string, amount: number) => changes.set(mint, (changes.get(mint) ?? 0) + amount)
  for (const [balances, sign] of [[tx.meta.preTokenBalances, -1], [tx.meta.postTokenBalances, 1]] as const) {
    for (const balance of balances ?? []) {
      if (balance.owner === owner)
        add(balance.mint, sign * Number(balance.uiTokenAmount.uiAmountString ?? 0))
    }
  }
  const index = tx.transaction.message.accountKeys.findIndex(key => key.pubkey === owner)
  if (index >= 0) {
    // The fee is the network's, not part of the trade
    const fee = index === 0 ? tx.meta.fee : 0
    add(SOL, (tx.meta.postBalances[index] - tx.meta.preBalances[index] + fee) / 1e9)
  }
  for (const [mint, amount] of changes) {
    const dust = mint === SOL ? Math.abs(amount) < DUST_SOL : Math.abs(amount) < 1e-9
    if (dust)
      changes.delete(mint)
  }
  return changes.size ? { signature, time: tx.blockTime, changes } : null
}

// The wallet's latest transactions after `since` (a signature), newest first
export async function movements(owner: string, options: { limit: number, since?: string }) {
  const signatures = await rpc<{ signature: string, err: unknown }[]>(
    'getSignaturesForAddress',
    [owner, { limit: options.limit, ...(options.since ? { until: options.since } : {}) }],
  )
  const ok = signatures.filter(entry => !entry.err).map(entry => entry.signature)
  const found = await inBatches(ok, 4, async (signature) => {
    const tx = await rpc<Transaction | null>('getTransaction', [signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }])
    return tx && movement(owner, signature, tx)
  })
  return { newest: signatures[0]?.signature, list: found.filter(item => item !== null) }
}
