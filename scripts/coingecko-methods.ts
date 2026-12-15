// Writes src/agent/coingecko-methods.ts: every method of CoinGecko's SDK, which the research model's code calls through
// CoinGecko's MCP server, with what it gives. The route is left out: the method's name spells it. Read from the installed SDK, so run it again after upgrading
// @coingecko/coingecko-mcp: npm run coingecko:methods
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'

const require = createRequire(import.meta.url)
const SDK = path.dirname(require.resolve('@coingecko/coingecko-typescript'))
const RESOURCES = path.join(SDK, 'resources')
const OUTPUT = path.resolve(import.meta.dirname, '../src/agent/coingecko-methods.ts')
// Past this a description is cut, so the list stays short enough to give the model on every research
const MAX_SUMMARY_CHARS = 80

interface Method { call: string, summary: string }

const camel = (name: string) => name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())

// "To query all the supported coins with price..." becomes "all the supported coins with price..."
function summarize(doc: string) {
  const text = doc.split('\n').map(line => line.replace(/^\s*\*\s?/, '').trim()).filter(Boolean).join(' ')
  const plain = text.replace(/^To (query|get|monitor|check|obtain|retrieve|fetch)\s+/i, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  return plain.length > MAX_SUMMARY_CHARS ? `${plain.slice(0, MAX_SUMMARY_CHARS - 1)}…` : plain
}

// "id, query = {}, options" becomes "id, query?"
function argumentsOf(signature: string) {
  return signature
    .split(',')
    .map(part => part.trim())
    .filter(part => part && part !== 'options')
    .map(part => part.includes('=') ? `${part.split('=')[0]!.trim()}?` : part)
    .join(', ')
}

// Each method of one resource file that calls a route: its doc comment, its name and its arguments
function methodsIn(file: string, chain: string[]): Method[] {
  const source = fs.readFileSync(file, 'utf8')
  return source.split('/**').slice(1).flatMap((chunk) => {
    const [doc = '', code = ''] = chunk.split('*/')
    const method = code.match(/^\s*(\w+)\(([^)]*)\)\s*\{/)
    const isRoute = code.includes('_client.get(')
    if (!method || !isRoute)
      return []
    const call = `${chain.join('.')}.${method[1]}(${argumentsOf(method[2]!)})`
    return [{ call, summary: summarize(doc) }]
  })
}

// resources/coins/market-chart.js is client.coins.marketChart, and resources/coins/coins.js is client.coins itself
function walk(folder: string, chain: string[]): Method[] {
  return fs.readdirSync(folder).sort().flatMap((entry) => {
    const entryPath = path.join(folder, entry)
    if (fs.statSync(entryPath).isDirectory())
      return walk(entryPath, [...chain, camel(entry)])
    if (!entry.endsWith('.js') || entry === 'index.js' || entry === 'shared.js')
      return []
    const name = camel(entry.replace(/\.js$/, ''))
    const isFolderItself = chain.at(-1) === name
    return methodsIn(entryPath, isFolderItself ? chain : [...chain, name])
  })
}

const quote = (text: string) => `'${text.replace(/\\/g, '\\\\').replace(/'/g, '\\\'')}'`

const methods = walk(RESOURCES, []).sort((a, b) => a.call.localeCompare(b.call))
const lines = methods.map(({ call, summary }) => `  ${quote(`${call}: ${summary}`)},`)
// Its package.json isn't exported, so it is read from beside the SDK
const { version } = JSON.parse(fs.readFileSync(path.join(SDK, 'package.json'), 'utf8')) as { version: string }
const file = [
  `// Written by scripts/coingecko-methods.ts from CoinGecko's SDK ${version}: every method there is, ${methods.length} of them, each called on`,
  '// `client`. Don\'t edit by hand.',
  'export const COINGECKO_METHODS = [',
  ...lines,
  ']',
  '',
].join('\n')
fs.writeFileSync(OUTPUT, file)
console.log(`Wrote ${methods.length} CoinGecko methods to ${path.relative(process.cwd(), OUTPUT)}`)
