import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import type { CSSProperties, ReactElement, WheelEvent } from 'react'
import { onScreen, onScreenChanged } from '../../commands/screen'
import { rowName } from '../../drop/words'
import type { ID, Layer } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { PLATE } from './plateLook'
import { LAYER_WORDS } from './readerBarWords'

/**
 * The layers of an embedded diagram for its reader, while the diagram has the whole screen: a word of the bar
 * (./readerBar.tsx) and under it a list of the layers of the open diagram, the top one first, each with a tick.
 * A press on a tick takes the layer off the stage or brings it back, and "Show all" at the foot brings back
 * every layer of the list. The word is there only where the open diagram shows two layers or more, and the list is read
 * again when the reader goes inside a shape or comes out.
 *
 * A layer that is taken off is this reader's way of looking and no change of the drawing: it is the set of
 * layers set aside on this page, which the stage obeys (`asideLayerIds`, src/store/uiStore.ts). A tick is of
 * the layer of its diagram: that set holds the layers of the open diagram alone, and what the reader took off
 * in another diagram waits until they are back in it. Leaving the whole screen brings every layer back, since
 * the small frame has nothing that could.
 *
 * The list opens and closes at its word. It has a bound of its own and moves inside itself, under the wheel
 * too (`movedByTheWheel`). The name of a
 * layer is what a stranger wrote: it is said as text on one line, cut where it is long.
 */

/** A layer as the list offers it. */
export interface LayerTick {
  id: ID
  name: string
}

/**
 * The layers that a reader can tick, the top one first: those that the drawing shows. A layer whose eye is
 * closed in the drawing is not offered, as a reader cannot open it. A name that shows nothing is said as the
 * layer by its number from the top.
 */
export function layersToTick(layers: readonly Layer[]): LayerTick[] {
  const fromTheTop = [...layers].reverse()
  return fromTheTop.flatMap(({ id, name, visible }, at) => (visible ? [{ id, name: rowName(name, `${LAYER_WORDS.unnamed} ${at + 1}`) }] : []))
}

/** Whether the bar has the word: the frame has the whole screen and the open diagram shows two layers or more. */
export const layersOffered = (hasScreen: boolean, ticks: readonly LayerTick[]): boolean => hasScreen && ticks.length > 1

/** Takes a layer off the stage for this reader, or brings back one that they took off. */
function turnLayer(id: ID): void {
  const { asideLayerIds, setLayersAside } = useUI.getState()
  const aside = asideLayerIds.includes(id) ? asideLayerIds.filter((other) => other !== id) : [...asideLayerIds, id]
  setLayersAside(aside, aside)
}

/** Brings back the layers of a list that the reader took off. */
function showAll(ticks: readonly LayerTick[]): void {
  const { asideLayerIds, setLayersAside } = useUI.getState()
  const aside = asideLayerIds.filter((id) => !ticks.some((tick) => tick.id === id))
  setLayersAside(aside, aside)
}

/** The word of the bar and its list, as the bar draws them. */
interface LayersOfTheBar {
  /** Whether the bar has the word (`layersOffered`). */
  offered: boolean
  /** The open list, to be drawn right after the word; null while it is closed. */
  list: ReactElement | null
  /** Opens the list, or closes it. */
  turn: () => void
}

/**
 * The layers for the bar of a reader whose frame has the whole screen or has not. When the reader goes into
 * a diagram or out of one, the layers that they took off where they were are kept for their way back, and
 * those that they took off where they are now are off again. When the frame leaves the whole screen, by
 * whoever's doing, the list closes and every layer of every diagram comes back.
 */
export function useLayerTicks(hasScreen: boolean): LayersOfTheBar {
  const layers = useDoc((held) => held.doc.layers)
  const ticks = useMemo(() => layersToTick(layers), [layers])
  const aside = useUI((ui) => ui.asideLayerIds)
  const [asked, ask] = useState(false)
  const open = useDoc((held) => held.doc.openDiagramId ?? null)
  /** The layers that the reader took off in the diagrams that are not open, by the diagram; the first diagram has no id. */
  const [elsewhere] = useState(() => new Map<ID | null, readonly ID[]>())
  useLayoutEffect(() => {
    const here = elsewhere.get(open) ?? []
    useUI.getState().setLayersAside(here, here)
    return () => void elsewhere.set(open, useUI.getState().asideLayerIds)
  }, [open, elsewhere])
  useEffect(
    () =>
      onScreenChanged(() => {
        if (onScreen()) return
        ask(false)
        elsewhere.clear()
        useUI.getState().setLayersAside([])
      }),
    [elsewhere],
  )
  const offered = layersOffered(hasScreen, ticks)
  return { offered, list: offered && asked ? listOf(ticks, aside) : null, turn: () => ask((was) => !was) }
}

