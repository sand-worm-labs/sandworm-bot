import { createCallbackData } from 'callback-data'

export const walletData = createCallbackData('wallet', {
  address: String,
  fresh: Boolean,
})
