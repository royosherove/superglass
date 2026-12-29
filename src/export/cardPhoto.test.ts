// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FilmCardLaid } from '../store/filmCardLaid'
import { cardPhotos } from './cardPhoto'

/*
 * What the photograph of a card is made of: the text of the picture that the browser is handed, read back here as
 * XML. A page without layout and without a painter draws nothing, so the test says what the browser does with a
 * picture; how a photograph looks beside the card is seen in the browser (e2e/record-kinds.spec.ts).
 */

/** The text of each picture that was handed to the browser, the small one of the first try left out. */
let pictures: string[] = []
let asked: string[] = []
/** What the browser does with a picture. */
let reads: (text: string) => void = () => {}
/** Whether the browser never comes to an end with a picture of the page; each that it was asked for. */
let hangs: (picture: HTMLImageElement) => boolean = () => false
const decoded: string[] = []
let pixels: () => Uint8ClampedArray = () => new Uint8ClampedArray([0, 255, 0, 255])
const drawn: number[][] = []
/** The middle of each dot that was drawn. */
const dots: number[][] = []
const nothing = (): void => {}
const pen = { drawImage: (_: unknown, ...at: number[]) => void drawn.push(at), getImageData: () => ({ data: pixels() }), save: nothing, restore: nothing, beginPath: nothing, rect: nothing, clip: nothing, fill: nothing, arc: (x: number, y: number) => void dots.push([x, y]) }

const LAID: FilmCardLaid = { item: { node: 'crane' }, came: 550, stands: 'corner', pointer: { x: 0.5, y: 0.5 }, neighbour: null, viewMayBeOut: false, arrow: null, theme: 'light', seen: false }
const stage = document.createElement('div')
const HELD = { scale: 2, left: 10, top: 20 }

function cardOf(inside: string): HTMLElement {
  document.body.innerHTML = `<div class="whatis" data-filmed="unseen" data-theme="light" style="left: 8px; top: 8px">${inside}</div>`
  const card = document.body.firstElementChild as HTMLElement
  card.getBoundingClientRect = () => new DOMRect(108, 58, 200, 90)
  return card
}

/** Stops the film in hand. */
let stopped = new AbortController()
const photographer = async () => (await cardPhotos(stage, HELD.scale, stopped.signal))!
const asXml = (text: string): Document => new DOMParser().parseFromString(text, 'image/svg+xml')

beforeEach(() => {
  pictures = []
  asked = []
  decoded.length = 0
  drawn.length = 0
  dots.length = 0
  stopped = new AbortController()
  hangs = () => false
  reads = () => {}
  pixels = () => new Uint8ClampedArray([0, 255, 0, 255])
  stage.getBoundingClientRect = () => new DOMRect(100, 50, 1000, 600)
  vi.stubGlobal('requestAnimationFrame', (turn: () => void) => setTimeout(turn, 0))
  Object.defineProperty(document, 'fonts', { configurable: true, value: Object.assign([], { ready: Promise.resolve() }) })
  Object.defineProperty(HTMLImageElement.prototype, 'decode', {
    configurable: true,
    value: async function (this: HTMLImageElement) {
      if (!this.src.startsWith('data:image/svg+xml;charset=utf-8,')) {
        decoded.push(this.alt)
        if (hangs(this)) await new Promise(() => {})
        return
      }
      const text = decodeURIComponent(this.src.slice(this.src.indexOf(',') + 1))
      if (!text.includes('whatis')) return
      pictures.push(text)
      reads(text)
    },
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => pen) as never)
  vi.stubGlobal('fetch', async (address: string) => (asked.push(String(address)), new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } })))
})

