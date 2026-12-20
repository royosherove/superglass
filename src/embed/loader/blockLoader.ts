import { BLOCK_ATTRIBUTE, BLOCK_BOUND, BLOCK_CLASS } from '../block/blockForm.ts'
import { FRAME_TITLE, framePage } from './framePage.ts'
import type { StageLaid } from './framePage.ts'
import { frameTurns } from './frameTurns.ts'
import type { Turns } from './frameTurns.ts'
import { FRAME_ATTRIBUTE, PORT_WORD, STATE_ATTRIBUTE, stateSaid, tokenSaid, VIEWER_ATTRIBUTE } from './loaderStates.ts'
import type { BlockState } from './loaderStates.ts'

/**
 * How long a frame that has loaded may stay silent before its block is said to be refused, in milliseconds.
 * A page cannot see why a frame's script did not run, only that it says nothing. A frame that speaks later
 * puts the state right.
 */
export const SILENCE_BOUND = 3000

/**
 * The box of a frame: as wide as its block and five eighths as tall, from 240 to 720 pixels. It is set as
 * properties, which a page with a policy of its own lets through where it refuses a style written as text.
 */
const FRAME_BOX = 'display:block;width:100%;aspect-ratio:8/5;min-height:240px;max-height:720px;border:0'

/** The key under which an element remembers that a loader took it: one for every copy of the loader in a page. */
const TAKEN = Symbol.for(FRAME_ATTRIBUTE)

/** Whether a loader took this element already; from now on one did. */
function takenBefore(block: Element): boolean {
  const remembers = block as unknown as Record<symbol, unknown>
  const before = remembers[TAKEN] === true
  remembers[TAKEN] = true
  return before
}

/**
 * What the kind of a thing says under a name, read past the thing itself. A page may name a form or an image
 * like a method of its document, or a field like a method of its form, and the thing then answers with that
 * element in the method's place.
 */
function ofItsKind<Thing extends object, Name extends keyof Thing & string>(thing: Thing, name: Name): Thing[Name] {
  for (let kind: object | null = Object.getPrototypeOf(thing); kind !== null; kind = Object.getPrototypeOf(kind)) {
    const said = Object.getOwnPropertyDescriptor(kind, name)
    if (said?.get) return said.get.call(thing)
    if (said) return typeof said.value === 'function' ? said.value.bind(thing) : said.value
  }
  return thing[name]
}

/** The blocks of a page, in its order, each with the text of its attribute as the browser hands it over: no text for a div of the class that has no attribute. Nothing of the text is read. */
function blocksOf(page: Document): { block: Element; text: string | null }[] {
  const found: { block: Element; text: string | null }[] = []
  for (const block of ofItsKind(page, 'querySelectorAll')(BLOCK_CLASS.read.map((word) => `div.${word}`).join(','))) {
    const name = BLOCK_ATTRIBUTE.read.find((attribute) => block.hasAttribute(attribute))
    found.push({ block, text: name === undefined ? null : block.getAttribute(name) })
  }
  return found
}

const say = (block: Element, state: BlockState): void => block.setAttribute(STATE_ATTRIBUTE, state)

/** What stood in the block before its frame (the sentence of whoever made the block) leaves it. The frame is not moved: a frame that is moved loads anew. */
function standAlone(block: Element, frame: Element): void {
  for (const node of [...block.childNodes]) if (node !== frame) block.removeChild(node)
}

/** The turns of each page that this copy of the loader has taken blocks of. */
const turnsOf = new WeakMap<Document, Turns>()

function turnsIn(page: Document): Turns {
  const turns = turnsOf.get(page) ?? frameTurns()
  turnsOf.set(page, turns)
  return turns
}

/** A token for one frame: 128 bits of the browser's own chance, as 32 small hexadecimal letters. */
const newToken = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')

/**
 * One frame in a block, with scripts and nothing more: an origin of its own, so no reach to the page that
 * holds it. Its page holds a token that no other document knows. Each time the frame has loaded, whatever
 * stands in it is handed a new port and nothing more, and the port of the load before is closed. The text of the block goes over the port once the first word
 * that comes back is that token; a document that says anything else first has had its one word. The block
 * then says what the frame says, and nothing that the frame says becomes more than one of six words. Any
 * state but loading ends the frame's turn among those that load.
 */
