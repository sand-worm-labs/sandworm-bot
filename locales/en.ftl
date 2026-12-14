## Commands

start =
    .description = Open the menu
check =
    .description = Check how safe a token looks
trending =
    .description = Trending tokens on Solana
new =
    .description = Today's launches on Solana
research =
    .description = Deep research on a question
ask =
    .description = Quick answer to a question
stop =
    .description = Stop the research that is running
wallet =
    .description = See what a wallet is doing
alerts =
    .description = Hear when a token moves
login =
    .description = Connect your Sandworm account
logout =
    .description = Disconnect your Sandworm account
help =
    .description = What I can do
language =
    .description = Change language

## Bot profile

profile-about = The faster way to use Sandworm research every day: token checks and trends, right in Telegram.
profile-description =
    The faster way to reach Sandworm research for everyday use.

    🛡 Check how safe a token looks
    📈 See what is trending and what just launched
    🔬 Ask a question and get research back
    👛 Wallets and alerts are on the way

    Live data from CoinGecko.

## Menu

welcome =
    <b>Welcome to Sandworm</b>
    The faster way to reach Sandworm research, for everyday use. Quick answers here in Telegram, the full analysis in Sandworm.

    🛡 <b>Token check</b>: a safety score out of 100
    📈 <b>Trending</b> and 🆕 <b>new tokens</b> on Solana
    🔬 <b>Research</b>: ask a question, quick answer or deep dive
    👛 <b>Wallets</b>, 🔔 <b>alerts</b> and 📓 <b>notebooks</b> <i>(soon)</i>

    🔐 /login connects your Sandworm account.
    Send a token name, an address or a question to start.

help-text =
    <b>Sandworm bot</b>
    The faster way to reach Sandworm research for everyday use: check a token or see what is moving without leaving Telegram.

    🛡 /check BONK scores how safe a token looks
    📈 /trending shows what is moving on Solana
    🆕 /new shows today's launches with real money in them
    ⚡ /ask and a question gives a quick answer
    🔬 /research and a question does a deep one
    🛑 /stop ends the research that is running
    🔐 /login connects your Sandworm account
    🚪 /logout disconnects it
    ❓ /start brings the menu back

    You can also just type. A token name or address gets a safety check, and a question gets an offer to research it. Solana, Base, Ethereum and BNB are covered.

ask-token = 🛡 Send a token name, like BONK, or paste its address.

## Coming soon

soon-wallet =
    👛 <b>Wallets</b> (coming soon)

    Send a wallet address to see what it holds, what it has been buying and selling, and how those trades turned out.

soon-alerts =
    🔔 <b>Alerts</b> (coming soon)

    Watch a token and get a message when its price drops sharply, liquidity is pulled or big holders sell.

soon-notebooks =
    📓 <b>Notebooks</b> (coming soon)

    Open your Sandworm notebooks and dashboards from here, and get scheduled reports in this chat.

## Research

research-ask = 🔬 Send your question.
research-offer =
    🔬 <b>Research this?</b>
    <i>{ $question }</i>

    Both use your Sandworm workspace credits.
research-starting = 🔬 Starting the research…
research-running =
    { $icon } <b>Researching</b> · { $time }
    <i>{ $question }</i>

    { $step }
research-done = ✅ <b>Done</b> in { $time }
research-stopped = 🛑 <b>Stopped</b> after { $time }. What was built so far is in the notebook.
research-unfinished = ⚠️ <b>Did not finish</b> ({ $time })
research-no-answer = Sandworm sent no answer. Check that your workspace has AI credits.
research-reply = <i>Reply to this message to ask a follow-up.</i>
research-failed = ⚠️ The research could not start. Try again in a minute.
research-busy = One research is still running. Stop it first, or wait for it to finish.
research-none = Nothing is running.
research-stopping = 🛑 Stopping…
research-expired = That question has expired. Send it again.
research-cancelled = Cancelled.

## Sign in

login-start =
    🔐 <b>Connect your Sandworm account</b>

    Sign in on Sandworm and allow access, then come back here. The bot never sees your password or wallet keys.

    The button works for 10 minutes.
login-local = <i>Test setup: open it on the computer the bot is running on.</i>
login-done =
    ✅ <b>Signed in to Sandworm</b>
    Default workspace: { $workspace }
login-failed = That sign-in code has expired, was already used, or was asked for by a different Telegram account. Send /login here and try again.
login-unfinished = 🔐 Your sign-in is not finished. Go back to the browser page, copy the message shown there and send it here.
login-error = Sandworm did not answer. Try again in a minute.
logout-done = 🚪 Disconnected. The bot no longer holds your Sandworm sign-in.

## Language Feature

language-select = Please, select your language
language-changed = Language successfully changed!

## Unhandled Feature

unhandled = I did not get that. /help shows what I can do.
