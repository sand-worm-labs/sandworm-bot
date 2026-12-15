import type { Context } from '#root/bot/context.js'
import type { TelegramPerson } from '#root/sandworm/auth.js'
import { escape } from '#root/bot/helpers/format.js'
import { SandwormError } from '#root/sandworm/api.js'
import { accessToken, signInWithTelegram } from '#root/sandworm/auth.js'

// After Sandworm turns down a Telegram sign-in (down, or not set up there yet), messages go on without one for a while
const RETRY_AFTER_MS = 5 * 60_000
let telegramSignInPausedUntil = 0

export async function signInWith(ctx: Context, person: TelegramPerson) {
  if (Date.now() < telegramSignInPausedUntil)
    return
  try {
    await signInWithTelegram(person)
  }
  catch (error) {
    telegramSignInPausedUntil = Date.now() + RETRY_AFTER_MS
    ctx.logger.warn({ err: error }, 'Telegram sign-in to Sandworm failed')
  }
}

// No account yet means Sandworm could not be reached when this person wrote
export function accountUnavailable(ctx: Context) {
  return ctx.reply(ctx.t('account-unavailable'))
}

// Runs work that needs Sandworm, and says plainly when Sandworm refuses
export async function withAccount(ctx: Context, work: (token: string) => Promise<unknown>) {
  const token = await accessToken(ctx.from!.id)
  if (!token)
    return accountUnavailable(ctx)
  try {
    return await work(token)
  }
  catch (error) {
    ctx.logger.error(error)
    const said = error instanceof SandwormError && error.status < 500 ? escape(error.message) : ctx.t('sandworm-error')
    return ctx.reply(said)
  }
}
