// Research is a Sandworm chat on its own notebook. Sandworm runs the job; the bot starts it, listens to it and can stop it.
import type { Figure } from '#root/images/research.js'
import type { Workspace } from '#root/notebooks/api.js'
import type { Run, Thread } from '#root/sandworm/store.js'
import { setTimeout as wait } from 'node:timers/promises'
import { config } from '#root/config.js'
import { graphql, post } from '#root/sandworm/api.js'
import { accessToken } from '#root/sandworm/auth.js'
import { callTool } from '#root/sandworm/tool.js'

export type Job = Thread & { messageId: string }

export interface Outcome {
  answer: string
  stopped?: boolean
  failed?: string
  questions?: string[]
}

const DEPTH = {
  quick: 'Give a quick answer: at most 2 cells, and reply in under 120 words, no tables.',
  // The notebook is the report people open from Telegram; only the chat reply is kept short
  deep: 'Build the notebook as a report in the style of Sandworm\'s published reports, for a reader who is not an analyst: the question as the title with its short answer, kpi_row of 3 or 4 headline numbers, "The short version" bullets, then a section per question with numbers in bold, a chart and a "What to look for" line, then what it means and how to read the numbers. Hide the fetch cells in the published report. Use the best data for each question: chain SQL for on-chain activity, CoinGecko or GeckoTerminal for prices and pools; if a SQL source fails (out of credits, quota, outage), rebuild that cell from public APIs. Then reply in chat in under 250 words, no tables, ending with a line "HEADLINE: <the main finding, in under 12 words>" and up to three lines "NUMBER: <a figure your cells produced, like $4.2M or 38%> | <what it measures, in at most 4 words>".',
}

// CoinGecko has no wallet data, and Sandworm's wallet tools cover EVM chains: a Solana wallet is read from the chain itself
const SOLANA_WALLET = 'For the Solana wallet, read the chain itself in a python cell, no API key needed: POST JSON-RPC to https://api.mainnet-beta.solana.com (getTokenAccountsByOwner for holdings, getSignaturesForAddress then getTransaction for its swaps, a few calls at a time), and price tokens with https://lite-api.jup.ag/price/v3?ids=<mints>. Do not use Nansen unless the workspace already has NANSEN_API_KEY.'

const SOLANA_ADDRESS = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/

// "yesterday" in the question means the day before this, in UTC
function today() {
  const now = new Date()
  const yesterday = new Date(now.getTime() - 86_400_000)
  return `Today is ${now.toISOString().slice(0, 10)} (UTC), so yesterday was ${yesterday.toISOString().slice(0, 10)}.`
}

// Asked again, a report is rebuilt in the notebook it already has
const UPDATE = 'This notebook already holds the report on this question. Update it in place with today\'s data: re-run its cells, fix any that fail, and refresh the numbers, charts and write-up. Do not build a second copy of the report.'

function brief(question: string, quick: boolean, updating: boolean) {
  const wallet = SOLANA_ADDRESS.test(question) ? ` ${SOLANA_WALLET}` : ''
  const update = updating ? ` ${UPDATE}` : ''
  return `${question}

(Sent from Telegram. ${today()}${wallet}${update} ${DEPTH[quick ? 'quick' : 'deep']} Lead with the main finding.)`
}

// Sandworm takes at most 2000 characters a message, and the brief rides along with the question
export const MAX_QUESTION = 2000 - brief('', false, true).length - SOLANA_WALLET.length - 1

// The notebook research goes in, when it is not a new one
export interface Notebook { notebookId: string, workspaceId: string, url: string }

// Sandworm's answer when a kept notebook was deleted
export const isGone = (error: unknown) => error instanceof Error && /document not found/i.test(error.message)

function createNotebook(token: string, title: string, workspace: Workspace) {
  return callTool<Notebook>(token, 'create_notebook', { title: title.slice(0, 80), workspaceId: workspace.id })
}

