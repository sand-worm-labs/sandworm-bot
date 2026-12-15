// A message with its picture on top. Telegram allows 1024 characters under a photo: a longer text follows it as its own message.
import type { Context } from '#root/bot/context.js'
import type { Api, InlineKeyboard } from 'grammy'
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

// Slow work for a typed message: a note goes out at once, so nobody waits in silence, and is removed once the answer is
// sent. `clear` removes it sooner, when the work hands over to a screen with its own note. Button presses get none.
export async function withNote<T>(ctx: Context, note: string, work: (clear: () => Promise<void>) => Promise<T>) {
  const sent = ctx.message ? await ctx.reply(note) : undefined
  const clear = async () => {
    if (sent)
      await ctx.api.deleteMessage(sent.chat.id, sent.message_id).catch(() => {})
  }
  try {
    return await work(clear)
  }
  finally {
    await clear()
  }
}

// A screen opened from a button replaces the message the button was on, so moving around keeps one message.
// Only a text message can be edited into text; anything else gets a new message.
export function replyOrEdit(ctx: Context, text: string, keyboard: InlineKeyboard) {
  const options = { reply_markup: keyboard, link_preview_options: { is_disabled: true } }
  if (ctx.callbackQuery?.message?.text)
    return ctx.editMessageText(text, options)
  return ctx.reply(text, options)
}
