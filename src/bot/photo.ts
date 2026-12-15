// A message with its picture on top. Telegram allows 1024 characters under a photo: a longer text follows it as its own message.
import type { Api } from 'grammy'
import { InputFile } from 'grammy'

type Options = NonNullable<Parameters<Api['sendMessage']>[2]>

const CAPTION_LIMIT = 1024

// What Telegram counts: the text once the HTML is read
const shown = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&#?\w+;/g, '_').length

export async function sendWithPicture(api: Api, chatId: number, picture: Uint8Array | null, html: string, options: Options = {}) {
  const quiet = { link_preview_options: { is_disabled: true }, ...options }
  if (!picture)
    return api.sendMessage(chatId, html, quiet)
  const photo = new InputFile(picture, 'sandworm.png')
  if (shown(html) <= CAPTION_LIMIT)
    return api.sendPhoto(chatId, photo, { caption: html, reply_markup: options.reply_markup })
  await api.sendPhoto(chatId, photo)
  return api.sendMessage(chatId, html, quiet)
}
