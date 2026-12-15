import type { RuleKey, Rules } from '#root/alerts/rules.js'
import type { Watch } from '#root/alerts/watches.js'
import type { Context } from '#root/bot/context.js'
import { randomBytes } from 'node:crypto'
import { mainPool } from '#root/alerts/engine.js'
import { describe, LIMITS, RULES, TOKEN_RULES, WALLET_RULES } from '#root/alerts/rules.js'
import { countWatches, findWatch, getWatch, muteWatch, removeWatch, saveWatch, watchesOf } from '#root/alerts/watches.js'
import { alertCancelData, alertEditData, alertHintData, alertOptionData, alertRemoveData, alertSaveData } from '#root/bot/callback-data/alerts.js'
import { clock, escape, shortAddress } from '#root/bot/helpers/format.js'
import { tokenInfo } from '#root/market/prices.js'
import { NETWORKS } from '#root/market/token-safety.js'
import { timeZoneOf } from '#root/users.js'
import { movements } from '#root/wallet/solana.js'
import { InlineKeyboard } from 'grammy'

const HOUR_MS = 3_600_000

// A setup card being filled in. Kept for an hour; the saved watch lives in the database.
interface Draft {
  telegramId: number
  kind: Watch['kind']
  network: string
  address: string
  label: string
  rules: Rules
  watchId?: number
  expires: number
}

const drafts = new Map<string, Draft>()

export function watchHeading(watch: Pick<Draft, 'kind' | 'network' | 'label'>) {
  return watch.kind === 'wallet' ? `👛 <b>${escape(watch.label)}</b>` : `<b>${escape(watch.label)}</b> · ${NETWORKS[watch.network]}`
}

function setupText(draft: Draft) {
  const rules = draft.kind === 'token' ? TOKEN_RULES : WALLET_RULES
  return [
    `🔔 <b>${draft.watchId ? 'Change alerts' : 'Alerts'}</b> for ${watchHeading(draft)}`,
    'Pick what to hear about. Tap a level again to turn it off.',
    '',
    ...rules.map(rule => `${RULES[rule].label}: ${RULES[rule].hint.toLowerCase()}`),
  ].join('\n')
}

function setupKeyboard(id: string, draft: Draft) {
  const keyboard = new InlineKeyboard()
  for (const rule of draft.kind === 'token' ? TOKEN_RULES : WALLET_RULES) {
    keyboard.text(RULES[rule].label, alertHintData.pack({ rule }))
    RULES[rule].options.forEach((value, option) => {
      const chosen = draft.rules[rule] === value
      keyboard.text(`${chosen ? '✓ ' : ''}${RULES[rule].option(value)}`, alertOptionData.pack({ draft: id, rule, option }))
    })
    keyboard.row()
  }
  keyboard.text(draft.watchId ? '✅ Save' : '✅ Start watching', alertSaveData.pack({ draft: id })).text('Cancel', alertCancelData.pack({ draft: id }))
  if (draft.watchId)
    keyboard.row().text('🗑 Remove these alerts', alertRemoveData.pack({ draft: id }))
  return keyboard
}

async function openSetup(ctx: Context, target: Omit<Draft, 'rules' | 'expires' | 'telegramId'>) {
  const telegramId = ctx.from!.id
  const existing = await findWatch(telegramId, target.kind, target.network, target.address)
  for (const [key, draft] of drafts) {
    if (draft.expires < Date.now())
      drafts.delete(key)
  }
  const id = randomBytes(5).toString('hex')
  const draft: Draft = { ...target, telegramId, rules: existing?.rules ?? {}, watchId: existing?.id, expires: Date.now() + HOUR_MS }
  drafts.set(id, draft)
  return ctx.reply(setupText(draft), { reply_markup: setupKeyboard(id, draft) })
}

// Only the person who opened the card can fill it in
function draftOf(ctx: Context, id: string) {
  const draft = drafts.get(id)
  return draft && draft.telegramId === ctx.from?.id && draft.expires > Date.now() ? draft : undefined
}

function watchLine(watch: Watch, index: number, timeZone?: string) {
  const mute = watch.mutedUntil > Date.now() ? `\n   🔕 muted until ${clock(watch.mutedUntil, timeZone)}` : ''
  return `${index + 1}. ${watchHeading(watch)}\n   ${describe(watch.rules)}${mute}`
}

