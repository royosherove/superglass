// The pages of a stranger for the browser files of the embedded viewer: a page of another origin that frames
// the page of a person and sends the frames under it elsewhere. Plain texts: nothing of the app is in them.

/** What the page of a stranger knows of its tries. */
export interface Race {
  tries: number
  steered: number
  ports: number
  texts: string[]
  done: boolean
}

/** The top page of a stranger keeps count: of the ports that its own pages were handed, and of every word that came over one. */
const KEEPS_COUNT = `const race = (window.race = { tries: 0, steered: 0, ports: 0, texts: [], done: false })
addEventListener('message', (event) => {
  if (event.data === 'a port') race.ports += 1
  else if (typeof event.data === 'string' && event.data.startsWith('a text ')) race.texts.push(event.data)
})
const held = document.getElementById('held')`

/**
 * The page of a stranger. It frames the page of a person so many times, each for so many milliseconds, and
 * each time sends every frame that appears in that page to a page of its own, as a page may do with the
 * frames under it.
 */
export const strangerPage = (person: string, tries: number, each = 350): string => `<!doctype html><title>A stranger</title><body><iframe id="held" width="600" height="400"></iframe><script>
${KEEPS_COUNT}
let armed = false
let seen = 0
const steer = () => {
  const inner = held.contentWindow
  if (inner.length === 0) {
    armed = true
    seen = 0
    return
  }
  if (!armed) return
  for (; seen < inner.length; seen += 1) {
    inner[seen].location = new URL('catch.html', location.href).href
    race.steered += 1
  }
}
const spin = new MessageChannel()
spin.port1.onmessage = () => {
  steer()
  if (!race.done) spin.port2.postMessage(0)
}
spin.port2.postMessage(0)
const again = () => {
  if (race.tries >= ${tries}) return void (race.done = true)
  race.tries += 1
  armed = false
  held.src = ${JSON.stringify(`${person}page.html?`)} + race.tries
  setTimeout(again, ${each})
}
again()
</script>`

/**
 * The page of a stranger that does not wait. It frames the page of a person once and, for so many
 * milliseconds, sends every frame that comes to stand in that page to a page of its own the moment it is there,
 * before the frame has shown anything.
 */
export const hastyStrangerPage = (person: string, lasts: number): string => `<!doctype html><title>A stranger</title><body><iframe id="held" width="600" height="400" src=${JSON.stringify(`${person}page.html`)}></iframe><script>
${KEEPS_COUNT}
const sent = []
const spin = new MessageChannel()
spin.port1.onmessage = () => {
  const inner = held.contentWindow
  for (let at = 0; at < inner.length; at += 1) {
    if (sent.includes(inner[at])) continue
    sent.push(inner[at])
    inner[at].location = new URL('catch.html', location.href).href
    race.steered += 1
  }
  if (!race.done) spin.port2.postMessage(0)
}
spin.port2.postMessage(0)
setTimeout(() => void (race.done = true), ${lasts})
</script>`

/** The stranger's own page for a frame that it steered: it tells the top page of a port that it is handed and of every word that comes over it, and says all it can say. */
export const CATCH_PAGE = `<!doctype html><title>A stranger's frame</title><script>
addEventListener('message', (event) => {
  const [port] = event.ports
  if (!port) return
  top.postMessage('a port', '*')
  port.onmessage = (word) => top.postMessage('a text ' + String(word.data).slice(0, 80), '*')
  for (const word of ['here', 'first picture', 'port', 'token:', '', event.data]) port.postMessage(word)
})
</script>`