afterEach(() => {
  document.body.innerHTML = ''
  document.head.innerHTML = ''
  Reflect.deleteProperty(HTMLImageElement.prototype, 'decode')
  Reflect.deleteProperty(document, 'fonts')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the photograph of the card of a film', () => {
  it('holds what a person wrote as letters, whatever the letters are', async () => {
    const typed = '<b onclick="go()">Tide</b> & </style></foreignObject><script>go()</script> ]]> &lt;'
    const card = cardOf('<p></p>')
    card.querySelector('p')!.textContent = typed
    await (await photographer()).look(LAID)
    const photo = asXml(pictures[0])
    expect(photo.querySelector('parsererror')).toBeNull()
    expect(photo.querySelector('p')!.textContent).toBe(typed)
    expect(photo.querySelectorAll('script, b')).toHaveLength(0)
  })

  it('writes a mark in the place of a letter that XML cannot hold and of half a letter', async () => {
    const card = cardOf('<p></p>')
    card.querySelector('p')!.textContent = `Tide${String.fromCharCode(7)}table${String.fromCharCode(0xd83d)} ${String.fromCodePoint(0x1f6a2)}`
    await (await photographer()).look(LAID)
    expect(asXml(pictures[0]).querySelector('p')!.textContent).toBe(`Tide\ufffdtable\ufffd ${String.fromCodePoint(0x1f6a2)}`)
  })

  it('asks no address outside the page, and takes a picture from there out: the bytes of the page’s own are written in', async () => {
    cardOf(`<img alt="far" src="https://pictures.example/far.png"><img alt="near" src="/near.png"><img alt="here" src="data:image/png;base64,AAAA"><a href="https://tides.example/">Tides</a>`)
    await (await photographer()).look(LAID)
    expect(asked).toEqual([`${window.location.origin}/near.png`])
    const photo = asXml(pictures[0])
    expect([...photo.querySelectorAll('img')].map((picture) => [picture.getAttribute('alt'), picture.getAttribute('src')])).toEqual([
      ['near', 'data:image/png;base64,AQID'],
      ['here', 'data:image/png;base64,AAAA'],
    ])
    expect(photo.querySelector('a')!.textContent).toBe('Tides')
  })

  it('wears the theme of the recording at its root, is seen in it, and holds the rules that meet the card and no other', async () => {
    document.head.innerHTML = '<style>:root { --ink: red } .whatis p::before { content: "x" } .elsewhere { color: green } @media (min-width: 1px) { .whatis { gap: 3px } }</style>'
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    cardOf('<p>Tide</p>')
    await (await photographer()).look(LAID)
    const photo = asXml(pictures[0])
    expect([photo.documentElement.getAttribute('data-theme'), photo.querySelector('.whatis')!.getAttribute('data-filmed')]).toEqual(['light', 'seen'])
    const sheet = photo.querySelector('style')!.textContent!
    expect(['--ink', 'content', 'gap'].every((rule) => sheet.includes(rule))).toBe(true)
    expect(sheet).not.toContain('elsewhere')
  })

  it('is drawn where the card stands on the stage, as the film holds the stage', async () => {
    cardOf('<p>Tide</p>')
    const photos = await photographer()
    await photos.look(LAID)
    drawn.length = 0
    expect(photos.draw(pen as never, HELD, null)).toBe(true)
    // The card stands 8 px from the corner of the stage, with 48 px of room round it in the photograph.
    expect(drawn).toEqual([[10 + (8 - 48) * 2, 20 + (8 - 48) * 2]])
  })

  it('has the dots of its small map drawn over it where they run, and holds none itself', async () => {
    document.head.innerHTML = "<style>.neighbours[data-flow='travel'] svg { background-size: 4px 4px }</style>"
    const card = cardOf('<div class="neighbours"><svg class="neighbours__stroke" data-way="one"></svg></div>')
    card.querySelector('svg')!.getBoundingClientRect = () => new DOMRect(128, 78, 30, 20)
    const photos = await photographer()
    await photos.look(LAID)
    expect(asXml(pictures[0]).querySelector('[data-flow]')).toBeNull()
    photos.draw(pen as never, HELD, null)
    expect(dots).toEqual([])
    photos.draw(pen as never, HELD, { phase: 0.5, back: false })
    // The card stands at 8, 8 of the stage and the stroke at 20, 20 of the card, 30 by 20.
    expect(dots).toEqual([[10 + (8 + 20 + 15) * 2, 20 + (8 + 20 + 10) * 2]])
  })

  it('is made once for a card that says the same, and anew where it says something else', async () => {
    const card = cardOf('<p>Tide</p>')
    const photos = await photographer()
    await photos.look(LAID)
    await photos.look(null)
    expect(photos.draw(pen as never, HELD, null)).toBe(false)
    await photos.look({ ...LAID, came: 900 })
    expect(pictures).toHaveLength(1)
    card.querySelector('p')!.textContent = 'Ebb'
    await photos.look({ ...LAID, came: 900 })
    expect(pictures).toHaveLength(2)
  })

  it('is made for a tile that is lit and kept for the film: a hand that comes back to that tile asks for none', async () => {
    const photos = await photographer()
    const tile = cardOf('<button class="neighbours__tile">Tide</button>').querySelector('button')!
    for (const lit of [false, true, false, true]) {
      tile.toggleAttribute('data-lit', lit)
      await photos.look(LAID)
    }
    expect(pictures.map((text) => asXml(text).querySelector('button')!.hasAttribute('data-lit'))).toEqual([false, true])
  })

  it('waits for the small picture of a diagram inside, in whose place the card has an empty plate until it is made', async () => {
    const card = cardOf('<span class="whatis__picture"></span>')
    const photos = await photographer()
    let turns = 0
    vi.stubGlobal('requestAnimationFrame', (turn: () => void) => {
      turns += 1
      if (turns === 9) card.innerHTML = '<img class="whatis__picture" alt="Inside" src="data:image/png;base64,AAAA">'
      setTimeout(turn, 0)
    })
    await photos.look(LAID)
    expect(pictures).toHaveLength(1)
    expect(pictures[0]).toContain('alt="Inside"')
  })

  it('has no picture that an address of the page points on to: such an answer is refused', async () => {
    const asks = vi.fn(async (_: string, how?: RequestInit) => {
      if (how?.redirect === 'error') throw new TypeError('redirected')
      return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } })
    })
    vi.stubGlobal('fetch', asks)
    cardOf('<p>Tide</p><img alt="moved" src="/moved.png">')
    await (await photographer()).look(LAID)
    expect(asks).toHaveBeenCalledTimes(1)
    expect([asXml(pictures[0]).querySelectorAll('img').length, asXml(pictures[0]).querySelector('p')!.textContent]).toEqual([0, 'Tide'])
  })

  it('waits once in a film for a picture that does not come, and the cards after it are photographed without a wait', async () => {
    const photos = await photographer()
    vi.useFakeTimers()
    try {
      hangs = () => true
      const card = cardOf('<p>Tide</p><img alt="late" src="data:image/png;base64,AAAA">')
      const first = photos.look(LAID)
      await vi.advanceTimersByTimeAsync(3500)
      await first
      expect([decoded.splice(0), pictures.length]).toEqual([['late'], 1])
      card.querySelector('p')!.textContent = 'Ebb'
      const second = photos.look({ ...LAID, came: 900 })
      await vi.advanceTimersByTimeAsync(500)
      await second
      expect([decoded, pictures.length]).toEqual([[], 2])
    } finally {
      vi.useRealTimers()
    }
  })

  it('is given up at once where the film is stopped while a picture of the card is waited for', async () => {
    hangs = () => true
    cardOf('<p>Tide</p><img alt="late" src="data:image/png;base64,AAAA">')
    const photos = await photographer()
    const look = photos.look(LAID)
    await vi.waitFor(() => expect(decoded).toEqual(['late']))
    stopped.abort()
    await look
    expect([photos.draw(pen as never, HELD, null), pictures]).toEqual([false, []])
    await photos.look({ ...LAID, came: 900 })
    expect(pictures).toEqual([])
  })

  it('has the colours of the app where the computer of whoever saves forces others', async () => {
    document.head.innerHTML = '<style>.whatis { color: navy } @media (forced-colors: active) { .whatis { border: 1px solid } }</style>'
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    cardOf('<p>Tide</p>')
    await (await photographer()).look(LAID)
    const sheet = asXml(pictures[0]).querySelector('style')!.textContent!
    expect([sheet.includes('navy'), sheet.includes('border'), sheet.includes('forced-color-adjust:none!important')]).toEqual([true, false, true])
  })

  it('is none where the browser refuses it, and the next card has one again', async () => {
    const card = cardOf('<p>Tide</p>')
    const photos = await photographer()
    reads = () => {
      throw new Error('refused')
    }
    await photos.look(LAID)
    expect(photos.draw(pen as never, HELD, null)).toBe(false)
    reads = () => {}
    card.querySelector('p')!.textContent = 'Ebb'
    await photos.look({ ...LAID, came: 900 })
    expect(photos.draw(pen as never, HELD, null)).toBe(true)
  })

  it.each<[string, () => void]>([
    ['keeps the pixels of such a picture to itself', () => void (pixels = () => { throw new DOMException('closed', 'SecurityError') })],
    ['draws nothing of a page', () => void (pixels = () => new Uint8ClampedArray(4))],
  ])('is of no card of a film in a browser that %s', async (_, happens) => {
    happens()
    expect(await cardPhotos(stage, 1, stopped.signal)).toBeNull()
  })
})
