import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadedWith, sourcesOf } from '../../testing/imports'
import { BLOCK_ATTRIBUTE, BLOCK_BOUND, BLOCK_CLASS } from '../block/blockForm'
import { blockOf, bodyOf, diagramWith, HOSTILE, marks } from '../block/blockTestkit'
import { loadBlocks, LOSSES_BOUND, SILENCE_BOUND, SILENCE_TICK } from './blockLoader'
import { LIVE_AT_ONCE, LOADING_AT_ONCE, READING_SHARE, TIMED_ALONE, TURN_BOUND } from './frameTurns'
import { FRAME_TITLE, framePage } from './framePage'
import type { StageLaid } from './framePage'
import { FOOT_ATTRIBUTE, FRAME_ATTRIBUTE, GRAPHICS_LOST, HAS_PLAY, LINE_ATTRIBUTE, PLACE_ATTRIBUTE, PLAYS_ATTRIBUTE, PORT_WORD, READER_PLAYED, READER_STOPPED, SAID_ATTRIBUTE, STAGE_MOUNTED, STATE_ATTRIBUTE, stateSaid, TOKEN_FORM, TOKEN_META, tokenSaid, VIEWER_ATTRIBUTE } from './loaderStates'
import { SENTENCES } from './viewerSentences'

const STAGE: StageLaid = { script: 'void 0', hash: `sha256-${'A'.repeat(43)}=`, version: '0.0.0-row' }
const DIAGRAM = { format: 'made-up', name: 'Orders' }

/** One end of a made-up pair of ports: what was sent into it, and the listener that the loader laid on it. */
interface Port {
  sent: unknown[]
  closed: boolean
  onmessage: ((event: { data: unknown }) => void) | null
  postMessage: (word: unknown) => void
  close: () => void
}
const port = (): Port => {
  const sent: unknown[] = []
  const made: Port = { sent, closed: false, onmessage: null, postMessage: (word) => void sent.push(word), close: () => void (made.closed = true) }
  return made
}

interface Pair {
  port1: Port
  port2: Port
}

/** The pairs of ports that the loader made, newest last. */
let pairs: Pair[] = []

/** The pairs whose second port each frame was handed, newest last: one for every load that the loader heard. */
const handedTo = new WeakMap<Element, Pair[]>()

