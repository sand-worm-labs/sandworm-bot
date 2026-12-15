// How many tokens one message may use across the chat agent and its research sub-agents.

// A model told to answer once the token budget is spent may still call tools; this far past the budget its run is stopped. Far
// enough that work already under way, such as researchers handed parts in the step that spent the budget, can't reach it.
export const BUDGET_HARD_STOP = 2

// Research should finish inside the minute promised in Telegram, even if a model or MCP call stalls.
export const AGENT_TIMEOUT_MS = 60_000

// How many of the conversation's latest messages a researcher sees with the part it is handed
export const RESEARCH_CONTEXT_MESSAGES = 6

// A tool that fails this often in one message is not called again
export const MAX_TOOL_FAILURES = 3

// A wallet's report reads this many of its latest transactions
export const WALLET_TRANSACTIONS = 30
