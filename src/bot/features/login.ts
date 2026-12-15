import type { Context } from '#root/bot/context.js'
import { signInWith as signInTelegram } from '#root/bot/handlers/account.js'
import { escape } from '#root/bot/helpers/format.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import type { TelegramPerson } from '#root/sandworm/auth.js'
import { accessToken, finish, signInLink, signOut, TICKET, unfinished } from '#root/sandworm/auth.js'
import { getAccount } from '#root/sandworm/store.js'
import { callTool } from '#root/sandworm/tool.js'
import { Composer, InlineKeyboard } from 'grammy'

export async function showAccount(ctx: Context, telegramId: number) {
  try {
    const token = await accessToken(telegramId)
    if (!token) {
      const local = new URL(ctx.config.signInUrl).protocol === 'http:'
      const text = [ctx.t('login-start'), local ? ctx.t('login-local') : ''].join('\n\n')
      const keyboard = new InlineKeyboard().url('🔐 Sign in to Sandworm', await signInLink(telegramId))
      return await ctx.reply(text, { reply_markup: keyboard })
    }
    const workspaces = await callTool<{ name: string, isDefault: boolean }[]>(token, 'list_workspaces')
    const workspace = escape((workspaces.find(one => one.isDefault) ?? workspaces[0])?.name ?? 'none')
    if ((await getAccount(telegramId))?.via === 'telegram') {
      const keyboard = new InlineKeyboard().url('🔗 Use my Sandworm account', await signInLink(telegramId))
      return await ctx.reply(ctx.t('login-telegram', { workspace }), { reply_markup: keyboard })
    }
    const keyboard = new InlineKeyboard().text('↩️ Use my Telegram account', 'logout')
    return await ctx.reply(ctx.t('login-done', { workspace }), { reply_markup: keyboard })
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

// Everyone has a Sandworm account through their Telegram account, made the first time they write
// Leaves the person's own Sandworm account for the one their Telegram account signs in to
async function backToTelegram(ctx: Context & { from: TelegramPerson }) {
  await signOut(ctx.from.id)
  await signInTelegram(ctx, ctx.from)
  return ctx.reply(ctx.t('logout-done'))
}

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

feature.command('logout', logHandle('command-logout'), ctx => backToTelegram(ctx))

feature.callbackQuery('logout', logHandle('logout'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return backToTelegram(ctx)
})

export { composer as loginFeature }
