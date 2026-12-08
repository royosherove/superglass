import { ArrowUpRight } from 'lucide-react'
import type { CSSProperties, MouseEvent } from 'react'
import type { DiagramFrame } from '../../model/types'
import { sayOf } from '../inside/ends'
import { ShapePicture } from '../inspector/pictures'
import { count, shapeName } from '../wrap/words'
import type { OutsideRow } from './outside'
import { outsideLabel, outsideSmall } from './words'

export interface OutsideTileProps {
  row: OutsideRow
  /** The diagram above, where the shape stands: its layers are that diagram's, never the open one's. */
  above: DiagramFrame
  /** The name a person knows that diagram by. */
  aboveName: string
  /** The drawing's canvas colour, which the shape's picture stands on. */
  background: string
  /** The side has no row free: the name and the glyph alone, one line high. */
  slim: boolean
  /** What a press does, handed the click; null where no press leaves (in front of a room, on a card that is to read). */
  press: ((click: MouseEvent) => void) | null
  /** The card is to read (keys brought it): the tile is no button at all. */
  read: boolean
}

/** What the small line says of the row's connectors: how many they are where they are several, else what the one says. */
const saidBy = (row: OutsideRow, above: DiagramFrame): string => (row.ways.length > 1 ? count(row.ways.length, 'connector') : sayOf(above, row.ways[0].connector))

/**
 * A SHAPE OUTSIDE THE OPEN DIAGRAM on the small map of a shape inside it: a second kind of row, never a
 * neighbour's tile (`data-outside`, never `data-shape`: the peek, the keyboard's first way out and the hop take
 * a `data-shape` for a shape of this stage). It is marked as outside three times, so that nobody takes it for
 * a shape of this diagram: the line over it, the word "outside" first in its small line, and an arrow up and
 * out directly after its name; and its outer edge is a double line, a doorway (the sheet; never dashed, which
 * means a neighbour of this diagram that is not shown). A press leaves the diagram for it. Where no press
 * leaves, the arrow, which promises a going, is not drawn. IT WEARS NO TOOLTIP OF THE KIT: while a hand is on it
 * the map's one line says its sentence (./peek.ts), and a tooltip said the same a second time, over the tiles
 * beside it. What it is called is its name for a screen reader.
 */
export function OutsideTile({ row, above, aboveName, background, slim, press, read }: OutsideTileProps) {
  const name = shapeName(row.other)
  const layer = above.layers.find((one) => one.id === row.other.layerId)
  // As a neighbour on another layer than the shape wears its layer's colour: here the shape is the one the person came through.
  const elsewhere = layer !== undefined && layer.id !== above.nodes[above.viaNodeId]?.layerId
  const label = outsideLabel(name, aboveName, press !== null)
  const wears = {
    className: 'neighbours__tile',
    'data-outside': row.side,
    'data-slim': slim ? '' : undefined,
    'data-layer': elsewhere ? '' : undefined,
    'aria-label': label,
    style: elsewhere ? ({ '--neighbours-layer': layer.color } as CSSProperties) : undefined,
  }
  const holds = (
    <>
      {!slim && (
        <span className="neighbours__picture" style={{ background }}>
          <ShapePicture node={row.other} background={background} size={16} />
        </span>
      )}
      <span className="neighbours__leaves">
        <span className="neighbours__name">{name}</span>
        {press && <ArrowUpRight aria-hidden="true" />}
      </span>
      {!slim && <span className="neighbours__says">{outsideSmall(saidBy(row, above), aboveName, layer?.visible !== false)}</span>}
    </>
  )
  return read ? (
    <span role="group" {...wears}>
      {holds}
    </span>
  ) : (
    <button type="button" aria-disabled={press ? undefined : true} onClick={press ?? undefined} {...wears}>
      {holds}
    </button>
  )
}
