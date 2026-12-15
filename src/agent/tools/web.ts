// Web search through Exa: news and the open web, and reading one page. Exa no longer reaches posts on X; news articles
// quote the ones that matter. The key goes in a header, so it is never
// in an address or an error.
import type { Turn } from '#root/agent/tools/tool.js'
import { EXA_PAGE_CHARS, EXA_RESULT_CHARS, EXA_RESULTS, EXA_URL, WEB_TIMEOUT_MS } from '#root/agent/constants/web.js'
import { tool } from '#root/agent/tools/tool.js'
import { config } from '#root/config.js'
import { z } from 'zod'

interface Result { url: string, title?: string | null, publishedDate?: string | null, author?: string | null, text?: string | null }

// Exa's category for each kind of search; the web has none
const CATEGORIES = { news: 'news', web: undefined } as const

async function exa(path: string, body: object): Promise<Result[]> {
  const response = await fetch(`${EXA_URL}${path}`, {
    method: 'POST',
    headers: { 'x-api-key': config.exaApiKey!, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(WEB_TIMEOUT_MS),
  })
  if (!response.ok)
    throw new Error(`Exa answered ${response.status}`)
  return (await response.json() as { results: Result[] }).results
}

// Each result with its address and date, which the agent gives as the source
const brief = ({ url, title, publishedDate, author, text }: Result) => ({ title: title ?? url, url, date: publishedDate?.slice(0, 10) ?? 'no date given', author, text })

export const canSearch = () => Boolean(config.exaApiKey)

// Only when there is a key for it: see canSearch
export function webTools(turn: Turn) {
  return {
    web_search: tool(turn, {
      id: 'web_search',
      description: 'Search the news, or the whole web (project sites, docs, forums, exchange announcements). Gives each result\'s title, address, date and the start of its text. Use `days` to keep to recent results.',
      input: z.object({ query: z.string().min(1), kind: z.enum(['news', 'web']), days: z.number().int().min(1).max(365).optional() }),
      run: async ({ query, kind, days }) => {
        const since = days ? new Date(Date.now() - days * 86_400_000).toISOString() : undefined
        const results = await exa('/search', {
          query,
          numResults: EXA_RESULTS,
          category: CATEGORIES[kind],
          startPublishedDate: since,
          contents: { text: { maxCharacters: EXA_RESULT_CHARS } },
        })
        return results.length ? results.map(brief) : 'Nothing was found. Try other words.'
      },
    }),
    read_page: tool(turn, {
      id: 'read_page',
      description: 'Read one web page and get its text.',
      input: z.object({ url: z.url({ protocol: /^https?$/ }) }),
      run: async ({ url }) => {
        const [page] = await exa('/contents', { urls: [url], text: { maxCharacters: EXA_PAGE_CHARS } })
        return page?.text ? brief(page) : 'That page could not be read. Say so, and don\'t guess what it says.'
      },
    }),
  }
}
