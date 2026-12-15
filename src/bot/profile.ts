// What Telegram shows about the bot: its command list and the text seen before pressing Start.
import type { Bot } from '#root/bot/index.js'
import type { Logger } from '#root/logger.js'
import { i18n } from '#root/bot/i18n.js'

const COMMANDS = ['start', 'check', 'trending', 'new', 'ask', 'research', 'reset', 'stop', 'wallet', 'alerts', 'notebooks', 'settings', 'model', 'timezone', 'login', 'logout', 'help']

export async function setProfile(bot: Bot, logger: Logger) {
  try {
    await bot.api.setMyCommands(COMMANDS.map(command => ({ command, description: i18n.t('en', `${command}.description`) })))
    await bot.api.setMyShortDescription(i18n.t('en', 'profile-about'))
    await bot.api.setMyDescription(i18n.t('en', 'profile-description'))
  }
  catch (error) {
    // Telegram limits how often these change; the bot works without them
    logger.warn(error)
  }
}
