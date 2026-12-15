import { createCallbackData } from 'callback-data'

export const menuData = createCallbackData('menu', {
  choice: String,
})

// A button that only labels, like a page number
export const noopData = createCallbackData('noop', {})
