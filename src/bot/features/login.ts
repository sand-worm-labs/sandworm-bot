import type { Context } from '#root/bot/context.js'
import { escape } from '#root/bot/features/check.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { accessToken, finish, signInLink, signOut, TICKET, unfinished } from '#root/sandworm/auth.js'
import { callTool } from '#root/sandworm/tool.js'
import { Composer, InlineKeyboard } from 'grammy'

export async function showAccount(ctx: Context, telegramId: number) {
  ctx.chatAction = 'typing'
  try {
    const token = await accessToken(telegramId)
    if (!token) {
      const local = new URL(ctx.config.signInUrl).protocol === 'http:'
      const text = [ctx.t('login-start'), local ? ctx.t('login-local') : ''].join('\n\n')
      const keyboard = new InlineKeyboard().url('🔐 Sign in to Sandworm', await signInLink(telegramId))
      return await ctx.reply(text, { reply_markup: keyboard })
    }
    const workspaces = await callTool<{ name: string, isDefault: boolean }[]>(token, 'list_workspaces')
    const workspace = workspaces.find(one => one.isDefault) ?? workspaces[0]
    const keyboard = new InlineKeyboard().text('🚪 Sign out', 'logout')
    return await ctx.reply(ctx.t('login-done', { workspace: escape(workspace?.name ?? 'none') }), { reply_markup: keyboard })
  }
  catch (error) {
    ctx.logger.error(error)
    return ctx.reply(ctx.t('login-error'))
  }
}

async function complete(ctx: Context, telegramId: number, ticket: string) {
  try {
    if (!await finish(ticket, telegramId))
      return ctx.reply(ctx.t('login-failed'))
  }
  catch (error) {
    ctx.logger.error(error)
    return ctx.reply(ctx.t('login-error'))
  }
  return showAccount(ctx, telegramId)
}

const composer = new Composer<Context>()

const feature = composer.chatType('private')

// The sign-in page hands over "/start in_<ticket>". Some Telegram apps drop the part after /start.
feature.command('start', (ctx, next) => {
  if (ctx.match.startsWith(TICKET))
    return complete(ctx, ctx.from.id, ctx.match.slice(TICKET.length))
  if (unfinished(ctx.from.id))
    return ctx.reply(ctx.t('login-unfinished'))
  return next()
})

// The ticket pasted without the /start
feature.hears(new RegExp(`^${TICKET}([\\w-]{43})$`), ctx => complete(ctx, ctx.from.id, (ctx.match as RegExpMatchArray)[1]))

feature.command('login', logHandle('command-login'), ctx => showAccount(ctx, ctx.from.id))

feature.callbackQuery('login', logHandle('login'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return showAccount(ctx, ctx.from.id)
})

feature.command('logout', logHandle('command-logout'), (ctx) => {
  signOut(ctx.from.id)
  return ctx.reply(ctx.t('logout-done'))
})

feature.callbackQuery('logout', logHandle('logout'), async (ctx) => {
  await ctx.answerCallbackQuery()
  signOut(ctx.from.id)
  return ctx.reply(ctx.t('logout-done'))
})

export { composer as loginFeature }
