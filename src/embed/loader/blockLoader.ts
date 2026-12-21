import { BLOCK_ATTRIBUTE, BLOCK_BOUND, BLOCK_CLASS } from '../block/blockForm.ts'
import { FRAME_TITLE, framePage } from './framePage.ts'
import type { StageLaid } from './framePage.ts'
import { frameTurns } from './frameTurns.ts'
import type { Turn, Turns } from './frameTurns.ts'
import { FRAME_ATTRIBUTE, GRAPHICS_LOST, PORT_WORD, SAID_ATTRIBUTE, STAGE_MOUNTED, STATE_ATTRIBUTE, stateSaid, tokenSaid, VIEWER_ATTRIBUTE } from './loaderStates.ts'
import type { BlockState, Unshown } from './loaderStates.ts'
import { SENTENCES } from './viewerSentences.ts'

/**
 * How long a frame that has loaded may stay silent before it is lost, in milliseconds of time in which the page
 * could hear it (`silenceOf`). A page cannot see why a frame's script did not run, only that it says nothing.
 * A frame that speaks later is heard no more.
 */
export const SILENCE_BOUND = 3000

/** How long one tick of a frame's silence is, in milliseconds. */
export const SILENCE_TICK = 100

/**
 * Counts the silence of a frame in ticks and calls `ended` when they make up the bound; it answers with the
 * way to stop counting. A tick counts once however late it comes. The ticks are the page's own: they tell how
 * long the thread of the page was free, not how long the frame could speak. Where a page and its frames share
 * one thread, while a script holds it no frame can speak and the page can hear none, and the tick that waited
 * comes when the thread is free, as one tick and not as the time that passed. The thread turns between two
 * ticks, so a word that waited with the tick is heard before the next one counts. Where the frames have a
 * thread apart from the page's, the ticks come on time and make up the bound by the clock whatever holds the
 * frames: there only as many frames load at one time as the thread reads within a share of the bound
 * (./frameTurns.ts), and one at a time where it is slow, so the reading of another frame stands between a load
 * and its token for longer than the bound only where the thread became slow after it was timed, or where a
 * frame is still read after the bound of its turn.
 */
function silenceOf(ended: () => void): () => void {
  let left = SILENCE_BOUND / SILENCE_TICK
  const tick = (): void => {
    left -= 1
    if (left > 0) timer = setTimeout(tick, SILENCE_TICK)
    else ended()
  }
  let timer = setTimeout(tick, SILENCE_TICK)
  return () => clearTimeout(timer)
}

/**
 * How many times a block is laid anew after its frame was lost: the browser took the graphics of the frame
 * away, the page took the frame out of its block, or what stood in the frame did not say its token. A page
 * whose frames are lost again and again must not load frames without end: past this the block says refused
 * and keeps its sentence, with no frame.
 */
export const LOSSES_BOUND = 2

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

/**
 * A block that gets no frame says why, and a person reads why: the sentence of the state stands in the block
 * as text, after whatever its maker wrote there. A frame says the same sentence for the same state.
 */
function sayWhy(page: Document, block: Element, state: Unshown): void {
  say(block, state)
  const sentence = ofItsKind(page, 'createElement')('p')
  sentence.setAttribute(SAID_ATTRIBUTE, '')
  sentence.textContent = SENTENCES[state]
  block.appendChild(sentence)
}

/** What stood in the block before its frame (the sentence of whoever made the block) leaves it, and is answered. The frame is not moved: a frame that is moved loads anew. */
function standAlone(block: Element, frame: Element): Node[] {
  const sentence = [...block.childNodes].filter((node) => node !== frame)
  for (const node of sentence) block.removeChild(node)
  return sentence
}

/** The turns of each page that this copy of the loader has taken blocks of. */
const turnsOf = new WeakMap<Document, Turns>()

