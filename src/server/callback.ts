// The page Sandworm sends the browser to after sign-in. It hands over to Telegram to finish.
import { receive, TICKET } from '#root/sandworm/auth.js'

export function callbackPage(query: Record<string, string | undefined>, botName: string) {
  const ticket = query.state && query.code ? receive(query.state, query.code) : null
  // Copying always works; the link needs a Telegram app that keeps the code on it
  const body = ticket
    ? `<h1>One more step</h1><p>Copy this, paste it into your chat with the bot and send it.</p>
       <code>/start ${TICKET}${ticket}</code>
       <button onclick="navigator.clipboard.writeText(this.previousElementSibling.textContent).then(() => this.textContent = 'Copied')">Copy</button>
       <p><a href="https://t.me/${botName}?start=${TICKET}${ticket}">Or open the Telegram app</a></p>`
    : `<h1>Not signed in</h1><p>The request was cancelled or has expired. Send /login to the bot to try again.</p>`
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sandworm sign-in</title>
<style>
  :root { color-scheme: light dark }
  body { font: 16px/1.5 system-ui, sans-serif; max-width: 24rem; margin: 18vh auto; padding: 0 1rem; text-align: center }
  code { display: block; margin: 1rem 0; padding: .75rem; border: 1px solid GrayText; border-radius: .5rem; word-break: break-all; user-select: all }
  button { font: inherit; padding: .75rem 2rem; border: 0; border-radius: 2rem; background: CanvasText; color: Canvas; cursor: pointer }
  a { color: inherit }
</style>
${body}`
}
