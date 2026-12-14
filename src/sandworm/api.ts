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
