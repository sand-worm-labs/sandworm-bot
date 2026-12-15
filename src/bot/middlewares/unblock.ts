import type { Context } from '#root/bot/context.js'
import type { Middleware } from 'grammy'
import { getUser, updateUser } from '#root/users.js'

// Writing to the bot again undoes a block, so alerts and reports start again
export function unblock(): Middleware<Context> {
  return async (ctx, next) => {
    if (ctx.from && (await getUser(ctx.from.id)).blocked)
      await updateUser(ctx.from.id, { blocked: false })
    return next()
  }
}
