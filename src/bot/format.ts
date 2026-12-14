// Turns the agent's markdown into the little HTML Telegram accepts.
import { escape } from '#root/bot/features/check.js'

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
