import { createCallbackData } from 'callback-data'

export const watchTokenData = createCallbackData('alert', {
  network: String,
  address: String,
})

export const watchWalletData = createCallbackData('wwatch', {
  address: String,
})

// The setup card: `draft` names the card being filled in
export const alertHintData = createCallbackData('ahint', {
  rule: String,
})

export const alertOptionData = createCallbackData('aset', {
  draft: String,
  rule: String,
  option: Number,
})

export const alertSaveData = createCallbackData('asave', {
  draft: String,
})

export const alertCancelData = createCallbackData('acancel', {
  draft: String,
})

export const alertRemoveData = createCallbackData('adel', {
  draft: String,
})

// A saved watch
export const alertEditData = createCallbackData('aedit', {
  watch: Number,
})

export const alertMuteData = createCallbackData('amute', {
  watch: Number,
  hours: Number,
})
