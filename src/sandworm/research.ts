// Research is a Sandworm chat on its own notebook. Sandworm runs the job; the bot starts it, listens to it and can stop it.
import type { Figure } from '#root/images/research.js'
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

function brief(question: string, quick: boolean) {
  const wallet = SOLANA_ADDRESS.test(question) ? ` ${SOLANA_WALLET}` : ''
  return `${question}

(Sent from Telegram. ${today()}${wallet} ${DEPTH[quick ? 'quick' : 'deep']} Lead with the main finding.)`
}

// Sandworm takes at most 2000 characters a message, and the brief rides along with the question
export const MAX_QUESTION = 2000 - brief('', false).length - SOLANA_WALLET.length - 1

export async function startResearch(token: string, question: string, quick: boolean): Promise<Job> {
  const notebook = await callTool<{ notebookId: string, workspaceId: string, url: string }>(token, 'create_notebook', { title: question.slice(0, 80) })
  // A report needs a strong model; a workspace's everyday pick is often a light one
  const model = quick ? config.quickModel : config.deepModel
  const { createChat } = await graphql<{ createChat: { id: string } }>(
    token,
    'mutation ($input: CreateChatInput!) { createChat(input: $input) { id } }',
    { input: { workspaceId: notebook.workspaceId, documentId: notebook.notebookId, message: brief(question, quick), model } },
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

const STEPS: Record<string, string> = {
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

function take(outcome: Outcome, event: any, onStep: (step: string) => void) {
  if (event.type === 'content_block_delta') {
    if (event.delta.type === 'text_delta')
      outcome.answer += event.delta.text
    // Arrives as "Ran add_cell", after the step is done
    if (event.delta.type === 'thinking_delta')
      onStep(STEPS[String(event.delta.thinking).split(' ')[1]] ?? 'Working')
  }
  if (event.type === 'message_delta') {
    outcome.stopped ||= event.delta.stop_reason === 'cancelled'
    outcome.questions = event.delta.follow_up?.questions.map((question: { text: string }) => question.text)
  }
  if (event.type === 'error')
    outcome.failed = event.error.message
}

// Listens until the job ends. A dropped connection is picked up where it left off, and so is a restart of the bot.
export async function follow(telegramId: number, run: Run, onStep: (step: string) => void, signal: AbortSignal): Promise<Outcome> {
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
        take(outcome, JSON.parse(data), onStep)
      }
    }
    catch {
      signal.throwIfAborted()
    }
    await wait(3000, undefined, { signal })
  }
  return { ...outcome, failed: 'This is taking too long to follow here. Open the notebook to see where it is.' }
}
