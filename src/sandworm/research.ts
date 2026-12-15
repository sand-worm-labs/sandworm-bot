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
  quick: 'Give a quick answer: at most 2 cells, and reply in under 120 words.',
  deep: 'Research it properly, then reply in under 250 words. End the reply with a line "HEADLINE: <the main finding, in under 12 words>" and up to three lines "NUMBER: <a figure your cells produced, like $4.2M or 38%> | <what it measures, in at most 4 words>".',
}

function brief(question: string, quick: boolean) {
  return `${question}

(Sent from Telegram. Start with CoinGecko and GeckoTerminal data, and use other sources only where those cannot answer. ${DEPTH[quick ? 'quick' : 'deep']} Lead with the main finding. No tables.)`
}

export async function startResearch(token: string, question: string, quick: boolean): Promise<Job> {
  const notebook = await callTool<{ notebookId: string, workspaceId: string, url: string }>(token, 'create_notebook', { title: question.slice(0, 80) })
  const { getUserWorkspaces } = await graphql<{ getUserWorkspaces: { id: string, assistantModel: string | null }[] }>(token, 'query { getUserWorkspaces { id assistantModel } }')
  // A deep answer uses the model the workspace chose for itself
  const chosen = getUserWorkspaces.find(workspace => workspace.id === notebook.workspaceId)?.assistantModel
  const model = quick ? config.quickModel : chosen || config.deepModel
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

export async function stopResearch(token: string, chatId: string) {
  const response = await post(token, `chat/${chatId}/abort`)
  if (!response.ok)
    throw new Error(`Sandworm ${response.status} on stop`)
}

async function messages(token: string, chatId: string) {
  const { chatMessages } = await graphql<{ chatMessages: { id: string, content: string | null }[] }>(
    token,
    'query ($chatId: String!) { chatMessages(chatId: $chatId) { id content } }',
    { chatId },
  )
  return chatMessages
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
  while (Date.now() - run.startedAt < 15 * 60_000) {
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
