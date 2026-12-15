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
    .description = Deep research report, built as a notebook
ask =
    .description = Ask anything; I'll look into it here
reset =
    .description = Start a fresh conversation
stop =
    .description = Stop the research that is running
wallet =
    .description = What a Solana wallet holds and trades
alerts =
    .description = Your token and wallet alerts
notebooks =
    .description = Your Sandworm notebooks and reports
timezone =
    .description = Set your time zone for schedules
settings =
    .description = Model, credits and live updates
model =
    .description = Choose the workspace's AI model
login =
    .description = Sign in with your Sandworm website account
logout =
    .description = Switch back to your Telegram account
help =
    .description = What I can do
language =
    .description = Change language

## Bot profile

profile-about = The faster way to use Sandworm research every day: token checks, wallets, alerts and notebook reports in Telegram.
profile-description =
    The faster way to reach Sandworm research for everyday use.

    🛡 Check how safe a token looks
    👛 See what a Solana wallet holds and how its trades went
    🔔 Hear when a token drops, liquidity is pulled or big holders sell
    📓 Run your Sandworm notebooks and get their reports here
    🔬 Ask a question and get research back
    🔐 /login connects your existing Sandworm website account

    Live data from CoinGecko.

## Menu

welcome =
    <b>Welcome to Sandworm</b>
    The faster way to reach Sandworm research, for everyday use. Quick answers here in Telegram, the full analysis in Sandworm.

    🛡 <b>Token check</b>: a safety score out of 100
    📈 <b>Trending</b> and 🆕 <b>new tokens</b> on Solana
    🔬 <b>Research</b>: ask a question, quick answer or deep dive
    👛 <b>Wallets</b>: what a Solana wallet holds and how its trades went
    🔔 <b>Alerts</b>: price drops, pulled liquidity, big holders selling
    📓 <b>Notebooks</b>: run them, schedule them, get reports here

    Send a token name, a token or wallet address, or a question to start.

help-text =
    <b>Sandworm bot</b>
    The faster way to reach Sandworm research for everyday use: check a token or see what is moving without leaving Telegram.

    🛡 /check BONK scores how safe a token looks
    📈 /trending shows what is moving on Solana
    🆕 /new shows today's launches with real money in them
    ⚡ /ask and a question gives a quick answer
    🔬 /research and a question does a deep one
    🛑 /stop ends the research that is running
    ⚙️ /settings changes the AI model and live updates
    🔐 /login connects your existing Sandworm website account; /logout switches back to Telegram
    👛 /wallet and a Solana address shows its holdings and trades
    🔔 /alerts lists what you are watching
    📓 /notebooks opens your Sandworm notebooks
    ❓ /start brings the menu back

    You can also just type. A token name or address gets a safety check, a Solana wallet address gets a wallet report, and a question gets an offer to research it. Solana, Base, Ethereum and BNB are covered.

ask-token = 🛡 Send a token name, like BONK, or paste its address.
check-looking = 🛡 Looking it up…
list-looking = 📈 Getting the list…

## Alerts

alerts-empty =
    🔔 <b>No alerts yet</b>

    Check a token and tap 🔔 Alert me, or open a Solana wallet and tap 🔔 Watch. You can hear when a price drops or jumps, when liquidity is pulled, when someone sells big, when a top holder sells, or when a wallet trades.
alerts-hint = Tap one to change or remove it.
alerts-manage = /alerts lists everything you watch.
alerts-pick = Pick at least one level first.
alerts-expired = This card has expired. Open the alert again.
alerts-gone = That alert no longer exists.
alerts-full = You are watching { $limit } already, the most this bot allows. Remove one in /alerts first.

## Wallets

wallet-ask = 👛 Send a Solana wallet address.
wallet-reading = 👛 Reading this wallet… this can take half a minute.
wallet-failed = ⚠️ Could not read this wallet just now. Try again in a minute.
wallet-solana-only = Wallet reports cover Solana for now, and this is not a token on Solana, Base, Ethereum or BNB.

## Notebooks

notebooks-loading = 📓 Opening your notebooks…
notebooks-legend = Newest first. ☁️ cloud notebook · 📊 live dashboard · 📬 reports come here
notebooks-empty = This workspace has no notebooks yet.
notebooks-pick-workspace = 🔁 Which workspace should the bot use?
notebooks-gone = That notebook is gone, or not in this workspace.
notebooks-browser = Runs in the browser when someone opens it, so it cannot be run or scheduled from here.
notebooks-running =
    ▶️ <b>{ $title }</b> is running.
    🔔 You'll get a message here when it finishes. Tap 👀 Watch it live to see it in Sandworm.
notebooks-shared =
    🔗 <b>Read-only link</b>
    Anyone with this link can read the notebook without signing in. It is not listed anywhere.
notebooks-share-failed = ⚠️ Could not make a link just now. Try again in a minute.
notebooks-never-ran = This notebook has not run yet. Tap ▶️ Run now.
notebooks-reports-off = 🔕 Reports stopped
sandworm-error = ⚠️ Sandworm did not answer. Try again in a minute.
schedule-now = Now: runs { $when }.
schedule-none = Not scheduled yet.
schedule-hint = Times are in { $zone }. Each run's results come to this chat.

