import type { Context } from '#root/bot/context.js'
import { menuData, noopData } from '#root/bot/callback-data/menu.js'
import { changeTimeZoneData, notebookData, notebooksPageData, reportsOffData, scheduleData, timeZoneData, workspaceData, workspacesData } from '#root/bot/callback-data/notebooks.js'
import { askZone, chooseRunTime, notebookAction, pickWorkspace, setZone, showNotebooks, showWorkspaces } from '#root/bot/handlers/notebooks.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { removeReport } from '#root/notebooks/reports.js'
import { ZONES } from '#root/notebooks/schedules.js'
import { Composer } from 'grammy'

const composer = new Composer<Context>()

const feature = composer.chatType('private')

feature.command('notebooks', logHandle('command-notebooks'), ctx => showNotebooks(ctx))

feature.command('timezone', logHandle('command-timezone'), ctx => askZone(ctx))

feature.callbackQuery(noopData.filter(), ctx => ctx.answerCallbackQuery())

feature.callbackQuery(menuData.filter({ choice: 'notebooks' }), logHandle('menu-notebooks'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return showNotebooks(ctx)
})

feature.callbackQuery(notebooksPageData.filter(), logHandle('notebooks-page'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return showNotebooks(ctx, notebooksPageData.unpack(ctx.callbackQuery.data).page)
})

feature.callbackQuery(workspacesData.filter(), logHandle('notebooks-workspaces'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return showWorkspaces(ctx)
})

feature.callbackQuery(workspaceData.filter(), logHandle('notebooks-workspace'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return pickWorkspace(ctx, workspaceData.unpack(ctx.callbackQuery.data).workspace)
})

feature.callbackQuery(notebookData.filter(), logHandle('notebook'), async (ctx) => {
  const { action, notebook } = notebookData.unpack(ctx.callbackQuery.data)
  await ctx.answerCallbackQuery()
  if (await notebookAction(ctx, action, notebook) === false)
    return ctx.reply(ctx.t('button-expired'))
})

feature.callbackQuery(reportsOffData.filter(), logHandle('notebook-reports-off'), async (ctx) => {
  await removeReport(ctx.from.id, reportsOffData.unpack(ctx.callbackQuery.data).notebook)
  await ctx.answerCallbackQuery(ctx.t('notebooks-reports-off'))
  return ctx.editMessageReplyMarkup()
})

feature.callbackQuery(scheduleData.filter(), logHandle('notebook-schedule'), async (ctx) => {
  const { choice, notebook } = scheduleData.unpack(ctx.callbackQuery.data)
  await ctx.answerCallbackQuery()
  return chooseRunTime(ctx, choice, notebook)
})

feature.callbackQuery(changeTimeZoneData.filter(), async (ctx) => {
  await ctx.answerCallbackQuery()
  return askZone(ctx, changeTimeZoneData.unpack(ctx.callbackQuery.data).notebook)
})

feature.callbackQuery(timeZoneData.filter(), logHandle('timezone'), async (ctx) => {
  const { index, notebook } = timeZoneData.unpack(ctx.callbackQuery.data)
  await ctx.answerCallbackQuery()
  ctx.session.scheduleFor = notebook || undefined
  return setZone(ctx, ZONES[index] ?? 'UTC')
})

export { composer as notebooksFeature }
