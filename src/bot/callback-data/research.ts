import { createCallbackData } from 'callback-data'

// `question` is the id of a question kept in memory: Telegram allows 64 bytes here
export const researchOfferData = createCallbackData('research', {
  choice: String,
  question: String,
})

export const researchButtonData = createCallbackData('ask', {
  depth: String,
  question: String,
})

export const stopData = createCallbackData('stop', {})

export const liveUpdatesData = createCallbackData('live', {})
