import { config } from '#root/config.js'
import { InlineKeyboard } from 'grammy'

export function openSandworm() {
  return new InlineKeyboard().url('🌐 Open Sandworm', config.sandwormUrl)
}

export function menuKeyboard() {
  return new InlineKeyboard()
    .text('🛡 Check a token', 'menu:check')
    .text('🔬 Research', 'menu:research')
    .row()
    .text('📈 Trending', 'list:trending')
    .text('🆕 New tokens', 'list:new')
    .row()
    .text('👛 Wallets', 'menu:wallet')
    .text('🔔 Alerts', 'menu:alerts')
    .row()
    .text('📓 Notebooks', 'menu:notebooks')
    .text('❓ Help', 'menu:help')
    .row()
    .text('🔐 Sign in', 'login')
    .url('🌐 Open Sandworm', config.sandwormUrl)
}
