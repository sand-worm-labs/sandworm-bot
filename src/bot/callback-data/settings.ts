import { createCallbackData } from 'callback-data'

export const settingsData = createCallbackData('settings', {})

export const settingsLiveData = createCallbackData('settings-live', {})

// A page of the model makers in Sandworm's model list
export const providersData = createCallbackData('model-makers', {
  page: Number,
})

// A page of one maker's models
export const providerModelsData = createCallbackData('model-list', {
  provider: String,
  page: Number,
})

// The model picked, by its id, so the button means the same model however Sandworm's list changes
export const modelData = createCallbackData('model-id', {
  id: String,
})

// Buttons may not carry ":", which ids have (":free"); no id has "|"
export const modelButton = (id: string) => modelData.pack({ id: id.replaceAll(':', '|') })
export const pickedModel = (data: string) => modelData.unpack(data).id.replaceAll('|', ':')