beforeEach(() => {
  pairs = []
  vi.useFakeTimers()
  vi.stubGlobal(
    'MessageChannel',
    class {
      port1 = port()
      port2 = port()
      constructor() {
        pairs.push(this)
      }
    },
  )
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** What each page handed to the windows of its frames, newest last. */
const handedIn = new WeakMap<Document, unknown[][]>()

/** The window of a page of these rows, with the kinds of its things. */
const viewOf = (page: Document) => page.defaultView as Window & typeof globalThis

/** How tall the room of a frame is in the layout of these rows, in pixels. */
const ROOM = 263

/** How a browser would lay one block of a row out: these rows have no browser. */
interface Layout {
  /** Whether the block is laid out at all: a block that its page hides is not. */
  laidOut: boolean
  /** Whether the block holds its floats by itself, as a cell of a table does. */
  holdsItsFloats: boolean
  /** How far under the head of the block a float of the page reaches beside it. */
  floatOfThePage: number
  /** How tall the page makes the block, whatever stands in it; nothing where what stands in it says. */
  fixed?: number
}
const layouts = new WeakMap<Element, Partial<Layout>>()
const SENTENCE = 45

/** Where the foot of a block, of its place or of the box at its foot lies under the head of the block, in the layout of the block. */
function footIn(block: Element, thing: Element): number {
  const { holdsItsFloats = false, floatOfThePage = 0, fixed } = layouts.get(block) ?? {}
  const children = [...block.children] as HTMLElement[]
  const room = children.some((child) => child.hasAttribute(PLACE_ATTRIBUTE)) ? ROOM : 0
  const foot = children.find((child) => child.hasAttribute(FOOT_ATTRIBUTE))
  const footAt = foot?.style.getPropertyValue('clear') === 'both' ? Math.max(SENTENCE, room, floatOfThePage) : SENTENCE
  if (thing === foot) return footAt
  if (thing !== block) return room
  return fixed ?? (holdsItsFloats ? Math.max(SENTENCE, room) : foot ? footAt : SENTENCE)
}

/**
 * The layout of a page of these rows. A block that a row gave a layout is measured by it, with its place and
 * the box at its foot. Any other block holds what stands in it: its place ends where the block ends. A block
 * is laid out unless its row or its own style says otherwise.
 */
function layOut(page: Document): void {
  const kind = viewOf(page).Element.prototype
  const measured = kind.getBoundingClientRect
  const ofTheLoader = (thing: Element): boolean => thing.hasAttribute(PLACE_ATTRIBUTE) || thing.hasAttribute(FOOT_ATTRIBUTE)
  kind.getClientRects = function (this: HTMLElement) {
    return ((layouts.get(this)?.laidOut ?? this.style.display !== 'none') ? [{}] : []) as unknown as DOMRectList
  }
  kind.getBoundingClientRect = function (this: Element) {
    const block = ofTheLoader(this) ? this.parentElement : this
    if (block === null) return measured.call(this)
    if (layouts.has(block)) return { bottom: footIn(block, this) } as DOMRect
    return block === this ? measured.call(this) : block.getBoundingClientRect()
  }
}

/**
 * A page of a person with these elements between two paragraphs, read by a real parser; nothing of it runs.
 * A frame in it has a window that keeps what it is handed. The window is laid on the kind of a frame, where
 * the loader reads it, so that a page of these rows can name its own things as it likes.
 */
function pageOf(...elements: string[]): HTMLElement {
  const body = bodyOf(`<p>Before.</p>${elements.join('')}<p>After.</p>`)
  const page = body.ownerDocument
  const handed: unknown[][] = []
  handedIn.set(page, handed)
  layOut(page)
  Object.defineProperty(viewOf(page).HTMLIFrameElement.prototype, 'contentWindow', {
    configurable: true,
    get(this: Element) {
      const keeps = (...given: unknown[]): void => {
        handed.push(given)
        handedTo.set(this, [...(handedTo.get(this) ?? []), pairs[pairs.length - 1]])
      }
      return { postMessage: keeps }
    },
  })
  return body
}
const div = (attribute = JSON.stringify({ diagram: DIAGRAM }), word = 0) => `<div class="${BLOCK_CLASS.read[word]}" ${BLOCK_ATTRIBUTE.read[word]}='${attribute}'>A sentence.</div>`
const framesOf = (within: Element) => [...within.querySelectorAll('iframe')]
const stateOf = (block: Element) => block.getAttribute(STATE_ATTRIBUTE)

/** The token that the page of a frame holds, read from the text that the frame was handed. */
const tokenOf = (frame: Element): string => new RegExp(`<meta name="${TOKEN_META}" content="([^"]*)">`).exec(frame.getAttribute('srcdoc') ?? '')?.[1] ?? ''

/**
 * The frame of a block has loaded, or loads anew: what the page handed to it, and the page's end of the newest
 * port. The parser of these rows may have said the first load by itself: that one is not said a second time.
 */
function loaded(block: Element, anew = false) {
  const [frame] = framesOf(block)
  if (anew || !handedTo.has(frame)) frame.dispatchEvent(new (block.ownerDocument.defaultView as Window & typeof globalThis).Event('load'))
  const [pair] = (handedTo.get(frame) ?? []).slice(-1)
  return { frame, handed: handedIn.get(block.ownerDocument), pair, token: tokenOf(frame), says: (word: unknown) => pair.port1.onmessage?.({ data: word }) }
}

/** The frame of a block has loaded and has said the token of its own page as its first word. */
function proven(block: Element) {
  const frame = loaded(block)
  frame.says(tokenSaid(frame.token))
  return frame
}

/** The page takes the frame of a block out of it, and the watcher of the children of the block has said so. */
async function frameTakenOutOf(block: Element): Promise<void> {
  framesOf(block)[0].remove()
  await Promise.resolve()
}

/** The frame of a block says its token and that its stage is mounted: its turn is free, and its block says loading still. */
const mounted = (block: Element): void => proven(block).says(STAGE_MOUNTED)

describe('the loader in a page of a person', () => {
  it('lays one frame in each block: scripts and nothing more, the page of the stage as its text, the state and the version of the viewer on the block', () => {
    const body = pageOf(div(), '<p>Between.</p>', div(), div())
    loadBlocks(body.ownerDocument, STAGE)
    const blocks = [...body.querySelectorAll('div')]
    // Each block in its turn: one frame loads at a time.
    for (const block of blocks) {
      const [frame] = framesOf(block)
      expect([frame.getAttribute('sandbox'), frame.getAttribute('srcdoc'), frame.hasAttribute(FRAME_ATTRIBUTE), frame.hasAttribute('src')]).toEqual(['allow-scripts', framePage(STAGE, tokenOf(frame)), true, false])
      expect([frame.title, frame.getAttribute('srcdoc')?.includes(`<title>${FRAME_TITLE}</title>`)]).toEqual([FRAME_TITLE, true])
      expect([stateOf(block), block.getAttribute(VIEWER_ATTRIBUTE), block.textContent]).toEqual(['loading', STAGE.version, 'A sentence.'])
      mounted(block)
    }
    expect(blocks.map((block) => framesOf(block).length)).toEqual([1, 1, 1])
    expect(framesOf(body).length).toBe(3)
  })

  it('tells a frame that is laid anew that the reader had stopped the diagram, before its text, and not where they played it again', () => {
    const handedAnewAfter = (...pressed: string[]): unknown[] => {
      const body = pageOf(div())
      loadBlocks(body.ownerDocument, STAGE)
      const [block] = body.querySelectorAll('div')
      const frame = proven(block)
      const first = [...frame.pair.port1.sent]
      frame.says('first picture')
      for (const word of [...pressed, GRAPHICS_LOST]) frame.says(word)
      return [first.length, proven(block).pair.port1.sent.length, proven(block).pair.port1.sent[0]]
    }
    const text = JSON.stringify({ diagram: DIAGRAM })
    expect([handedAnewAfter(READER_STOPPED), handedAnewAfter(READER_STOPPED, READER_PLAYED), handedAnewAfter()]).toEqual([[1, 2, READER_STOPPED], [1, 1, text], [1, 1, text]])
  })

  it('says on the block that its diagram has something to play once its frame said so, and its state stays', () => {
    const body = pageOf(div())
    loadBlocks(body.ownerDocument, STAGE)
    const [block] = body.querySelectorAll('div')
    const frame = proven(block)
    const before = block.hasAttribute(PLAYS_ATTRIBUTE)
    frame.says(HAS_PLAY)
    expect([before, block.getAttribute(PLAYS_ATTRIBUTE), stateOf(block)]).toEqual([false, '', 'loading'])
  })

  it('takes a block under every word that a block was ever written with', () => {
    expect(BLOCK_CLASS.read.length).toBeGreaterThan(1)
    const body = pageOf(...BLOCK_CLASS.read.map((_word, index) => div(undefined, index)))
    loadBlocks(body.ownerDocument, STAGE)
    expect([...body.querySelectorAll('div')].map(stateOf)).toEqual(BLOCK_CLASS.read.map((_word, index) => (index === 0 ? 'loading' : 'waiting')))
  })

  it('leaves alone what is no block: another element of the class, a div with the attribute alone', () => {
    const [name, attribute] = [BLOCK_CLASS.written, BLOCK_ATTRIBUTE.written]
    const body = pageOf(`<span class="${name}" ${attribute}="{}">a</span>`, `<div ${attribute}="{}">c</div>`)
    const before = body.innerHTML
    loadBlocks(body.ownerDocument, STAGE)
    expect(body.innerHTML).toBe(before)
  })

  it('does not find a block inside a shadow root: its sentence stays and it says no state', () => {
    const body = pageOf('<section></section>', div())
    const [host] = [...body.querySelectorAll('section')]
    const shadow = host.attachShadow({ mode: 'open' })
    shadow.innerHTML = div()
    loadBlocks(body.ownerDocument, STAGE)
    const [inside] = [...shadow.querySelectorAll('div')]
    expect([stateOf(inside), framesOf(inside).length, inside.textContent, [...body.querySelectorAll('div')].map(stateOf)]).toEqual([null, 0, 'A sentence.', ['loading']])
  })

  it.each(BLOCK_CLASS.read)('lays no frame in a div of the class %s that has no attribute: it says that it holds no JSON, its sentence stays, and the sentence of the state stands after it', (name) => {
    const body = pageOf(`<div class="${name}">A sentence.</div>`)
    loadBlocks(body.ownerDocument, STAGE)
    const block = body.querySelector('div')!
    expect(framesOf(body)).toHaveLength(0)
    expect([stateOf(block), block.getAttribute(VIEWER_ATTRIBUTE), block.textContent]).toEqual(['no JSON', STAGE.version, `A sentence.${SENTENCES['no JSON']}`])
    expect([...block.children].map((child) => [child.tagName, child.hasAttribute(SAID_ATTRIBUTE), child.textContent])).toEqual([['P', true, SENTENCES['no JSON']]])
  })

  it('says the sentence of a state once where a page was saved with the sentence in it', () => {
    const body = pageOf(`<div class="${BLOCK_CLASS.written}">A sentence.<p ${SAID_ATTRIBUTE}>Said at an earlier visit.</p></div>`)
    loadBlocks(body.ownerDocument, STAGE)
    expect(body.querySelector('div')?.textContent).toBe(`A sentence.${SENTENCES['no JSON']}`)
  })

  it('run twice it lays one frame a block, and a later run takes the blocks that came since', () => {
    const body = pageOf(div())
    loadBlocks(body.ownerDocument, STAGE)
    const [first] = framesOf(body)
    loadBlocks(body.ownerDocument, STAGE)
    expect(framesOf(body)).toEqual([first])
    body.insertAdjacentHTML('beforeend', div())
    loadBlocks(body.ownerDocument, STAGE)
    expect([...body.querySelectorAll('div')].map((block) => [framesOf(block).length, stateOf(block)])).toEqual([
      [1, 'loading'],
      [0, 'waiting'],
    ])
    expect(framesOf(body)[0]).toBe(first)
  })

  it('lays its own frame anew where a frame of its mark came with the text of the page', () => {
    const body = pageOf(div().replace('A sentence.', `<iframe ${FRAME_ATTRIBUTE} sandbox="allow-scripts" srcdoc="kept from an earlier visit"></iframe>`))
    loadBlocks(body.ownerDocument, STAGE)
    expect(framesOf(body).map((frame) => frame.getAttribute('srcdoc'))).toEqual(framesOf(body).map((frame) => framePage(STAGE, tokenOf(frame))))
    expect(framesOf(body).map(tokenOf)).toEqual([expect.stringMatching(TOKEN_FORM)])
  })

  it('lays no frame for an attribute that is a character longer than a block may be, says so on the block and after its sentence', () => {
    const body = pageOf(div('a'.repeat(BLOCK_BOUND + 1)), div('a'.repeat(BLOCK_BOUND)))
    loadBlocks(body.ownerDocument, STAGE)
    const [long, whole] = [...body.querySelectorAll('div')]
    expect([framesOf(long).length, stateOf(long), long.textContent, long.getAttribute(VIEWER_ATTRIBUTE)]).toEqual([0, 'too long', `A sentence.${SENTENCES['too long']}`, STAGE.version])
    expect([framesOf(whole).length, stateOf(whole)]).toEqual([1, 'loading'])
  })

  it.each(HOSTILE)('a diagram with %s adds one frame to the page, the same to the letter as the frame of any other diagram but for its token, and nothing else', (_what, text) => {
    const body = pageOf(blockOf(diagramWith(text)).div)
    const [block] = [...body.querySelectorAll('div')]
    const held = block.getAttribute(BLOCK_ATTRIBUTE.written)
    loadBlocks(body.ownerDocument, STAGE)
    expect(Array.from(body.querySelectorAll('*'), (element) => element.tagName)).toEqual(['P', 'DIV', 'IFRAME', 'P'])
    expect(block.getAttribute(BLOCK_ATTRIBUTE.written)).toBe(held)
    const tame = pageOf(div())
    loadBlocks(tame.ownerDocument, STAGE)
    const withoutToken = (frame: Element) => frame.outerHTML.replace(tokenOf(frame), '')
    expect(framesOf(block).map(withoutToken)).toEqual(framesOf(tame).map(withoutToken))
    expect(framesOf(block)[0].getAttribute('srcdoc')).toBe(framePage(STAGE, tokenOf(framesOf(block)[0])))
  })
})

describe('what a block and its frame say to each other', () => {
  it('makes the token of a frame of 128 bits of the browser’s chance, as 32 small hexadecimal letters', () => {
    const chance = vi.spyOn(crypto, 'getRandomValues').mockImplementation((bytes) => {
      if (bytes instanceof Uint8Array) for (const index of bytes.keys()) bytes[index] = index * 17
      return bytes
    })
    const body = pageOf(div())
    loadBlocks(body.ownerDocument, STAGE)
    chance.mockRestore()
    expect(framesOf(body).map(tokenOf)).toEqual(['00112233445566778899aabbccddeeff'])
  })

  it('gives each frame a token of its own', () => {
    const body = pageOf(div(), div(), div())
    loadBlocks(body.ownerDocument, STAGE)
    for (const block of body.querySelectorAll('div')) mounted(block)
    const tokens = framesOf(body).map(tokenOf)
    expect([tokens.every((token) => TOKEN_FORM.test(token)), new Set(tokens).size]).toEqual([true, 3])
  })

  it('at its load the frame is handed one port under a word and nothing more: no text goes over the port', () => {
    const body = pageOf(blockOf(diagramWith(HOSTILE[1][1])).div)
    loadBlocks(body.ownerDocument, STAGE)
    const [block] = [...body.querySelectorAll('div')]
    const { handed, pair } = loaded(block)
    expect(handed).toEqual([[PORT_WORD, '*', [pair.port2]]])
    expect(pair.port1.sent).toEqual([])
  })

  it('the text of the attribute goes over the port, as it stands, once the frame has said the token of its page as its first word', () => {
    const body = pageOf(blockOf(diagramWith(HOSTILE[1][1])).div)
    loadBlocks(body.ownerDocument, STAGE)
    const [block] = [...body.querySelectorAll('div')]
    const { pair, says, token } = loaded(block)
    says(tokenSaid(token))
    expect(pair.port1.sent).toEqual([block.getAttribute(BLOCK_ATTRIBUTE.written)])
    expect(stateOf(block)).toBe('loading')
  })

  /** What a document that is not the page of the frame can say first: every word of a frame, the words of the handover, and tokens that are not this frame's. */
  const NOT_ITS_TOKEN: readonly (readonly [what: string, first: (token: string) => unknown])[] = [
    ['a word of a frame', () => 'here'],
    ['the first picture', () => 'first picture'],
    ['the word of the port', () => PORT_WORD],
    ['the word of the token without a token', () => tokenSaid('')],
    ['the token of another frame', () => tokenSaid('0'.repeat(32))],
    ['its token without the word', (token) => token],
    ['its token in capitals', (token) => tokenSaid(token.toUpperCase())],
    ['its token with a letter more', (token) => `${tokenSaid(token)}0`],
    ['an empty text', () => ''],
    ['a thing that is no text', (token) => ({ token })],
  ]
  it.each(NOT_ITS_TOKEN)('a document whose first word is %s gets the port and never the text, and goes: its block is laid anew with a frame of its own', (_what, first) => {
    const body = pageOf(div())
    loadBlocks(body.ownerDocument, STAGE)
    const [block] = [...body.querySelectorAll('div')]
    const { frame, pair, says, token } = loaded(block)
    says(first(token))
    // The first word was the only chance: the token and a picture that come after it are not heard.
    says(tokenSaid(token))
    says('first picture')
    expect([pair.port1.sent, pair.port1.closed, stateOf(block), block.textContent, framesOf(block).map((anew) => anew === frame)]).toEqual([[], true, 'loading', 'A sentence.', [false]])
  })

  it('the sentence stays until the frame says its first picture, and then the frame stands alone in the block', () => {
    const body = pageOf(div())
    loadBlocks(body.ownerDocument, STAGE)
    const [block] = [...body.querySelectorAll('div')]
    const { frame, says } = proven(block)
    says('here')
    expect([stateOf(block), block.textContent]).toEqual(['loading', 'A sentence.'])
    says('first picture')
    expect([stateOf(block), block.textContent, [...block.childNodes]]).toEqual(['shown', '', [frame]])
  })

  it.each(['too long', 'no JSON', 'no diagram', 'newer', 'no graphics'] as const)('a frame that says "%s" leaves the sentence, and the block says the same word', (word) => {
    const body = pageOf(div())
    loadBlocks(body.ownerDocument, STAGE)
    const [block] = [...body.querySelectorAll('div')]
    proven(block).says(word)
    expect([stateOf(block), block.textContent, framesOf(block).length]).toEqual([word, 'A sentence.', 1])
  })

  it('a frame that has loaded and stays silent for so long goes and its block is laid anew; after so many layings the block says refused for good, and a token that comes late is not heard: no text, no frame, refused still', () => {
    const body = pageOf(div())
    loadBlocks(body.ownerDocument, STAGE)
    const [block] = [...body.querySelectorAll('div')]
    const silent: ReturnType<typeof loaded>[] = []
    for (let laying = 0; laying <= LOSSES_BOUND; laying++) {
      const frame = loaded(block)
      silent.push(frame)
      vi.advanceTimersByTime(SILENCE_BOUND - 1)
      expect([stateOf(block), framesOf(block)]).toEqual(['loading', [frame.frame]])
      vi.advanceTimersByTime(1)
      expect(framesOf(block).includes(frame.frame)).toBe(false)
    }
    const refused = [stateOf(block), framesOf(block).length, block.textContent]
    for (const { says, token } of silent) {
      says(tokenSaid(token))
      says('first picture')
    }
    const late = [stateOf(block), framesOf(block).length, block.textContent]
    expect([refused, late, silent.map(({ pair }) => [pair.port1.sent, pair.port1.closed])]).toEqual([['refused', 0, 'A sentence.'], ['refused', 0, 'A sentence.'], times(LOSSES_BOUND + 1, [[], true])])
  })

  it('a frame that loads anew, as the frame of a block that was moved does, is handed a new port, gets the text after its token and shows again', () => {
    const body = pageOf(div())
    loadBlocks(body.ownerDocument, STAGE)
    const [block] = [...body.querySelectorAll('div')]
    const first = proven(block)
    first.says('first picture')
    const anew = loaded(block, true)
    expect([stateOf(block), anew.handed?.length, anew.pair === first.pair, first.pair.port1.closed, anew.pair.port1.sent]).toEqual(['loading', 2, false, true, []])
    anew.says(tokenSaid(anew.token))
    expect(anew.pair.port1.sent).toEqual([block.getAttribute(BLOCK_ATTRIBUTE.written)])
    anew.says('first picture')
    expect([stateOf(block), [...block.childNodes]]).toEqual(['shown', [anew.frame]])
  })

  it('one load of a laying may come over a load that said nothing, as in a browser that says a load for an empty document first: the frame stays, and what the earlier load left is heard no more, not a word over its port, not its silence', () => {
    const body = pageOf(div())
    loadBlocks(body.ownerDocument, STAGE)
    const [block] = [...body.querySelectorAll('div')]
    const first = loaded(block)
    vi.advanceTimersByTime(SILENCE_BOUND - 1)
    const anew = loaded(block, true)
    anew.says(tokenSaid(anew.token))
    first.says(tokenSaid(first.token))
    first.says('first picture')
    vi.advanceTimersByTime(1)
    expect([stateOf(block), framesOf(block), first.pair.port1.sent, anew.pair.port1.sent.length]).toEqual(['loading', [first.frame], [], 1])
  })

  it('a second load of a laying over a load that said nothing costs the block its frame, at once', () => {
    const body = pageOf(div())
    loadBlocks(body.ownerDocument, STAGE)
    const [block] = [...body.querySelectorAll('div')]
    const first = loaded(block)
    loaded(block, true)
    const spared = framesOf(block)
    const second = loaded(block, true)
    expect([spared, framesOf(block).includes(first.frame), stateOf(block), second.pair.port1.closed, block.textContent]).toEqual([[first.frame], false, 'loading', true, 'A sentence.'])
  })

  it('a frame that said its token and no word yet is not said to be refused', () => {
    const body = pageOf(div())
    loadBlocks(body.ownerDocument, STAGE)
    const [block] = [...body.querySelectorAll('div')]
    proven(block)
    vi.advanceTimersByTime(SILENCE_BOUND * 2)
    expect(stateOf(block)).toBe('loading')
  })

  it('a frame that spoke in time is not said to be refused', () => {
    const body = pageOf(div())
    loadBlocks(body.ownerDocument, STAGE)
    const [block] = [...body.querySelectorAll('div')]
    proven(block).says('here')
    vi.advanceTimersByTime(SILENCE_BOUND * 2)
    expect(stateOf(block)).toBe('loading')
  })

  it('a frame that says its words ten thousand times over leaves the block in the state of its last word, and was sent the text once', () => {
    const body = pageOf(div())
    loadBlocks(body.ownerDocument, STAGE)
    const [block] = [...body.querySelectorAll('div')]
    const { pair, says, token } = proven(block)
    for (let round = 0; round < 10_000; round += 1) for (const word of ['here', 'no JSON', tokenSaid(token), 'too long']) says(word)
    says('no diagram')
    expect([stateOf(block), block.textContent, framesOf(block).length, pair.port1.sent.length]).toEqual(['no diagram', 'A sentence.', 1, 1])
  })

  it('takes eight words from a frame and no other: not a text of a stranger, not a thing that is no text', () => {
    const words = ['here', 'first picture', 'too long', 'no JSON', 'no diagram', 'newer', 'no graphics']
    expect(words.map(stateSaid)).toEqual(['loading', 'shown', 'too long', 'no JSON', 'no diagram', 'newer', 'no graphics'])
    const others = ['', 'refused', 'loading', 'waiting', 'shown', 'toString', 'constructor', '__proto__', 'Here', ...HOSTILE.map(([, text]) => text), marks(0x3c, 0x62, 0x3e), 1, null, undefined, {}, ['here'], { word: 'here' }]
    expect(others.map(stateSaid)).toEqual(others.map(() => undefined))
    const body = pageOf(div())
    loadBlocks(body.ownerDocument, STAGE)
    const [block] = [...body.querySelectorAll('div')]
    const { says } = proven(block)
    for (const other of others) says(other)
    expect([stateOf(block), block.textContent]).toEqual(['loading', 'A sentence.'])
  })
})

/** A stand-in for the browser's watcher of nearness: what it watches, what it was made with, and a way to say that blocks came near or went far. */
interface Watcher {
  watched: Set<Element>
  options: IntersectionObserverInit | undefined
  says: (near: boolean, ...blocks: Element[]) => void
}
let watchers: Watcher[] = []

/** From here on a page has a watcher of nearness, and no block is near until a row says so. */
function watchNearness(): void {
  watchers = []
  vi.stubGlobal(
    'IntersectionObserver',
    class implements Watcher {
      watched = new Set<Element>()
      options: IntersectionObserverInit | undefined
      says: Watcher['says']
      constructor(hears: (entries: { target: Element; isIntersecting: boolean }[]) => void, options?: IntersectionObserverInit) {
        this.options = options
        this.says = (near, ...blocks) => hears(blocks.filter((block) => this.watched.has(block)).map((target) => ({ target, isIntersecting: near })))
        watchers.push(this)
      }
      observe(block: Element): void {
        this.watched.add(block)
      }
      unobserve(block: Element): void {
        this.watched.delete(block)
      }
    },
  )
}

/** A page of this many blocks, taken by the loader: its blocks, and what each says and holds. */
function taken(count: number) {
  const body = pageOf(...Array.from({ length: count }, () => div()))
  loadBlocks(body.ownerDocument, STAGE)
  const blocks = [...body.querySelectorAll('div')]
  return { blocks, states: () => blocks.map(stateOf), frames: () => blocks.map((block) => framesOf(block).length) }
}
const times = <Value>(count: number, value: Value): Value[] => Array.from({ length: count }, () => value)

describe('which blocks get their frames, and when', () => {
  it('a block far from the seen part of the page waits: it says so, has no frame and keeps its sentence, and gets its frame when it comes near', () => {
    watchNearness()
    const { blocks, states, frames } = taken(2)
    expect([states(), frames(), blocks.map((block) => block.textContent)]).toEqual([times(2, 'waiting'), [0, 0], times(2, 'A sentence.')])
    watchers[0].says(true, blocks[1])
    expect([states(), frames(), [...watchers[0].watched]]).toEqual([['waiting', 'loading'], [0, 1], [blocks[0]]])
  })

  it('watches one screen around the seen part of the page and the seen part itself, with one watcher of each for all its blocks', () => {
    watchNearness()
    taken(3)
    expect(watchers.map((watcher) => [watcher.options, watcher.watched.size])).toEqual([
      [{ rootMargin: '100% 0px' }, 3],
      [undefined, 3],
    ])
  })

  it('of 500 blocks, the three that are near get frames', () => {
    watchNearness()
    const { blocks, states, frames } = taken(500)
    watchers[0].says(true, ...blocks.slice(0, 3))
    for (const block of blocks.slice(0, 3)) mounted(block)
    expect([frames().filter((count) => count > 0).length, states().filter((state) => state === 'waiting').length]).toEqual([3, 497])
  })

  it('until a frame of the page has said its token one frame loads at a time: a frame that goes without a word gives its turn to the next', () => {
    const { blocks, states, frames } = taken(3)
    expect([states(), frames()]).toEqual([['loading', 'waiting', 'waiting'], [1, 0, 0]])
    const silent = loaded(blocks[0])
    vi.advanceTimersByTime(SILENCE_BOUND)
    // A frame that is lost gives its turn back: the next block is laid, alone, and the block that lost its frame waits behind it.
    expect([framesOf(blocks[0]).includes(silent.frame), frames()]).toEqual([false, [0, 1, 0]])
  })

  it('two frames in a row that loaded alone and said their tokens at once let four load at one time: four are laid when the second has said that its stage is mounted, and none beside it before', () => {
    const { blocks, frames } = taken(LIVE_AT_ONCE)
    expect([LOADING_AT_ONCE, TIMED_ALONE, frames()]).toEqual([4, 2, [1, ...times(5, 0)]])
    mounted(blocks[0])
    expect(frames()).toEqual([1, 1, ...times(4, 0)])
    const second = proven(blocks[1])
    expect(frames()).toEqual([1, 1, ...times(4, 0)])
    second.says(STAGE_MOUNTED)
    expect(frames()).toEqual(times(6, 1))
  })

  it.each([
    [0, 4],
    [666, 4],
    [667, 3],
    [1000, 3],
    [1001, 2],
    [2000, 2],
    [2001, 1],
    [2900, 1],
  ])('where the slower of two frames that loaded alone said its token after %i ms, %i frames load at one time: as many beside one as are read in two thirds of the silence that it may keep', (took, atOnce) => {
    const { blocks, frames } = taken(LIVE_AT_ONCE)
    vi.advanceTimersByTime(took)
    mounted(blocks[0])
    mounted(blocks[1])
    expect([READING_SHARE * SILENCE_BOUND, frames().filter((count) => count > 0).length]).toEqual([2000, 2 + atOnce])
  })

  /** A page of six blocks with a watcher of nearness, whose first two blocks came near one after the other, loaded alone and said their tokens at once. */
  function twoTimedQuick() {
    watchNearness()
    const page = taken(LIVE_AT_ONCE)
    const near = (...blocks: Element[]): void => watchers[0].says(true, ...blocks)
    for (const block of page.blocks.slice(0, TIMED_ALONE)) {
      near(block)
      proven(block).says('first picture')
    }
    /** These blocks come near and their frames say no load at their laying, as frames that the thread has not read yet. */
    const nearUnread = (...blocks: Element[]): void => {
      const unheard = (load: Event): void => load.stopImmediatePropagation()
      const document = page.blocks[0].ownerDocument
      document.addEventListener('load', unheard, true)
      near(...blocks)
      document.removeEventListener('load', unheard, true)
    }
    return { ...page, near, nearUnread }
  }

  it('a frame beside which another was laid is not timed: however late their tokens come, four load at one time still', () => {
    const { blocks, frames, near } = twoTimedQuick()
    near(blocks[2], blocks[3])
    vi.advanceTimersByTime(SILENCE_BOUND - SILENCE_TICK)
    for (const block of blocks.slice(2, 4)) proven(block).says('first picture')
    near(blocks[4], blocks[5])
    expect(frames()).toEqual(times(6, 1))
  })

  it('once frames are timed quick, a frame that comes to no word holds up no block behind it: the blocks that come near are laid beside it at once', () => {
    const { blocks, frames, near } = twoTimedQuick()
    near(blocks[2])
    near(blocks[3], blocks[4])
    expect(frames()).toEqual([...times(5, 1), 0])
  })

  /** How many times each of these blocks was handed its text over the newest port of its frame. */
  const textsHanded = (...blocks: Element[]): number[] => blocks.map((block) => (handedTo.get(framesOf(block)[0]) ?? []).slice(-1)[0]?.port1.sent.length ?? 0)

  it('the text of a frame that has said its token waits while a frame laid beside it has said no load: it is handed when that one says its load, and that one is handed its own at its token', () => {
    const { blocks, nearUnread } = twoTimedQuick()
    const pair = blocks.slice(2, 4)
    nearUnread(...pair)
    proven(pair[0])
    expect(textsHanded(...pair)).toEqual([0, 0])
    loaded(pair[1])
    expect(textsHanded(...pair)).toEqual([1, 0])
    proven(pair[1])
    expect(textsHanded(...pair)).toEqual([1, 1])
  })

  it('a load that a frame says ends the wait for that frame alone: a text waits on for a frame beside it that has said none', () => {
    const { blocks, nearUnread } = twoTimedQuick()
    nearUnread(...blocks.slice(2, 5))
    proven(blocks[2])
    loaded(blocks[4])
    expect(textsHanded(blocks[2])).toEqual([0])
    loaded(blocks[3])
    expect(textsHanded(blocks[2])).toEqual([1])
  })

  it('a load that a frame says lets no more load at one time: where a frame was timed slow and one loads at a time, none is laid at a load', () => {
    const { blocks, frames, near, nearUnread } = twoTimedQuick()
    near(blocks[2])
    vi.advanceTimersByTime(SILENCE_BOUND - SILENCE_TICK)
    mounted(blocks[2])
    nearUnread(blocks[3], blocks[4])
    loaded(blocks[3])
    expect(frames()).toEqual([...times(4, 1), 0, 0])
  })

  it('where a browser says a load for an empty document before the load of the page of a frame, the frame beside it is handed its text at that load, as it was at once before, and the frame is heard at its own load', () => {
    const { blocks, frames, states, near } = twoTimedQuick()
    near(blocks[2], blocks[3])
    loaded(blocks[3])
    proven(blocks[2])
    expect(textsHanded(blocks[2])).toEqual([1])
    const itsOwn = loaded(blocks[3], true)
    itsOwn.says(tokenSaid(itsOwn.token))
    expect([textsHanded(blocks[3]), frames().slice(2, 4), states().slice(2, 4)]).toEqual([[1], [1, 1], ['loading', 'loading']])
  })

  it('no frame is laid beside a frame that holds its text until that frame says that its stage is mounted', () => {
    const { blocks, frames, near } = twoTimedQuick()
    near(blocks[2])
    const holdsItsText = proven(blocks[2])
    near(blocks[3], blocks[4])
    expect([textsHanded(blocks[2]), frames()]).toEqual([[1], [1, 1, 1, 0, 0, 0]])
    holdsItsText.says(STAGE_MOUNTED)
    expect(frames()).toEqual([...times(5, 1), 0])
  })

  it('a text waits for the frames beside it for the share of the silence in which they are read, and no longer: a frame that says no load holds the text of one laid with it for two seconds', () => {
    const { blocks, frames, nearUnread } = twoTimedQuick()
    nearUnread(blocks[2], blocks[3])
    proven(blocks[2])
    vi.advanceTimersByTime(READING_SHARE * SILENCE_BOUND - 1)
    expect([READING_SHARE * SILENCE_BOUND, textsHanded(blocks[2])]).toEqual([2000, [0]])
    vi.advanceTimersByTime(1)
    expect([textsHanded(blocks[2]), frames()]).toEqual([[1], [1, 1, 1, 1, 0, 0]])
  })

  it('the wait is paid once a laying: when it ends, every text that waits beside the frame that said no load is handed, and a frame that says its token after that is handed its text at once', () => {
    const { blocks, nearUnread } = twoTimedQuick()
    const [first, second, third] = blocks.slice(2)
    nearUnread(...blocks.slice(2))
    proven(first)
    vi.advanceTimersByTime(1500)
    proven(second)
    vi.advanceTimersByTime(499)
    expect(textsHanded(first, second, third)).toEqual([0, 0, 0])
    vi.advanceTimersByTime(1)
    expect(textsHanded(first, second, third)).toEqual([1, 1, 0])
    proven(third)
    expect(textsHanded(first, second, third)).toEqual([1, 1, 1])
  })

  it('a frame pays the wait once for a frame beside it that says its load late and nothing more: when that one is lost and laid anew, the text that was handed is not handed again', () => {
    const { blocks, frames, near, nearUnread } = twoTimedQuick()
    nearUnread(blocks[2], blocks[3])
    const good = proven(blocks[2])
    vi.advanceTimersByTime(READING_SHARE * SILENCE_BOUND)
    good.says('first picture')
    const silent = loaded(blocks[3]).frame
    vi.advanceTimersByTime(SILENCE_BOUND)
    expect([frames(), good.pair.port1.sent.length]).toEqual([[1, 1, 1, 0, 0, 0], 1])
    near(blocks[3])
    expect([framesOf(blocks[3])[0] === silent, frames(), good.pair.port1.sent.length]).toEqual([false, [1, 1, 1, 1, 0, 0], 1])
  })

  it('a document that says nothing at the head of a page is alone in its turn: the block behind it is laid when its silence ends, after three seconds, and not before', () => {
    const { blocks, frames } = taken(2)
    loaded(blocks[0])
    vi.advanceTimersByTime(SILENCE_BOUND - 1)
    expect([SILENCE_BOUND, frames()]).toEqual([3000, [1, 0]])
    vi.advanceTimersByTime(1)
    expect(frames()).toEqual([0, 1])
  })

  it('a page of twenty blocks of which every third holds a document that says nothing shows its fourteen diagrams, none lost and none refused, within the silence of one such document and a tick', () => {
    watchNearness()
    const { blocks } = taken(20)
    const saysNothing = (block: Element): boolean => blocks.findIndex((one) => one === block) % 3 === 2
    const diagrams = blocks.filter((block) => !saysNothing(block))
    const shown = new Set<Element>()
    const laid = new Set<Element>()
    const lostOrRefused = new Set<Element>()
    watchers[0].says(true, ...blocks)
    const began = Date.now()
    for (let tick = 0; tick < 3000 && shown.size < diagrams.length; tick++) {
      for (const block of blocks) {
        if (shown.has(block)) continue
        if (!saysNothing(block) && stateOf(block) === 'refused') lostOrRefused.add(block)
        if (stateOf(block) !== 'loading' || framesOf(block).length === 0) continue
        if (saysNothing(block)) {
          loaded(block)
          continue
        }
        laid.add(block)
        const frame = proven(block)
        if (textsHanded(block)[0] === 0) continue
        frame.says('first picture')
        shown.add(block)
        // A diagram that is shown is left behind: it stands far, and its place is free for a block that waits.
        standsAt(block, 10_000 + tick)
      }
      vi.advanceTimersByTime(SILENCE_TICK)
      for (const block of diagrams) if (laid.has(block) && !shown.has(block) && stateOf(block) === 'waiting') lostOrRefused.add(block)
    }
    expect([shown.size, lostOrRefused.size, Date.now() - began <= SILENCE_BOUND + SILENCE_TICK]).toEqual([14, 0, true])
  })

  it('a frame that goes before it has said a load holds no text back: the one laid with it is handed its text at once', async () => {
    const { blocks, nearUnread } = twoTimedQuick()
    nearUnread(blocks[2], blocks[3])
    proven(blocks[2])
    expect(textsHanded(blocks[2])).toEqual([0])
    await frameTakenOutOf(blocks[3])
    expect(textsHanded(blocks[2])).toEqual([1])
  })

  it('a frame that says that its stage is mounted before it was handed its text ends its own turn and no more: its text waits as before, and as many frames load at one time as before', () => {
    const { blocks, frames, near, nearUnread } = twoTimedQuick()
    nearUnread(blocks[2], blocks[3])
    proven(blocks[2]).says(STAGE_MOUNTED)
    near(blocks[4], blocks[5])
    expect([textsHanded(blocks[2]), frames()]).toEqual([[0], times(6, 1)])
    for (const block of blocks.slice(3)) proven(block)
    expect(textsHanded(...blocks.slice(2))).toEqual(times(4, 1))
  })

  it('a frame that loads anew while its text waits is handed the text once, over its newest port', () => {
    const { blocks, nearUnread } = twoTimedQuick()
    nearUnread(blocks[2], blocks[3])
    const first = proven(blocks[2])
    const anew = loaded(blocks[2], true)
    anew.says(tokenSaid(anew.token))
    proven(blocks[3])
    expect([first.pair.port1.sent.length, textsHanded(blocks[2], blocks[3])]).toEqual([0, [1, 1]])
  })

  it('in a hundred rounds of six blocks whose frames say their words in a made-up order every turn comes back: no block is left waiting, each ends shown or refused, and no timer is left', () => {
    let chance = 2310
    const below = (bound: number): number => {
      chance = (chance * 1103515245 + 12345) % 2147483648
      return Math.floor((chance / 2147483648) * bound)
    }
    const ends: (string | null)[] = []
    for (let round = 0; round < 100; round++) {
      const { blocks, states } = taken(LIVE_AT_ONCE)
      const loading = (): Element[] => blocks.filter((block) => stateOf(block) === 'loading' && framesOf(block).length === 1)
      for (let step = 0; step < 60 && loading().length > 0; step++) {
        const block = loading()[below(loading().length)]
        const says = [
          () => void proven(block),
          () => mounted(block),
          () => proven(block).says('first picture'),
          () => loaded(block).says('here'),
          () => proven(block).says(GRAPHICS_LOST),
          () => void vi.advanceTimersByTime(below(SILENCE_BOUND + SILENCE_TICK)),
        ]
        says[below(says.length)]()
      }
      // What still loads is brought to its picture, each frame after the bound of the turn before it.
      for (let step = 0; step < 40 && loading().length > 0; step++) {
        proven(loading()[0]).says('first picture')
        vi.advanceTimersByTime(TURN_BOUND)
      }
      vi.advanceTimersByTime(TURN_BOUND)
      ends.push(...states().filter((state) => state !== 'shown' && state !== 'refused'), ...(vi.getTimerCount() > 0 ? ['a timer'] : []))
    }
    expect(ends).toEqual([])
  })

  it('the slower of the last two frames that loaded alone counts: one that came late to its token brings the page back to one at a time, until two quick ones have followed it', () => {
    const { blocks, frames, near } = twoTimedQuick()
    near(blocks[2])
    vi.advanceTimersByTime(SILENCE_BOUND - SILENCE_TICK)
    mounted(blocks[2])
    near(blocks[3], blocks[4], blocks[5])
    expect(frames()).toEqual([...times(4, 1), 0, 0])
    mounted(blocks[3])
    expect(frames()).toEqual([...times(5, 1), 0])
    mounted(blocks[4])
    expect(frames()).toEqual(times(6, 1))
  })

  it('a frame that is lost has the frames timed anew: one loads at a time until two in a row have said their tokens alone', () => {
    const { blocks, frames, near } = twoTimedQuick()
    proven(blocks[0]).says(GRAPHICS_LOST)
    // Four blocks are near and wait, the one that lost its frame among them: one is laid, alone.
    near(blocks[0], blocks[2], blocks[3], blocks[4])
    expect(frames()).toEqual([1, 1, 0, 0, 0, 0])
    mounted(blocks[0])
    expect(frames()).toEqual([1, 1, 1, 0, 0, 0])
    mounted(blocks[2])
    expect(frames()).toEqual([...times(5, 1), 0])
  })

  it('a clock that was set back between a laying and its token leaves one frame at a time, and the next is laid', () => {
    const { blocks, frames } = taken(4)
    for (const block of blocks.slice(0, TIMED_ALONE)) {
      vi.setSystemTime(Date.now() - 5000)
      mounted(block)
    }
    expect(frames()).toEqual([1, 1, 1, 0])
  })

  it('a document that says another word than its token is not timed: one frame loads at a time still', () => {
    const { blocks, frames } = taken(4)
    mounted(blocks[0])
    loaded(blocks[1]).says('here')
    expect(frames()).toEqual([1, 0, 1, 0])
  })

  it('where a frame comes late to its token, no other frame is laid between its load and its token, nor before its turn ends', () => {
    const { blocks, frames } = taken(2)
    const first = loaded(blocks[0])
    vi.advanceTimersByTime(SILENCE_BOUND - SILENCE_TICK)
    expect(frames()).toEqual([1, 0])
    first.says(tokenSaid(first.token))
    expect(frames()).toEqual([1, 0])
    first.says(STAGE_MOUNTED)
    expect(frames()).toEqual([1, 1])
  })

  it('a frame that says that its stage is mounted gives its turn back, once: the next block is laid, and its own block says loading still', () => {
    const { blocks, states, frames } = taken(3)
    const { says } = proven(blocks[0])
    says(STAGE_MOUNTED)
    says(STAGE_MOUNTED)
    expect([states(), frames(), blocks[0].textContent]).toEqual([['loading', 'loading', 'waiting'], [1, 1, 0], 'A sentence.'])
    says('first picture')
    expect([states(), frames()]).toEqual([['shown', 'loading', 'waiting'], [1, 1, 0]])
  })

  it('a turn is given back once: a block that says its state twice frees one place', () => {
    const { blocks, frames } = taken(3)
    const { says } = proven(blocks[0])
    says('first picture')
    says('first picture')
    expect(frames()).toEqual([1, 1, 0])
  })

  it('a frame that goes on loading holds its turn for ten seconds and no longer', () => {
    const { blocks, states, frames } = taken(2)
    proven(blocks[0]).says('here')
    vi.advanceTimersByTime(TURN_BOUND - 1)
    expect([TURN_BOUND, frames()]).toEqual([10_000, [1, 0]])
    vi.advanceTimersByTime(1)
    expect([states(), frames()]).toEqual([times(2, 'loading'), [1, 1]])
  })

  it('a block that came near and went far before its turn gets its frame when it comes near again', () => {
    watchNearness()
    const { blocks, states, frames } = taken(2)
    const [, last] = blocks
    watchers[0].says(true, ...blocks)
    watchers[0].says(false, last)
    proven(blocks[0]).says('first picture')
    expect([states()[1], frames()[1]]).toEqual(['waiting', 0])
    watchers[0].says(true, last)
    expect([states()[1], frames()[1]]).toEqual(['loading', 1])
  })

  it('a block whose frame cannot be laid gives its turn to the next', () => {
    const body = pageOf(...times(3, div()))
    const kind = viewOf(body.ownerDocument).HTMLIFrameElement.prototype
    const lays = Object.getOwnPropertyDescriptor(kind, 'srcdoc')
    let refusals = 1
    Object.defineProperty(kind, 'srcdoc', {
      configurable: true,
      set(this: HTMLIFrameElement, text: string) {
        if (refusals-- > 0) throw new TypeError('This page takes markup of its own making alone.')
        lays?.set?.call(this, text)
      },
    })
    loadBlocks(body.ownerDocument, STAGE)
    expect([...body.querySelectorAll('div')].map(stateOf)).toEqual(['refused', 'loading', 'waiting'])
  })
})

/** From here on a block stands so far below the top of the seen part of its page, in pixels (above it where the number is below nought). */
const standsAt = (block: Element, top: number): void => void (block.getBoundingClientRect = () => ({ top, bottom: top + 100, left: 0, right: 100 }) as DOMRect)

describe('how many frames of a page stand at one time', () => {
  /** A page of seven blocks with a watcher of nearness: the first six came near and are shown, the seventh is far. */
  function sixShownOfSeven() {
    watchNearness()
    const page = taken(LIVE_AT_ONCE + 1)
    const six = page.blocks.slice(0, LIVE_AT_ONCE)
    watchers[0].says(true, ...six)
    const frames = six.map((block) => {
      const frame = proven(block)
      frame.says('first picture')
      return frame
    })
    return { ...page, six, seventh: page.blocks[LIVE_AT_ONCE], shownFrames: frames, near: (...blocks: Element[]) => watchers[0].says(true, ...blocks) }
  }

  it('six at the most: a seventh block that is no nearer to the seen part than any of the six waits with its sentence and no frame', () => {
    const { states, frames, seventh, near } = sixShownOfSeven()
    near(seventh)
    expect([LIVE_AT_ONCE, states(), frames(), seventh.textContent]).toEqual([6, [...times(6, 'shown'), 'waiting'], [...times(6, 1), 0], 'A sentence.'])
  })

  it('where a seventh comes near, the frame that stands farthest from the seen part goes: its block says waiting and shows its sentence again', () => {
    const { blocks, states, frames, seventh, near } = sixShownOfSeven()
    expect(blocks[1].textContent).toBe('')
    standsAt(blocks[0], -1500)
    standsAt(blocks[1], -3000)
    near(seventh)
    expect([states(), frames(), blocks[1].textContent, [...watchers[0].watched]]).toEqual([['shown', 'waiting', ...times(4, 'shown'), 'loading'], [1, 0, 1, 1, 1, 1, 1], 'A sentence.', [blocks[1]]])
  })

  it('a frame that went hears no more: its port is closed, and a word that still comes over it changes nothing', () => {
    const { blocks, states, seventh, shownFrames, near } = sixShownOfSeven()
    standsAt(blocks[0], -3000)
    near(seventh)
    shownFrames[0].says('first picture')
    expect([states()[0], blocks[0].textContent, shownFrames[0].pair.port1.closed]).toEqual(['waiting', 'A sentence.', true])
  })

  it('a block whose frame went is laid anew when it comes near again, in the place of the frame that then stands farthest', () => {
    const { blocks, states, frames, seventh, near } = sixShownOfSeven()
    standsAt(blocks[0], -3000)
    near(seventh)
    proven(seventh).says('first picture')
    standsAt(blocks[0], 0)
    standsAt(seventh, 4000)
    near(blocks[0])
    expect([states(), frames()]).toEqual([['loading', ...times(5, 'shown'), 'waiting'], [...times(6, 1), 0]])
    proven(blocks[0]).says('first picture')
    expect([states()[0], blocks[0].textContent, seventh.textContent]).toEqual(['shown', '', 'A sentence.'])
  })

  it('frames that still load after their turns go for nearer blocks as ones that are shown do', () => {
    watchNearness()
    const { blocks, states, frames } = taken(LIVE_AT_ONCE + 2)
    const six = blocks.slice(0, LIVE_AT_ONCE)
    watchers[0].says(true, ...six)
    for (const block of six.slice(0, 3)) proven(block).says('first picture')
    for (const block of six.slice(3)) mounted(block)
    expect(states().slice(0, LIVE_AT_ONCE)).toEqual([...times(3, 'shown'), ...times(3, 'loading')])
    // No turn is held. The later a block of the six, the farther it stands: the two farthest go for the two blocks that come near.
    six.forEach((block, index) => standsAt(block, -1000 * (index + 1)))
    watchers[0].says(true, ...blocks.slice(LIVE_AT_ONCE))
    expect([states(), frames()]).toEqual([
      [...times(3, 'shown'), 'loading', 'waiting', 'waiting', 'loading', 'loading'],
      [...times(4, 1), 0, 0, 1, 1],
    ])
  })

  it('the blocks that the page took away give the places of their frames back: each says waiting with its sentence, and the blocks that waited are laid', () => {
    watchNearness()
    const { blocks, states, frames } = taken(LIVE_AT_ONCE + 2)
    const six = blocks.slice(0, LIVE_AT_ONCE)
    watchers[0].says(true, ...six)
    for (const block of six) proven(block).says('first picture')
    for (const block of six) block.remove()
    watchers[0].says(true, ...blocks.slice(LIVE_AT_ONCE))
    expect([states(), frames(), six.map((block) => block.textContent)]).toEqual([[...times(6, 'waiting'), 'loading', 'loading'], [...times(6, 0), 1, 1], times(6, 'A sentence.')])
  })

  it('a block that the page took away while its frame loads gives its turn back', () => {
    watchNearness()
    const { blocks, states } = taken(2)
    watchers[0].says(true, ...blocks)
    expect(states()).toEqual(['loading', 'waiting'])
    blocks[0].remove()
    // The watcher of the seen part says that the block left it, which is a walk.
    watchers[1].says(false, blocks[0])
    expect(states()).toEqual(['waiting', 'loading'])
  })

  it('a block that the page took away and put back is laid anew when it comes near again', () => {
    const { blocks, states, frames, seventh, near } = sixShownOfSeven()
    const [first] = blocks
    const page = first.parentElement
    first.remove()
    near(seventh)
    proven(seventh).says('first picture')
    page?.prepend(first)
    standsAt(seventh, 4000)
    near(first)
    expect([states(), frames()]).toEqual([['loading', ...times(5, 'shown'), 'waiting'], [...times(6, 1), 0]])
  })

  it('the blocks that the page emptied and then took away give the places of their frames back and nothing is thrown: the blocks that waited are laid', () => {
    watchNearness()
    const { blocks, states, frames } = taken(LIVE_AT_ONCE + 2)
    const six = blocks.slice(0, LIVE_AT_ONCE)
    watchers[0].says(true, ...six)
    for (const block of six) proven(block).says('first picture')
    for (const block of six) {
      block.replaceChildren()
      block.remove()
    }
    expect(() => watchers[0].says(true, ...blocks.slice(LIVE_AT_ONCE))).not.toThrow()
    expect([states(), frames(), six.map((block) => block.textContent)]).toEqual([[...times(6, 'waiting'), 'loading', 'loading'], [...times(6, 0), 1, 1], times(6, 'A sentence.')])
  })
})

/** The places that a block keeps for its frame. */
const placesOf = (block: Element) => [...block.querySelectorAll<HTMLElement>(`[${PLACE_ATTRIBUTE}]`)]

/** The boxes at the foot of a block, which end it under its place. */
const feetOf = (block: Element) => [...block.querySelectorAll<HTMLElement>(`[${FOOT_ATTRIBUTE}]`)]

/** What stands in a block, in its order: a frame, a place, the box at the foot, the box of one line under the place, or the text of anything else. */
const standsIn = (block: Element): (string | null)[] =>
  [...block.childNodes].map((node) => (framesOf(block).includes(node as HTMLIFrameElement) ? 'frame' : placesOf(block).includes(node as HTMLElement) ? 'place' : feetOf(block).includes(node as HTMLElement) ? 'foot' : (node as Element).hasAttribute?.(LINE_ATTRIBUTE) ? 'line' : node.textContent))

/** A block as its page dressed it: these words stand in its tag before its class. */
const dressed = (dress: string): string => div().replace('<div ', `<div ${dress} `)

/** The one block of a page, taken by the loader after the row did this to it. */
function oneTaken(element: string, first: (block: HTMLElement) => void = () => undefined): HTMLElement {
  const block = pageOf(element).querySelector('div')!
  first(block)
  loadBlocks(block.ownerDocument, STAGE)
  return block
}

/** The frames of a block are lost, one after the other, until the block is refused. */
function refuse(block: Element): void {
  for (let loss = 0; loss <= LOSSES_BOUND; loss++) proven(block).says(GRAPHICS_LOST)
}

/** The one block of a page that lets no frame be laid, taken by the loader. */
const noFrameLaidIn = (element: string): HTMLElement =>
  oneTaken(element, (block) =>
    Object.defineProperty(viewOf(block.ownerDocument).HTMLIFrameElement.prototype, 'srcdoc', {
      configurable: true,
      set() {
        throw new TypeError('This page takes markup of its own making alone.')
      },
    }),
  )

describe('what the loader writes on a block of the page', () => {
  it('how a block is displayed stays with its page: a block that waits, loads and shows bears no display of the loader, and one that its page hides says so still', () => {
    const body = pageOf(div(), dressed('style="display: none"'), dressed('hidden'))
    loadBlocks(body.ownerDocument, STAGE)
    const [plain, byItsStyle, byTheAttribute] = [...body.querySelectorAll('div')]
    const displays = (): string[] => [plain, byItsStyle, byTheAttribute].map((block) => block.style.display)
    expect(displays()).toEqual(['', 'none', ''])
    proven(plain).says('first picture')
    expect([stateOf(plain), displays(), byTheAttribute.hidden]).toEqual(['shown', ['', 'none', ''], true])
  })

  it.each([[null], ['color:red'], ['COLOR:red;;  contain : paint'], ['contain:layout']])('nothing is written on a block that keeps its room: while it waits, loads and shows, and when its frame has gone, its style attribute is what its page wrote, to the letter (%s)', (wrote) => {
    watchNearness()
    const block = oneTaken(wrote === null ? div() : dressed(`style="${wrote}"`), (block) => layouts.set(block, {}))
    const written = [block.getAttribute('style')]
    const stands = [standsIn(block)]
    const then = (): void => void (written.push(block.getAttribute('style')), stands.push(standsIn(block)))
    watchers[0].says(true, block)
    then()
    proven(block).says('first picture')
    then()
    proven(block).says(GRAPHICS_LOST)
    then()
    expect(written).toEqual(times(4, wrote))
    expect(stands).toEqual([['place', 'A sentence.', 'foot'], ['frame', 'A sentence.', 'foot'], ['frame'], ['place', 'A sentence.', 'foot']])
    expect([block.className, block.attributes.length]).toEqual([BLOCK_CLASS.read[0], wrote === null ? 4 : 5])
  })

  it.each([[null], ['color:red'], ['display: none']])('a refused block bears nothing of the loader: its style attribute is what its page wrote, to the letter (%s)', (wrote) => {
    const element = wrote === null ? div() : dressed(`style="${wrote}"`)
    const lost = oneTaken(element)
    refuse(lost)
    expect([lost, noFrameLaidIn(element)].map((block) => [stateOf(block), block.getAttribute('style')])).toEqual(times(2, ['refused', wrote]))
  })

  it('a refused block in whose style its page wrote after it was taken keeps what its page wrote', () => {
    const block = oneTaken(div())
    block.style.color = 'blue'
    refuse(block)
    expect([stateOf(block), block.getAttribute('style')]).toEqual(['refused', 'color: blue;'])
  })

  it.each(['inline', 'contents'])('a block that its page displays as %s has no box that could hold a place: it keeps none and is not written to, and its frame is laid at its foot', (display) => {
    const block = oneTaken(dressed(`style="display:${display}"`))
    const [frame] = framesOf(block)
    expect([standsIn(block), frame.style.getPropertyValue('float'), block.getAttribute('style')]).toEqual([['A sentence.', 'frame'], '', `display:${display}`])
  })

  it('the box under the sentence asks no width of its block: its width is nothing, and its least width is the whole of the block', () => {
    watchNearness()
    const [place] = placesOf(oneTaken(div()))
    expect([place.style.width, place.style.minWidth]).toEqual(['0px', '100%'])
  })
})

describe('the room that a block keeps where the browser lays it so', () => {
  it('a block that holds its floats by itself, as a cell does, keeps the place alone', () => {
    watchNearness()
    const block = oneTaken(div(), (block) => layouts.set(block, { holdsItsFloats: true }))
    expect(standsIn(block)).toEqual(['place', 'A sentence.'])
  })

  it('a block that its page sets in a line of text keeps a box at its foot that holds one line of no height', () => {
    const block = oneTaken(dressed('style="display:inline-block"'), (block) => layouts.set(block, { holdsItsFloats: true }))
    const [foot] = feetOf(block)
    expect([standsIn(block), foot.style.lineHeight, foot.children.length, (foot.firstChild as HTMLElement).style.display, block.getAttribute('style')]).toEqual([['frame', 'A sentence.', 'foot'], '0', 1, 'inline-block', 'display:inline-block'])
    refuse(block)
    expect(standsIn(block)).toEqual(['A sentence.'])
  })

  it('a block that its page lays as a cell keeps a box after its place that takes no room and holds one line; the box leaves with the sentence and comes back with it', () => {
    const block = oneTaken(dressed('style="display:table-cell"'), (block) => layouts.set(block, { holdsItsFloats: true }))
    const line = block.querySelector<HTMLElement>(`[${LINE_ATTRIBUTE}]`)!
    expect([standsIn(block), line.style.height, line.style.lineHeight, line.children.length, block.getAttribute('style')]).toEqual([['frame', 'line', 'A sentence.'], '0px', '0', 1, 'display:table-cell'])
    proven(block).says('first picture')
    expect(standsIn(block)).toEqual(['frame'])
    refuse(block)
    expect(standsIn(block)).toEqual(['A sentence.'])
  })

  it('a block that does not hold its floats keeps an empty box at its foot that stands under the place, and both are the loader\'s own', () => {
    watchNearness()
    const block = oneTaken(div(), (block) => layouts.set(block, {}))
    const [foot] = feetOf(block)
    expect([standsIn(block), foot.tagName, foot.childNodes.length, foot.style.display, foot.style.getPropertyValue('clear'), foot.style.height]).toEqual([['place', 'A sentence.', 'foot'], 'SPAN', 0, 'block', 'both', '0px'])
  })

  it.each<[string, Partial<Layout>]>([
    ['beside which a float of the page reaches lower than the room', { floatOfThePage: 900 }],
    ['beside which a float of the page ends above the foot of the room', { floatOfThePage: 100 }],
    ['whose height its page fixes under the room', { fixed: 150 }],
    ['that holds its floats and whose height its page fixes under the room', { holdsItsFloats: true, fixed: 150 }],
    ['that is not laid out', { laidOut: false }],
  ])('a block %s keeps no room and bears nothing of the loader for one: its frame is laid at its foot as a box of its own, and leaves nothing', (_, layout) => {
    const block = oneTaken(dressed('style="color:red"'), (block) => layouts.set(block, layout))
    const [frame] = framesOf(block)
    expect([standsIn(block), frame.style.getPropertyValue('float'), frame.style.width, block.getAttribute('style')]).toEqual([['A sentence.', 'frame'], '', '100%', 'color:red'])
    proven(block).says('first picture')
    expect(standsIn(block)).toEqual(['frame'])
    refuse(block)
    expect([stateOf(block), standsIn(block), block.getAttribute('style')]).toEqual(['refused', ['A sentence.'], 'color:red'])
  })

  it.each<[string, Partial<Layout>, Partial<Layout>, (string | null)[], (string | null)[]]>([
    ['one that was not laid out when it was taken keeps its room from then', { laidOut: false }, {}, ['A sentence.'], ['frame', 'A sentence.', 'foot']],
    ['one that holds its room no more gives it up', {}, { floatOfThePage: 900 }, ['place', 'A sentence.', 'foot'], ['A sentence.', 'frame']],
  ])('a block is measured again when its frame is laid: %s', (_, taken, laid, waits, loads) => {
    watchNearness()
    const block = oneTaken(div(), (block) => layouts.set(block, taken))
    expect(standsIn(block)).toEqual(waits)
    layouts.set(block, laid)
    watchers[0].says(true, block)
    expect(standsIn(block)).toEqual(loads)
  })

  it('a refused block keeps neither box: after its last frame was lost, and where the page did not let a frame be laid', () => {
    const lost = oneTaken(div(), (block) => layouts.set(block, {}))
    refuse(lost)
    const unlaid = noFrameLaidIn(div())
    expect([lost, unlaid].map((block) => [stateOf(block), standsIn(block)])).toEqual(times(2, ['refused', ['A sentence.']]))
  })
})

describe('the place that a block keeps for its frame', () => {
  it('a block that waits holds an empty box as large as a frame at its head, under its sentence, and holds the box whole', () => {
    watchNearness()
    const { blocks } = taken(2)
    const [loads, waits] = blocks as HTMLElement[]
    watchers[0].says(true, loads)
    const [place] = placesOf(waits)
    expect([standsIn(waits), place.tagName, place.childNodes.length]).toEqual([['place', 'A sentence.'], 'SPAN', 0])
    // The box takes no room beside itself, so the sentence stands over it, and a block that holds the box is as tall as the box.
    expect([place.style.cssText, place.style.getPropertyValue('float'), place.style.marginRight, waits.getAttribute('style')]).toEqual([framesOf(loads)[0].style.cssText, 'left', '-100%', null])
  })

  it('a frame is laid in the place that its block kept, and the place is kept again when the frame goes to make room', () => {
    watchNearness()
    const { blocks } = taken(LIVE_AT_ONCE + 1)
    const six = blocks.slice(0, LIVE_AT_ONCE)
    watchers[0].says(true, ...six)
    expect(standsIn(six[0])).toEqual(['frame', 'A sentence.'])
    for (const block of six) proven(block).says('first picture')
    expect(standsIn(six[0])).toEqual(['frame'])
    standsAt(six[0], -3000)
    watchers[0].says(true, blocks[LIVE_AT_ONCE])
    expect([stateOf(six[0]), standsIn(six[0])]).toEqual(['waiting', ['place', 'A sentence.']])
  })

  it.each(['first picture', 'no diagram'])('a frame that has said %s stands in its block as a box of its own, no longer under the sentence', (word) => {
    const { blocks } = taken(1)
    const { frame, says } = proven(blocks[0])
    expect(frame.style.getPropertyValue('float')).toBe('left')
    says(word)
    expect([frame.style.getPropertyValue('float'), frame.style.marginRight, frame.style.width]).toEqual(['', '', '100%'])
  })

  /** Whether a box takes presses, and the position that its own style says. */
  const pressOf = (box: ChildNode | null): string[] => [(box as HTMLElement).style.getPropertyValue('pointer-events'), (box as HTMLElement).style.getPropertyValue('position')]

  it('the place of a block that waits takes no press and says that it stands in the flow of its block', () => {
    watchNearness()
    expect(placesOf(taken(1).blocks[0]).map(pressOf)).toEqual([['none', 'static']])
  })

  it('a frame takes no press while its block says loading, nor does the box at the foot of its block, the box under its room or the line in either; a frame that has said another word takes its presses', () => {
    const inALine = oneTaken(dressed('style="display:inline-block"'), (block) => layouts.set(block, { holdsItsFloats: true }))
    const cell = oneTaken(dressed('style="display:table-cell"'), (block) => layouts.set(block, { holdsItsFloats: true }))
    const [foot] = feetOf(inALine)
    const line = cell.querySelector<HTMLElement>(`[${LINE_ATTRIBUTE}]`)!
    const [frame] = framesOf(cell)
    expect([frame, foot, foot.firstChild, line, line.firstChild].map(pressOf)).toEqual(times(5, ['none', 'static']))
    proven(cell).says('first picture')
    expect(pressOf(frame)).toEqual(['', ''])
  })

  it('a block in which a rule of the page takes the place out of the flow keeps no room: its frame comes to its foot', () => {
    const block = oneTaken(div(), (block) => {
      layouts.set(block, { holdsItsFloats: true })
      const view = viewOf(block.ownerDocument)
      const computed = view.getComputedStyle.bind(view)
      view.getComputedStyle = (thing: Element) => (thing.hasAttribute(PLACE_ATTRIBUTE) ? ({ position: 'fixed' } as CSSStyleDeclaration) : computed(thing))
    })
    expect(standsIn(block)).toEqual(['A sentence.', 'frame'])
  })

  it('a frame is laid at the head of a block out of which the page took the place', () => {
    watchNearness()
    const { blocks } = taken(1)
    blocks[0].textContent = 'Written by the page.'
    watchers[0].says(true, blocks[0])
    expect(standsIn(blocks[0])).toEqual(['frame', 'Written by the page.'])
  })

  it('a block that is refused keeps no place: after its last frame was lost, and where the page did not let a frame be laid', () => {
    const lost = taken(1).blocks[0]
    for (let loss = 0; loss <= LOSSES_BOUND; loss++) proven(lost).says(GRAPHICS_LOST)
    const unlaid = noFrameLaidIn(div())
    expect([lost, unlaid].map((block) => [stateOf(block), standsIn(block)])).toEqual(times(2, ['refused', ['A sentence.']]))
  })

  it('a block of a page that was saved while it waited keeps one place: the one that came with the page goes, and the box at the foot with it', () => {
    watchNearness()
    const body = pageOf(div().replace('A sentence.', `<span ${PLACE_ATTRIBUTE}></span><span ${LINE_ATTRIBUTE}></span>A sentence.<span ${FOOT_ATTRIBUTE}></span>`))
    loadBlocks(body.ownerDocument, STAGE)
    const block = body.querySelector('div')!
    expect([stateOf(block), standsIn(block)]).toEqual(['waiting', ['place', 'A sentence.']])
  })
})

describe('a block out of which the page took its frame', () => {
  it('never says shown over nothing: its sentence is back, the frame that left hears no more, and the block is laid anew with a frame and a token of its own', async () => {
    const { blocks, states, frames } = taken(1)
    const [block] = blocks
    const first = proven(block)
    first.says('first picture')
    await frameTakenOutOf(block)
    const [anew] = framesOf(block)
    expect([states(), frames(), block.textContent, anew === first.frame, tokenOf(anew) === first.token, first.pair.port1.closed]).toEqual([['loading'], [1], 'A sentence.', false, false, true])
    proven(block).says('first picture')
    expect([states(), block.textContent]).toEqual([['shown'], ''])
  })

  it('a block whose text the page wrote anew is laid anew under that text', async () => {
    const { blocks, states, frames } = taken(1)
    const [block] = blocks
    proven(block).says('first picture')
    block.textContent = 'Written by the page.'
    await Promise.resolve()
    expect([states(), frames(), block.textContent]).toEqual([['loading'], [1], 'Written by the page.A sentence.'])
  })

  it('a frame that the page took out while it loaded gives its turn back: the block waits and the next is laid', async () => {
    watchNearness()
    const { blocks, states, frames } = taken(2)
    watchers[0].says(true, ...blocks)
    expect(states()).toEqual(['loading', 'waiting'])
    await frameTakenOutOf(blocks[0])
    expect([states(), frames()]).toEqual([['waiting', 'loading'], [0, 1]])
  })

  it('is laid anew so many times and no more, as a block whose graphics were taken: then it says refused and keeps its sentence', async () => {
    const { blocks, states, frames } = taken(1)
    const [block] = blocks
    for (let loss = 0; loss < LOSSES_BOUND; loss++) {
      await frameTakenOutOf(block)
      expect([states(), frames()]).toEqual([['loading'], [1]])
    }
    await frameTakenOutOf(block)
    expect([states(), frames(), block.textContent]).toEqual([['refused'], [0], 'A sentence.'])
  })
})

describe('a frame whose graphics the browser took away', () => {
  /** A page of one block whose frame has drawn. */
  function oneShown() {
    const page = taken(1)
    const [block] = page.blocks
    const frame = proven(block)
    frame.says('first picture')
    return { ...page, block, frame }
  }

  it('says so and goes: its block shows its sentence again and is laid anew with a frame and a token of its own', () => {
    const { block, frame, states, frames } = oneShown()
    expect([states(), block.textContent]).toEqual([['shown'], ''])
    frame.says(GRAPHICS_LOST)
    const [anew] = framesOf(block)
    expect([states(), frames(), block.textContent, anew === frame.frame, tokenOf(anew) === frame.token, frame.pair.port1.closed]).toEqual([['loading'], [1], 'A sentence.', false, false, true])
    proven(block).says('first picture')
    expect([states(), block.textContent]).toEqual([['shown'], ''])
  })

  it('a frame that has not said its token is not heard: the word is its one word, and it goes as any document that does not say its token', () => {
    const { blocks, states, frames } = taken(1)
    const { frame, says } = loaded(blocks[0])
    says(GRAPHICS_LOST)
    expect([states(), frames(), framesOf(blocks[0]).includes(frame)]).toEqual([['loading'], [1], false])
  })

  it('a block is laid anew so many times and no more: then its frame goes for good, it says refused and keeps its sentence', () => {
    const { block, states, frames } = oneShown()
    for (let loss = 0; loss < LOSSES_BOUND; loss++) {
      proven(block).says(GRAPHICS_LOST)
      expect([states(), frames()]).toEqual([['loading'], [1]])
    }
    proven(block).says(GRAPHICS_LOST)
    expect([LOSSES_BOUND, states(), frames(), block.textContent]).toEqual([2, ['refused'], [0], 'A sentence.'])
  })

  it('the place of a frame that went is free for a block that waited before: the block that lost its graphics waits behind it, with its sentence', () => {
    const { blocks, states, frames } = taken(LIVE_AT_ONCE + 1)
    for (const block of blocks.slice(0, LIVE_AT_ONCE)) proven(block).says('first picture')
    expect(frames()).toEqual([...times(LIVE_AT_ONCE, 1), 0])
    proven(blocks[0]).says(GRAPHICS_LOST)
    expect([states(), frames(), blocks[0].textContent]).toEqual([['waiting', ...times(LIVE_AT_ONCE - 1, 'shown'), 'loading'], [0, ...times(LIVE_AT_ONCE, 1)], 'A sentence.'])
  })
})

describe('a frame that holds a document that does not say its token', () => {
  /** A page of one block whose frame has drawn. */
  function oneShown() {
    const page = taken(1)
    const [block] = page.blocks
    const frame = proven(block)
    frame.says('first picture')
    return { ...page, block, frame }
  }

  /** What stands in the frame of a block now says a word that is not the token of the frame, or says nothing for as long as a frame may. */
  const otherDocuments: Record<string, (block: Element) => void> = {
    'says another word first': (block) => loaded(block, true).says('first picture'),
    'stays silent': (block) => {
      loaded(block, true)
      vi.advanceTimersByTime(SILENCE_BOUND)
    },
  }

  it.each(Object.keys(otherDocuments))('where it %s the frame goes: the sentence of the block is back, and the block is laid anew with a frame and a token of its own', (how) => {
    const { block, frame, states, frames } = oneShown()
    otherDocuments[how](block)
    const [anew] = framesOf(block)
    expect([states(), frames(), block.textContent, anew === frame.frame, tokenOf(anew) === frame.token]).toEqual([['loading'], [1], 'A sentence.', false, false])
    proven(block).says('first picture')
    expect([states(), block.textContent]).toEqual([['shown'], ''])
  })

  it.each(Object.keys(otherDocuments))('where it %s time after time the block is laid anew so many times and no more: then it says refused with its sentence and no frame', (how) => {
    const { block, states, frames } = oneShown()
    for (let loss = 0; loss < LOSSES_BOUND; loss++) {
      otherDocuments[how](block)
      expect([states(), frames()]).toEqual([['loading'], [1]])
      proven(block).says('first picture')
    }
    otherDocuments[how](block)
    expect([states(), frames(), block.textContent]).toEqual([['refused'], [0], 'A sentence.'])
  })

  it.each(Object.keys(otherDocuments))('a frame that never showed, where it %s, goes as one that showed: so many times anew and no more, then its block says refused with its sentence and no frame', (how) => {
    const { blocks, states, frames } = taken(1)
    for (let loss = 0; loss < LOSSES_BOUND; loss++) {
      otherDocuments[how](blocks[0])
      expect([states(), frames()]).toEqual([['loading'], [1]])
    }
    otherDocuments[how](blocks[0])
    expect([states(), frames(), blocks[0].textContent]).toEqual([['refused'], [0], 'A sentence.'])
  })

  it('a silent document that is sent again and again before its silence has lasted so long does not start the wait anew each time: its second sending costs the block its frame', () => {
    const { block, frame, states, frames } = oneShown()
    loaded(block, true)
    vi.advanceTimersByTime(SILENCE_BOUND - 1)
    loaded(block, true)
    vi.advanceTimersByTime(SILENCE_BOUND - 1)
    const spared = framesOf(block)
    loaded(block, true)
    expect([spared, framesOf(block).includes(frame.frame), states(), frames(), block.textContent]).toEqual([[frame.frame], false, ['loading'], [1], 'A sentence.'])
  })

  it.each(Object.keys(otherDocuments))('a frame that was laid anew and is taken before its picture, where it %s, goes too: the block that showed once ends refused with its sentence and no frame', (how) => {
    const { block, states, frames } = oneShown()
    otherDocuments[how](block)
    otherDocuments[how](block)
    expect([states(), frames()]).toEqual([['loading'], [1]])
    otherDocuments[how](block)
    expect([states(), frames(), block.textContent]).toEqual([['refused'], [0], 'A sentence.'])
  })

  it('documents that say nothing stand in a block for less than twice the bound of silence a laying, under eighteen seconds in all: then the block has no frame', () => {
    const { blocks, states, frames } = taken(1)
    let stood = 0
    const wait = (time: number): void => {
      vi.advanceTimersByTime(time)
      stood += time
    }
    for (let laying = 0; laying <= LOSSES_BOUND; laying++) {
      const { frame } = loaded(blocks[0])
      wait(SILENCE_BOUND - 1)
      loaded(blocks[0], true)
      wait(SILENCE_BOUND - 1)
      expect(framesOf(blocks[0])).toEqual([frame])
      wait(1)
      expect(framesOf(blocks[0]).includes(frame)).toBe(false)
    }
    expect([states(), frames(), stood, SILENCE_BOUND]).toEqual([['refused'], [0], 17_997, 3000])
  })

  it('a thousand sendings of documents that say nothing make the ports and the listeners of three layings and no more, and leave no silence waiting', () => {
    const body = pageOf(div())
    const frameKind = viewOf(body.ownerDocument).HTMLIFrameElement.prototype
    const listens = vi.spyOn(frameKind, 'addEventListener')
    const stops = vi.spyOn(frameKind, 'removeEventListener')
    loadBlocks(body.ownerDocument, STAGE)
    const [block] = [...body.querySelectorAll('div')]
    let sent = 0
    for (let turn = 0; turn < 1000; turn++) {
      if (framesOf(block).length === 0) continue
      loaded(block, true)
      sent += 1
      vi.advanceTimersByTime(5)
    }
    // The parser of these rows says the first load of each laying by itself; the timers that still wait are the turns' own, one a laying (./frameTurns.ts).
    const counted = { sent, ports: pairs.length, open: pairs.filter((pair) => !pair.port1.closed).length, listens: listens.mock.calls.length, stops: stops.mock.calls.length, timers: vi.getTimerCount() }
    listens.mockRestore()
    stops.mockRestore()
    expect([stateOf(block), framesOf(block).length, counted]).toEqual(['refused', 0, { sent: 6, ports: 6, open: 0, listens: 3, stops: 3, timers: LOSSES_BOUND + 1 }])
  })

  it('a frame that loads anew a thousand times and says its token each time keeps one port open and one listener, and leaves no timer more waiting than before', () => {
    const body = pageOf(div())
    const frameKind = viewOf(body.ownerDocument).HTMLIFrameElement.prototype
    const listens = vi.spyOn(frameKind, 'addEventListener')
    const stops = vi.spyOn(frameKind, 'removeEventListener')
    loadBlocks(body.ownerDocument, STAGE)
    const [block] = [...body.querySelectorAll('div')]
    proven(block).says('first picture')
    const waiting = vi.getTimerCount()
    for (let turn = 0; turn < 1000; turn++) {
      const anew = loaded(block, true)
      anew.says(tokenSaid(anew.token))
      anew.says('first picture')
    }
    const counted = { ports: pairs.length, open: pairs.filter((pair) => !pair.port1.closed).length, listens: listens.mock.calls.length, stops: stops.mock.calls.length, moreTimers: vi.getTimerCount() - waiting }
    listens.mockRestore()
    stops.mockRestore()
    expect([stateOf(block), framesOf(block).length, counted]).toEqual(['shown', 1, { ports: 1001, open: 1, listens: 1, stops: 0, moreTimers: 0 }])
  })
})

/**
 * A made clock and a made thread in the place of the timers of these rows. While the thread is free each timer
 * comes at its time. While it is held none comes, and each that came due meanwhile comes once when the thread
 * is free again, as late as that.
 */
function madeThread() {
  vi.useRealTimers()
  let now = 0
  let made = 0
  const waiting = new Map<number, { at: number; run: () => void }>()
  vi.stubGlobal('setTimeout', (run: () => void, after = 0): number => {
    made += 1
    waiting.set(made, { at: now + after, run })
    return made
  })
  vi.stubGlobal('clearTimeout', (timer: number): void => void waiting.delete(timer))
  /** The timers that have come due, the earliest first. */
  const due = (): number[] => [...waiting].filter(([, { at }]) => at <= now).sort(([, one], [, other]) => one.at - other.at).map(([timer]) => timer)
  const comes = (timer: number): void => {
    const run = waiting.get(timer)?.run
    waiting.delete(timer)
    run?.()
  }
  return {
    free(time: number): void {
      for (const end = now + time; now < end; ) {
        now += 1
        due().forEach(comes)
      }
    },
    held(time: number): void {
      now += time
      due().forEach(comes)
    },
  }
}

describe('the silence of a frame where the thread of the page is held', () => {
  /** How long the script of one frame holds the thread of a page on a device of everyday speed, in milliseconds: a made-up figure. */
  const SCRIPT_HOLDS = 800

  it.each([10, 20])('six diagrams on a device %i times slower all show in their first frames: a frame that could not speak while the scripts of the others held the thread is not lost, and no block says refused', (slower) => {
    const thread = madeThread()
    const { blocks, states, frames } = taken(6)
    const first = new Map<Element, Element>()
    /** The load of each frame that stands is said, once, and the first frame of each block is kept. */
    const loadsSaid = (): void => {
      for (const block of blocks.filter((each) => framesOf(each).length > 0)) first.set(block, first.get(block) ?? loaded(block).frame)
    }
    for (const block of blocks) {
      loadsSaid()
      const frame = loaded(block)
      // The script of another frame holds the thread, and then this frame says its token; its own stage is mounted and drawn, and then it says its first picture.
      thread.held(slower * SCRIPT_HOLDS)
      frame.says(tokenSaid(frame.token))
      thread.held(slower * SCRIPT_HOLDS)
      frame.says('first picture')
    }
    const inTheirFirstFrames = blocks.map((block) => framesOf(block)[0] === first.get(block))
    expect([states(), frames(), inTheirFirstFrames, pairs.length, slower * SCRIPT_HOLDS > SILENCE_BOUND]).toEqual([times(6, 'shown'), times(6, 1), times(6, true), 6, true])
  })

  it('a document that says nothing on a held thread stands for the time that the thread was held and under three seconds of free time a laying: three layings, then its block says refused with no frame', () => {
    const thread = madeThread()
    const { blocks, states, frames } = taken(1)
    const HELD = 60_000
    const stood = { free: 0, held: 0 }
    const free = (time: number): void => {
      thread.free(time)
      stood.free += time
    }
    for (let laying = 0; laying <= LOSSES_BOUND; laying++) {
      const { frame } = loaded(blocks[0])
      free(SILENCE_BOUND / 2)
      thread.held(HELD)
      stood.held += HELD
      free(SILENCE_BOUND / 2 - SILENCE_TICK - 1)
      expect(framesOf(blocks[0])).toEqual([frame])
      free(1)
      expect(framesOf(blocks[0]).includes(frame)).toBe(false)
    }
    // The longest stay: the held time and one tick less than the bound of silence a laying.
    expect([states(), frames(), stood]).toEqual([['refused'], [0], { free: (LOSSES_BOUND + 1) * (SILENCE_BOUND - SILENCE_TICK), held: (LOSSES_BOUND + 1) * HELD }])
  })

  it('each time that the thread is held counts as one tick of the silence, however long it was held: a document that says nothing through as many holds as the bound has ticks goes with the last of them', () => {
    const thread = madeThread()
    const { blocks } = taken(1)
    const { frame } = loaded(blocks[0])
    const holds = SILENCE_BOUND / SILENCE_TICK
    for (let hold = 1; hold < holds; hold++) thread.held(10 * SILENCE_BOUND)
    const stoodUntilTheLast = framesOf(blocks[0]).includes(frame)
    thread.held(10 * SILENCE_BOUND)
    expect([holds, stoodUntilTheLast, framesOf(blocks[0]).includes(frame)]).toEqual([30, true, false])
  })
})

describe('a page that stands in the way of the loader', () => {
  it('a block whose frame the page does not let be laid says refused and keeps its sentence, and the blocks after it are taken', () => {
    const body = pageOf(div(), div(), div())
    const kind = viewOf(body.ownerDocument).HTMLIFrameElement.prototype
    const lays = Object.getOwnPropertyDescriptor(kind, 'srcdoc')
    let refusals = 1
    Object.defineProperty(kind, 'srcdoc', {
      configurable: true,
      set(this: HTMLIFrameElement, text: string) {
        if (refusals-- > 0) throw new TypeError('This page takes markup of its own making alone.')
        lays?.set?.call(this, text)
      },
    })
    loadBlocks(body.ownerDocument, STAGE)
    expect([...body.querySelectorAll('div')].map((block) => [stateOf(block), framesOf(block).length, block.textContent])).toEqual([
      ['refused', 0, 'A sentence.'],
      ['loading', 1, 'A sentence.'],
      ['waiting', 0, 'A sentence.'],
    ])
  })

  it.each(['querySelectorAll', 'createElement'] as const)('a page with a form named %s, as the loader asks of the document, has its blocks taken', (name) => {
    const body = pageOf(`<form name="${name}"></form>`, div(), div())
    const page = body.ownerDocument
    expect(page[name]).toBeInstanceOf(viewOf(page).HTMLFormElement)
    loadBlocks(page, STAGE)
    expect([...body.querySelectorAll('div')].map((block) => [stateOf(block), framesOf(block).length])).toEqual([
      ['loading', 1],
      ['waiting', 0],
    ])
  })

  it('a page that is still being read, with forms named readyState and addEventListener, has the block that comes later taken when it has been read', () => {
    const body = pageOf('<form name="readyState"></form><form name="addEventListener"></form>', div())
    const page = body.ownerDocument
    const view = viewOf(page)
    Object.defineProperty(view.Document.prototype, 'readyState', { configurable: true, get: () => 'loading' })
    expect([page.readyState, page.addEventListener].map((held) => held instanceof view.HTMLFormElement)).toEqual([true, true])
    loadBlocks(page, STAGE)
    body.insertAdjacentHTML('beforeend', div())
    view.EventTarget.prototype.dispatchEvent.call(page, new view.Event('DOMContentLoaded'))
    expect([...body.querySelectorAll('div')].map(stateOf)).toEqual(['loading', 'waiting'])
  })

  it('a block that holds a form with fields named remove and hasAttribute is shown, and the form leaves with the sentence', () => {
    const body = pageOf(div().replace('A sentence.', 'A sentence.<form><input name="remove"><input name="hasAttribute"></form>'))
    const [block] = [...body.querySelectorAll('div')]
    const [form] = [...block.querySelectorAll('form')]
    // A browser answers for such a form with its field, in the place of the method: the parser of these rows does not, so the rows lay the fields there.
    for (const field of form.querySelectorAll('input')) Object.defineProperty(form, field.name, { value: field })
    loadBlocks(body.ownerDocument, STAGE)
    const { frame, says } = proven(block)
    says('first picture')
    expect([stateOf(block), [...block.childNodes]]).toEqual(['shown', [frame]])
  })
})

describe('the box of a block that asks a height', () => {
  /** The styles that were written as texts on each thing, in their order, as they were written. */
  const writtenOn = new WeakMap<CSSStyleDeclaration, string[]>()

  /** Every style that is written as a text in a page from here on, as it was written. */
  function stylesWrittenIn(page: Document): string[] {
    const written: string[] = []
    const kind = viewOf(page).CSSStyleDeclaration.prototype
    const said = Object.getOwnPropertyDescriptor(kind, 'cssText')!
    Object.defineProperty(kind, 'cssText', {
      ...said,
      set(this: CSSStyleDeclaration, text: string) {
        written.push(text)
        writtenOn.set(this, [...(writtenOn.get(this) ?? []), text])
        said.set!.call(this, text)
      },
    })
    return written
  }

  /** Every box that a thing of the loader was given, to the letter, the newest last. */
  const boxesOn = (thing: HTMLElement): string[] => writtenOn.get(thing.style) ?? []
  /** The box of a thing of the loader as it stands: the style that was last written on it. */
  const boxOf = (thing: HTMLElement): string | undefined => boxesOn(thing).at(-1)

  const NO_PRESS = 'pointer-events:none;position:static'
  /** The boxes that say no height of a frame, as the loader writes them: the box at the foot of a block and the line in a box. */
  const OF_NO_HEIGHT = [`display:block;clear:both;height:0;margin:0;padding:0;border:0;line-height:0;font-size:0;${NO_PRESS}`, `display:inline-block;${NO_PRESS}`]
  /** The box of a frame, of its place and of the line under its room, with these words for how tall each is. */
  const boxesWith = (tall: string, room: string, roomBack: string): string[] => [
    `display:block;width:100%;${tall};border:0`,
    `display:block;width:100%;${tall};border:0;float:left;margin-right:-100%;width:0;min-width:100%;${NO_PRESS}`,
    `display:block;height:0;margin:0;border:0;padding:0;padding-top:${room};margin-bottom:${roomBack};line-height:0;font-size:0;${NO_PRESS}`,
  ]
  /** Where each box stands in what `boxesWith` answers. */
  const [FRAME, UNDER_THE_SENTENCE, LINE_UNDER_THE_ROOM] = [0, 1, 2]
  /** The three boxes of a block that asks no height: five eighths of its width, from 240 to 720 pixels. */
  const NONE_ASKED = boxesWith('aspect-ratio:8/5;min-height:240px;max-height:720px', 'clamp(240px,62.5%,720px)', 'clamp(-720px,-62.5%,-240px)')
  /** The three boxes of a block that asks this height: so many pixels, and no share of its width. */
  const asked = (height: number): string[] => boxesWith(`height:${height}px`, `${height}px`, `-${height}px`)
  /** Every style of a block that asks no height. */
  const AS_WITH_NONE_ASKED = new Set([...NONE_ASKED, ...OF_NO_HEIGHT])
  /** Every style of a block that asks this height. */
  const tall = (height: number): Set<string> => new Set([...asked(height), ...OF_NO_HEIGHT])
  /** The box of the frame of a block that asks no height, which the frame of every block takes when it says a sentence. */
  const FRAME_WITH_NONE_ASKED = NONE_ASKED[FRAME]
  /** Every style of a block that asks this height and whose frame says a sentence: those of the height and, from the sentence on, those of a block that asks none. */
  const tallUntilASentence = (height: number): Set<string> => new Set([...tall(height), ...NONE_ASKED])

  const asks = (height: unknown): string => JSON.stringify({ diagram: DIAGRAM, height })
  const dressedAs = (text: string, dress: string): string => div(text).replace('<div ', `<div ${dress} `)

  /**
   * One block with this text, which its page lays as a cell, at its first measure and far from what is seen:
   * every style that the loader writes from here on, and how tall its place and the line under its room say
   * they are while it waits.
   */
  function waitingAsACell(text: string) {
    watchNearness()
    let written: string[] = []
    const block = oneTaken(dressedAs(text, 'style="display:table-cell"'), (taken) => {
      layouts.set(taken, { holdsItsFloats: true })
      written = stylesWrittenIn(taken.ownerDocument)
    })
    return { block, written, heights: [placesOf(block)[0].style.height, block.querySelector<HTMLElement>(`[${LINE_ATTRIBUTE}]`)!.style.paddingTop] }
  }

  /**
   * Such a block from its first measure to a frame that is laid anew after a loss and says a sentence: every
   * style that the loader wrote on the way, and how tall each box said it was at its moment (the place and the
   * line under the room while the block waits; the frame while it loads and when it shows; the frame laid anew
   * while it loads and when it says a sentence, where it bears a height in pixels no more).
   */
  function walked(text: string) {
    const { block, written, heights } = waitingAsACell(text)
    watchers[0].says(true, block)
    const first = proven(block)
    heights.push(first.frame.style.height)
    first.says('first picture')
    heights.push(first.frame.style.height)
    first.says(GRAPHICS_LOST)
    watchers[0].says(true, block)
    const anew = proven(block)
    heights.push(anew.frame.style.height)
    anew.says('no diagram')
    heights.push(anew.frame.style.height)
    return { block, written, heights, laidAnew: anew.frame !== first.frame }
  }

  it('stands that many pixels tall from the first measure: its place, the line under its room, its frame while it loads and shows, and the frame that is laid anew while it loads, with no share of its width; the frame that says a sentence bears no height in pixels', () => {
    const { written, heights, laidAnew } = walked(asks(480))
    expect([heights, laidAnew]).toEqual([[...times(5, '480px'), ''], true])
    expect(new Set(written)).toEqual(tallUntilASentence(480))
  })

  it.each([100, 4000])('has the bounds of the option alone: a block that asks %s stands that tall, whatever its width, until its frame says a sentence', (height) => {
    const { written, heights } = walked(asks(height))
    expect(heights).toEqual([...times(5, `${height}px`), ''])
    expect(new Set(written)).toEqual(tallUntilASentence(height))
  })

  /** Such a block comes near, and its frame says its token and then this word: the frame, and how tall the boxes of the block said they were while it waited and loaded. */
  function saidByItsFrame(text: string, word: string) {
    const { block, written, heights } = waitingAsACell(text)
    watchers[0].says(true, block)
    const { frame, says } = proven(block)
    heights.push(frame.style.height)
    says(word)
    return { frame, written, heights }
  }

  it.each(Object.keys(SENTENCES))('a block that asks a height and whose frame says "%s" shows the sentence in the box of a block that asks none, to the letter: the frame bears no height in pixels, and that box is written once', (word) => {
    const { frame, written } = saidByItsFrame(asks(1380), word)
    expect([frame.style.height, written.at(-1), written.filter((style) => style === FRAME_WITH_NONE_ASKED).length]).toEqual(['', FRAME_WITH_NONE_ASKED, 1])
    // The frame goes from the box under the sentence of its block to that box: the frame box of the asked height is not written on this way.
    const itsOwn = tallUntilASentence(1380)
    expect(written.filter((style) => !itsOwn.has(style))).toEqual([])
  })

  it('the same block stands as tall as it asks at its first picture, and every style written is of that height', () => {
    const { frame, written } = saidByItsFrame(asks(1380), 'first picture')
    expect(frame.style.height).toBe('1380px')
    expect(new Set(written)).toEqual(tall(1380))
  })

  it.each<[string, string, string]>([
    ['an open text with a height at its foot', '{"diagram":{"format":"made-up","name":"Looms","height":2600}', 'no JSON'],
    ['letters that are no JSON with a height at the foot', 'seven looms and a dye vat,"height":2600}', 'no JSON'],
    ['a height at the head and nothing after', '{"height":2600,', 'no JSON'],
    ['an object with a height and no diagram', '{"looms":7,"height":2600}', 'no diagram'],
    ['a thing that is no diagram with the least height', '{"diagram":"seven looms","height":100}', 'no diagram'],
  ])('%s: the block keeps the room of that height while it waits and loads, since its text is not read here, and its frame takes the box of a block that asks none when it says why', (_what, text, word) => {
    const { frame, written, heights } = saidByItsFrame(text, word)
    const asked = /"height":(\d+)/.exec(text)![1]
    expect(heights).toEqual(times(3, `${asked}px`))
    expect([frame.style.height, written.at(-1)]).toEqual(['', FRAME_WITH_NONE_ASKED])
  })

  it('a block that its page lays as a cell keeps the boxes of a block that asks none from the first sentence of its frame on: the line under its room is written anew, and no box in the block says the asked number', () => {
    const { block } = waitingAsACell(asks(2000))
    const line = block.querySelector<HTMLElement>(`[${LINE_ATTRIBUTE}]`)!
    watchers[0].says(true, block)
    const { says } = proven(block)
    const whileItLoads = boxOf(line)
    says('no diagram')
    expect([whileItLoads, boxOf(line), standsIn(block)]).toEqual([asked(2000)[LINE_UNDER_THE_ROOM], NONE_ASKED[LINE_UNDER_THE_ROOM], ['frame', 'line', 'A sentence.']])
    expect([...block.querySelectorAll<HTMLElement>('*')].map(boxOf).filter((box) => box?.includes('2000'))).toEqual([])
  })

  /**
   * Seven blocks with a watcher of nearness, of which the first asks 2000. Six came near: the frame of the
   * first said this word, and the five others show. `again` walks the page away and back: the first block
   * stands farthest while the seventh comes near, so its frame goes; then it comes near while the seventh
   * stands farthest, and is laid anew. It answers with the box of the place that stood again in the first
   * block, the box of the frame laid anew while it loads, and that frame once it has said its token.
   */
  function firstOfSeven(word: string) {
    watchNearness()
    const body = pageOf(div(asks(2000)), ...times(LIVE_AT_ONCE, div()))
    stylesWrittenIn(body.ownerDocument)
    loadBlocks(body.ownerDocument, STAGE)
    const blocks = [...body.querySelectorAll('div')]
    const [first, seventh] = [blocks[0], blocks[LIVE_AT_ONCE]]
    const [place] = placesOf(first)
    const near = (...those: Element[]): void => watchers[0].says(true, ...those)
    near(...blocks.slice(0, LIVE_AT_ONCE))
    proven(first).says(word)
    for (const block of blocks.slice(1, LIVE_AT_ONCE)) proven(block).says('first picture')
    const again = () => {
      standsAt(first, -3000)
      standsAt(seventh, 0)
      near(seventh)
      const stoodAgain = placesOf(first).map(boxOf)
      proven(seventh).says('first picture')
      standsAt(first, 0)
      standsAt(seventh, 4000)
      near(first)
      return { stoodAgain, whileItLoads: boxOf(framesOf(first)[0]), anew: proven(first) }
    }
    return { place, again }
  }

  it('a block whose frame said a sentence and went for a nearer block keeps the place of a block that asks none; the frame that is laid anew is of that box while it loads and when it says its sentence again', () => {
    const { stoodAgain, whileItLoads, anew } = firstOfSeven('no JSON').again()
    anew.says('no JSON')
    expect([stoodAgain, whileItLoads, boxOf(anew.frame)]).toEqual([[NONE_ASKED[UNDER_THE_SENTENCE]], NONE_ASKED[UNDER_THE_SENTENCE], NONE_ASKED[FRAME]])
  })

  it('where the frame that is laid anew says a first picture after all, the block stands as tall as it asks again: its frame, and its place when that frame goes', () => {
    const { again } = firstOfSeven('no JSON')
    const { anew } = again()
    anew.says('first picture')
    expect([boxOf(anew.frame), again().stoodAgain]).toEqual([asked(2000)[FRAME], [asked(2000)[UNDER_THE_SENTENCE]]])
  })

  it('a block comes back to the height that it asks once: where its frames say a sentence and a picture by turns, its boxes turn three times and no more, and from the second sentence on every frame of it takes the box of a block that asks none', () => {
    const { place, again } = firstOfSeven('no graphics')
    const frames = ['first picture', 'no graphics', 'first picture', 'no graphics', 'first picture'].map((word) => {
      const { anew } = again()
      anew.says(word)
      return boxOf(anew.frame)
    })
    expect(frames).toEqual([asked(2000)[FRAME], ...times(4, NONE_ASKED[FRAME])])
    expect(boxesOn(place)).toEqual([asked(2000), NONE_ASKED, asked(2000), NONE_ASKED].map((boxes) => boxes[UNDER_THE_SENTENCE]))
  })

  /**
   * A page of twenty blocks in one column, each of which asks 2000 and has a frame that says a sentence, laid
   * out as a browser lays it. A block is as tall as the box of its frame, or of its place, says: that many
   * pixels, or 240 where the box bears no number; a frame that fills its box has the one line of the block
   * under it. `turns` lets the page be for so many turns: at each, the watcher says which blocks stand within
   * one window of the seen part, and every frame that loads says its token and its sentence.
   */
  function twentyThatSayASentence() {
    watchNearness()
    const body = pageOf(...times(20, div(asks(2000))))
    const page = body.ownerDocument
    const view = viewOf(page)
    let laid = 0
    const make = view.Document.prototype.createElement
    view.Document.prototype.createElement = function (this: Document, name: string) {
      if (name === 'iframe') laid += 1
      return make.call(this, name)
    } as Document['createElement']
    loadBlocks(page, STAGE)
    const blocks = [...body.querySelectorAll('div')]
    const [BARE, ONE_LINE_OF_TEXT] = [240, 24]
    const tallOf = (block: Element): number => {
      const box = framesOf(block)[0] ?? placesOf(block)[0]
      if (box === undefined) return ONE_LINE_OF_TEXT
      const says = Number.parseFloat(box.style.height)
      const tall = Number.isNaN(says) ? BARE : says
      return box.style.getPropertyValue('float') === '' ? tall + ONE_LINE_OF_TEXT : tall
    }
    let scrolled = 0
    const headOf = (block: Element): number => blocks.slice(0, blocks.indexOf(block as HTMLDivElement)).reduce((sum, above) => sum + tallOf(above), 0)
    for (const block of blocks) block.getBoundingClientRect = () => ({ top: headOf(block) - scrolled, bottom: headOf(block) + tallOf(block) - scrolled, left: 0, right: 300 }) as DOMRect
    const isNear = (block: Element): boolean => {
      const { top, bottom } = block.getBoundingClientRect()
      return top < 2 * view.innerHeight && bottom > -view.innerHeight
    }
    const turns = (count: number): void => {
      for (let turn = 0; turn < count; turn += 1) {
        const near = blocks.filter(isNear)
        watchers[0].says(false, ...blocks.filter((block) => !near.includes(block)))
        watchers[0].says(true, ...near)
        for (let loads = blocks.find((block) => stateOf(block) === 'loading'); loads; loads = blocks.find((block) => stateOf(block) === 'loading')) proven(loads).says('no JSON')
      }
    }
    return { blocks, turns, laid: () => laid, scrollTo: (block: Element) => void (scrolled = headOf(block)) }
  }

  it('a page of twenty blocks that ask a height and say a sentence comes to rest: walked once to its middle and then left alone, it lays no frame more', () => {
    const { blocks, turns, laid, scrollTo } = twentyThatSayASentence()
    turns(20)
    scrollTo(blocks[10])
    turns(20)
    const afterTheWalk = laid()
    turns(40)
    expect([laid() - afterTheWalk, blocks.flatMap(framesOf).length <= LIVE_AT_ONCE]).toEqual([0, true])
  })

  it.each<[string, string]>([
    ['no height', JSON.stringify({ diagram: DIAGRAM })],
    ['99', asks(99)],
    ['4001', asks(4001)],
    ['a height as a text', asks('480')],
  ])('a block that asks %s has every box as before, to the letter: five eighths of its width, from 240 to 720 pixels', (_what, text) => {
    expect(new Set(walked(text).written)).toEqual(AS_WITH_NONE_ASKED)
  })

  it('a text whose foot goes on after the digits with the words of a style asks no height, and nothing of it stands in any style of the page', () => {
    const { block, written } = walked('{"diagram":{"name":"Orders"},"height":480;position:fixed;top:0;background:url(/opt/made-up/dot.png)}')
    const ofTheText = /480|fixed|top:0|background|url|made-up/
    expect(new Set(written)).toEqual(AS_WITH_NONE_ASKED)
    expect(written.filter((style) => ofTheText.test(style))).toEqual([])
    expect([...block.ownerDocument.querySelectorAll('[style]')].filter((made) => made !== block && ofTheText.test(made.getAttribute('style') ?? ''))).toEqual([])
  })

  it.each<[string, string, Partial<Layout>]>([
    ['its page shows as a part of a line', 'style="display:inline"', {}],
    ['its page fixes under the room', '', { holdsItsFloats: true, fixed: SENTENCE }],
  ])('a block that %s keeps no room as before, and its frame comes to its foot at the asked height', (_what, dress, layout) => {
    const block = oneTaken(dressedAs(asks(480), dress), (taken) => void (dress === '' && layouts.set(taken, layout)))
    const [frame] = framesOf(block)
    expect([standsIn(block), frame.style.height, frame.style.getPropertyValue('float')]).toEqual([['A sentence.', 'frame'], '480px', ''])
  })
})

describe('the whole screen and the frame of a block', () => {
  /** A block that says for itself what a browser reads on a frame: the loader hands none of it to the frame. */
  const SAYS_MUCH = JSON.stringify({ diagram: { ...DIAGRAM, allow: 'camera; microphone', sandbox: 'allow-popups allow-top-navigation', allowfullscreen: false, fullscreen: true }, view: '3d', height: 300 })

  it('allows the frame the whole screen by the one attribute that every browser reads, beside the sandbox word, which stays; a block changes no attribute of its frame', () => {
    const body = pageOf(div(), div(SAYS_MUCH))
    loadBlocks(body.ownerDocument, STAGE)
    for (const block of body.querySelectorAll('div')) {
      const [frame] = framesOf(block)
      // Both writings on one frame make a browser write a warning on the console of the page: the newer one is not laid.
      expect([frame.getAttribute('sandbox'), frame.getAttribute('allowfullscreen'), frame.getAttribute('allow')]).toEqual(['allow-scripts', '', null])
      expect(frame.getAttributeNames().sort()).toEqual(['allowfullscreen', FRAME_ATTRIBUTE, 'sandbox', 'scrolling', 'srcdoc', 'style', 'title'].sort())
      mounted(block)
    }
  })

  it('asks the browser for the whole screen for nothing: no frame has it after a page has loaded, whatever its blocks say', () => {
    const body = pageOf(div(), div(SAYS_MUCH))
    const page = body.ownerDocument
    const asked = vi.fn()
    // jsdom has no whole screen: the ask is laid on every element of the page, so that an ask by the loader would be heard.
    Object.assign(viewOf(page).Element.prototype, { requestFullscreen: asked })
    try {
      loadBlocks(page, STAGE)
      for (const block of body.querySelectorAll('div')) mounted(block)
    } finally {
      Reflect.deleteProperty(viewOf(page).Element.prototype, 'requestFullscreen')
    }
    expect([asked.mock.calls, page.fullscreenElement ?? null]).toEqual([[], null])
    for (const file of sourcesOf('src/embed/loader')) expect([file, readFileSync(file, 'utf8').match(/requestFullscreen|exitFullscreen/gi)]).toEqual([file, null])
    // The turns alone read what has the screen (they lay no frame under it): a reading, never an ask.
    expect(sourcesOf('src/embed/loader').filter((file) => /fullscreenElement/i.test(readFileSync(file, 'utf8')))).toEqual(['src/embed/loader/frameTurns.ts'])
  })
})

describe('what the loader loads and what it never does', () => {
  it('loads its own folder, the form of the block, the look at the two ends of its text with the table of options, and the declaration of the name: no reader, no validator, no package', () => {
    const { files, packages, others } = loadedWith('src/embed/loader/blockLoader.ts')
    expect({ files, packages: [...packages.keys()], others: [...others.keys()] }).toEqual({
      files: ['src/embed/block/blockForm.ts', 'src/embed/block/blockOptions.ts', 'src/embed/block/heightAtTheEnds.ts', 'src/embed/loader/blockLoader.ts', 'src/embed/loader/framePage.ts', 'src/embed/loader/frameTurns.ts', 'src/embed/loader/loaderStates.ts', 'src/embed/loader/viewerSentences.ts'],
      packages: [],
      others: ['src/name.mjs'],
    })
  })

  it('no file of the folder imports anything but the folder of the block and its own', () => {
    for (const file of sourcesOf('src/embed/loader')) {
      const { files, packages, others } = loadedWith(file)
      const outside = [...files.filter((loaded) => !/^src\/embed\/(?:block|loader)\//.test(loaded)), ...packages.keys(), ...[...others.keys()].filter((other) => other !== 'src/name.mjs')]
      expect([file, outside]).toEqual([file, []])
    }
  })

  it('reads no JSON and writes no markup of its own making in the page of a person', () => {
    for (const file of ['src/embed/block/heightAtTheEnds.ts', 'src/embed/loader/blockLoader.ts', 'src/embed/loader/framePage.ts', 'src/embed/loader/frameTurns.ts', 'src/embed/loader/loaderStates.ts']) {
      expect([file, readFileSync(file, 'utf8').match(/JSON\s*\.|innerHTML|outerHTML|insertAdjacentHTML|document\s*\.\s*write|\beval\b|\bFunction\s*\(|createContextualFragment|DOMParser|\bBlob\b|\bWorker\b/g)]).toEqual([file, null])
    }
  })
})
