// Messages the bot sends on its own, outside any update: alerts and reports
import type { Api } from 'grammy'
import { setTimeout as wait } from 'node:timers/promises'
import { updateUser } from '#root/users.js'
import { GrammyError } from 'grammy'

// Null when the person has blocked the bot: nothing more is sent until they write to it again
export async function notify(api: Api, telegramId: number, text: string, other?: Parameters<Api['sendMessage']>[2]) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await api.sendMessage(telegramId, text, { link_preview_options: { is_disabled: true }, ...other })
    }
    catch (error) {
      if (error instanceof GrammyError && error.error_code === 403) {
        updateUser(telegramId, { blocked: true })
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
