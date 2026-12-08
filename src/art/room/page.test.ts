import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { MOST_SIDE } from '../drawnSize'
import { HOLD_MS, ROOM_PAGE, ROOM_POLICY, ROOM_SCRIPT } from './page'

/** The room's page as a text: what it may load, which script runs in it, and that no picture is part of it. */

const hashOf = (text: string): string => `sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}`

describe("the room's page", () => {
  it('is one text with one inline script: no address is named in it, and nothing is imported', () => {
    expect(ROOM_PAGE.match(/<script/g)).toHaveLength(1)
    expect(ROOM_PAGE).toContain(`<script>${ROOM_SCRIPT}</script>`)
    expect(ROOM_PAGE).not.toMatch(/\b(src|href)=|\bimport\b|https?:|type="module"/)
  })

  it('gives itself its policy before its script', () => {
    expect(ROOM_PAGE.indexOf(`<meta http-equiv="Content-Security-Policy" content="${ROOM_POLICY}">`)).toBeGreaterThan(0)
    expect(ROOM_PAGE.indexOf('Content-Security-Policy')).toBeLessThan(ROOM_PAGE.indexOf('<script>'))
  })

  it('may load a picture that is handed to it as its own bytes, and nothing else', () => {
    expect(ROOM_POLICY.split('; ')).toEqual(["default-src 'none'", 'img-src data:', expect.stringMatching(/^script-src 'sha256-[A-Za-z0-9+/]{43}='$/), "base-uri 'none'", "form-action 'none'"])
  })

  it('names its one script by the hash of that script, so that no other text runs in the room', () => {
    expect(ROOM_POLICY).toContain(`script-src '${hashOf(ROOM_SCRIPT)}'`)
  })
})

describe("the room's script", () => {
  it('takes its port from the page that made it alone, and once', () => {
    expect(ROOM_SCRIPT).toContain('if (port || event.source !== parent || !event.ports[0]) return')
    expect(ROOM_SCRIPT.match(/addEventListener\(/g)).toHaveLength(1)
  })

  it('says every word over the port: it posts nothing to a window', () => {
    expect(ROOM_SCRIPT.match(/postMessage\(/g)).toHaveLength(1)
    expect(ROOM_SCRIPT).toContain('port.postMessage(answer, handed || [])')
    expect(ROOM_SCRIPT).not.toMatch(/parent\.postMessage|top\.|opener/)
  })

  it('reaches for no storage, no network and no other page', () => {
    expect(ROOM_SCRIPT).not.toMatch(/fetch|XMLHttpRequest|WebSocket|sendBeacon|EventSource|localStorage|sessionStorage|indexedDB|cookie|location|open\(|eval|Function\(|innerHTML|document\.write/)
  })

  it(`holds its thread for ${HOLD_MS} ms and refuses a side over ${MOST_SIDE} itself: both figures are the app's own`, () => {
    expect(ROOM_SCRIPT).toContain(`performance.now() + ${HOLD_MS}\n`)
    expect(ROOM_SCRIPT).toContain(`pixels <= ${MOST_SIDE}\n`)
  })

  it('says when its hold began and ended by the system’s clock, which a page in another process reads too', () => {
    expect(ROOM_SCRIPT).toContain('var from = Date.now()\n')
    expect(ROOM_SCRIPT).toContain('return { from: from, to: Date.now() }\n')
  })

  it('says that it hears when it is asked, so that the page’s hold begins when the room can hold too', () => {
    expect(ROOM_SCRIPT).toContain('if (ask.here) say({ here: true })\n')
    expect(ROOM_SCRIPT).toContain('else if (ask.hold) say(holdsItsThread())\n')
  })

  it('draws on a canvas that is made to be read, and hands the bytes over', () => {
    expect(ROOM_SCRIPT).toContain("canvas.getContext('2d', { willReadFrequently: true })")
    expect(ROOM_SCRIPT).toContain('say({ width: width, height: height, pixels: pixels }, [pixels])')
  })

  it('packs a drawing where it is asked to, by the browser’s own packing: the colours and the alpha apart, a mask only where a pixel is see-through, and each part handed over', () => {
    expect(ROOM_SCRIPT).toContain("return new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()\n")
    expect(ROOM_SCRIPT).toContain('if (mask[at] < 255) seeThrough = true\n')
    expect(ROOM_SCRIPT).toContain('Promise.all([packed(colours), seeThrough ? packed(mask) : null])')
    expect(ROOM_SCRIPT).toContain('say({ width: width, height: height, colours: parts[0], mask: parts[1] }, parts[1] ? parts : [parts[0]])')
    expect(ROOM_SCRIPT).toContain('else draw(ask.width, ask.height, ask.packed === true, say)\n')
  })
})
