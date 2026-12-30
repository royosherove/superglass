import { NAME } from '../src/name.mjs'

/**
 * The page that a person gets who opens or loads the app from the moment in which an update puts its new files in
 * place until the new version runs. It asks by itself, and loads itself once another answer comes: the app, or what
 * there is to say when the update has ended without one. It also waits through the moment in which the new version
 * takes the port.
 */

/** How long the page waits before each of its questions, in seconds, and how many it asks: longer together than npm may take for its work. */
export const ASKS_EVERY_S = 2
export const ASKS_MOST = 240

/** The header by which the page knows this answer from every other. */
export const UPDATING_HEADERS = { 'Retry-After': String(ASKS_EVERY_S) }

export const updatingWords = {
  title: `${NAME.display} is being updated`,
  waits: 'This page opens by itself when the update is done. Your drawings are kept.',
  over: `The update takes longer than it should. Load this page again. If it does not open, start ${NAME.display} again in a terminal, the way you started it before.`,
} as const

const SCRIPT = `
let left = ${ASKS_MOST}
const ask = async () => {
  const answer = await fetch(location.href, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(5000) }).catch(() => null)
  if (answer !== null && !answer.headers.has('Retry-After')) return location.reload()
  left -= 1
  if (left > 0) setTimeout(ask, ${ASKS_EVERY_S * 1000})
  else document.getElementById('says').textContent = ${JSON.stringify(updatingWords.over)}
}
setTimeout(ask, ${ASKS_EVERY_S * 1000})
`

export const UPDATING_PAGE = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light dark">
<title>${updatingWords.title}</title>
<body style="font: 15px/1.5 system-ui, sans-serif; max-width: 34rem; margin: 4rem auto; padding: 0 1rem">
<h1 style="font-size: 1.25rem">${updatingWords.title}</h1>
<p id="says" role="status">${updatingWords.waits}</p>
<noscript><p>Load this page again in a minute.</p></noscript>
<script>${SCRIPT}</script>
</body>
</html>
`
