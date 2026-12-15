import { createCallbackData } from 'callback-data'

export const checkTokenData = createCallbackData('check', {
  network: String,
  address: String,
})

export const listData = createCallbackData('list', {
  kind: String,
})
