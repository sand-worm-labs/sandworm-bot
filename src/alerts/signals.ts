// How far a token moved in the last hour, from the bot's own samples. No network calls, so it can be tested on its own.
export interface Sample { at: number, price: number | null, liquidity: number | null }

const HOUR = 3_600_000

// From the hour's high to now, and from its low
export function priceMove(samples: Sample[], now: Sample) {
  const prices = samples.filter(sample => sample.at >= now.at - HOUR && sample.price).map(sample => sample.price!)
  if (!now.price || !prices.length)
    return { fall: 0, jump: 0, high: null, low: null }
  const high = Math.max(...prices, now.price)
  const low = Math.min(...prices, now.price)
  return { fall: 1 - now.price / high, jump: now.price / low - 1, high, low }
}

// A pool's dollar depth also moves with the token's price (with the square root of it, in a constant-product pool),
// so a price drop alone looks like liquidity leaving. That part is taken out before calling it pulled.
export function liquidityPulled(samples: Sample[], now: Sample) {
  const recent = samples.filter(sample => sample.at >= now.at - HOUR && sample.liquidity)
  if (!now.liquidity || !recent.length)
    return { pulled: 0, from: null }
  const peak = recent.reduce((best, sample) => (sample.liquidity! > best.liquidity! ? sample : best))
  const fromPrice = peak.price && now.price ? Math.sqrt(now.price / peak.price) : 1
  return { pulled: Math.max(0, 1 - now.liquidity / peak.liquidity! / fromPrice), from: peak.liquidity }
}

// Once an hour per rule at most, unless the move doubles from what was last said
export function shouldFire(size: number, threshold: number, last: { at: number, size: number } | undefined, at: number) {
  if (size < threshold)
    return false
  return !last || at - last.at >= HOUR || size >= last.size * 2
}
