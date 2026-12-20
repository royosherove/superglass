import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ClipboardEvent, CSSProperties, DragEvent, KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react'
import { marksOfBlocks } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import type { ExplanationBlock } from '../../../model/types'
import { Explanation } from '../../explain/Explanation'
import { TOOLS } from '../../explain/words'
import { Button, isImeKey, Toolbar } from '../../kit'
import { TEXT_CUT } from '../noteDocBound'
import { deleted, NOTHING_TO_DELETE } from './noteDocSteps'
import type { Caret, LineKind, Mark, Range as Words, Stepped } from './noteDocSteps'
import { OPEN_LINE, openLineOf, openWordsRead, pointOf, standOf, wordsRead } from './noteLooksPlaces'
import type { Stand } from './noteLooksPlaces'
import type { LookSteps, Stood } from './noteLooksTyping'
import { AT_THE_CARET, composed, inputStep, pasted, pressed, REPLACES, rewrittenIn, sameBlocks, selected, shownOf, SOFT_LINES, standOfPlace } from './noteLooksTyping'

/**
 * THE LOOK OF A STICKY NOTE THAT IS TYPED INTO. The note is drawn by the one renderer of blocks and the page
 * never changes but by a step (./noteDocSteps.ts): every change that a browser is about to make is cancelled,
 * and what it meant (a letter, a line break, a deletion, a mark) is done on the blocks, written as Markdown and
 * drawn again. A paste and a drop are cancelled and read as their plain text alone. So no text of a stranger
 * reaches the page but as the words of a text node that the renderer made.
 *
 * WHAT CANNOT BE CANCELLED is what an input method writes while it composes. When it ends, the words of the line
 * it wrote into are read back from the text nodes of the elements that the renderer draws (./noteLooksPlaces.ts),
 * laid as a step, and the whole look is made anew from the note: whatever else stood in the page goes with the
 * old one.
 */
export interface NoteLooksSurfaceProps {
  /** The note as Markdown: the one truth. */
  text: string
  /** What that Markdown reads as. */
  blocks: readonly ExplanationBlock[]
  /** A step was done or taken back: the Markdown after it. */
  onType: (text: string) => void
  /** The look, as a screen reader says it. */
  label: string
  /** The steps that can be taken back and again. Whoever holds the note keeps them while the look is away, and lets them go where the Markdown is changed in another way. */
  steps: RefObject<LookSteps>
}

/** The two marks that a chord puts on: their buttons are those of the Markdown field, by the same words. */
const MARKS = TOOLS.filter((tool) => tool.id === 'strong' || tool.id === 'em')

/** What an input method writes: these changes of a browser cannot be cancelled, and are read back when it ends. */
const COMPOSES = new Set(['insertCompositionText', 'insertFromComposition', 'deleteCompositionText'])

/** How many steps can be taken back. */
const STEPS_KEPT = 200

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
  // A caret in a line with no words has no box of its own: the line's is taken.
  const at = (typeof caret.getClientRects === 'function' ? caret.getClientRects()[0] : undefined) ?? (node instanceof Element ? node : node.parentElement)?.getBoundingClientRect()
  const frame = host.getBoundingClientRect()
  if (!at || frame.height === 0) return
  if (at.bottom > frame.bottom) host.scrollTop += at.bottom - frame.bottom + ROOM_AT_THE_CARET
  else if (at.top < frame.top) host.scrollTop -= frame.top - at.top + ROOM_AT_THE_CARET
}

