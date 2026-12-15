// The look of Sandworm's own app: deep plum, soft violet and yellow glows, the rainbow edge, white pills
import { readFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'

export const W = 1200
export const H = 675
export const PAD = 72

export const INK = '#FFFFFF'
export const SOFT = '#DCCFEA'
export const DIM = '#A08DB5'
const PILL = '#FEFEFF'
const PILL_INK = '#1A1A1A'

const RAINBOW: [number, string][] = [[0, '#6368FF'], [0.154, '#CBECFF'], [0.25, '#7BFF42'], [0.428, '#2DB2FF'], [0.611, '#FF0000'], [0.817, '#DED757'], [1, '#FF00E1']]
const stops = RAINBOW.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`).join('')

// The logo's own shapes, so it stays sharp at any size
const LOGO = readFileSync(path.resolve(process.cwd(), 'assets/logo.svg'), 'utf8').replace(/^<svg[^>]*>|<\/svg>\s*$/g, '')

export const esc = (text: string) => text.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`)

type Font = 'sans' | 'mono'
const FAMILY: Record<Font, string> = { sans: 'Hanken Grotesk', mono: 'Azeret Mono' }

// Close enough to size pills and cut long names; both faces are near these widths
export const textWidth = (text: string, size: number, font: Font = 'sans') => text.length * size * (font === 'mono' ? 0.6 : 0.54)

interface TextStyle { size: number, weight?: 400 | 600 | 800, font?: Font, fill?: string, anchor?: 'start' | 'middle' | 'end' }

export function text(x: number, y: number, content: string, { size, weight = 400, font = 'sans', fill = INK, anchor = 'start' }: TextStyle) {
  return `<text x="${x}" y="${y}" font-family="${FAMILY[font]}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(content)}</text>`
}

// Cut to fit, with an ellipsis, at a word break when there is one near the end
export function fit(content: string, width: number, size: number, font: Font = 'sans') {
  const most = Math.floor(width / (size * (font === 'mono' ? 0.6 : 0.54)))
  if (content.length <= most)
    return content
  const cut = content.slice(0, Math.max(1, most - 1))
  const space = cut.lastIndexOf(' ')
  return `${(space > cut.length * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:-]+$/, '')}…`
}

// Words into at most `lines` lines of `width`
export function wrap(content: string, width: number, size: number, lines: number) {
  const result: string[] = []
  for (const word of content.split(/\s+/)) {
    const last = result.at(-1)
    if (last !== undefined && textWidth(`${last} ${word}`, size) <= width)
      result[result.length - 1] = `${last} ${word}`
    else
      result.push(word)
  }
  const kept = result.slice(0, lines)
  if (result.length > lines)
    kept[lines - 1] = fit(`${kept[lines - 1]} ${result[lines]}`, width - size, size)
  return kept
}

// A white pill with the rainbow edge, like the app's chips. Returns its width so pills can be laid in a row.
export function pill(x: number, y: number, label: string, size = 28) {
  const width = textWidth(label, size) + size * 1.4
  const height = size * 1.75
  const svg = `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${height / 2}" fill="${PILL}" stroke="url(#rainbow)" stroke-width="2.5"/>${
    text(x + width / 2, y + height * 0.68, label, { size, weight: 600, fill: PILL_INK, anchor: 'middle' })}`
  return { svg, width }
}

export function pills(x: number, y: number, labels: string[], size = 28) {
  let at = x
  return labels.map((label) => {
    const made = pill(at, y, label, size)
    at += made.width + size * 0.6
    return made.svg
  }).join('')
}

export function logo(x: number, y: number, size: number) {
  // fill="none" as on the file's own root, or its outline ring paints over the face
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 133 133" fill="none">${LOGO}</svg>`
}

// Rising bars like the app's growth mark: `filled` of them in the rainbow, the rest faint
// The rainbow runs across the whole group, so each bar takes one colour of it, as on the app's chart
function across(id: string, from: number, to: number) {
  return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${from}" y1="0" x2="${to}" y2="0">${stops}</linearGradient>`
}

export function bars(x: number, bottom: number, count: number, filled: number, { width = 30, gap = 10, low = 40, high = 260 } = {}) {
  const id = `bars${x}`
  const columns = Array.from({ length: count }, (_, index) => {
    const height = low + (high - low) * (index / Math.max(1, count - 1)) ** 1.6
    const fill = index < filled ? `url(#${id})` : 'rgba(255,255,255,0.1)'
    return `<rect x="${x + index * (width + gap)}" y="${bottom - height}" width="${width}" height="${height}" rx="5" fill="${fill}"/>`
  }).join('')
  return `${across(id, x, x + count * (width + gap))}${columns}`
}

