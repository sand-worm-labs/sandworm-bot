import type { Context } from '#root/bot/context.js'
import path from 'node:path'
import process from 'node:process'
import { I18n } from '@grammyjs/i18n'

export const i18n = new I18n<Context>({
  defaultLocale: 'en',
  directory: path.resolve(process.cwd(), 'locales'),
  useSession: true,
  fluentBundleOptions: {
    useIsolating: false,
  },
})

export const isMultipleLocales = i18n.locales.length > 1

// Text for messages sent outside an update, where there is no ctx.t: research that runs on, alerts, reports
export function translate(key: string, values?: Record<string, string>) {
  return i18n.t('en', key, values)
}
