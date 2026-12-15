import { createCallbackData } from 'callback-data'

// A reply the chat agent offered, sent as if typed. `said` is the id of its text kept in memory: Telegram allows 64 bytes.
export const agentReplyData = createCallbackData('say', {
  said: String,
})
