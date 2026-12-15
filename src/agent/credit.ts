// When the person's AI credit is spent, so the bot can say so instead of failing

// OpenRouter answers 402 when there is no credit, and 403 in these words when a key has spent its limit
export function isOutOfCredit(error: unknown) {
  const { statusCode, message } = (error ?? {}) as { statusCode?: unknown, message?: unknown }
  if (statusCode === 402)
    return true
  return statusCode === 403 && /key limit exceeded/i.test(String(message))
}
