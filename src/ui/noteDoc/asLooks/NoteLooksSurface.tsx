import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ClipboardEvent, CompositionEvent, CSSProperties, DragEvent, KeyboardEvent as ReactKeyboardEvent, ReactNode, Ref, RefObject } from 'react'
import { marksOfBlocks } from '../../../model/explanationMarks'
import type { PicturesInHand } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import { headingSize } from '../../../model/noteDoc'
import type { ExplanationBlock, HeadingDepth } from '../../../model/types'
import { Explanation } from '../../explain/Explanation'
import { droppedWithWords, pastedPictures } from '../../explain/pictures'
import { TOOLS } from '../../explain/words'
import { Button, isImeKey, Toolbar } from '../../kit'
import { TEXT_CUT } from '../noteDocBound'
import { ADDRESS_NOT_TAKEN, CODE_AS_MARKDOWN } from '../noteDocWords'
import type { Way } from '../noteDocHandSteps'
import { linked, linkInHand, wordsInHand } from './noteDocLinkStep'
import { deleted, NOTHING_SELECTED, NOTHING_TO_DELETE, pictureLaid, sameBlocks } from './noteDocSteps'
import type { Caret, LineKind, Mark, Range as Words, Stepped } from './noteDocSteps'
import { kindPressed, sameWordsIn } from './noteLooksLineKinds'
import type { PressedKind } from './noteLooksLineKinds'
import { addressTyped } from './noteLooksLinkAddress'
import { NoteLooksLinkRow } from './NoteLooksLinkRow'
import { amongCodeLines, inAPlate, isPicture, OPEN_LINE, openLineOf, openWordsRead, pointOf, standOf, wordsRead } from './noteLooksPlaces'
import type { Stand } from './noteLooksPlaces'
import type { LookSteps, Stood } from './noteLooksTyping'
import { AT_THE_CARET, besideAWholeLine, composed, deletesFrom, inputStep, lineEndOf, pasted, pictureEnd, pressed, REPLACES, rewrittenIn, selected, shownOf, SOFT_LINES, standOfPlace } from './noteLooksTyping'

/**
 * THE LOOK OF A STICKY NOTE THAT IS TYPED INTO. The note is drawn by the one renderer of blocks and the page
 * never changes but by a step (./noteDocSteps.ts): every change that a browser is about to make is cancelled,
 * and what it meant (a letter, a line break, a deletion, a mark) is done on the blocks, written as Markdown and
 * drawn again. A paste and a drop are cancelled and read as their plain text alone; where one carries files and
 * no words of the person's own, its files are handed to whoever holds the note and no word of it is laid. So no
 * text of a stranger reaches the page but as the words of a text node that the renderer made.
 *
 * WHAT CANNOT BE CANCELLED is what an input method writes while it composes. When it ends, the words of the line
 * it wrote into are read back from the text nodes of the elements that the renderer draws (./noteLooksPlaces.ts),
 * laid as a step, and the whole look is made anew from the note: whatever else stood in the page goes with the
 * old one. BESIDE A PICTURE the page has no line that the letters went into: the words that the input method ends
 * with are typed at the place where it began, as a line beside the picture.
 *
 * A BLOCK OF CODE stands among the lines as the renderer drew it, and no key changes a letter of it: it is typed
 * between its fences, as Markdown. Before its first letter and after its last the caret is beside it, as beside
 * a picture. Where the caret of the page, or an end of its selection, stands among its lines, a letter, a line
 * break, a deleting key, Cut, a paste or a drop of words and an input method change nothing and say why.
 */
/** What a dialog reaches of the look that is typed into. */
export interface NoteLooksHandle {
  /** Lays a picture of the note's hand as a line of its own after the line of the caret: a step like any other. */
  layPicture(src: string): void
}

