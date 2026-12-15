// The user's Sandworm notebooks: listing, running, scheduling and reading results, as the signed-in user
import { config } from '#root/config.js'
import { graphql, post, read, SandwormError } from '#root/sandworm/api.js'
import { callTool } from '#root/sandworm/tool.js'
import { getUser } from '#root/users.js'

export type Runtime = 'CLOUD' | 'BROWSER_DASHBOARD' | 'BROWSER_ANALYSIS'
export interface Notebook { id: string, title: string, runtime: Runtime, updatedAt: string, slug: string | null, publishedAt: string | null }
export interface Workspace { id: string, name: string, assistantModel: string | null }
export interface Schedule { cron: string | null, timezone: string | null, isActive: boolean, nextExecutionAt: string | null }

export interface Cell {
  id: string
  title: string
  state: string
  executedAt?: string
  error?: { message: string }
  outputs?: { type: string, text?: string }[]
}
export interface RunReport { status: 'running' | 'idle', progress?: { completed: number, total: number }, counts: Record<string, number>, cells: Cell[] }

export const notebookUrl = (workspaceId: string, id: string) => `${config.sandwormUrl}/workspace/${workspaceId}/documents/${id}/notebook/edit`

export async function workspaces(token: string) {
  const data = await graphql<{ getUserWorkspaces: Workspace[], getUserWorkspaceInfo: { id: string } }>(
    token,
    'query { getUserWorkspaces { id name assistantModel } getUserWorkspaceInfo { id } }',
  )
  return { list: data.getUserWorkspaces, defaultId: data.getUserWorkspaceInfo.id }
}

// The workspace the bot works in: the one picked here, else the user's Sandworm default
export async function chosenWorkspace(token: string, telegramId: number) {
  const { list, defaultId } = await workspaces(token)
  const picked = (await getUser(telegramId)).workspaceId
  const workspace = list.find(one => one.id === picked) ?? list.find(one => one.id === defaultId) ?? list[0]
  return { workspace, all: list }
}

// `provider` is the id's first part (anthropic), `maker` how Sandworm names it (Anthropic)
export interface Model { id: string, name: string, provider: string, maker: string, input: number | null, output: number | null }
let catalog: { at: number, models: Promise<Model[]> } | undefined

// The models Sandworm offers, in its order, with their price per million tokens, known for an hour
export function models(token: string) {
  if (!catalog || catalog.at < Date.now() - 3_600_000) {
    const perMillion = (price?: string) => (price ? Number(price) * 1e6 : null)
    const list = graphql<{ openRouterModels: { id: string, name: string, details: { pricing?: { prompt?: string, completion?: string } } | null }[] }>(
      token,
      'query { openRouterModels { id name details } }',
    ).then(data => data.openRouterModels.map((model) => {
      // "~google/…" is OpenRouter's always-latest alias of a Google model
      const provider = model.id.split('/')[0].replace(/^~/, '')
      const split = model.name.indexOf(': ')
      const maker = split > 0 ? model.name.slice(0, split) : provider
      const name = split > 0 ? model.name.slice(split + 2) : model.name
      return {
        id: model.id,
        name,
        provider,
        maker,
        input: perMillion(model.details?.pricing?.prompt),
        output: perMillion(model.details?.pricing?.completion),
      }
    }))
    catalog = { at: Date.now(), models: list }
    list.catch(() => (catalog = undefined))
  }
  return catalog.models
}

export async function credits(token: string, workspaceId: string) {
  const { openRouterAccountCredits } = await graphql<{ openRouterAccountCredits: { availableCredits: number, totalCredits: number } }>(
    token,
    'query ($workspaceId: String!) { openRouterAccountCredits(workspaceId: $workspaceId) { availableCredits totalCredits } }',
    { workspaceId },
  )
  return openRouterAccountCredits
}

export async function setModel(token: string, workspaceId: string, model: string) {
  await graphql(token, 'mutation ($workspaceId: String!, $model: String!) { setWorkspaceDefaultAiModel(workspaceId: $workspaceId, model: $model) }', { workspaceId, model })
}

