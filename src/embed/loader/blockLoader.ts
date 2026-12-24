import { BLOCK_ATTRIBUTE, BLOCK_BOUND, BLOCK_CLASS } from '../block/blockForm.ts'
import { heightAtTheEnds } from '../block/heightAtTheEnds.ts'
import { FRAME_TITLE, framePage } from './framePage.ts'
import type { StageLaid } from './framePage.ts'
import { frameTurns } from './frameTurns.ts'
import type { Turn, Turns } from './frameTurns.ts'
import { FOOT_ATTRIBUTE, FRAME_ATTRIBUTE, GRAPHICS_LOST, HAS_PLAY, LINE_ATTRIBUTE, PLACE_ATTRIBUTE, PLAYS_ATTRIBUTE, PORT_WORD, READER_PLAYED, READER_STOPPED, SAID_ATTRIBUTE, STAGE_MOUNTED, STATE_ATTRIBUTE, stateSaid, tokenSaid, VIEWER_ATTRIBUTE } from './loaderStates.ts'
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

/** How tall the frame of a block that asks no height is: so many parts of its width high, between a least and a most height in pixels. */
const TALL = { wide: 8, high: 5, least: 240, most: 720 }

/** The height of such a frame as a share of the width of its block, in hundredths. */
const SHARE = (TALL.high / TALL.wide) * 100

/**
 * What every box that keeps the room of a frame says beside its size. It takes no press: a link, a button
 * or a field that the page puts into the block or lays beside it is pressed through the box, as if the box
 * were not there. And it stands in the flow of its block, whatever position a rule of the page gives the
 * boxes of its blocks.
 */
const TAKES_NO_PRESS = 'pointer-events:none;position:static'

/**
 * An empty box at the foot of a block that stands under every float before it. A block that does not hold
 * its floats by itself then ends under the box at its head by what stands in it. A line in it has no height.
 */
const BOX_AT_THE_FOOT = `display:block;clear:both;height:0;margin:0;padding:0;border:0;line-height:0;font-size:0;${TAKES_NO_PRESS}`

/** What makes one line in a box of no height: an empty box that stands in a line. */
const ONE_LINE = `display:inline-block;${TAKES_NO_PRESS}`

/** The boxes of one block, each as the text of a style: all of one height. */
interface Boxes {
  /**
   * The box of a frame. It is set as properties, which a page with a policy of its own lets through where
   * it refuses a style written as text.
   */
  frame: string
  /**
   * The same box at the head of a block, under the sentence of the block: it floats and its margin takes its
   * width back, so it takes no room beside itself and the sentence stands over it from the top. A block that
   * holds the box is then as tall as the box, with the sentence or without. Its width is nothing and its
   * least width is the whole of its block: it is as wide as the block, and asks no width of a block that is as
   * wide as what it holds, as a cell of a table is. A browser draws a box that floats over what stands in the
   * block beside its letters, so the box takes no press.
   */
  underTheSentence: string
  /**
   * A box at the head of a block that takes no room and holds one line of no height where the foot of a frame
   * lies: its padding makes it as tall as a frame, and its margin takes that height back, so the sentence of
   * the block stands over it from the top.
   */
  lineUnderTheRoom: string
}

/**
 * The boxes of a block that asks this height, or none. A block that asks none is as wide as it stands and
 * five eighths as tall, from 240 to 720 pixels. One that asks a height is as wide as it stands and that many
 * pixels tall, whatever its width: the bounds of the option are its only bounds. The height is a number,
 * written here in the digits of the loader: no letter of the text of a block stands in a style. A frame that
 * says why its diagram is not shown takes the frame box of a block that asks none, whatever its block asks,
 * and its block keeps the boxes of a block that asks none from then on (`take`).
 */
function boxesOf(height: number | undefined): Boxes {
  const [tall, room, roomBack] =
    height === undefined
      ? [`aspect-ratio:${TALL.wide}/${TALL.high};min-height:${TALL.least}px;max-height:${TALL.most}px`, `clamp(${TALL.least}px,${SHARE}%,${TALL.most}px)`, `clamp(-${TALL.most}px,-${SHARE}%,-${TALL.least}px)`]
      : [`height:${height}px`, `${height}px`, `-${height}px`]
  const frame = `display:block;width:100%;${tall};border:0`
  return {
    frame,
    underTheSentence: `${frame};float:left;margin-right:-100%;width:0;min-width:100%;${TAKES_NO_PRESS}`,
    lineUnderTheRoom: `display:block;height:0;margin:0;border:0;padding:0;padding-top:${room};margin-bottom:${roomBack};line-height:0;font-size:0;${TAKES_NO_PRESS}`,
  }
}

