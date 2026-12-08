/*
 * The room's page: the whole text of the hidden frame in which an SVG picture is drawn apart from the app's page
 * (./client.ts lays the frame and speaks to it).
 *
 * The page is one string of the app's own, with one inline script: it is fetched from nowhere, imports nothing and
 * is the same for every picture. A picture never becomes part of this text: it is handed over a message port as its
 * address, and the page makes an image of that address, as a browser does for any picture.
 *
 * What the page's own policy leaves it, word by word:
 * - `default-src 'none'`: no request of any kind, no style sheet, font, film, frame, worker or other script.
 * - `img-src data:`: the one thing it loads is a picture whose address holds the picture's own bytes.
 * - `script-src 'sha256-…'`: the one script below runs, named by the hash of its text, and nothing else does.
 * - `base-uri 'none'` and `form-action 'none'`: the two doors that the first line does not close.
 */

import { MOST_SIDE } from '../drawnSize'

/**
 * How long the room holds its own thread, and the page its own, when the room shows that it stands apart from the
 * page, in milliseconds.
 */
export const HOLD_MS = 40

/**
 * What the page says to the room over the port, each under the number of its ask: say that you hear me; hold your
 * thread and say when; make an image of this address and say the size that the picture says of itself; draw the
 * picture that you hold at this size, and with `packed` hand its pixels over packed.
 */
export type Ask = { n: number; here: true } | { n: number; hold: true } | { n: number; picture: string } | { n: number; width: number; height: number; packed?: true }

/**
 * The room's script. It takes one port from the page that made it, at the first message, and hears nothing of its
 * window after that. Every answer goes over the port, under the number of its ask: `{ here }` once it hears,
 * `{ from, to }` for a hold of its thread (when the hold began and ended, by the clock that every process of a
 * browser reads: the system's own, in whole milliseconds), `{ width, height }` for the size a picture says of itself, `{ width, height, pixels }` for a drawing (the bytes
 * are handed over, not copied), `{ why: 'unreadable' }` where the browser reads no picture, and `{ why: 'failed' }`
 * for anything it will not do: no picture held, or a side that is no whole number from 1 to the longest side.
 *
 * A drawing that is asked packed is answered `{ width, height, colours, mask }`: the room splits the canvas's
 * pixels and packs each part by the browser's own packing, apart from the page. `colours` is the zlib stream of
 * the pixels' red, green and blue, three bytes a pixel, row by row from the top, as a canvas gives them (not
 * multiplied by their alpha); `mask` is the zlib stream of their alpha, a byte a pixel, and null where no pixel is
 * see-through. Both are handed over, not copied. `{ why: 'failed' }` where the room cannot pack.
 */
export const ROOM_SCRIPT = `
var port = null
var held = null
function holdsItsThread() {
  var from = Date.now()
  var end = performance.now() + ${HOLD_MS}
  while (performance.now() < end);
  return { from: from, to: Date.now() }
}
function hold(address, say) {
  var picture = new Image()
  picture.onload = function () {
    held = picture
    say({ width: picture.naturalWidth, height: picture.naturalHeight })
  }
  picture.onerror = function () {
    say({ why: 'unreadable' })
  }
  picture.src = address
}
function side(pixels) {
  return Number.isInteger(pixels) && pixels >= 1 && pixels <= ${MOST_SIDE}
}
function packed(bytes) {
  return new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()
}
function sayPacked(width, height, rgba, say) {
  var count = width * height
  var colours = new Uint8Array(count * 3)
  var mask = new Uint8Array(count)
  var seeThrough = false
  for (var at = 0; at < count; at += 1) {
    colours[at * 3] = rgba[at * 4]
    colours[at * 3 + 1] = rgba[at * 4 + 1]
    colours[at * 3 + 2] = rgba[at * 4 + 2]
    mask[at] = rgba[at * 4 + 3]
    if (mask[at] < 255) seeThrough = true
  }
  Promise.all([packed(colours), seeThrough ? packed(mask) : null]).then(
    function (parts) {
      say({ width: width, height: height, colours: parts[0], mask: parts[1] }, parts[1] ? parts : [parts[0]])
    },
    function () {
      say({ why: 'failed' })
    },
  )
}
function draw(width, height, pack, say) {
  var picture = held
  held = null
  if (!picture || !side(width) || !side(height)) return say({ why: 'failed' })
  picture.decode().then(
    function () {
      try {
        var canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        var pen = canvas.getContext('2d', { willReadFrequently: true })
        pen.drawImage(picture, 0, 0, width, height)
        var pixels = pen.getImageData(0, 0, width, height).data.buffer
        if (pack) return sayPacked(width, height, new Uint8Array(pixels), say)
        say({ width: width, height: height, pixels: pixels }, [pixels])
      } catch (error) {
        say({ why: 'failed' })
      }
    },
    function () {
      say({ why: 'unreadable' })
    },
  )
}
addEventListener('message', function (event) {
  if (port || event.source !== parent || !event.ports[0]) return
  port = event.ports[0]
  port.onmessage = function (message) {
    var ask = message.data
    function say(answer, handed) {
      answer.n = ask.n
      port.postMessage(answer, handed || [])
    }
    if (ask.here) say({ here: true })
    else if (ask.hold) say(holdsItsThread())
    else if (typeof ask.picture === 'string') hold(ask.picture, say)
    else draw(ask.width, ask.height, ask.packed === true, say)
  }
})
`

/** The hash of the script's text, as a policy names a script: ./page.test.ts reckons it from the text. */
const SCRIPT_HASH = 'sha256-fyj4kYomYVR0DbA6X2HHXMz9SSFsVdU06lCsAMvT3zQ='

/** The policy that the room's page gives itself: it loads the picture that it is handed and nothing else. */
export const ROOM_POLICY = `default-src 'none'; img-src data:; script-src '${SCRIPT_HASH}'; base-uri 'none'; form-action 'none'`

/** The room's page, as a frame is handed it. */
export const ROOM_PAGE = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${ROOM_POLICY}"><title>Picture room</title><script>${ROOM_SCRIPT}</script>`
