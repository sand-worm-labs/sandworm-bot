// Messages the bot sends on its own, outside any update: alerts and reports
import type { Api } from 'grammy'
import { setTimeout as wait } from 'node:timers/promises'
import { sendWithPicture } from '#root/bot/helpers/reply.js'
import { updateUser } from '#root/users.js'
import { GrammyError } from 'grammy'

// Null when the person has blocked the bot: nothing more is sent until they write to it again. What was sent is kept in
// the conversation like every message, so they can ask the chat agent about an alert or a report.
export async function notify(api: Api, telegramId: number, text: string, other?: Parameters<Api['sendMessage']>[2], picture: Uint8Array | null = null) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await sendWithPicture(api, telegramId, picture, text, other)
    }
    catch (error) {
      if (error instanceof GrammyError && error.error_code === 403) {
        await updateUser(telegramId, { blocked: true })
        return null
      }
      if (error instanceof GrammyError && error.error_code === 429 && attempt < 2) {
        await wait((error.parameters.retry_after ?? 5) * 1000)
        continue
      }
      throw error
    }
  }
}
