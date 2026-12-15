// The workspace's model and how research keeps you posted, from Telegram. The models offered are Sandworm's own list.
import type { Context } from '#root/bot/context.js'
import type { Model } from '#root/notebooks/api.js'
import { modelButton, providerModelsData, providersData, settingsData, settingsLiveData } from '#root/bot/callback-data/settings.js'
import { withAccount } from '#root/bot/handlers/account.js'
import { escape } from '#root/bot/helpers/format.js'
import { replyOrEdit } from '#root/bot/helpers/reply.js'
import { addPager, pageOf } from '#root/bot/keyboards/pager.js'
import { chosenWorkspace, credits, models, setModel } from '#root/notebooks/api.js'
import { getUser, updateUser } from '#root/users.js'
import { InlineKeyboard } from 'grammy'

const PROVIDERS_PAGE = 12
const MODELS_PAGE = 8

function price(model?: Model) {
  return model?.input === null || model?.input === undefined ? '' : `$${model.input.toFixed(2)} in, $${(model.output ?? 0).toFixed(2)} out per million tokens`
}

const short = (amount: number | null) => (amount === null ? '?' : amount === 0 ? 'free' : `$${amount < 1 ? amount.toFixed(2) : amount.toFixed(amount < 10 ? 1 : 0)}`)

async function screen(ctx: Context, token: string) {
  const telegramId = ctx.from!.id
  const { workspace } = await chosenWorkspace(token, telegramId)
  const [catalog, balance] = await Promise.all([models(token), credits(token, workspace.id).catch(() => null)])
  const current = catalog.find(model => model.id === workspace.assistantModel)
  const nameOf = (id: string) => escape(catalog.find(model => model.id === id)?.name ?? id)
  const live = (await getUser(telegramId)).liveUpdates

  const lines = [
    `⚙️ <b>Settings</b> · ${escape(workspace.name)}`,
    '',
    `🧠 <b>Model:</b> ${escape(current?.name ?? workspace.assistantModel ?? 'not set')}`,
    current ? `<i>${price(current)}</i>` : null,
    ctx.t('settings-model-note', { deep: nameOf(ctx.config.deepModel), quick: nameOf(ctx.config.quickModel) }),
    balance ? `💳 OpenRouter credits: <b>$${balance.availableCredits.toFixed(2)}</b> left of $${balance.totalCredits.toFixed(2)}` : null,
    '',
    `📜 <b>Live updates:</b> ${live ? 'on' : 'off'}`,
    ctx.t('settings-live-note'),
  ].filter(line => line !== null)

  const keyboard = new InlineKeyboard()
    .text('🧠 Change model', providersData.pack({ page: 0 }))
    .row()
    .text(live ? '📜 Turn live updates off' : '📜 Turn live updates on', settingsLiveData.pack({}))
  return replyOrEdit(ctx, lines.join('\n'), keyboard)
}

// Makers with the most models first, each named as Sandworm first names it (it writes both "qwen" and "Qwen")
function makersOf(catalog: Model[]) {
  const makers = new Map<string, { name: string, count: number }>()
  for (const { provider, maker } of catalog)
    makers.set(provider, { name: makers.get(provider)?.name ?? maker, count: (makers.get(provider)?.count ?? 0) + 1 })
  return [...makers].map(([provider, { name, count }]) => ({ provider, name, count })).sort((a, b) => b.count - a.count)
}

async function providersScreen(ctx: Context, token: string, page: number) {
  const { workspace } = await chosenWorkspace(token, ctx.from!.id)
  const catalog = await models(token)
  const current = catalog.find(model => model.id === workspace.assistantModel)
  const shown = pageOf(makersOf(catalog), page, PROVIDERS_PAGE)

  const keyboard = new InlineKeyboard()
  shown.items.forEach(({ provider, name, count }, index) => {
    const mark = provider === current?.provider ? '✓ ' : ''
    keyboard.text(`${mark}${name} (${count})`, providerModelsData.pack({ provider, page: 0 }))
    if (index % 2)
      keyboard.row()
  })
  keyboard.row()
  addPager(keyboard, shown, at => providersData.pack({ page: at }))
  keyboard.text('‹ Settings', settingsData.pack({}))
  const text = [ctx.t('settings-models-title', { count: catalog.length }), ctx.t('settings-models-note')].join('\n')
  return replyOrEdit(ctx, text, keyboard)
}

async function providerModelsScreen(ctx: Context, token: string, provider: string, page: number) {
  const { workspace } = await chosenWorkspace(token, ctx.from!.id)
  const list = (await models(token)).filter(model => model.provider === provider)
  if (!list.length)
    return providersScreen(ctx, token, 0)
  const shown = pageOf(list, page, MODELS_PAGE)

  const keyboard = new InlineKeyboard()
  for (const model of shown.items) {
    const mark = model.id === workspace.assistantModel ? '✓ ' : ''
    keyboard.text(`${mark}${model.name} · ${short(model.input)}/${short(model.output)}`, modelButton(model.id)).row()
  }
  addPager(keyboard, shown, at => providerModelsData.pack({ provider, page: at }))
  keyboard.text('‹ All makers', providersData.pack({ page: 0 }))
  const text = [`🧠 <b>${escape(list[0].maker)}</b>`, ctx.t('settings-models-price')].join('\n')
  return replyOrEdit(ctx, text, keyboard)
}

export function showSettings(ctx: Context) {
  return withAccount(ctx, token => screen(ctx, token))
}

export function showProviders(ctx: Context, page: number) {
  return withAccount(ctx, token => providersScreen(ctx, token, page))
}

export function showProviderModels(ctx: Context, provider: string, page: number) {
  return withAccount(ctx, token => providerModelsScreen(ctx, token, provider, page))
}

export async function toggleLiveUpdates(ctx: Context) {
  await updateUser(ctx.from!.id, { liveUpdates: !(await getUser(ctx.from!.id)).liveUpdates })
  return showSettings(ctx)
}

// Only a model still on Sandworm's list is set
export function pickModel(ctx: Context, id: string) {
  return withAccount(ctx, async (token) => {
    const { workspace } = await chosenWorkspace(token, ctx.from!.id)
    if (id === workspace.assistantModel)
      return ctx.answerCallbackQuery()
    if (!(await models(token)).some(model => model.id === id))
      return ctx.answerCallbackQuery(ctx.t('button-expired'))
    await setModel(token, workspace.id, id)
    await ctx.answerCallbackQuery(ctx.t('settings-model-set'))
    return screen(ctx, token)
  })
}
