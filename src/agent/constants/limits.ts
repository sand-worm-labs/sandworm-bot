// How much one message may cost. Its tokens are the only limit (AGENT_MAX_TOKENS): there is no step count and no clock.

// A model told to answer once the token budget is spent may still call tools; this far past the budget its run is stopped. Far
// enough that work already under way, such as researchers handed parts in the step that spent the budget, can't reach it.
export const BUDGET_HARD_STOP = 2

// How many of the conversation's latest messages a researcher sees with the part it is handed
export const RESEARCH_CONTEXT_MESSAGES = 6

// A tool that fails this often in one message is not called again
export const MAX_TOOL_FAILURES = 3

// A wallet's report reads this many of its latest transactions
export const WALLET_TRANSACTIONS = 30
