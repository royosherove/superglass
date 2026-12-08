/**
 * Whose words a chat message is made of. The app writes words into the message box for a person to send as
 * they are (a suggestion, a question that quotes a shape's name), and such words are not the person asking.
 * The page names them with the message, as `suggested` of a turn's request (src/ui/agent/store.ts keeps them
 * for as long as the box holds them unchanged), and the server reads the rest as the person's own
 * (server/agent/style.ts, the rule of the agent's tool).
 */

/** The most stretches a turn's request names. */
export const MOST_SUGGESTED = 20

/**
 * The stretches that stand whole in a text, each once, without the white space at their ends. Each is looked
 * for once and in one pass: a list that names twenty long stretches that stand nowhere costs no more.
 */
export function standingIn(text: string, stretches: readonly string[]): string[] {
  return [...new Set(stretches.map((stretch) => stretch.trim()))].filter((stretch) => timesIn(text, stretch) > 0)
}

/** In how many places a stretch stands in a text, places that cross each other counted each. */
export function timesIn(text: string, stretch: string): number {
  return stretch === '' || stretch.length > text.length ? 0 : placesOf(text, stretch).length
}

/**
 * What a message names as the app's words when it is sent: the stretches that stand in it. Where they are more
 * than a request may name, the whole message: that says more than is so, and never less.
 */
export function suggestedIn(message: string, stretches: readonly string[]): string[] {
  const standing = standingIn(message, stretches)
  return standing.length > MOST_SUGGESTED ? [message] : standing
}

/**
 * Where a stretch stands in a text: the start of every place, also of places that cross each other. The text is
 * read once (after Knuth, Morris and Pratt), so a stretch that crosses itself everywhere costs no more.
 */
function placesOf(text: string, stretch: string): number[] {
  // For each beginning of the stretch, how much of the stretch's own head it ends with: where to go on from when a letter does not fit.
  const heads = [0]
  for (let at = 1, held = 0; at < stretch.length; at++) {
    while (held > 0 && stretch.charCodeAt(at) !== stretch.charCodeAt(held)) held = heads[held - 1]
    if (stretch.charCodeAt(at) === stretch.charCodeAt(held)) held++
    heads.push(held)
  }
  const places: number[] = []
  for (let at = 0, held = 0; at < text.length; at++) {
    while (held > 0 && text.charCodeAt(at) !== stretch.charCodeAt(held)) held = heads[held - 1]
    if (text.charCodeAt(at) === stretch.charCodeAt(held)) held++
    if (held === stretch.length) {
      places.push(at + 1 - held)
      held = heads[held - 1]
    }
  }
  return places
}

/**
 * The person's own words of a message: the message with a line break where the app's stretches stood (never
 * nothing: the words on its two sides must not join into one). Every place of every stretch is marked on the
 * message as it came, and what is marked goes out at once: of stretches that cross each other, or of one that
 * is part of another, no letter stays.
 */
export function ownWords(message: string, suggested: readonly string[]): string {
  const apps = new Uint8Array(message.length)
  for (const stretch of suggested) {
    if (stretch === '') continue
    let marked = 0
    for (const place of placesOf(message, stretch)) {
      apps.fill(1, Math.max(place, marked), place + stretch.length)
      marked = place + stretch.length
    }
  }
  let own = ''
  for (let at = 0; at < message.length; at++) {
    if (apps[at] === 0) own += message[at]
    else if (at === 0 || apps[at - 1] === 0) own += '\n'
  }
  return own
}