/** The boxes of a block that asks no height. */
const NONE_ASKED = boxesOf(undefined)

/**
 * How many times a block changes its boxes at the most: to those of a block that asks none when a frame of it
 * first says why its diagram is not shown, back to its own when a later frame shows the diagram, and to those
 * of a block that asks none for good when a frame after that says why again.
 */
const BOX_TURNS = 3

/**
 * How a page displays a block that stands in a row of cells. Such a block stands in its row by its first
 * line, and by its foot where it holds no line, as when its frame stands alone in it.
 */
const STANDS_IN_A_ROW = 'table-cell'

/**
 * How a page displays a block that sits in a line of text. Such a block sits on its last line, and on its
 * foot where it holds no line, as when its frame stands alone in it.
 */
const SITS_IN_A_LINE = 'inline-block'

/** How far apart two edges that a browser measured may lie and still be one edge, in pixels. */
const ONE_EDGE = 1

/** How a page may display a block so that the block holds no float: as a part of a line, or as no box at all. */
const BOXES_THAT_HOLD_NOTHING = ['inline', 'contents']

/** The positions that take a box out of the flow of its block: a box that a rule of the page positions so keeps no room. */
const OUT_OF_THE_FLOW = ['absolute', 'fixed']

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

/** The blocks of a page, in its order, each with the text of its attribute as the browser hands it over: no text for a div of the class that has no attribute. Nothing of the text is read here. */
function blocksOf(page: Document): { block: HTMLElement; text: string | null }[] {
  const found: { block: HTMLElement; text: string | null }[] = []
  for (const block of ofItsKind(page, 'querySelectorAll')<HTMLElement>(BLOCK_CLASS.read.map((word) => `div.${word}`).join(','))) {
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

/** The room that a block keeps for its frame. */
interface Room {
  /** The place of the frame where it stands in the block; none while the block keeps no room. */
  place: () => Element | undefined
  /** The block is measured, and keeps the room where it holds it. */
  keep: () => void
  /** The block keeps no room, and bears nothing of the loader for one. */
  giveUp: () => void
  /** The room is of these boxes from here on: its place and the line under it, where they stand in the block and when they come to stand in it again. */
  bear: (boxes: Boxes) => void
}

/**
 * The room of a block's frame, kept from the first: an empty box as large as the frame, at the head of the
 * block and under its sentence. A block is as tall while it waits as when its diagram shows, so a frame that
 * is laid or goes moves nothing else on the page. Only a sentence that is taller than the box makes its block
 * taller until the diagram shows.
 *
 * Nothing is written on the block itself: how its page displays it, lays it among its neighbours, draws it
 * under or over other things and positions what stands in it stays as the page has it. The room is two
 * empty boxes inside the block at the most. A block that holds its floats by itself, as a cell, a block in a
 * line or a block of items does, gets the box at its head alone. Any other block gets a second box at its
 * foot, which stands under the first, so the block ends under the room by what stands in it. A block that
 * sits in a line of text gets the box at its foot with one line of no height in it: the block then sits in
 * its line by its foot while it waits, as it does when its diagram shows. A block that its page lays as a
 * cell gets a box after the one at its head, which takes no room and holds one line at the foot of the
 * room: the cell then stands in its row by that foot while it waits, as it does when its diagram shows.
 *
 * The room is kept only where the browser, measured, lays it so: the block ends at or under the foot of the
 * box at its head, and the box at its foot stands under that box alone. It would stand under a float of the
 * page too, so it is measured before the box at the head is there: where it then stands lower than by
 * itself, a float stands beside the block. Such a block keeps no room, nor does one that is not laid out,
 * one that its page displays as a part of a line or as no box, one whose height its page fixes under the
 * room, or one in which a rule of the page that wins over the style of the box takes the box out of the
 * flow: both boxes go, and the frame is laid at the foot of the block. A block is measured when it is taken
 * and again each time its frame is laid.
 *
 * The boxes take no press, and neither does a frame that stands in the place while its block says loading:
 * what the page puts into the block is pressed while the diagram waits and loads. A frame takes its presses
 * from the word that it says after loading.
 */
function roomOf(page: Document, block: HTMLElement, boxes: Boxes): Room {
  const emptyBox = (mark: string, box: string): HTMLElement => {
    const made = ofItsKind(page, 'createElement')('span')
    made.setAttribute(mark, '')
    made.style.cssText = box
    return made
  }
  const place = emptyBox(PLACE_ATTRIBUTE, boxes.underTheSentence)
  const foot = emptyBox(FOOT_ATTRIBUTE, BOX_AT_THE_FOOT)
  const withALine = (box: HTMLElement): HTMLElement => {
    const line = ofItsKind(page, 'createElement')('span')
    line.style.cssText = ONE_LINE
    box.appendChild(line)
    return box
  }
  const footWithALine = withALine(emptyBox(FOOT_ATTRIBUTE, BOX_AT_THE_FOOT))
  const lineUnderTheRoom = withALine(emptyBox(LINE_ATTRIBUTE, boxes.lineUnderTheRoom))
  const leaves = (box: Element): void => void (box.parentNode === block && block.removeChild(box))
  const footOf = (box: Element): number => box.getBoundingClientRect().bottom
  const styleOf = (thing: Element): CSSStyleDeclaration | undefined => ofItsKind(page, 'defaultView')?.getComputedStyle(thing)
  const holdsThePlace = (): boolean => !OUT_OF_THE_FLOW.includes(styleOf(place)?.position ?? '') && footOf(block) >= footOf(place) - ONE_EDGE
  /** The box at the foot comes into the block, and is measured by itself and under the floats before it. */
  const besideAFloat = (): boolean => {
    foot.style.setProperty('clear', 'none')
    block.appendChild(foot)
    const byItself = footOf(foot)
    foot.style.setProperty('clear', 'both')
    return footOf(foot) > byItself + ONE_EDGE
  }
  const giveUp = (): void => {
    for (const box of [place, foot, footWithALine, lineUnderTheRoom]) leaves(box)
  }
  const keep = (): void => {
    giveUp()
    const display = block.getClientRects().length > 0 ? styleOf(block)?.display : undefined
    if (display === undefined || BOXES_THAT_HOLD_NOTHING.includes(display)) return
    block.insertBefore(place, block.firstChild)
    if (holdsThePlace()) {
      if (display === SITS_IN_A_LINE) block.appendChild(footWithALine)
      if (display === STANDS_IN_A_ROW) block.insertBefore(lineUnderTheRoom, place.nextSibling)
      return
    }
    leaves(place)
    if (besideAFloat()) return leaves(foot)
    block.insertBefore(place, block.firstChild)
    if (!holdsThePlace()) giveUp()
  }
  const bear = (other: Boxes): void => {
    place.style.cssText = other.underTheSentence
    lineUnderTheRoom.style.cssText = other.lineUnderTheRoom
  }
  return { place: () => (place.parentNode === block ? place : undefined), keep, giveUp, bear }
}

/** A frame or its place comes to stand where the other stood, or at the head of the block where the page took the other out. */
function standsFor(block: Element, comes: Element, stood: Element): void {
  if (stood.parentNode === block) block.replaceChild(comes, stood)
  else block.insertBefore(comes, block.firstChild)
}

/** A frame comes into its block: into the place that the block kept, or to the foot of a block that keeps none. */
function frameComes(block: Element, frame: Element, place: Element | undefined): void {
  if (place === undefined) block.appendChild(frame)
  else standsFor(block, frame, place)
}

/** A frame leaves its block, and the place that the block keeps stands there again. */
function frameLeaves(block: Element, frame: Element, place: Element | undefined): void {
  if (place !== undefined) standsFor(block, place, frame)
  else if (frame.parentNode === block) block.removeChild(frame)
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
  const turns = turnsOf.get(page) ?? frameTurns(ofItsKind(page, 'defaultView'), SILENCE_BOUND, page, ofItsKind)
  turnsOf.set(page, turns)
  return turns
}

/** A token for one frame: 128 bits of the browser's own chance, as 32 small hexadecimal letters. */
const newToken = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')

/**
 * One frame in a block, in the place that the block kept for it with scripts and nothing more: an origin of
 * its own, so no reach to the page that holds it. The frame stands under the sentence of its block while the
 * block says loading, and takes no press there; a frame that says anything else fills its box, takes its presses, and stands in the block as a box of its
 * own, as does every frame of a block that keeps no place. Its page holds a token that no other document knows. Each time the frame has loaded, whatever
 * stands in it is handed a new port and nothing more, and the port of the load before is closed. The text of the block goes over the port once the first word
 * that comes back is that token, when the turn of the frame hands it (./frameTurns.ts); a document that says anything else first has had its one word. The block
 * then says what the frame says, and nothing that the frame says becomes more than one of eight words. Any
 * state but loading ends the frame's turn among those that load, and so does the word that its stage is mounted;
 * the token is said over the turn, which times the frame by it. The frame is laid in the boxes that its block
 * has now, and at a word that is not loading it takes the frame box that the block has after that word
 * (`boxesAfter`).
 *
 * It answers with the way to take the frame away again: the frame goes where it still stands in its block and
 * the place of a block that keeps one is kept again, its port is closed, the sentence that the frame stood in for is back in the block, and the block says that it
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
/**
 * What a frame is allowed beside its scripts: the whole screen, which a browser gives only at a press inside the
 * frame. It is said by the older attribute, which allows it to a document of any origin (the origin of a
 * sandboxed frame has no name) and which every browser reads. The newer `allow` is not laid beside it: where
 * both stand, a browser writes a warning on the console of the page. The word is the loader's own: no block
 * reaches it.
 */
const WHOLE_SCREEN_ALLOWED = 'allowfullscreen'

function layFrame(page: Document, block: Element, place: Element | undefined, boxes: Boxes, boxesAfter: (state: BlockState) => Boxes, text: string, reader: { stopped: boolean }, stage: StageLaid, turn: Turn, frameLost: () => void): () => void {
  const says = (state: BlockState): void => {
    say(block, state)
    if (state !== 'loading') turn.giveBack()
  }
  const token = newToken()
  const frame = ofItsKind(page, 'createElement')('iframe')
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.setAttribute(WHOLE_SCREEN_ALLOWED, '')
  frame.setAttribute(FRAME_ATTRIBUTE, '')
  // The page scrolls, never the frame: a wheel over a diagram must reach the page.
  frame.setAttribute('scrolling', 'no')
  frame.title = FRAME_TITLE
  frame.style.cssText = place === undefined ? boxes.frame : boxes.underTheSentence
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
      if (word === HAS_PLAY) return block.setAttribute(PLAYS_ATTRIBUTE, '')
      if (word === READER_STOPPED || word === READER_PLAYED) return void (reader.stopped = word === READER_STOPPED)
      const state = stateSaid(word)
      if (state === undefined) return
      says(state)
      if (state !== 'loading') frame.style.cssText = boxesAfter(state).frame
      if (state === 'shown') sentence.push(...standAlone(block, frame))
    }
    port1.onmessage = (event) => {
      if (heard === 'its token') return afterItsToken(event.data)
      if (heard === 'no more') return
      if (event.data === tokenSaid(token)) {
        heard = 'its token'
        silenceEnds()
        says('loading')
        // The text goes over this port while it is the one that hears: a frame that went or loaded anew meanwhile gets none over it.
        turn.saidItsToken(() => {
          if (heard !== 'its token') return
          if (reader.stopped) port1.postMessage(READER_STOPPED)
          port1.postMessage(text)
        })
      } else {
        hearNoMore()
        frameLost()
      }
    }
    says('loading')
    // A sandboxed frame's origin has no name, so the port is handed over under `*`: the port, and never the diagram.
    frame.contentWindow?.postMessage(PORT_WORD, '*', [port2])
    // Said after the port is posted: a text that waited for this load goes out behind the port, and so behind the token that answers it.
    turn.saidItsLoad()
  }
  // Every load is heard: a frame loads anew when its block is moved in the page, and whatever then stands in it is handed over to as at first.
  frame.addEventListener('load', hears)
  frame.srcdoc = framePage(stage, token)
  frameComes(block, frame, place)
  // A page may take the frame out of its block, as one that writes the text of the block anew does: a watcher of the block's children says so.
  const Watcher = ofItsKind(page, 'defaultView')?.MutationObserver
  const children = Watcher && new Watcher(() => void (frame.parentNode !== block && frameLost()))
  children?.observe(block, { childList: true })
  return () => {
    children?.disconnect()
    frame.removeEventListener('load', hears)
    endEarlier()
    frameLeaves(block, frame, place)
    for (const node of sentence) block.appendChild(node)
    says('waiting')
  }
}

