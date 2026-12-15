// The Sandworm API calls the web app's chat makes, made as the signed-in user.
import { config } from '#root/config.js'

export function post(token: string, path: string, body?: object, signal = AbortSignal.timeout(30_000)) {
  return fetch(new URL(`/api/${path}`, config.sandwormUrl), {
    method: 'POST',
    // The API reads the sign-in from the cookie only, unlike the agent server
    headers: { cookie: `access_token=${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body && JSON.stringify(body),
    signal,
  })
}

export async function graphql<T>(token: string, query: string, variables: object = {}): Promise<T> {
  const response = await post(token, 'graphql', { query, variables })
  const { data, errors } = await response.json() as { data: T, errors?: { message: string }[] }
  if (errors?.length)
    throw new Error(`Sandworm: ${errors[0].message}`)
  return data
}

export class SandwormError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

// A REST read. Sandworm's own error message is kept, since it says what went wrong ("Notebook not found in this workspace").
export async function read(token: string, path: string, as: 'json' | 'text' = 'json', timeout = 30_000) {
  const response = await fetch(new URL(`/api/${path}`, config.sandwormUrl), {
    headers: { cookie: `access_token=${token}` },
    signal: AbortSignal.timeout(timeout),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: unknown } | null
    throw new SandwormError(response.status, typeof body?.message === 'string' ? body.message : `Sandworm ${response.status} for ${path}`)
  }
  return as === 'json' ? response.json() : response.text()
}
