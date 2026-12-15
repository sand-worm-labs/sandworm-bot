// Pictures for work that takes a while: one when it starts, one with what it found
import { bars, DIM, fit, frame, H, header, INK, PAD, SOFT, text, W, wrap } from '#root/images/brand.js'

export const RESEARCH_STEPS = ['Question', 'Data', 'Analysis', 'Report']
export const NOTEBOOK_STEPS = ['Queued', 'Running', 'Results', 'Report']

interface Working { label: string, title: string, started: string, steps: string[] }

// The steps ahead, the first one lit, with rings around it like a scan in progress
function pipeline(steps: string[], y: number) {
  const left = PAD + 130
  const gap = (W - 2 * left) / (steps.length - 1)
  const at = (index: number) => left + index * gap
  const rings = [92, 64, 42].map((r, index) =>
    `<circle cx="${at(0)}" cy="${y}" r="${r}" fill="none" stroke="url(#rainbow)" stroke-width="2" opacity="${0.18 + index * 0.2}"/>`).join('')
  const nodes = steps.map((step, index) => {
    const lit = index === 0
    const dot = lit
      ? `<circle cx="${at(index)}" cy="${y}" r="26" fill="${INK}"/><circle cx="${at(index)}" cy="${y}" r="12" fill="#541267"/>`
      : `<circle cx="${at(index)}" cy="${y}" r="20" fill="#2A0D33" stroke="rgba(255,255,255,0.35)" stroke-width="3"/>`
    return dot + text(at(index), y + 70, step, { size: 28, weight: lit ? 600 : 400, fill: lit ? INK : DIM, anchor: 'middle' })
  }).join('')
  return `<line x1="${at(0)}" y1="${y}" x2="${at(steps.length - 1)}" y2="${y}" stroke="rgba(255,255,255,0.16)" stroke-width="6" stroke-linecap="round" stroke-dasharray="2 16"/>
    <line x1="${at(0)}" y1="${y}" x2="${at(0) + gap * 0.55}" y2="${y}" stroke="url(#rainbow)" stroke-width="6" stroke-linecap="round"/>
    ${rings}${nodes}`
}

export function workingPicture({ label, title, started, steps }: Working) {
  return frame(`
    ${header(label, started)}
    ${wrap(title, W - 2 * PAD, 56, 2).map((line, index) => text(PAD, 230 + index * 70, line, { size: 56, weight: 800 })).join('')}
    ${text(PAD, 380, 'You\'ll get a message here when it\'s done', { size: 30, fill: SOFT })}
    ${pipeline(steps, 530)}`)
}

export interface Figure { value: string, label: string }
interface Finding { headline: string, question: string, figures: Figure[], done: string }

// Up to three numbers from the research, each in its own glass tile
function tiles(figures: Figure[], y: number) {
  const gap = 28
  const width = (W - 2 * PAD - gap * (figures.length - 1)) / figures.length
  return figures.map((figure, index) => {
    const x = PAD + index * (width + gap)
    return `<rect x="${x}" y="${y}" width="${width}" height="170" rx="28" fill="rgba(255,255,255,0.06)" stroke="url(#rainbow)" stroke-width="2.5"/>
      ${text(x + 32, y + 88, fit(figure.value, width - 64, 60, 'mono'), { size: 60, weight: 600, font: 'mono', fill: 'url(#rainbow)' })}
      ${text(x + 32, y + 136, fit(figure.label, width - 56, 24), { size: 24, fill: SOFT })}`
  }).join('')
}

export function findingPicture({ headline, question, figures, done }: Finding) {
  const shown = figures.slice(0, 3)
  const lines = wrap(headline || question, W - 2 * PAD, 54, shown.length ? 2 : 4)
  return frame(`
    ${header('Research ready', done)}
    ${lines.map((line, index) => text(PAD, 230 + index * 68, line, { size: 54, weight: 800 })).join('')}
    ${shown.length ? tiles(shown, H - 260) : ''}
    ${!shown.length && headline ? text(PAD, H - 110, fit(question, W - 2 * PAD - 340, 30), { size: 30, fill: DIM }) : ''}
    ${shown.length ? '' : bars(W - PAD - 300, H - 70, 8, 8, { width: 28, gap: 10, low: 24, high: 150 })}`)
}