// Research in its own new notebook, or in `kept`. A quick answer in a kept notebook is a new question there, not an update.
export async function startResearch(token: string, question: string, quick: boolean, workspace: Workspace, kept?: Notebook, title = question): Promise<Job & Notebook> {
  const notebook = kept ?? await createNotebook(token, title, workspace)
  // The bot's own models, whatever the workspace is set to: a cheap one for a quick answer, the best for deep research
  const model = quick ? config.quickModel : config.deepModel
  const { createChat } = await graphql<{ createChat: { id: string } }>(
    token,
    'mutation ($input: CreateChatInput!) { createChat(input: $input) { id } }',
    { input: { workspaceId: notebook.workspaceId, documentId: notebook.notebookId, message: brief(question, quick, Boolean(kept) && !quick), model } },
  )
  const [asked] = await messages(token, createChat.id)
  return { chatId: createChat.id, messageId: asked.id, url: notebook.url, model, notebookId: notebook.notebookId, workspaceId: notebook.workspaceId }
}

// The HEADLINE and NUMBER lines come out of the text and into the picture. Markdown around them is tolerated.
const TAGGED = /^[\s*_`>-]*(HEADLINE|NUMBER)[*_`]*\s*:(.+)$/i
const bare = (text: string) => text.replace(/[*_`]/g, '').trim()

export function highlights(answer: string) {
  let headline = ''
  const figures: Figure[] = []
  const kept: string[] = []
  for (const line of answer.split('\n')) {
    const tagged = line.match(TAGGED)
    if (!tagged) {
      kept.push(line)
      continue
    }
    if (tagged[1].toUpperCase() === 'HEADLINE')
      headline = bare(tagged[2])
    const [value, label = ''] = tagged[2].split('|').map(bare)
    if (tagged[1].toUpperCase() === 'NUMBER' && value && figures.length < 3)
      figures.push({ value, label })
  }
  return { text: kept.join('\n').trim(), headline, figures }
}

export async function askMore(token: string, thread: Thread, question: string): Promise<Job> {
  const { sendMessage } = await graphql<{ sendMessage: { id: string } }>(
    token,
    'mutation ($input: SendMessageInput!) { sendMessage(input: $input) { id } }',
    { input: { chatId: thread.chatId, content: question, model: thread.model } },
  )
  return { ...thread, messageId: sendMessage.id }
}

// What Sandworm says when it stops at its own step or token limit with work left
const CUT_SHORT = /ask me to continue|ran out of steps|say "continue"|stopped before i could finish/i

export function cutShort(outcome: Outcome) {
  return !outcome.stopped && !outcome.failed && CUT_SHORT.test(outcome.answer)
}

export const CARRY_ON = 'Continue from where you stopped. Do not redo cells that already ran: build what is left of the report and its write-up, then reply.'

export async function stopResearch(token: string, chatId: string) {
  const response = await post(token, `chat/${chatId}/abort`)
  if (!response.ok)
    throw new Error(`Sandworm ${response.status} on stop`)
}

async function messages(token: string, chatId: string) {
  const { chatMessages } = await graphql<{ chatMessages: { id: string, content: string | null, role: string }[] }>(
    token,
    'query ($chatId: String!) { chatMessages(chatId: $chatId) { id content role } }',
    { chatId },
  )
  return chatMessages
}

// Someone wrote in the same chat in Sandworm, which stops the bot's run there and carries on with theirs
export async function continuedElsewhere(token: string, run: Run) {
  const all = await messages(token, run.chatId)
  const asked = all.findIndex(message => message.id === run.messageId)
  return asked >= 0 && all.slice(asked + 1).some(message => message.role === 'user')
}

async function* events(body: ReadableStream<Uint8Array>) {
  const decoder = new TextDecoder()
  let buffer = ''
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true })
    const blocks = buffer.split('\n\n')
    buffer = blocks.pop() ?? ''
    for (const block of blocks) {
      const data = block.match(/^data: (.*)$/m)?.[1]
      if (data)
        yield { name: block.match(/^event: (.*)$/m)?.[1], data }
    }
  }
}

// What the agent did, as it streams in: a tool it used, a cell it wrote, or something it said
export type Activity =
  | { kind: 'tool', name: string, ms?: number }
  | { kind: 'cell', action: 'created' | 'edited', title: string }
  | { kind: 'text', text: string }

export const STEPS: Record<string, string> = {
  get_notebook: 'Reading the notebook',
  search_tools: 'Looking for data',
  list_data_sources: 'Looking for data',
  get_data_source_schema: 'Looking for data',
  web_search: 'Searching the web',
  web_read: 'Reading a page',
  add_cell: 'Writing the analysis',
  update_cell: 'Refining the analysis',
  run_notebook: 'Running it',
  get_run_results: 'Reading the results',
}

function take(outcome: Outcome, event: any, onActivity: (activity: Activity) => void) {
  if (event.type === 'content_block_delta') {
    const { delta } = event
    if (delta.type === 'text_delta') {
      outcome.answer += delta.text
      onActivity({ kind: 'text', text: delta.text })
    }
    // Arrives as "Ran add_cell", after the step is done
    if (delta.type === 'thinking_delta')
      onActivity({ kind: 'tool', name: String(delta.thinking).split(' ')[1] ?? '', ms: delta.duration_ms })
    if (delta.type === 'block_action_delta' && delta.block_title)
      onActivity({ kind: 'cell', action: delta.action === 'edited' ? 'edited' : 'created', title: String(delta.block_title) })
  }
  if (event.type === 'message_delta') {
    outcome.stopped ||= event.delta.stop_reason === 'cancelled'
    outcome.questions = event.delta.follow_up?.questions.map((question: { text: string }) => question.text)
  }
  if (event.type === 'error')
    outcome.failed = chatFailure(String(event.error?.message ?? ''))
}

const FAILURES: [RegExp, string][] = [
  [/402|insufficient|credits|payment/i, `🪫 The AI credit for research is used up. Join our Discord to get more: ${config.discordUrl}`],
  [/401|unauthori[sz]ed|invalid api key|bad key/i, 'Sandworm could not use this workspace\'s AI key. Check it in Sandworm (workspace settings, AI).'],
  [/429|rate.?limit|overloaded|503|529/i, 'The AI model is busy right now. Try again in a few minutes.'],
  [/context.?length|too many tokens|maximum context|prompt is too long/i, 'The conversation got too long for the model. Ask again as a new question.'],
  [/not a valid model|model.*not found|no endpoints/i, 'The research model is not available right now. Try again later.'],
  [/timed? ?out|deadline/i, 'Sandworm took too long to answer. What it built is in the notebook.'],
]

// The AI service sends its raw exception; this is what a person reads instead
export function chatFailure(message: string) {
  const plain = FAILURES.find(([pattern]) => pattern.test(message))?.[1]
  const first = message.split('\n').find(line => line.trim())?.trim().slice(0, 160)
  return plain ?? (first ? `Sandworm hit an error: ${first}` : 'Sandworm could not finish.')
}

// Listens until the job ends. A dropped connection is picked up where it left off, and so is a restart of the bot.
export async function follow(telegramId: number, run: Run, onActivity: (activity: Activity) => void, signal: AbortSignal): Promise<Outcome> {
  const outcome: Outcome = { answer: '' }
  let seen = 0
  const began = Date.now()
  while (Date.now() - began < 15 * 60_000) {
    const token = await accessToken(telegramId)
    if (!token)
      return { ...outcome, failed: 'You signed out, so the bot stopped listening.' }
    try {
      const response = await post(token, `chat/${run.chatId}/${run.messageId}/stream?after=${seen}`, undefined, signal)
      if (!response.ok || !response.body)
        throw new Error(`Sandworm ${response.status} on stream`)
      for await (const { name, data } of events(response.body)) {
        // Says only that the job is running
        if (name === 'turn')
          continue
        if (data === '[DONE]' || data === '[ERROR]') {
          if (data === '[ERROR]')
            outcome.failed ??= 'Sandworm could not finish.'
          // Finished while nobody was listening: the answer is saved with the chat
          if (!outcome.answer && !outcome.failed && !outcome.stopped) {
            const all = await messages(token, run.chatId)
            outcome.answer = all[all.findIndex(message => message.id === run.messageId) + 1]?.content ?? ''
          }
          return outcome
        }
        seen++
        take(outcome, JSON.parse(data), onActivity)
      }
    }
    catch {
      signal.throwIfAborted()
    }
    await wait(3000, undefined, { signal })
  }
  return { ...outcome, failed: 'This is taking too long to follow here. Open the notebook to see where it is.' }
}
