// The workspace's model and how research keeps you posted, from Telegram
import type { Context } from '#root/bot/context.js'
import type { Model } from '#root/notebooks/api.js'
import { showAccount } from '#root/bot/features/login.js'
import { escape } from '#root/bot/format.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { chosenWorkspace, credits, models, setModel } from '#root/notebooks/api.js'
import { accessToken } from '#root/sandworm/auth.js'
import { getUser, updateUser } from '#root/users.js'
import { Composer, InlineKeyboard } from 'grammy'

// Strong and light models that work with Sandworm's tools; the workspace's own pick is shown too
const CHOICES = [
  'anthropic/claude-sonnet-5.5',
  'anthropic/claude-opus-5.5',
  'anthropic/claude-haiku-5.5',
  'openai/gpt-4.1',
  'google/gemini-3.5-flash',
  'deepseek/deepseek-v3.2',
]

function price(model?: Model) {
  return model?.input === null || model?.input === undefined ? '' : `$${model.input.toFixed(2)} in, $${(model.output ?? 0).toFixed(2)} out per million tokens`
}

async function screen(ctx: Context) {
  const telegramId = ctx.from!.id
  const token = await accessToken(telegramId)
  if (!token)
    return showAccount(ctx, telegramId)
  const { workspace } = await chosenWorkspace(token, telegramId)
  const [catalog, balance] = await Promise.all([models(token), credits(token, workspace.id).catch(() => null)])
  const byId = new Map(catalog.map(model => [model.id, model]))
  const current = workspace.assistantModel ? byId.get(workspace.assistantModel) : undefined
  const quick = byId.get(ctx.config.quickModel)
  const live = (await getUser(telegramId)).liveUpdates

  const lines = [
    `⚙️ <b>Settings</b> · ${escape(workspace.name)}`,
    '',
    `🧠 <b>Model:</b> ${escape(current?.name ?? workspace.assistantModel ?? 'not set')}`,
    current ? `<i>${price(current)}</i>` : null,
    ctx.t('settings-model-note', { quick: escape(quick?.name ?? ctx.config.quickModel) }),
    balance ? `💳 OpenRouter credits: <b>$${balance.availableCredits.toFixed(2)}</b> left of $${balance.totalCredits.toFixed(2)}` : null,
    '',
    `📜 <b>Live updates:</b> ${live ? 'on' : 'off'}`,
    ctx.t('settings-live-note'),
  ].filter(line => line !== null)

  const keyboard = new InlineKeyboard()
  const shown = [...new Set([...(workspace.assistantModel ? [workspace.assistantModel] : []), ...CHOICES])].filter(id => byId.has(id))
  shown.forEach((id, index) => {
    keyboard.text(`${id === workspace.assistantModel ? '✓ ' : ''}${byId.get(id)!.name}`, `model:${CHOICES.indexOf(id)}`)
    if (index % 2)
      keyboard.row()
  })
  keyboard.row().text(live ? '📜 Turn live updates off' : '📜 Turn live updates on', 'settings:live')
  const text = lines.join('\n')
  if (ctx.callbackQuery?.message?.text)
    return ctx.editMessageText(text, { reply_markup: keyboard })
  return ctx.reply(text, { reply_markup: keyboard })
}

async function safely(ctx: Context, work: () => Promise<unknown>) {
  try {
    return await work()
  }
  catch (error) {
    ctx.logger.error(error)
    return ctx.reply(ctx.t('notebooks-error'))
  }
}

const composer = new Composer<Context>()

const feature = composer.chatType('private')

for (const command of ['settings', 'model'])
  feature.command(command, logHandle(`command-${command}`), ctx => safely(ctx, () => screen(ctx)))

feature.callbackQuery('settings', logHandle('settings'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return safely(ctx, () => screen(ctx))
})

feature.callbackQuery('settings:live', logHandle('settings-live'), async (ctx) => {
  await updateUser(ctx.from.id, { liveUpdates: !(await getUser(ctx.from.id)).liveUpdates })
  await ctx.answerCallbackQuery()
  return safely(ctx, () => screen(ctx))
})

// The workspace's own model is not on the list when it is something else; its button re-picks it
feature.callbackQuery(/^model:(-?\d+)$/, logHandle('model'), async (ctx) => {
  const index = Number((ctx.match as RegExpMatchArray)[1])
  return safely(ctx, async () => {
    const token = await accessToken(ctx.from.id)
    if (!token)
      return showAccount(ctx, ctx.from.id)
    const { workspace } = await chosenWorkspace(token, ctx.from.id)
    const model = CHOICES[index] ?? workspace.assistantModel
    if (!model || model === workspace.assistantModel)
      return ctx.answerCallbackQuery()
    await setModel(token, workspace.id, model)
    await ctx.answerCallbackQuery(ctx.t('settings-model-set'))
    return screen(ctx)
  })
})

export { composer as settingsFeature }