/** What bears a mark of the loader and came with the text of the page (a page saved while it showed) goes: such a frame has no port, and such a sentence would be said twice. */
function dropWhatCameWithThePage(block: Element): void {
  for (const child of [...block.children]) if ([FRAME_ATTRIBUTE, PLACE_ATTRIBUTE, LINE_ATTRIBUTE, FOOT_ATTRIBUTE, SAID_ATTRIBUTE].some((mark) => ofItsKind(child, 'hasAttribute')(mark))) block.removeChild(child)
}

function take(page: Document, block: HTMLElement, text: string | null, stage: StageLaid): void {
  if (takenBefore(block)) return
  dropWhatCameWithThePage(block)
  block.setAttribute(VIEWER_ATTRIBUTE, stage.version)
  // A div without the attribute hands a frame nothing to read: it says what the reader of a block says of no text.
  if (text === null) return sayWhy(page, block, 'no JSON')
  if (text.length > BLOCK_BOUND) return sayWhy(page, block, 'too long')
  say(block, 'waiting')
  // Asked once: the room of the block and every frame of it that loads or shows are of this one height, from the first measure on. The text is not read here, so a block whose frame will say why it shows no diagram keeps this room until then.
  const asked = boxesOf(heightAtTheEnds(text))
  let boxes = asked
  let turned = 0
  const room = roomOf(page, block, boxes)
  room.keep()
  /**
   * The boxes of the block after this word of a frame of it. They follow the word: those of a block that asks
   * none after a sentence that says why the diagram is not shown, and the asked ones after a picture. So from
   * its first sentence on the block is as tall without its frame as with it: the place that stands again when
   * the frame goes, the line under the room and a frame that is laid anew are of the same boxes. Where the
   * boxes change, the room is written anew, so many times at the most.
   */
  const boxesAfter = (state: BlockState): Boxes => {
    const said = state === 'shown' ? asked : NONE_ASKED
    if (said.frame !== boxes.frame && turned < BOX_TURNS) {
      turned += 1
      boxes = said
      room.bear(boxes)
    }
    return boxes
  }
  /** The block gets no frame from here on: it says so, and keeps no room for one. */
  const refused = (): void => {
    room.giveUp()
    say(block, 'refused')
  }
  const turns = turnsIn(page)
  let losses = 0
  /** Whether the reader has stopped the diagram, for every frame of the block that is laid from then on. */
  const reader = { stopped: false }
  /** The frame of the block is lost and goes, and the block is laid anew when its turn comes: so many times, then it says refused for good. */
  const frameLost = (): void => {
    losses += 1
    const forGood = losses > LOSSES_BOUND
    turns.frameGoes(block, forGood)
    if (forGood) refused()
  }
  turns.wait(block, (turn) => {
    say(block, 'loading')
    try {
      room.keep()
      return layFrame(page, block, room.place(), boxes, boxesAfter, text, reader, stage, turn, frameLost)
    } catch {
      // The page did not let a frame be laid, as one that takes markup of its own making alone does not: this block says so, and the next is taken.
      refused()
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
 * bound and handed on. It is not parsed here: its two ends are looked at, so many letters each, for one whole
 * number, the height that the block asks (../block/heightAtTheEnds.ts). A block that asks one stands that
 * tall from the first measure, while it waits, loads and shows. A block whose diagram cannot be shown says
 * why in a frame as tall as that of a block that asks no height, and is as tall as such a block from then
 * on, with its frame and without. The number is written in the digits of the
 * loader: no letter of the text enters a style, a markup or a script.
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
