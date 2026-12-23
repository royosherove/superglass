import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent as KeyInAField, ReactElement, RefObject } from 'react'
import { onScreen, onScreenChanged } from '../../commands/screen'
import { rowName } from '../../drop/words'
import { asTyped, findItems } from '../../find/find'
import { indexItems } from '../../find/items'
import type { Index, Said } from '../../find/items'
import { andMore, nothingCalled } from '../../find/words'
import { isLayerVisible } from '../../model/layers'
import { cutTo } from '../../model/line'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { isNodeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { surroundingsOf } from '../../ui/find/surroundings'
import { isImeKey } from '../../ui/kit/chord'
import { asRead } from '../../ui/wrap/words'
import { tellFound } from './frameHearing'
import { HEARD_ONLY, listUnder, nameInARow, ROW_LOOK } from './listOfTheBar'
import { FIND_WORDS } from './readerBarWords'
import { couldGoInside, goInside } from './wayInside'

/**
 * "Find" for the reader of an embedded diagram, while the diagram has the whole screen: a word of the bar
 * (./readerBar.tsx) and under it a field with the keyboard in it. What is typed finds shapes of the open
 * diagram as the app finds them (`findItems`, src/find): by a name, by what a shape is, by the explanation
 * that it shows. The names found are listed, the best first, `MOST_NAMES` at the most, with a line that says
 * how many more there are. Down and Up walk the names; Enter or a press goes to the marked one: the camera
 * frames the shape with its surroundings as the app does (`surroundingsOf`) and the shape is lit as a pointer
 * lights it, so that its card comes (`tellFound`); the light goes at the next key in the field. Escape, or a
 * press more on the word, closes the field. The row of a shape that holds a diagram which the reader could go
 * into ends with a word of its own, "Open" (`couldGoInside`); Tab goes from the field to the word of the marked
 * name, and to no other. Enter or a press there goes inside by the one way in of the still stage (`goInside`),
 * as a press on the mark in the corner of the shape does: no camera is sent. Where the way in says yes the
 * field closes as Escape closes it and the word has the keyboard; where it says no nothing closes, and the
 * reader is told what the way in tells (./insidePlate.tsx).
 *
 * A name is what a stranger wrote: it is said as text on one line, cut where it is long. What the reader
 * types stays in the field: it is asked of the open diagram and of nothing else, and it is gone once the field
 * closes. A name and an explanation may be of any length and a typing of many words: the finder is handed the
 * beginning of each (`handed`, `asAsked`), so that a key is answered quickly whatever a drawing holds. Going to a shape moves the camera and nothing of the drawing. Leaving the whole screen closes the
 * field, takes the light off the shape, and the small frame shows what it showed before (`keep`, the keeper of
 * ./viewsOfTheBar.tsx). A shape of a layer that the reader took off the stage is not listed.
 */

/** How many names the list shows at the most. */
export const MOST_NAMES = 8

/** How many letters the field takes: the bound of a name in a row. */
const MOST_TYPED = 80

/** How many letters of a name, and of the explanation that a shape shows, the finder compares: more than a row says of a name. */
export const MOST_READ = 200

/** How many typed words the finder is asked, and how many letters of each. */
export const MOST_WORDS = 8
export const MOST_OF_A_WORD = 40

/**
 * The items of a diagram as the finder of a reader is handed them: a name is compared, and an explanation is
 * read, by its first `MOST_READ` letters. The name itself stands as it was written: a row says it within its
 * own bound (`rowName`).
 */
export function handed({ items }: Index): Index {
  return { items: items.map((item) => ({ ...item, key: cutTo(item.key, MOST_READ), ...(item.explained && { explained: { said: cutTo(item.explained.said, MOST_READ), key: cutTo(item.explained.key, MOST_READ) } }) })) }
}

/** A typing as the finder is asked it: its first `MOST_WORDS` different words, each by its first `MOST_OF_A_WORD` letters. A word that is typed again asks nothing new. */
export function asAsked(typed: string): string {
  const words = new Set(asTyped(typed).split(' ').map((word) => cutTo(word, MOST_OF_A_WORD)))
  return [...words].slice(0, MOST_WORDS).join(' ')
}

/** A shape found, as the list offers it. */
export interface NameRow {
  id: ID
  name: string
}

/** What a typing finds: the first names, and how many more were found. */
export interface NamesFound {
  rows: readonly NameRow[]
  more: number
}

/** What the finder is told by the viewer: the order in which a person reads a diagram, and no everyday words of the library, which the viewer does not carry. */
const SAID: Said = { words: () => '', order: asRead }

/**
 * The shapes that a typing finds among the items of a diagram, the best first, of those that `shown` says are
 * on the stage. A shape that has no name is said by what it is.
 */
export function namesFound(index: Index, typed: string, shown: (id: ID) => boolean): NamesFound {
  const { rows } = findItems(index, asAsked(typed), { limit: index.items.length, away: (id) => !shown(id) })
  const onStage = rows.filter((row) => !row.away)
  return { rows: onStage.slice(0, MOST_NAMES).map(({ item }) => ({ id: item.id, name: rowName(item.name, item.what) })), more: Math.max(0, onStage.length - MOST_NAMES) }
}

/**
 * Whether a shape of the open diagram is on the stage for its reader: its layer shows in the drawing, the
 * reader has not taken that layer off (./layerTicks.tsx), and nothing else keeps the shape off the stage.
 */
export const onTheStage =
  (doc: ArchDocument, aside: readonly ID[]) =>
  (id: ID): boolean => {
    const layer = doc.nodes[id]?.layerId
    return layer !== undefined && isLayerVisible(doc, layer) && !aside.includes(layer) && isNodeShown(id)
  }

/** Where a walk of one row from the row `from` of `count` ends: it stops at the first and at the last. */
export const rowWalkedTo = (from: number, walk: 1 | -1, count: number): number => Math.min(Math.max(from + walk, 0), Math.max(count - 1, 0))

/** The keys of the field that walk the names. */
const WALKS: ReadonlyMap<string, 1 | -1> = new Map<string, 1 | -1>([
  ['ArrowDown', 1],
  ['ArrowUp', -1],
])

const lit = (): ID | null => useUI.getState().hoveredNodeId

/** The word of the bar and its field, as the bar draws them. */
interface FinderOfTheBar {
  /** Whether the bar has the word: the frame has the whole screen. */
  offered: boolean
  /** The open field with the names found, to be drawn right after the word; null while it is closed. */
  list: ReactElement | null
  /** The word, which gets the keyboard back when the field closes by a key. */
  word: RefObject<HTMLButtonElement | null>
  /** Opens the field, or closes it. */
  turn: () => void
  /** Opens the field where it is closed; where it is open, brings the keyboard back into it and closes nothing. */
  reach: () => void
  /** Closes the field. */
  close: () => void
}

/**
 * "Find" for the bar of a reader whose frame has the whole screen or has not. `keep` is called before the
 * camera is sent to a shape and answers whether there is a stage to send. When the field closes, when the
 * reader goes into a diagram or out of one and when the frame leaves the whole screen, the shape that Find
 * lit is lit no more.
 */
export function useNameFinder(hasScreen: boolean, keep: () => boolean): FinderOfTheBar {
  const [asked, ask] = useState(false)
  const [typed, type] = useState('')
  const [marked, mark] = useState(0)
  /** Whether the reader walked to the marked name or went there since the list last changed: the name is said then, and until then how many were found. */
  const [walked, walk] = useState(false)
  const word = useRef<HTMLButtonElement | null>(null)
  const field = useRef<HTMLInputElement | null>(null)
  /** The shape that Find lit last. */
  const gone = useRef<ID | null>(null)
  const doc = useDoc((held) => held.doc)
  const aside = useUI((ui) => ui.asideLayerIds)
  const open = doc.openDiagramId ?? null
  /** The items of the open diagram, gathered once a document while the field is open, and never at a key. */
  const index = useMemo(() => (asked ? handed(indexItems(doc, SAID)) : null), [asked, doc])
  const found = useMemo(() => (index && asTyped(typed) !== '' ? namesFound(index, typed, onTheStage(doc, aside)) : null), [index, typed, doc, aside])
  const unlight = useCallback((): void => {
    if (gone.current !== null && lit() === gone.current) useUI.getState().setHovered({ nodeId: null })
    gone.current = null
  }, [])
  const close = useCallback((): void => {
    // A field that goes with the keyboard in it tells nobody: it gives the keyboard up first, so that the bar hears of it.
    field.current?.blur()
    ask(false)
    type('')
    mark(0)
    walk(false)
    unlight()
  }, [unlight])
  useEffect(() => onScreenChanged(() => void (onScreen() || close())), [close])
  useEffect(() => unlight, [open, unlight])
  const go = (row: NameRow | undefined, place: number): void => {
    if (!row || !keep()) return
    mark(place)
    walk(true)
    surroundingsOf(row.id, null)?.send()
    useUI.getState().setHovered({ nodeId: row.id })
    gone.current = row.id
    tellFound(window, row.id)
  }
  const enter = (row: NameRow, place: number): void => {
    mark(place)
    // The drawing turns before the answer comes and the rows are found anew: the keyboard waits in the field, which stays.
    field.current?.focus()
    void goInside(row.id).then((went) => {
      if (!went || !field.current) return
      close()
      word.current?.focus()
    })
  }
  const rows = found?.rows ?? []
  const key = (pressed: KeyInAField<HTMLInputElement>): void => {
    if (isImeKey(pressed.nativeEvent)) return
    unlight()
    if (pressed.shiftKey || pressed.ctrlKey || pressed.metaKey || pressed.altKey) return
    const step = WALKS.get(pressed.key)
    if (step === undefined && pressed.key !== 'Enter' && pressed.key !== 'Escape') return
    pressed.preventDefault()
    if (step !== undefined) {
      mark(rowWalkedTo(marked, step, rows.length))
      return walk(rows.length > 0)
    }
    if (pressed.key === 'Enter') return go(rows[marked], marked)
    close()
    word.current?.focus()
  }
  const drawn = (
    <input
      ref={field}
      type="text"
      autoFocus
      autoComplete="off"
      spellCheck={false}
      maxLength={MOST_TYPED}
      aria-label={FIND_WORDS.does}
      placeholder={FIND_WORDS.field}
      value={typed}
      style={FIELD}
      onChange={(change) => {
        type(change.target.value)
        mark(0)
        walk(false)
      }}
      onKeyDown={key}
    />
  )
  const line = found === null ? undefined : rows.length === 0 ? nothingCalled(typed) : found.more > 0 ? andMore(found.more) : undefined
  /** The open field with what it found: the names, with the one that Enter goes to marked, and the line under them. */
  const list = listUnder(
    'find',
    rows.map((row, place) => {
      const current = place === marked
      // A shape with no name is said in its row by what it is; the sentence then says the words of the app for such a shape.
      const opens = couldGoInside(doc, row.id) ? FIND_WORDS.opens(rowName(doc.nodes[row.id].label, '')) : null
      return (
        <div key={row.id} role="listitem" style={opens === null ? ITEM : ITEM_WITH_OPEN}>
          <button type="button" tabIndex={-1} aria-current={current || undefined} title={row.name} style={{ ...ROW_LOOK, ...(current && MARKED), ...(opens !== null && BESIDE_OPEN) }} onClick={() => go(row, place)}>
            {nameInARow(row.name)}
          </button>
          {opens !== null && (
            <button type="button" tabIndex={current ? 0 : -1} aria-label={opens} title={opens} style={OPEN} onClick={() => enter(row, place)}>
              {FIND_WORDS.open}
            </button>
          )}
        </div>
      )
    }),
    <>
      {line !== undefined && <div style={LINE}>{line}</div>}
      <span aria-live="polite" style={HEARD_ONLY}>
        {walked ? rows[marked]?.name : found && FIND_WORDS.found(rows.length + found.more)}
      </span>
    </>,
    'list',
    drawn,
  )
  return { offered: hasScreen, list: hasScreen && asked ? list : null, word, turn: () => (asked ? close() : ask(true)), reach: () => (asked ? field.current?.focus() : ask(true)), close }
}

const FIELD: CSSProperties = { flex: 'none', boxSizing: 'border-box', minWidth: '200px', height: '30px', margin: '2px', padding: '0 8px', border: '1px solid GrayText', borderRadius: '6px', font: 'inherit', color: 'inherit', background: 'transparent' }
/** A row of the list holds its name from side to side. */
const ITEM: CSSProperties = { flex: 'none', display: 'flex', flexDirection: 'column' }
/** A row that ends with the word Open holds its name and the word side by side: a long name gives way and is cut, the word never is. */
const ITEM_WITH_OPEN: CSSProperties = { flex: 'none', display: 'flex', alignItems: 'center' }
const BESIDE_OPEN: CSSProperties = { flex: '1 1 auto', minWidth: 0 }
/** The word Open: a control of its own beside the name, with a rim, inside the height of a row. */
const OPEN: CSSProperties = { ...ROW_LOOK, height: '26px', margin: '0 4px', padding: '0 7px', border: '1px solid GrayText', whiteSpace: 'nowrap' }
/** The name that Enter goes to. */
const MARKED: CSSProperties = { color: 'HighlightText', background: 'Highlight' }
/** The line under the names: how many more were found, or that nothing was. A reader who hears the page is told how many were found when the list changes, and a name once it is walked to or gone to (`HEARD_ONLY`). */
const LINE: CSSProperties = { flex: 'none', padding: '6px 8px', lineHeight: '20px', color: 'GrayText', overflowWrap: 'anywhere' }
