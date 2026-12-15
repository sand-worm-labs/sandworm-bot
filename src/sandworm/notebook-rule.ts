// When research makes a Sandworm notebook, and when it doesn't. Every notebook the bot's research uses is picked here.
//
// - A notebook is made only for a report, after the person confirms it on the research card (offerResearch).
// - The same question asked again updates the notebook its report is already in, instead of making another.
import type { Workspace } from '#root/notebooks/api.js'
import type { Job, Notebook } from '#root/sandworm/research.js'
import { ResearchNotebook } from '#root/db/entities.js'
import { db } from '#root/db/index.js'
import { isGone, startResearch } from '#root/sandworm/research.js'

const notebooks = () => db.getRepository(ResearchNotebook)

// Questions that differ only in case, spacing or punctuation are the same question
export function questionKey(question: string) {
  return question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

// The notebook a question's report is already in, if it has one
export function reportFor(telegramId: number, question: string) {
  return notebooks().findOneBy({ telegramId, question: questionKey(question) })
}

// Starts a confirmed report in its existing notebook, or creates one for a first report.
export async function startByRule(token: string, telegramId: number, question: string, workspace: Workspace): Promise<Job & Notebook> {
  const key = questionKey(question)
  const title = question
  const kept = await notebooks().findOneBy({ telegramId, question: key }) ?? undefined
  const job = await startResearch(token, question, workspace, kept, title).catch((error) => {
    if (!kept || !isGone(error))
      throw error
    return startResearch(token, question, workspace, undefined, title)
  })
  const { notebookId, workspaceId, url } = job
  await notebooks().upsert({ telegramId, question: key, notebookId, workspaceId, url, updatedAt: Date.now() }, ['telegramId', 'question'])
  return job
}