export async function showAlerts(ctx: Context) {
  const watches = await watchesOf(ctx.from!.id)
  if (!watches.length)
    return ctx.reply(ctx.t('alerts-empty'))
  const timeZone = await timeZoneOf(ctx.from!.id)
  const keyboard = new InlineKeyboard()
  watches.forEach((watch, index) => keyboard.text(`⚙️ ${index + 1}. ${watch.label}`, alertEditData.pack({ watch: watch.id })))
  const text = [`🔔 <b>Your alerts</b>`, '', ...watches.map((watch, index) => watchLine(watch, index, timeZone)), '', ctx.t('alerts-hint')].join('\n')
  return ctx.reply(text, { reply_markup: keyboard.toFlowed(2) })
}

// Opens the setup card for a token, from a check card or a typed command
export async function watchToken(ctx: Context, network: string, address: string) {
  const info = (await tokenInfo(network, [address])).get(address)
  return openSetup(ctx, { kind: 'token', network, address, label: info?.symbol ?? shortAddress(address) })
}

export function watchWallet(ctx: Context, address: string) {
  return openSetup(ctx, { kind: 'wallet', network: 'solana', address, label: shortAddress(address) })
}

export async function editWatch(ctx: Context, watchId: number) {
  const watch = await getWatch(watchId, ctx.from!.id)
  if (!watch)
    return ctx.reply(ctx.t('alerts-gone'))
  const { kind, network, address, label } = watch
  return openSetup(ctx, { kind, network, address, label })
}

// Tapping a level picks it; tapping it again turns the rule off
export async function pickOption(ctx: Context, id: string, rule: RuleKey, option: number) {
  const draft = draftOf(ctx, id)
  if (!draft)
    return ctx.answerCallbackQuery(ctx.t('alerts-expired'))
  const value = RULES[rule].options[option]
  if (draft.rules[rule] === value)
    delete draft.rules[rule]
  else
    draft.rules[rule] = value
  await ctx.answerCallbackQuery()
  return ctx.editMessageReplyMarkup({ reply_markup: setupKeyboard(id, draft) })
}

export async function saveDraft(ctx: Context, id: string) {
  const draft = draftOf(ctx, id)
  if (!draft)
    return ctx.answerCallbackQuery(ctx.t('alerts-expired'))
  if (!Object.keys(draft.rules).length)
    return ctx.answerCallbackQuery(ctx.t('alerts-pick'))
  await ctx.answerCallbackQuery()
  const telegramId = ctx.from!.id
  if (!draft.watchId && await countWatches(telegramId, draft.kind) >= LIMITS[draft.kind])
    return ctx.reply(ctx.t('alerts-full', { limit: LIMITS[draft.kind] }))
  // A wallet is watched from its newest transaction on; a token's sells are read from its busiest pool
  const cursor = draft.kind === 'wallet' && !draft.watchId ? (await movements(draft.address, { limit: 1 })).newest ?? null : null
  const pool = draft.kind === 'token' ? await mainPool(draft.network, draft.address).catch(() => null) : null
  await saveWatch({ telegramId, kind: draft.kind, network: draft.network, address: draft.address, label: draft.label, pool, rules: draft.rules, cursor })
  drafts.delete(id)
  return ctx.editMessageText(`🔔 Watching ${watchHeading(draft)}\nYou'll hear when ${describe(draft.rules)}.\n\n${ctx.t('alerts-manage')}`)
}

export async function cancelDraft(ctx: Context, id: string) {
  drafts.delete(id)
  await ctx.answerCallbackQuery()
  return ctx.deleteMessage()
}

export async function removeDraftWatch(ctx: Context, id: string) {
  const draft = draftOf(ctx, id)
  await ctx.answerCallbackQuery()
  if (!draft?.watchId)
    return ctx.editMessageText(ctx.t('alerts-expired'))
  await removeWatch(draft.watchId, ctx.from!.id)
  drafts.delete(id)
  return ctx.editMessageText(`🗑 No more alerts for ${watchHeading(draft)}.`)
}

export async function mute(ctx: Context, watchId: number, hours: number) {
  const watch = await getWatch(watchId, ctx.from!.id)
  if (!watch)
    return ctx.answerCallbackQuery(ctx.t('alerts-gone'))
  const until = Date.now() + hours * HOUR_MS
  await muteWatch(watch.id, ctx.from!.id, until)
  return ctx.answerCallbackQuery(`🔕 ${watch.label} muted until ${clock(until, await timeZoneOf(ctx.from!.id))}`)
}