/** The height of a row of the list, in px. */
const ROW = 34

/** Under its word, from the right edge of the word leftwards: the word stands in the right half of the bar. */
const LIST: CSSProperties = {
  ...PLATE,
  position: 'absolute',
  top: 'calc(100% + 6px)',
  right: 0,
  boxSizing: 'border-box',
  width: 'max-content',
  minWidth: '100%',
  maxWidth: 'min(280px, 100vw - 24px)',
  maxHeight: 'min(420px, 100vh - 64px)',
  display: 'flex',
  flexDirection: 'column',
  padding: '2px',
}
/** The ticks move inside the list where they are more than it has room for; the foot stays in sight. */
const TICKS: CSSProperties = { flex: '0 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column', overflowY: 'auto', overscrollBehavior: 'contain', touchAction: 'pan-y' }
const TICK: CSSProperties = { appearance: 'none', flex: 'none', display: 'flex', alignItems: 'center', gap: '8px', height: `${ROW}px`, margin: 0, padding: '0 8px', border: 0, borderRadius: '6px', font: 'inherit', color: 'inherit', background: 'transparent', textAlign: 'start', cursor: 'pointer' }
const BOX: CSSProperties = { flex: 'none', boxSizing: 'border-box', width: '16px', height: '16px', border: '1px solid GrayText', borderRadius: '3px', fontSize: '12px', lineHeight: '14px', textAlign: 'center' }
/** A name is one line, cut where the list has no more room for it. */
const NAME: CSSProperties = { flex: '0 1 auto', minWidth: 0, lineHeight: '20px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
const FOOT: CSSProperties = { ...TICK, justifyContent: 'center', marginTop: '2px', borderTop: '1px solid GrayText', borderRadius: 0 }
const NOTHING_TO_DO: CSSProperties = { color: 'GrayText', cursor: 'default' }

/** What a wheel counts in, as a browser says it (`deltaMode`), beyond px: lines and pages. */
const LINES = 1
const PAGES = 2

/**
 * Where a wheel moves a list that stands at `at` px from its top: by as many px as the wheel counts, by a row
 * for each line, and by the height of its room less a row for each page. No further than the ends of the
 * list, however large the number.
 */
export function movedByTheWheel(at: number, { deltaY, deltaMode }: Pick<WheelEvent, 'deltaY' | 'deltaMode'>, { clientHeight, scrollHeight }: Pick<HTMLElement, 'clientHeight' | 'scrollHeight'>): number {
  const each = deltaMode === PAGES ? clientHeight - ROW : deltaMode === LINES ? ROW : 1
  return Math.min(Math.max(at + deltaY * each, 0), Math.max(scrollHeight - clientHeight, 0))
}

/** The frame keeps every wheel from its page (./guestManners.ts), so no browser moves a list under one: the list moves itself. */
function moveByTheWheel(wheel: WheelEvent<HTMLElement>): void {
  const rows = wheel.currentTarget
  rows.scrollTop = movedByTheWheel(rows.scrollTop, wheel, rows)
}

/** The open list, with the layers that are set aside unticked. It stands over the stage and yields to no card (./card/whatStands.ts finds it by its mark). */
function listOf(ticks: readonly LayerTick[], aside: readonly ID[]): ReactElement {
  const allShown = !ticks.some(({ id }) => aside.includes(id))
  return (
    <div data-open-list="layers" style={LIST}>
      <div style={TICKS} onWheel={moveByTheWheel}>
        {ticks.map(({ id, name }) => {
          const shown = !aside.includes(id)
          return (
            <button key={id} type="button" role="checkbox" aria-checked={shown} title={name} style={TICK} onClick={() => turnLayer(id)}>
              <span aria-hidden="true" style={BOX}>
                {shown ? '✓' : ''}
              </span>
              <bdi style={NAME}>{name}</bdi>
            </button>
          )
        })}
      </div>
      <button type="button" aria-disabled={allShown} style={{ ...FOOT, ...(allShown ? NOTHING_TO_DO : undefined) }} onClick={() => showAll(ticks)}>
        {LAYER_WORDS.showAll}
      </button>
    </div>
  )
}