/** The line with no words yet, as the renderer would draw a line of its kind: the caret stands in it. */
function OpenLine({ kind, number }: { kind: LineKind; number: number }) {
  if (kind === 'text' || kind === 'heading') {
    return (
      <p className={kind === 'heading' ? 'explain__heading' : undefined} {...OPEN}>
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

export function NoteLooksSurface({ text, blocks, onType, label, steps }: NoteLooksSurfaceProps) {
  /** The caret that the last step left: it alone knows of a line with no words yet and of a space that waits. */
  const [caret, setCaret] = useState<Caret | null>(null)
  /** Why the last key did nothing; null after a step that was done. */
  const [why, setWhy] = useState<string | null>(null)
  /** Counts the times the look was made anew after an input method wrote into it. */
  const [made, setMade] = useState(0)
  const [kind] = useState(fieldKind)
  const surface = useRef<HTMLDivElement>(null)
  /** What the page's selection becomes once the note is drawn again; undefined where it stays as it is. */
  const select = useRef<Caret | Words | null | undefined>(undefined)
  /** The words of every line as they stood when an input method began to write. */
  const composing = useRef<Array<string | null> | null>(null)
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

  /** The Markdown and the caret as they are from now on, drawn with the selection at `selects`. */
  const show = (next: Stood, selects: Caret | Words | null = next.caret): void => {
    setWhy(null)
    setCaret(next.caret)
    select.current = selects
    onType(next.text)
  }

  /** The end of every key: a step that was done is kept and drawn, one that was refused says why. */
  const step = (stepped: Stepped | null, selects?: Words): void => {
    if (!stepped) return
    if (!stepped.ok) return setWhy(stepped.why === NOTHING_TO_DELETE ? null : stepped.why)
    const { past, ahead } = steps.current
    past.push({ text, caret, stood: standing() })
    if (past.length > STEPS_KEPT) past.shift()
    ahead.splice(0)
    // A step that changes no block keeps the Markdown to the letter, however it is spelled.
    show({ text: sameBlocks(stepped.blocks, blocks) ? text : marksOfBlocks(stepped.blocks), caret: stepped.caret }, selects)
  }

  /** One step back, or `forward` again. Back, the caret stands where the person stood before the step; forward, where the step left it. */
  const retake = (forward: boolean): void => {
    const { past, ahead } = steps.current
    const [from, to] = forward ? [ahead, past] : [past, ahead]
    const next = from.pop()
    if (!next) return
    to.push(forward ? { text, caret, stood: standing() } : { text, caret })
    show(next, next.stood ?? next.caret)
  }

  const press = (mark: Mark): void => {
    const at = standing()
    if (at) step(pressed(blocks, at, mark), 'from' in at ? at : undefined)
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

  const beforeInput = (event: InputEvent): void => {
    if (event.isComposing || COMPOSES.has(event.inputType)) return
    event.preventDefault()
    const here = standing()
    const atACaret = here !== null && !('from' in here)
    const named = atACaret && !AT_THE_CARET.has(event.inputType) ? namedBy(event) : null
    const soft = atACaret && !named ? SOFT_LINES.get(event.inputType) : undefined
    const line = soft && toLineEnd(soft)
    // A word that replaces others is laid over words, named or selected: with a caret alone it is no step.
    const at = named ?? line ?? (atACaret && event.inputType === REPLACES ? null : here)
    // Where the page has no words that way in its line, the chord of a line is Backspace or Delete, as in a field.
    const inputType = line === null ? (soft === 'backward' ? 'deleteContentBackward' : 'deleteContentForward') : event.inputType
    if (at) step(inputStep(blocks, at, inputType, event.data ?? event.dataTransfer?.getData('text/plain') ?? ''))
  }

  /** What an input method wrote into the page, laid as a step; the look is made anew whatever it wrote. */
  const readBack = (): void => {
    const [host, drawn] = [surface.current, composing.current]
    composing.current = null
    if (!host || !drawn) return
    const stepped = composed(blocks, caret, openWordsRead(host), rewrittenIn(drawn, wordsRead(host)))
    select.current = caret
    setMade((times) => times + 1)
    step(stepped)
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
    if (surface.current && !composing.current) composing.current = wordsRead(surface.current)
  }
  // A browser may still write the composed words after it says that the input method ended: read after it has.
  const onCompositionEnd = (): void => {
    clearTimeout(readingBack.current)
    readingBack.current = setTimeout(() => latest.current.readBack(), 0)
  }

  const onPaste = (event: ClipboardEvent): void => {
    event.preventDefault()
    lay(event.clipboardData.getData('text/plain'), standing())
  }

  const onCut = (event: ClipboardEvent): void => {
    event.preventDefault()
    const at = standing()
    if (!at || !('from' in at)) return
    event.clipboardData.setData('text/plain', window.getSelection()?.toString() ?? '')
    step(deleted(blocks, at, 'back'))
  }

  /** The place of the note under a point of the window, where the browser can say it. */
  const under = (x: number, y: number): Caret | Words | null => {
    const position = typeof document.caretPositionFromPoint === 'function' ? document.caretPositionFromPoint(x, y) : null
    const stand = position && standAt(position.offsetNode, position.offset)
    return stand ? selected(blocks, caret, stand, stand) : null
  }

  const onDrop = (event: DragEvent): void => {
    event.preventDefault()
    lay(event.dataTransfer.getData('text/plain'), under(event.clientX, event.clientY) ?? standing())
  }

  const onDragOver = (event: DragEvent): void => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }

  const onKeyDown = (event: ReactKeyboardEvent): void => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || isImeKey(event.nativeEvent)) return
    const key = event.key.toLowerCase()
    const forward = key === 'y' || (key === 'z' && event.shiftKey)
    if (forward || key === 'z') {
      event.preventDefault()
      return retake(forward)
    }
    const tool = event.shiftKey ? undefined : MARKS.find((one) => one.chord === `Mod+${key.toUpperCase()}`)
    if (!tool) return
    event.preventDefault()
    press(tool.id)
  }

  return (
    <>
      <Toolbar flat className="explain-dialog__tools" aria-label="Marks">
        {MARKS.map((tool) => (
          // The press leaves the keyboard and the selection in the look.
          <Button key={tool.id} size="sm" shortcut={tool.chord} onMouseDown={(event) => event.preventDefault()} onClick={() => press(tool.id)}>
            {tool.label}
          </Button>
        ))}
      </Toolbar>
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
            <OpenLine kind={shown.open} number={shown.openNumber} />
          </div>
        )}
        {shown.after.length > 0 && <Explanation blocks={shown.after} live={false} as={AS_NOTE} />}
      </div>
      {why !== null && (
        <p className="note-doc__mind" role="status">
          {why}
        </p>
      )}
    </>
  )
}
