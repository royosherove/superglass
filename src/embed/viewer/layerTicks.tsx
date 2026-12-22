import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { onScreen, onScreenChanged } from '../../commands/screen'
import { rowName } from '../../drop/words'
import type { ID, Layer } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { listUnder, nameInARow, ROW_LOOK } from './listOfTheBar'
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
 * The list opens and closes at its word, and is drawn as every list of the bar is (./listOfTheBar.tsx).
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
  /** Closes the list. */
  close: () => void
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
  return { offered, list: offered && asked ? listOf(ticks, aside) : null, turn: () => ask((was) => !was), close: () => ask(false) }
}

const BOX: CSSProperties = { flex: 'none', boxSizing: 'border-box', width: '16px', height: '16px', border: '1px solid GrayText', borderRadius: '3px', fontSize: '12px', lineHeight: '14px', textAlign: 'center' }
const FOOT: CSSProperties = { ...ROW_LOOK, justifyContent: 'center', marginTop: '2px', borderTop: '1px solid GrayText', borderRadius: 0 }
const NOTHING_TO_DO: CSSProperties = { color: 'GrayText', cursor: 'default' }

/** The open list, with the layers that are set aside unticked. */
function listOf(ticks: readonly LayerTick[], aside: readonly ID[]): ReactElement {
  const allShown = !ticks.some(({ id }) => aside.includes(id))
  return listUnder(
    'layers',
    ticks.map(({ id, name }) => {
      const shown = !aside.includes(id)
      return (
        <button key={id} type="button" role="checkbox" aria-checked={shown} title={name} style={ROW_LOOK} onClick={() => turnLayer(id)}>
          <span aria-hidden="true" style={BOX}>
            {shown ? '✓' : ''}
          </span>
          {nameInARow(name)}
        </button>
      )
    }),
    <button type="button" aria-disabled={allShown} style={{ ...FOOT, ...(allShown ? NOTHING_TO_DO : undefined) }} onClick={() => showAll(ticks)}>
      {LAYER_WORDS.showAll}
    </button>,
  )
}