export interface NoteLooksSurfaceProps {
  /** The note as Markdown: the one truth. */
  text: string
  /** What that Markdown reads as. */
  blocks: readonly ExplanationBlock[]
  /** The pictures that the Markdown names by their place, where the note has any: a step writes each by its place there. */
  pictures?: PicturesInHand
  /**
   * A paste carried pictures, or a drop files of any kind, and no words of the person's own: they are whoever
   * holds the note's to bring in, or to say why not. Left out: a paste and a drop are their words.
   */
  onPictures?: (files: File[]) => void
  /** Buttons of the dialog's own, after those of the marks. */
  children?: ReactNode
  ref?: Ref<NoteLooksHandle>
  /** A step was done, taken back or taken again: the Markdown after it, and which of the three it was. */
  onType: (text: string, way: Way) => void
  /** The look, as a screen reader says it. */
  label: string
  /** The steps that can be taken back and again. Whoever holds the note keeps them while the look is away, and lets them go where the Markdown is changed in another way. */
  steps: RefObject<LookSteps>
  /** The look stands as its dialog opens: it takes the keyboard, the caret after the last word. Left out, the keyboard stays where it is. */
  keyboardAtOpening?: boolean
}

type ToolId = (typeof TOOLS)[number]['id']

/** The tools of the Markdown field that put a mark on the selected words here, or take it off. */
const MARK_OF: Partial<Record<ToolId, Mark>> = { strong: 'strong', em: 'em', code: 'code' }

/** The tools that make the line of the caret a list item or a heading, and a paragraph again. */
const KIND_OF: Partial<Record<ToolId, PressedKind>> = { list: 'bullet', heading: 'heading' }

/** The tool that opens the row of an address for the words in hand. */
const LINK: ToolId = 'link'

/** The buttons over the look: those tools of the Markdown field, by the same words and chords and in its order. */
const BUTTONS = TOOLS.filter((tool) => tool.id === LINK || MARK_OF[tool.id] !== undefined || KIND_OF[tool.id] !== undefined)

/** The words that a press on Link took in hand, the address that they wear, and the Markdown of the note at that press. */
interface Linking {
  words: Words
  address: string | null
  of: string
}

/** What an input method writes: these changes of a browser cannot be cancelled, and are read back when it ends. */
const COMPOSES = new Set(['insertCompositionText', 'insertFromComposition', 'deleteCompositionText'])

/** How many steps can be taken back. */
const STEPS_KEPT = 200

/** True of a selection that reaches a block of one of these kinds, whichever of its ends was set first. */
function reaches(blocks: readonly ExplanationBlock[], at: Caret | Words | null | undefined, kinds: ReadonlyArray<ExplanationBlock['block']>): boolean {
  if (!at || !('from' in at)) return false
  const [first, last] = [at.from.block, at.to.block].sort((one, other) => one - other)
  return blocks.slice(first, last + 1).some((one) => kinds.includes(one.block))
}

/** The lines that stand whole: the page has no line there that the words of an input method are read from. */
const WHOLE_LINES = ['picture', 'code'] as const

/** The note at one moment of its typing: its Markdown and where the person stands, with the blocks that it reads as. */
type Noted = Stood & { blocks: readonly ExplanationBlock[] }

/** Plain text alone where the browser has such a field; an editable one elsewhere, since every change is cancelled. */
function fieldKind(): 'plaintext-only' | 'true' {
  const probe = document.createElement('div')
  try {
    probe.contentEditable = 'plaintext-only'
  } catch {
    return 'true'
  }
  return probe.contentEditable === 'plaintext-only' ? 'plaintext-only' : 'true'
}

const OPEN = { [OPEN_LINE]: '', dir: 'auto' }

/** The room, in px, between the caret and the edge of the look that it was scrolled in from. */
const ROOM_AT_THE_CARET = 8

/**
 * The look scrolled so far that the caret is seen in it: after a step the caret may stand in a line that is
 * drawn under its lower edge or over its upper one. Where the browser lays nothing out, nothing is scrolled.
 */
