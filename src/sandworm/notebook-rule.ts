// When research makes a Sandworm notebook, and when it doesn't. Every notebook the bot's research uses is picked here.
//
// - A quick answer never makes one: the chat agent answers it, or, without the agent, Sandworm answers it in the one
//   notebook each person keeps for quick answers.
// - A report makes one only after the person confirms it on the research card (offerResearch), whatever started it.
// - The same question asked again updates the notebook its report is already in, instead of making another.
import type { Workspace } from '#root/notebooks/api.js'
import type { Job, Notebook } from '#root/sandworm/research.js'
import { ResearchNotebook } from '#root/db/entities.js'
import { db } from '#root/db/index.js'
import { isGone, startResearch } from '#root/sandworm/research.js'

// Where quick answers from Sandworm go. The key can't be a question's: questionKey keeps letters and digits only.
const QUICK = { key: '*quick', title: 'Quick answers from Telegram' }

const notebooks = () => db.getRepository(ResearchNotebook)

// Questions that differ only in case, spacing or punctuation are the same question
export function questionKey(question: string) {
  return question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

// The notebook a question's report is already in, if it has one
export function reportFor(telegramId: number, question: string) {
  return notebooks().findOneBy({ telegramId, question: questionKey(question) })
}

// Starts research in the notebook the rule picks, and remembers it. A kept notebook stays in the workspace it was made
// in; a deleted one is made again.
export async function startByRule(token: string, telegramId: number, question: string, quick: boolean, workspace: Workspace): Promise<Job & Notebook> {
  const { key, title } = quick ? QUICK : { key: questionKey(question), title: question }
  const kept = await notebooks().findOneBy({ telegramId, question: key }) ?? undefined
  const job = await startResearch(token, question, quick, workspace, kept, title).catch((error) => {
    if (!kept || !isGone(error))
      throw error
    return startResearch(token, question, quick, workspace, undefined, title)
  })
  const { notebookId, workspaceId, url } = job
  await notebooks().upsert({ telegramId, question: key, notebookId, workspaceId, url, updatedAt: Date.now() }, ['telegramId', 'question'])
  return job
}