function turnsIn(page: Document): Turns {
  const turns = turnsOf.get(page) ?? frameTurns(ofItsKind(page, 'defaultView'), SILENCE_BOUND)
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
 * then says what the frame says, and nothing that the frame says becomes more than one of eight words. Any
 * state but loading ends the frame's turn among those that load, and so does the word that its stage is mounted;
 * the token is said over the turn, which times the frame by it.
 *
 * It answers with the way to take the frame away again: the frame goes where it still stands in its block, its
 * port is closed, the sentence that the frame stood in for is back in the block, and the block says that it
 * waits. A frame that says, after its token, that the browser took its graphics away is not left standing over
 * a dead picture, a block out of which the page took the frame is not left saying shown over nothing, and a
 * frame that has loaded a document that does not say its token is not left standing in the place of the
 * diagram, whether it showed the diagram before or never did: `frameLost` is called. Such a document says
 * another word first, says nothing for as long as a frame may, or loads over a load that said nothing; one such
 * load of a laying is let be, since a browser may say a load for an empty document before the load of the
 * frame's page. All of this is heard from a load of the frame on, and nothing is counted before one: a frame
 * that says no load, at first or after its diagram showed, is handed no port and no text, and stays until it
 * says a load.
 */
function layFrame(page: Document, block: Element, text: string, stage: StageLaid, turn: Turn, frameLost: () => void): () => void {
  const says = (state: BlockState): void => {
    say(block, state)
    if (state !== 'loading') turn.giveBack()
  }
  const token = newToken()
  const frame = ofItsKind(page, 'createElement')('iframe')
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.setAttribute(FRAME_ATTRIBUTE, '')
  // The page scrolls, never the frame: a wheel over a diagram must reach the page.
  frame.setAttribute('scrolling', 'no')
  frame.title = FRAME_TITLE
  frame.style.cssText = FRAME_BOX
  /** Ends the hearing of the load before, and answers whether that load had said nothing. */
  let endEarlier = (): boolean => false
  /** What the frame stood in for since its block said shown. */
  const sentence: Node[] = []
  let oneLoadLetBe = false
  const hears = (): void => {
    if (endEarlier()) {
      if (oneLoadLetBe) return frameLost()
      oneLoadLetBe = true
    }
    let heard: 'nothing' | 'its token' | 'no more' = 'nothing'
    const { port1, port2 } = new MessageChannel()
    const silenceEnds = silenceOf(frameLost)
    const hearNoMore = (): boolean => {
      const saidNothing = heard === 'nothing'
      heard = 'no more'
      silenceEnds()
      port1.close()
      return saidNothing
    }
    endEarlier = hearNoMore
    const afterItsToken = (word: unknown): void => {
      if (word === GRAPHICS_LOST) return frameLost()
      // The stage is mounted: what is left is the picture, which a browser draws only where the frame is seen. The turn is free.
      if (word === STAGE_MOUNTED) return turn.giveBack()
      const state = stateSaid(word)
      if (state === undefined) return
      says(state)
      if (state === 'shown') sentence.push(...standAlone(block, frame))
    }
    port1.onmessage = (event) => {
      if (heard === 'its token') return afterItsToken(event.data)
      if (heard === 'no more') return
      if (event.data === tokenSaid(token)) {
        heard = 'its token'
        silenceEnds()
        says('loading')
        port1.postMessage(text)
        turn.saidItsToken()
      } else {
        hearNoMore()
        frameLost()
      }
    }
    says('loading')
    // A sandboxed frame's origin has no name, so the port is handed over under `*`: the port, and never the diagram.
    frame.contentWindow?.postMessage(PORT_WORD, '*', [port2])
  }
  // Every load is heard: a frame loads anew when its block is moved in the page, and whatever then stands in it is handed over to as at first.
  frame.addEventListener('load', hears)
  frame.srcdoc = framePage(stage, token)
  block.appendChild(frame)
  // A page may take the frame out of its block, as one that writes the text of the block anew does: a watcher of the block's children says so.
  const Watcher = ofItsKind(page, 'defaultView')?.MutationObserver
  const children = Watcher && new Watcher(() => void (frame.parentNode !== block && frameLost()))
  children?.observe(block, { childList: true })
  return () => {
    children?.disconnect()
    frame.removeEventListener('load', hears)
    endEarlier()
    if (frame.parentNode === block) block.removeChild(frame)
    for (const node of sentence) block.appendChild(node)
    says('waiting')
  }
}

/** What bears a mark of the loader and came with the text of the page (a page saved while it showed) goes: such a frame has no port, and such a sentence would be said twice. */
function dropWhatCameWithThePage(block: Element): void {
  for (const child of [...block.children]) if ([FRAME_ATTRIBUTE, SAID_ATTRIBUTE].some((mark) => ofItsKind(child, 'hasAttribute')(mark))) block.removeChild(child)
}

function take(page: Document, block: Element, text: string | null, stage: StageLaid): void {
  if (takenBefore(block)) return
  dropWhatCameWithThePage(block)
  block.setAttribute(VIEWER_ATTRIBUTE, stage.version)
  // A div without the attribute hands a frame nothing to read: it says what the reader of a block says of no text.
  if (text === null) return sayWhy(page, block, 'no JSON')
  if (text.length > BLOCK_BOUND) return sayWhy(page, block, 'too long')
  say(block, 'waiting')
  const turns = turnsIn(page)
  let losses = 0
  /** The frame of the block is lost and goes, and the block is laid anew when its turn comes: so many times, then it says refused for good. */
  const frameLost = (): void => {
    losses += 1
    const forGood = losses > LOSSES_BOUND
    turns.frameGoes(block, forGood)
    if (forGood) say(block, 'refused')
  }
  turns.wait(block, (turn) => {
    say(block, 'loading')
    try {
      return layFrame(page, block, text, stage, turn, frameLost)
    } catch {
      // The page did not let a frame be laid, as one that takes markup of its own making alone does not: this block says so, and the next is taken.
      say(block, 'refused')
      turn.giveBack()
      return undefined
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