function caretIntoView(host: HTMLElement, selection: Selection): void {
  const node = selection.focusNode
  if (!node) return
  const caret = document.createRange()
  caret.setStart(node, selection.focusOffset)
  // A caret in a line with no words has no box of its own: the line's is taken; beside a picture, the picture's.
  const picture = [node.childNodes[selection.focusOffset - 1], node.childNodes[selection.focusOffset]].find((one): one is Element => one instanceof Element && isPicture(one))
  const at = (typeof caret.getClientRects === 'function' ? caret.getClientRects()[0] : undefined) ?? (picture ?? (node instanceof Element ? node : node.parentElement))?.getBoundingClientRect()
  const frame = host.getBoundingClientRect()
  if (!at || frame.height === 0) return
  if (at.bottom > frame.bottom) host.scrollTop += at.bottom - frame.bottom + ROOM_AT_THE_CARET
  else if (at.top < frame.top) host.scrollTop -= frame.top - at.top + ROOM_AT_THE_CARET
}

/** The line with no words yet, as the renderer would draw a line of its kind (a heading in its size): the caret stands in it. */
function OpenLine({ kind, level, number }: { kind: LineKind; level: HeadingDepth | undefined; number: number }) {
  if (kind === 'text' || kind === 'heading') {
    return (
      <p className={kind === 'heading' ? `explain__heading explain__heading--${headingSize(level)}` : undefined} {...OPEN}>
        <br />
      </p>
    )
  }
  const item = (
    <li {...OPEN}>
      <br />
    </li>
  )
  return kind === 'number' ? <ol start={number}>{item}</ol> : <ul>{item}</ul>
}