// Horizontal bars sharing one scale: a longer bar shows more of the rainbow
export function rowBars(x: number, full: number, rows: { y: number, share: number }[], height = 28) {
  const id = `rows${x}`
  return across(id, x, x + full) + rows.map(({ y, share }) =>
    `<rect x="${x}" y="${y}" width="${Math.max(height / 2, share * full)}" height="${height}" rx="6" fill="url(#${id})"/>`).join('')
}

// A line through the values, drawn like the app's rising stroke
export function line(values: number[], box: { x: number, y: number, width: number, height: number }) {
  const low = Math.min(...values)
  const span = Math.max(...values) - low || 1
  const points = values.map((value, index) => [
    box.x + (box.width * index) / Math.max(1, values.length - 1),
    box.y + box.height - ((value - low) / span) * box.height,
  ])
  const d = points.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  const [endX, endY] = points.at(-1)!
  return `<path d="${d}" fill="none" stroke="url(#rainbow)" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<circle cx="${endX}" cy="${endY}" r="14" fill="${INK}"/><circle cx="${endX}" cy="${endY}" r="7" fill="#541267"/>`
}

const GLOWS = {
  // Card: the plum gradient with a violet glow, like the app's chart cards
  card: `<rect width="${W}" height="${H}" fill="url(#plum)"/>
    <ellipse cx="${W * 0.82}" cy="${H * 0.1}" rx="420" ry="300" fill="#4B2BB3" opacity="0.75" filter="url(#blur)"/>
    <ellipse cx="${W * 0.1}" cy="${H * 1.05}" rx="380" ry="180" fill="#6B2FA8" opacity="0.5" filter="url(#blur)"/>`,
  // Welcome: the sign-in screen's light, a pale yellow band between violet
  welcome: `<rect width="${W}" height="${H}" fill="#06040A"/>
    <ellipse cx="${W / 2}" cy="${H * 0.05}" rx="${W * 0.6}" ry="190" fill="#6B35C0" filter="url(#blur)"/>
    <ellipse cx="0" cy="${H * 0.45}" rx="190" ry="240" fill="#2B3A6B" filter="url(#blur)"/>
    <ellipse cx="${W}" cy="${H * 0.45}" rx="190" ry="240" fill="#2B3A6B" filter="url(#blur)"/>
    <ellipse cx="${W / 2}" cy="${H * 0.42}" rx="${W * 0.36}" ry="120" fill="#F5F09A" filter="url(#blur)"/>
    <ellipse cx="${W / 2}" cy="${H * 0.42}" rx="${W * 0.22}" ry="60" fill="#FBF6B8" filter="url(#blur)"/>
    <ellipse cx="${W / 2}" cy="${H * 1.02}" rx="${W * 0.55}" ry="140" fill="#5A2DA8" opacity="0.7" filter="url(#blur)"/>`,
}

// A whole picture: background, the rainbow edge, and the body on top
export function frame(body: string, background: keyof typeof GLOWS = 'card') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="plum" x1="0" y1="0" x2="0.45" y2="1"><stop stop-color="#541267"/><stop offset="1" stop-color="#1A051F"/></linearGradient>
    <linearGradient id="rainbow" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${W}" y2="${H * 0.4}">${stops}</linearGradient>
    <filter id="blur" filterUnits="userSpaceOnUse" x="-${W}" y="-${H}" width="${W * 3}" height="${H * 3}"><feGaussianBlur stdDeviation="80"/></filter>
  </defs>
  ${GLOWS[background]}
  <rect x="6" y="6" width="${W - 12}" height="${H - 12}" rx="44" fill="none" stroke="url(#rainbow)" stroke-width="6" opacity="0.9"/>
  ${body}
</svg>`
}

// The line every card starts with: the logo, what this is, and where
export function header(label: string, place?: string) {
  const name = text(PAD + 66, PAD + 38, label, { size: 30, weight: 600, fill: SOFT })
  return `${logo(PAD, PAD, 52)}${name}${place ? pill(PAD + 82 + textWidth(label, 30), PAD + 1, place, 24).svg : ''}`
}

export function footer(note: string) {
  return text(W - PAD, H - PAD + 10, note, { size: 24, fill: DIM, anchor: 'end' })
}
