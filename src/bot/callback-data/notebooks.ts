import { createCallbackData } from 'callback-data'

// Short codes keep buttons sent before this naming working
export const NOTEBOOK_ACTION = {
  open: 'o',
  run: 'r',
  results: 'x',
  schedule: 's',
  reports: 'p',
  share: 'share',
} as const

export type NotebookAction = typeof NOTEBOOK_ACTION[keyof typeof NOTEBOOK_ACTION]

export const notebookData = createCallbackData('nb', {
  action: String,
  notebook: String,
})

export const notebooksPageData = createCallbackData('nb-page', {
  page: Number,
})

export const workspacesData = createCallbackData('nb-ws', {})

export const workspaceData = createCallbackData('nb-w', {
  workspace: String,
})

export const reportsOffData = createCallbackData('nb-off', {
  notebook: String,
})

export const scheduleData = createCallbackData('nb-when', {
  choice: String,
  notebook: String,
})

// `notebook` is empty when the time zone is not for a schedule
export const timeZoneData = createCallbackData('tz', {
  index: Number,
  notebook: String,
})

export const changeTimeZoneData = createCallbackData('tz-change', {
  notebook: String,
})
