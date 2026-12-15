import { listData } from '#root/bot/callback-data/check.js'
import { menuData } from '#root/bot/callback-data/menu.js'
import { settingsData } from '#root/bot/callback-data/settings.js'
import { config } from '#root/config.js'
import { InlineKeyboard } from 'grammy'

const menu = (choice: string) => menuData.pack({ choice })

export function menuKeyboard() {
  return new InlineKeyboard()
    .text('🛡 Check a token', menu('check'))
    .text('🔬 Research', menu('research'))
    .row()
    .text('📈 Trending', listData.pack({ kind: 'trending' }))
    .text('🆕 New tokens', listData.pack({ kind: 'new' }))
    .row()
    .text('👛 Wallets', menu('wallet'))
    .text('🔔 Alerts', menu('alerts'))
    .row()
    .text('📓 Notebooks', menu('notebooks'))
    .text('❓ Help', menu('help'))
    .row()
    .text('⚙️ Settings', settingsData.pack({}))
    .url('🌐 Open Sandworm', config.sandwormUrl)
}