timezone-ask = 🌍 <b>Which time zone are you in?</b>
    Tap one, or type yours, like Europe/Paris.
timezone-set = 🌍 Time zone set to { $zone }.
timezone-unknown = I do not know that time zone. Try one like Africa/Lagos or America/Chicago.

## Research

research-ask = 🔬 Send your question.
research-ask-deep = 🔬 What should the report answer? Sandworm builds a notebook with data and charts, in 5 to 15 minutes.

## Sign in

login-start =
    🔐 <b>Connect your Sandworm account</b>

    Sign in on Sandworm and allow access, then come back here. The bot never sees your password or wallet keys.

    The button works for 10 minutes.
login-local = <i>Test setup: open it on the computer the bot is running on.</i>
login-telegram =
    ✅ <b>Signed in to Sandworm with your Telegram</b>
    Workspace: { $workspace }

    Already have a Sandworm account? Use that one here instead.
login-done =
    ✅ <b>Signed in with your Sandworm account</b>
    Default workspace: { $workspace }
login-failed = That sign-in code has expired, was already used, or was asked for by a different Telegram account. Send /login here and try again.
login-unfinished = 🔐 Your sign-in is not finished. Go back to the browser page, copy the message shown there and send it here.
login-error = Sandworm did not answer. Try again in a minute.
logout-done = ↩️ Back on the Sandworm account that comes with your Telegram. The bot no longer holds your other sign-in.

agent-working = 💬 On it…
agent-researching = 🔎 Looking into it… this takes up to a minute.
agent-busy = ⏳ Still working on your last message. One moment.
agent-failed = ⚠️ Something went wrong answering that. Try again in a moment.
agent-timeout = ⏱️ This research took too long and was stopped. Try a narrower question.
agent-out-of-credit = 🪫 You've used up your free AI credit. Join our Discord to get more.
agent-discord = 💬 Join our Discord
agent-deep-research = 📓 Create a report?
agent-reset = 🧹 Fresh start: I've forgotten our conversation.
research-offer =
    🔬 <b>How should I follow up?</b>
    <i>{ $question }</i>

    { $chatOption }
    { $report }
research-offer-chat = 💬 <b>Just chat</b>: answer here, with no new notebook.
research-offer-new = 📓 <b>New report</b>: a new notebook in Sandworm with data, charts and a write-up, in 5 to 15 minutes. Uses your workspace credits.
research-offer-update = 🔄 <b>Update report</b>: your report on this, built { $built }, is rebuilt with today's data in the same notebook. Uses your workspace credits.
research-starting = 🔬 Starting the research…
research-running =
    { $icon } <b>Researching</b> · { $time }
    <i>{ $question }</i>

    { $step }
research-done = ✅ <b>Done</b> in { $time }. The answer is below.
research-alert-note = 🔔 You'll get a message when it's done. Tap 👀 Watch it live to see it being built.
research-ready = 🔔 <b>Your research is ready</b>
research-stopped = 🛑 <b>Stopped</b> after { $time }. What was built so far is in the notebook.
research-unfinished = ⚠️ <b>Did not finish</b> ({ $time })
research-carrying-on =
    ⏳ <b>Still working.</b> Sandworm reached its limit for one go, so I asked it to carry on (round { $round } of { $of }).
    Nothing for you to do: I'll message you when it's done.
research-lost = The bot lost track of this research. Sandworm may still be working on it: open the notebook to see where it is.
research-out-of-rounds =Sandworm reached its limit several times and stopped before finishing. What it built so far is in the notebook: open it to carry on there, or ask a narrower question.
research-live-on = 📜 Live updates on: a running log of each step, here and in later research.
research-live-off = Live updates off. You'll still get a message if a step fails or takes long.
research-taken-over = A message typed in the Sandworm chat took this report over, so the bot stopped following it. Open the notebook to see where it got to.
research-no-answer = Sandworm sent no answer. Check that your workspace has AI credits.
research-reply = <i>Reply to this message to ask a follow-up.</i>
research-failed = ⚠️ The research could not start. Try again in a minute.
research-too-long = That question is too long for Sandworm. Keep it under { $limit } characters.
research-busy = One research is still running. Stop it first, or wait for it to finish.
research-none = Nothing is running.
research-stopping = 🛑 Stopping…
research-expired = That question has expired. Send it again.
research-cancelled = Cancelled.

## Account

account-unavailable = ⚠️ Could not reach your Sandworm account just now. Try again in a minute.

## Settings

settings-model-note = Sandworm's own chat uses this model. Research from Telegram always uses { $deep } for deep research and { $quick } for quick answers.
settings-live-note = A running log of each step while research runs. Failures and slow steps always get a message.
settings-model-set = 🧠 Model changed for this workspace
settings-models-title = 🧠 <b>Pick a model</b> · { $count } from Sandworm
settings-models-note = Every model here can use Sandworm's tools. Pick who makes it.
settings-models-price = Prices are per million tokens, in / out.

## Language Feature

language-select = Please, select your language
language-changed = Language successfully changed!

## Unhandled Feature

unhandled = I did not get that. /help shows what I can do.
button-expired = This button is from an older message. Send /help to start again.
