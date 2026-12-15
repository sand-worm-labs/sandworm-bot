// Words said outside the model: to the person, and back to the model from a tool. A tool's reply is a plain fact, never an
// instruction like "now answer", since the model may copy it into its answer word for word.
import { MAX_TOOL_FAILURES } from '#root/agent/constants/limits.js'

// Said when the model wrote nothing after its last step
export const CUT_SHORT = 'I used up what one message may spend before I could finish. Ask again, or narrow the question.'

export const GIVEN_UP = `Not run: this has failed ${MAX_TOOL_FAILURES} times in this message.`

// Said back to the chat agent in place of what a research sub-agent would have said
export const BUDGET_SPENT = 'Not run: this message has used the tokens it may spend.'
export const NOTHING_HANDED_BACK = 'It handed back nothing.'
export const NO_RULE = 'No rule given.'
export const SHOWN = 'shown'
