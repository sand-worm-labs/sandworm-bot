import type { InlineKeyboard } from 'grammy'
import { noopData } from '#root/bot/callback-data/menu.js'

export interface Pages<T> { items: T[], at: number, pages: number }

// One page of a list, with the page asked for kept inside the list
export function pageOf<T>(list: T[], page: number, size: number): Pages<T> {
  const pages = Math.max(1, Math.ceil(list.length / size))
  const at = Math.min(Math.max(0, page), pages - 1)
  return { items: list.slice(at * size, at * size + size), at, pages }
}

// ‹ 2 / 5 › under a list, when it has more than one page
export function addPager(keyboard: InlineKeyboard, { at, pages }: Pages<unknown>, toPage: (page: number) => string, labels = { back: '‹ Back', next: 'Next ›' }) {
  if (pages < 2)
    return keyboard
  const noop = noopData.pack({})
  return keyboard
    .text(at > 0 ? labels.back : ' ', at > 0 ? toPage(at - 1) : noop)
    .text(`${at + 1} / ${pages}`, noop)
    .text(at < pages - 1 ? labels.next : ' ', at < pages - 1 ? toPage(at + 1) : noop)
    .row()
}
