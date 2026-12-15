// Turns the agent's markdown into the little HTML Telegram accepts.
// Names and text written by strangers go out as HTML
export const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

// What a message says once its HTML is read: for keeping it in the conversation the chat agent reads
export function plain(html: string) {
  return html.replace(/<[^>]+>/g, '').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
}

export function toHtml(markdown: string) {
  return escape(markdown.length > 3000 ? `${markdown.slice(0, 3000)}…` : markdown)
    .replace(/^#{1,6} (.*)$/gm, (_match, title: string) => `<b>${title.replaceAll('**', '')}</b>`)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)"]+)\)/g, '<a href="$2">$1</a>')
}

export function duration(since: number) {
  const seconds = Math.round((Date.now() - since) / 1000)
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

export function ago(unixSeconds: number) {
  const minutes = Math.max(0, Math.round((Date.now() / 1000 - unixSeconds) / 60))
  if (minutes < 1)
    return 'just now'
  if (minutes < 60)
    return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  return hours < 48 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`
}

// 12.4K, 1.2M, 0.00001790: short, but small prices keep their digits
export function quantity(value: number) {
  const units: [number, string][] = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]
  const unit = units.find(([limit]) => Math.abs(value) >= limit)
  if (unit)
    return `${(value / unit[0]).toFixed(1).replace(/\.0$/, '')}${unit[1]}`
  return value.toLocaleString('en-US', { maximumSignificantDigits: 4, maximumFractionDigits: 12 })
}

// Dollars: $373, $12.4K, and cents only under a dollar
export function usd(value: number) {
  if (Math.abs(value) >= 1000 || Math.abs(value) < 1)
    return `$${quantity(value)}`
  return `$${Math.round(value)}`
}

// 0.124 is 12%, 0.031 is 3.1%
export const percent = (fraction: number) => `${Math.abs(fraction * 100).toFixed(Math.abs(fraction) < 0.1 ? 1 : 0)}%`

export const signed = (fraction: number) => `${fraction >= 0 ? '+' : '−'}${percent(fraction)}`

export const shortAddress = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`

// A time of day in the person's zone, with the day when it is not today
export function clock(ms: number, timeZone = 'UTC') {
  const day = (value: number) => new Intl.DateTimeFormat('en-GB', { timeZone, dateStyle: 'short' }).format(value)
  const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' }).format(ms)
  const zone = timeZone === 'UTC' ? ' UTC' : ''
  return `${day(ms) === day(Date.now()) ? time : `${new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', day: 'numeric', month: 'short' }).format(ms)} ${time}`}${zone}`
}

// How long ago, as a stretch of time: 40 minutes, 3 hours, 2 days
export function span(unixSeconds: number) {
  const minutes = Math.max(1, Math.round((Date.now() / 1000 - unixSeconds) / 60))
  const [count, unit] = minutes < 90 ? [minutes, 'minute'] : minutes < 48 * 60 ? [Math.round(minutes / 60), 'hour'] : [Math.round(minutes / 1440), 'day']
  return `${count} ${unit}${count === 1 ? '' : 's'}`
}
