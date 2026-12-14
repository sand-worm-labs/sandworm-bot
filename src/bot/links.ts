// Where to look further: block explorers and charts
const EXPLORERS: Record<string, string> = { solana: 'https://solscan.io', base: 'https://basescan.org', eth: 'https://etherscan.io', bsc: 'https://bscscan.com' }

export const txLink = (network: string, hash: string) => `${EXPLORERS[network]}/tx/${hash}`

export const accountLink = (network: string, address: string) => `${EXPLORERS[network]}/${network === 'solana' ? 'account' : 'address'}/${address}`

export const chartLink = (network: string, pool: string) => `https://www.geckoterminal.com/${network}/pools/${pool}`
