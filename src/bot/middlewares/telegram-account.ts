import type { Context } from '#root/bot/context.js'
import type { Middleware } from 'grammy'
import { signInWith } from '#root/bot/handlers/account.js'
import { getAccount } from '#root/sandworm/store.js'

// Everyone has a Sandworm account through their Telegram account, made the first time they write in private
export function telegramAccount(): Middleware<Context> {
  return async (ctx, next) => {
    if (ctx.chat?.type === 'private' && ctx.from && !ctx.from.is_bot && !await getAccount(ctx.from.id))
      await signInWith(ctx, ctx.from)
    return next()
  }
}