export function NoteLooksSurface({ text, blocks, pictures, onPictures, onType, label, steps, keyboardAtOpening = false, children, ref }: NoteLooksSurfaceProps) {
  /** The caret that the last step left: it alone knows of a line with no words yet and of a space that waits. */
  const [caret, setCaret] = useState<Caret | null>(null)
  /** Why the last key did nothing; null after a step that was done. */
  const [why, setWhy] = useState<string | null>(null)
  /** Counts the times the look was made anew after an input method wrote into it. */
  const [made, setMade] = useState(0)
  const [kind] = useState(fieldKind)
  const [linking, setLinking] = useState<Linking | null>(null)
  /** The row of an address stands for as long as the note is the one it was opened on: its places are places of that note alone. */
  const inHand = linking !== null && linking.of === text ? linking : null
  const surface = useRef<HTMLDivElement>(null)
  /** What the page's selection becomes once the note is drawn again; undefined where it stays as it is. */
  const select = useRef<Caret | Words | null | undefined>(keyboardAtOpening ? null : undefined)
  /**
   * What stood when an input method began to write: the words of every line, and the place where its words are
   * typed; null where they are read from the page.
   */
  const composing = useRef<{ drawn: Array<string | null>; typedAt: Caret | Words | null; amongCode: boolean } | null>(null)
  /** The words that input methods ended with since the page was last read: two may end in one turn. */
  const ended = useRef<string[]>([])
  const readingBack = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const shown = useMemo(() => shownOf(blocks, caret), [blocks, caret])

  const pointAt = (host: Element, place: Caret): [Node, number] | null => {
    const stand = standOfPlace(blocks, place)
    if (stand === 'open') return [openLineOf(host) ?? host, 0]
    return stand && pointOf(host, stand)
  }

  useLayoutEffect(() => {
    const [host, to, selection] = [surface.current, select.current, window.getSelection()]
    select.current = undefined
    if (!host || to === undefined || !selection) return
    host.focus()
    const points = (to === null ? [] : 'from' in to ? [to.from, to.to] : [to]).map((place) => pointAt(host, place))
    const [from, until = from] = points
    if (from && until) selection.setBaseAndExtent(from[0], from[1], until[0], until[1])
    else {
      selection.selectAllChildren(host)
      selection.collapseToEnd()
    }
    caretIntoView(host, selection)
  })

  /** A point of the page as the lines see it; in a note with no words every point of the look is its open line. */
  const standAt = (node: Node, offset: number): Stand | 'open' | null => {
    const host = surface.current
    if (!host) return null
    return standOf(host, node, offset) ?? (host.contains(node) && openLineOf(host) ? 'open' : null)
  }

  /** Where a person types now, or what they selected; null where the selection is not in the look. */
  const standing = (): Caret | Words | null => {
    const selection = window.getSelection()
    if (!selection?.anchorNode || !selection.focusNode) return null
    return selected(blocks, caret, standAt(selection.anchorNode, selection.anchorOffset), standAt(selection.focusNode, selection.focusOffset))
  }

  /** The Markdown and the caret as they are from now on, come to by `way` and drawn with the selection at `selects`. */
  const show = (next: Stood, way: Way, selects: Caret | Words | null = next.caret): void => {
    setWhy(null)
    setLinking(null)
    setCaret(next.caret)
    select.current = selects
    onType(next.text, way)
  }

  /**
   * A step done to the note as `before` holds it: one that was done is kept and drawn, and the note after it is
   * answered; one that was refused says why.
   */
  const stepFrom = (before: Noted, stepped: Stepped | null, selects?: Words): Noted | null => {
    if (!stepped) return null
    if (!stepped.ok) {
      setWhy(stepped.why === NOTHING_TO_DELETE ? null : stepped.why)
      return null
    }
    const { past, ahead } = steps.current
    past.push({ text: before.text, caret: before.caret, stood: before.stood })
    if (past.length > STEPS_KEPT) past.shift()
    ahead.splice(0)
    // A step that changes no block keeps the Markdown to the letter, however it is spelled.
    const after = { text: sameBlocks(stepped.blocks, before.blocks) ? before.text : marksOfBlocks(stepped.blocks, pictures), caret: stepped.caret }
    show(after, 'new', selects)
    return { ...after, blocks: stepped.blocks }
  }
  /** The note as it is drawn, with where the person stands in it. */
  const drawnNow = (): Noted => ({ text, caret, stood: standing(), blocks })
  /** The end of every key: a step done to the note as it is drawn. */
  const step = (stepped: Stepped | null, selects?: Words): void => void stepFrom(drawnNow(), stepped, selects)
  useImperativeHandle(ref, () => ({ layPicture: (src) => step(pictureLaid(blocks, standing() ?? caret, src)) }))

  /** One step back, or `forward` again. Back, the caret stands where the person stood before the step; forward, where the step left it. */
  const retake = (forward: boolean): void => {
    const { past, ahead } = steps.current
    const [from, to] = forward ? [ahead, past] : [past, ahead]
    const next = from.pop()
    if (!next) return
    to.push(forward ? { text, caret, stood: standing() } : { text, caret })
    show(next, forward ? 'ahead' : 'back', next.stood ?? next.caret)
  }

  const press = (mark: Mark): void => {
    const at = standing()
    if (at) step(pressed(blocks, at, mark), 'from' in at ? at : undefined)
  }

  /** A press on the button of a list or of a heading: on the line of the caret, or on those that the selection reaches. */
  const pressKind = (kind: PressedKind): void => {
    const at = standing() ?? caret
    const stepped = at && kindPressed(blocks, at, kind)
    // The words that were selected stay selected: their places are other ones where lines became one list.
    if (stepped) step(stepped, stepped.ok && 'from' in at ? sameWordsIn(blocks, stepped.blocks, at) : undefined)
  }

  /** The row of an address goes and nothing is laid: the words in hand are selected in the look again. */
  const closeLink = (words: Words): void => {
    select.current = words
    setWhy(null)
    setLinking(null)
  }

  /** A press on Link: the row of an address opens for the selected words, or for the link of the caret; a second press closes it. */
  const pressLink = (): void => {
    if (inHand) return closeLink(inHand.words)
    const at = standing()
    if (!at) return
    const worn = linkInHand(blocks, at)
    const words = 'from' in at ? at : worn?.words
    if (!words) return setWhy(NOTHING_SELECTED)
    setWhy(null)
    setLinking({ words, address: worn?.address ?? null, of: text })
  }

  /** The end of the row: an address laid on the words in hand, or their link taken off. One that changes nothing is no step; one that is refused keeps the row and says why. */
  const linkStep = ({ words }: Linking, stepped: Stepped): void => {
    if (!stepped.ok) return setWhy(stepped.why)
    if (sameBlocks(stepped.blocks, blocks)) return closeLink(words)
    // The field of the row has the keyboard: a step back selects the words that were in hand.
    stepFrom({ ...drawnNow(), stood: words }, stepped, words)
  }

  const layLink = (hand: Linking, typed: string): void => {
    const address = addressTyped(typed)
    if (address === null) setWhy(ADDRESS_NOT_TAKEN)
    else linkStep(hand, linked(blocks, hand.words, address))
  }

  /** A press on a button over the look: its mark on the selected words, the kind of the line, or the row of an address. */
  const pressTool = (tool: ToolId): void => {
    const [mark, kind] = [MARK_OF[tool], KIND_OF[tool]]
    if (mark) press(mark)
    else if (kind) pressKind(kind)
    else if (tool === LINK) pressLink()
  }

  /** True where the caret of the page, or either end of its selection, stands among the lines of a block of code. */
  const amongCode = (): boolean => {
    const [host, selection] = [surface.current, window.getSelection()]
    if (!host || !selection) return false
    const ends: Array<[Node | null, number]> = [[selection.anchorNode, selection.anchorOffset], [selection.focusNode, selection.focusOffset]]
    return ends.some(([node, offset]) => node !== null && amongCodeLines(host, node, offset))
  }

  /** What changes nothing among the lines of a block of code: true where `among`, and the reason is said. */
  const codeStays = (among = amongCode()): boolean => {
    if (among) setWhy(CODE_AS_MARKDOWN)
    return among
  }

  /** A text of the clipboard or of a drag, laid as far as a note holds; it is said where something that is seen was left out of it. */
  const lay = (words: string, at: Caret | Words | null): void => {
    if (!at || words === '') return
    const { stepped, cut } = pasted(blocks, at, words)
    step(stepped)
    if (cut && stepped.ok) setWhy(TEXT_CUT)
  }

  /** The range that the browser names for its change, where it names one that holds words. */
  const namedBy = (event: InputEvent): Words | null => {
    const [range] = typeof event.getTargetRanges === 'function' ? event.getTargetRanges() : []
    if (!range) return null
    const at = selected(blocks, null, standAt(range.startContainer, range.startOffset), standAt(range.endContainer, range.endOffset))
    return at && 'from' in at ? at : null
  }

  /** Words that a browser reached from a caret, where they reach no block of code: a key at a caret never takes one. */
  const clearOfCode = <Reached extends Words | null | undefined>(words: Reached): Reached | null => (reaches(blocks, words, ['code']) ? null : words)

  /**
   * The words from the caret to where the page ends its line that way: null where the caret stands at that end,
   * undefined where the browser cannot say. The selection is put back where it was.
   */
  const toLineEnd = (way: 'backward' | 'forward'): Words | null | undefined => {
    const selection = window.getSelection()
    if (!selection?.focusNode || typeof selection.modify !== 'function') return undefined
    const [node, offset] = [selection.focusNode, selection.focusOffset]
    selection.modify('extend', way, 'lineboundary')
    const at = standing()
    selection.collapse(node, offset)
    return at && 'from' in at ? at : null
  }

  /** True where the caret of the page stands among the words of the plate of a picture that is not there. */
  const amongPlateWords = (): boolean => {
    const [host, selection] = [surface.current, window.getSelection()]
    return host !== null && selection !== null && selection.isCollapsed && selection.anchorNode !== null && inAPlate(host, selection.anchorNode)
  }

  const beforeInput = (event: InputEvent): void => {
    if (event.isComposing || COMPOSES.has(event.inputType)) return
    event.preventDefault()
    // A mark over a selection wears its words and leaves a block as it is: every other change is of its letters.
    if (!event.inputType.startsWith('format') && codeStays()) return
    const here = standing()
    const atACaret = here !== null && !('from' in here)
    const named = atACaret && !AT_THE_CARET.has(event.inputType) ? clearOfCode(namedBy(event)) : null
    const soft = atACaret && !named ? SOFT_LINES.get(event.inputType) : undefined
    const line = soft && clearOfCode(toLineEnd(soft))
    // A word that replaces others is laid over words, named or selected: with a caret alone it is no step.
    const at = named ?? line ?? (atACaret && event.inputType === REPLACES ? null : here)
    // Where the page has no words that way in its line, the chord of a line is Backspace or Delete, as in a field.
    const inputType = line === null ? (soft === 'backward' ? 'deleteContentBackward' : 'deleteContentForward') : event.inputType
    const from = at && !('from' in at) ? deletesFrom(blocks, caret, at, inputType, amongPlateWords()) : at
    if (from) step(inputStep(blocks, from, inputType, event.data ?? event.dataTransfer?.getData('text/plain') ?? ''))
  }

  /**
   * What input methods wrote into the page, laid as steps; the look is made anew whatever they wrote. In a line
   * of words it is read from the page, as one step. Where the page has no line to read, the words that each one
   * ended with are typed, a step of their own, the next where the one before left the caret.
   */
  const readBack = (): void => {
    const [host, began, words] = [surface.current, composing.current, ended.current]
    composing.current = null
    ended.current = []
    if (!host || !began) return
    select.current = caret
    setMade((times) => times + 1)
    if (began.amongCode) return void setWhy(CODE_AS_MARKDOWN)
    if (began.typedAt === null || words.length === 0) return step(composed(blocks, caret, openWordsRead(host), rewrittenIn(began.drawn, wordsRead(host))))
    let [before, at]: [Noted | null, Caret | Words] = [drawnNow(), began.typedAt]
    for (const typed of words) {
      before = stepFrom(before, inputStep(before.blocks, at, 'insertText', typed))
      if (!before?.caret) return
      at = before.caret
    }
  }

  // Both are this render's own: what listens to the page asks for the ones that stand.
  const latest = useRef({ beforeInput, readBack })
  useEffect(() => {
    latest.current = { beforeInput, readBack }
  })

  useEffect(() => {
    const host = surface.current
    if (!host) return undefined
    // React's own event of this name is made of key presses and knows no kind of change: the page's is asked.
    const onBeforeInput = (event: InputEvent): void => latest.current.beforeInput(event)
    host.addEventListener('beforeinput', onBeforeInput)
    return () => host.removeEventListener('beforeinput', onBeforeInput)
  }, [made])

  useEffect(() => () => clearTimeout(readingBack.current), [])

  const onCompositionStart = (): void => {
    if (!surface.current || composing.current) return
    const stood = standing()
    composing.current = { drawn: wordsRead(surface.current), typedAt: besideAWholeLine(blocks, stood) || reaches(blocks, stood, WHOLE_LINES) ? stood : null, amongCode: amongCode() }
  }
  // A browser may still write the composed words after it says that the input method ended: read after it has.
  const onCompositionEnd = (event: CompositionEvent): void => {
    if (event.data !== '') ended.current.push(event.data)
    clearTimeout(readingBack.current)
    readingBack.current = setTimeout(() => latest.current.readBack(), 0)
  }

  const onPaste = (event: ClipboardEvent): void => {
    event.preventDefault()
    const files = onPictures ? pastedPictures(event.clipboardData) : []
    if (files.length > 0) onPictures?.(files)
    else if (!codeStays()) lay(event.clipboardData.getData('text/plain'), standing())
  }

  const onCut = (event: ClipboardEvent): void => {
    event.preventDefault()
    const at = standing()
    if (codeStays() || !at || !('from' in at)) return
    event.clipboardData.setData('text/plain', window.getSelection()?.toString() ?? '')
    step(deleted(blocks, at, 'back'))
  }

  /** The point of the page under a point of the window, where the browser can say it and it is a place of the note. */
  const pointUnder = (x: number, y: number): { node: Node; offset: number; stand: Stand | 'open' } | null => {
    const position = typeof document.caretPositionFromPoint === 'function' ? document.caretPositionFromPoint(x, y) : null
    const stand = position && standAt(position.offsetNode, position.offset)
    return position && stand ? { node: position.offsetNode, offset: position.offset, stand } : null
  }

  /**
   * Files that were let go go where a pasted picture goes, each after the line under the point where the browser
   * can say it, else after the line of the caret. Any other drop is its plain text alone, laid under the point.
   */
  const onDrop = (event: DragEvent): void => {
    event.preventDefault()
    const point = pointUnder(event.clientX, event.clientY)
    const { files, ownWords } = onPictures ? droppedWithWords(event.dataTransfer) : { files: [], ownWords: true }
    if (files.length > 0 && !ownWords) {
      // The caret of the page goes under the point: a picture is laid after the line of the caret.
      if (point) window.getSelection()?.collapse(point.node, point.offset)
      onPictures?.(files)
    } else if (!codeStays(point && surface.current ? amongCodeLines(surface.current, point.node, point.offset) : amongCode())) lay(event.dataTransfer.getData('text/plain'), (point && selected(blocks, caret, point.stand, point.stand)) ?? standing())
  }

  const onDragOver = (event: DragEvent): void => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }

  const onKeyDown = (event: ReactKeyboardEvent): void => {
    if (isImeKey(event.nativeEvent)) return
    const end = lineEndOf(event)
    const beside = end === null ? null : pictureEnd(blocks, standing(), end)
    const point = beside && surface.current ? pointAt(surface.current, beside) : null
    if (point) {
      // Beside a picture a browser knows no line and goes to a line of words: the caret goes before or after the picture.
      event.preventDefault()
      window.getSelection()?.collapse(point[0], point[1])
      return
    }
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return
    const key = event.key.toLowerCase()
    const forward = key === 'y' || (key === 'z' && event.shiftKey)
    if (forward || key === 'z') {
      event.preventDefault()
      return retake(forward)
    }
    const tool = event.shiftKey ? undefined : BUTTONS.find((one) => one.chord === `Mod+${key.toUpperCase()}`)
    const mark = tool && MARK_OF[tool.id]
    if (!mark) return
    event.preventDefault()
    press(mark)
  }

  /** Why the last key or press did nothing: under the look, or under the row of an address where that stands. */
  const said = why !== null && (
    <p className="note-doc__mind" role="status">
      {why}
    </p>
  )

  return (
    <>
      <Toolbar flat className="explain-dialog__tools" aria-label="Marks">
        {BUTTONS.map((tool) => (
          // The press leaves the keyboard and the selection in the look.
          <Button key={tool.id} size="sm" shortcut={tool.chord} aria-expanded={tool.id === LINK ? inHand !== null : undefined} onMouseDown={(event) => event.preventDefault()} onClick={() => pressTool(tool.id)}>
            {tool.label}
          </Button>
        ))}
        {children}
      </Toolbar>
      {inHand && (
        <>
          <NoteLooksLinkRow words={wordsInHand(blocks, inHand.words)} address={inHand.address} onLay={(typed) => layLink(inHand, typed)} onTakeOff={() => linkStep(inHand, linked(blocks, inHand.words, null))} onClose={() => closeLink(inHand.words)} />
          {said}
        </>
      )}
      <div
        key={made}
        ref={surface}
        className="note-doc__look note-looks"
        style={{ '--note-looks-counts': shown.afterCounts ?? 0 } as CSSProperties}
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        tabIndex={0}
        contentEditable={kind}
        suppressContentEditableWarning
        data-testid="note-looks"
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onCut={onCut}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onDragStart={(event) => event.preventDefault()}
        onCompositionStart={onCompositionStart}
        onCompositionEnd={onCompositionEnd}
      >
        {shown.before.length > 0 && <Explanation blocks={shown.before} live={false} as={AS_NOTE} />}
        {shown.open !== undefined && (
          <div className="explain">
            <OpenLine kind={shown.open} level={shown.openLevel} number={shown.openNumber} />
          </div>
        )}
        {shown.after.length > 0 && <Explanation blocks={shown.after} live={false} as={AS_NOTE} picturesBefore={shown.before.filter((block) => block.block === 'picture').length} />}
      </div>
      {!inHand && said}
    </>
  )
}