// Live notebooks, most recently edited first
export async function notebooks(token: string, workspaceId: string) {
  const { getWorkspaceDocuments } = await graphql<{ getWorkspaceDocuments: (Notebook & { deletedAt: string | null })[] }>(
    token,
  'query ($workspaceId: String!) { getWorkspaceDocuments(workspaceId: $workspaceId) { id title runtime updatedAt deletedAt slug publishedAt } }',
  { workspaceId },
  )
  return getWorkspaceDocuments
    .filter(notebook => !notebook.deletedAt)
    .map(({ deletedAt: _, ...notebook }) => notebook)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function schedule(token: string, notebookId: string) {
  const { schedules } = await graphql<{ schedules: (Schedule & { id: string })[] }>(
    token,
  'query ($input: ListSchedulesInput!) { schedules(input: $input) { id cron timezone isActive nextExecutionAt } }',
  { input: { documentId: notebookId } },
  )
  return schedules
}

// A notebook gets one schedule: an existing one is changed in place
export async function setSchedule(token: string, workspaceId: string, notebookId: string, cron: string, timezone: string) {
  const [existing] = await schedule(token, notebookId)
  const input = { type: 'CRON', cron, timezone, isActive: true }
  if (existing) {
    await graphql(token, 'mutation ($scheduleId: String!, $input: UpdateScheduleInput!) { updateSchedule(scheduleId: $scheduleId, input: $input) { id } }', { scheduleId: existing.id, input })
    return
  }
  await graphql(token, 'mutation ($workspaceId: String!, $input: CreateScheduleInput!) { createSchedule(workspaceId: $workspaceId, input: $input) { id } }', { workspaceId, input: { ...input, documentId: notebookId } })
}

export async function removeSchedule(token: string, workspaceId: string, notebookId: string) {
  for (const { id } of await schedule(token, notebookId))
    await graphql(token, 'mutation ($input: DeleteScheduleInput!) { deleteSchedule(input: $input) }', { input: { workspaceId, documentId: notebookId, scheduleId: id } })
}

// Starts a run and answers at once; the results are read later
export async function runNotebook(token: string, workspaceId: string, notebookId: string) {
  const response = await post(token, `workspaces/${workspaceId}/documents/${notebookId}/run`, { waitSeconds: 0 })
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: unknown } | null
    throw new SandwormError(response.status, typeof body?.message === 'string' ? body.message : `Sandworm ${response.status} on run`)
  }
}

// waitSeconds holds the answer until a run in progress ends, up to 50 seconds
export function results(token: string, workspaceId: string, notebookId: string, waitSeconds = 0) {
  return read(token, `workspaces/${workspaceId}/documents/${notebookId}/run?waitSeconds=${waitSeconds}`, 'json', (waitSeconds + 20) * 1000) as Promise<RunReport>
}

// A link anyone holding it can read without signing in. It is listed nowhere and cannot be guessed.
export async function shareLink(token: string, notebookId: string, workspaceId: string) {
  const published = await callTool<{ publicUrl?: string }>(token, 'publish_notebook', { notebookId, workspaceId, visibility: 'unlisted' })
  return published.publicUrl ?? null
}

// The link of a notebook that is already published
export function publicUrl(notebook: Pick<Notebook, 'slug' | 'publishedAt'>) {
  return notebook.publishedAt && notebook.slug ? `${config.sandwormUrl}/notebooks/${notebook.slug}` : null
}

// When its cells last ran: the newest result of any cell
export const lastRun = (report: RunReport) => report.cells.map(cell => cell.executedAt ?? '').sort().at(-1) || null

const SUMMARY_HEADING = /short version|takeaway|summary|tl;?dr|key (?:finding|point)|conclusion|what this means|verdict/i

// The notebook's own write-up: the text cell headed like a summary, else its first real paragraph
export async function summary(token: string, workspaceId: string, notebookId: string) {
  const context = await read(token, `yjs_documents/${notebookId}/ai-context?workspaceId=${workspaceId}`, 'text') as string
  const cells = [...context.matchAll(/` MARKDOWN\s+```markdown\n([\s\S]*?)\n```/g)].map(match => match[1].trim())
  const headed = cells.find(cell => SUMMARY_HEADING.test(cell.split('\n')[0]))
  const chosen = headed ?? cells.find(cell => cell.replace(/^#.*$/gm, '').trim().length > 80)
  if (!chosen)
    return null
  const [first, ...rest] = chosen.split('\n')
  return first.startsWith('#') ? { heading: first.replace(/^#+\s*/, ''), body: rest.join('\n').trim() } : { heading: null, body: chosen }
}