function layFrame(page: Document, block: Element, text: string, stage: StageLaid, giveBack: () => void): void {
  const says = (state: BlockState): void => {
    say(block, state)
    if (state !== 'loading') giveBack()
  }
  const token = newToken()
  const frame = ofItsKind(page, 'createElement')('iframe')
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.setAttribute(FRAME_ATTRIBUTE, '')
  // The page scrolls, never the frame: a wheel over a diagram must reach the page.
  frame.setAttribute('scrolling', 'no')
  frame.title = FRAME_TITLE
  frame.style.cssText = FRAME_BOX
  let endEarlier = (): void => {}
  const hears = (): void => {
    endEarlier()
    let heard: 'nothing' | 'its token' | 'no more' = 'nothing'
    const { port1, port2 } = new MessageChannel()
    const hearNoMore = (): void => {
      heard = 'no more'
      port1.close()
    }
    endEarlier = hearNoMore
    const afterItsToken = (word: unknown): void => {
      const state = stateSaid(word)
      if (state === undefined) return
      says(state)
      if (state === 'shown') standAlone(block, frame)
    }
    port1.onmessage = (event) => {
      if (heard === 'its token') return afterItsToken(event.data)
      if (heard === 'no more') return
      if (event.data === tokenSaid(token)) {
        heard = 'its token'
        says('loading')
        port1.postMessage(text)
      } else {
        says('refused')
        hearNoMore()
      }
    }
    says('loading')
    // A sandboxed frame's origin has no name, so the port is handed over under `*`: the port, and never the diagram.
    frame.contentWindow?.postMessage(PORT_WORD, '*', [port2])
    setTimeout(() => {
      if (heard === 'nothing') says('refused')
    }, SILENCE_BOUND)
  }
  // Every load is heard: a frame loads anew when its block is moved in the page, and whatever then stands in it is handed over to as at first.
  frame.addEventListener('load', hears)
  frame.srcdoc = framePage(stage, token)
  block.appendChild(frame)
}

/** A frame of the loader's mark that came with the text of the page (a page saved while it showed) has no port: it goes. */
function dropFramesOfThePage(block: Element): void {
  for (const child of [...block.children]) if (ofItsKind(child, 'hasAttribute')(FRAME_ATTRIBUTE)) block.removeChild(child)
}

function take(page: Document, block: Element, text: string | null, stage: StageLaid): void {
  if (takenBefore(block)) return
  dropFramesOfThePage(block)
  block.setAttribute(VIEWER_ATTRIBUTE, stage.version)
  // A div without the attribute hands a frame nothing to read: it says what the reader of a block says of no text.
  if (text === null) return say(block, 'no JSON')
  if (text.length > BLOCK_BOUND) return say(block, 'too long')
  say(block, 'waiting')
  turnsIn(page).wait(block, (giveBack) => {
    say(block, 'loading')
    try {
      layFrame(page, block, text, stage, giveBack)
    } catch {
      // The page did not let a frame be laid, as one that takes markup of its own making alone does not: this block says so, and the next is taken.
      say(block, 'refused')
      giveBack()
    }
  })
}

/**
 * Shows the diagrams of a page: each block gets one frame that draws it when it is near the part of the page
 * that is seen, a few at a time (./frameTurns.ts), and says its state. The build calls
 * this once with the stage that it laid into the viewer. It takes the blocks that stand in the page now and,
 * while the page is still being read, those that stand when it has been read; a block is taken once, however
 * often this runs and from however many copies of the script. The text of a block is measured against the
 * bound and handed on: nothing of it is read here, and it enters no markup and no script.
 */
export function loadBlocks(page: Document, stage: StageLaid): void {
  // A stage that cannot be laid stops here, before a block is touched.
  framePage(stage, newToken())
  const takeAll = (): void => {
    for (const { block, text } of blocksOf(page)) take(page, block, text, stage)
  }
  takeAll()
  if (ofItsKind(page, 'readyState') === 'loading') ofItsKind(page, 'addEventListener')('DOMContentLoaded', takeAll, { once: true })
}
