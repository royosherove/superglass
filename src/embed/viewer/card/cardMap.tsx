import { Fragment } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { SIDES } from '../../../ui/neighbours/map'
import type { CardSays, TileSays } from './cardSays'

/**
 * The small map of a shape in its card, to read: what comes in, then what goes out. Each side says how many
 * neighbours it has and lists them as the map of the app does, a row for each: a small box in the colour of
 * the neighbour, its name, and what the line between the two says. A neighbour that the drawing does not show
 * has an empty box with a dashed edge and says where it is. It is text and boxes drawn here: no picture, and
 * nothing that is asked for. Each text of a stranger stands in an element of its own, isolated for direction.
 */

/** The room between two rows of the card, in px. */
export const GAP = 4
/** A row of the card that begins a part of it: under a rule. */
export const UNDER_A_RULE: CSSProperties = { paddingTop: `${GAP}px`, borderTop: '1px solid GrayText' }

const QUIET: CSSProperties = { color: 'GrayText' }
/** A neighbour is one line, cut where the card has no more room for it; a card that is too tall never makes the line lower. */
const TILE: CSSProperties = { flex: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const BOX: CSSProperties = { display: 'inline-block', boxSizing: 'border-box', width: '10px', height: '10px', marginRight: '6px', border: '1px solid GrayText', borderRadius: '2px' }
const NOT_SHOWN: CSSProperties = { ...BOX, borderStyle: 'dashed' }

function tileRow({ name, colour, says, shown }: TileSays, key: string): ReactElement {
  return (
    <span key={key} data-tile={shown ? 'shown' : 'not shown'} style={TILE}>
      <span style={shown && colour ? { ...BOX, backgroundColor: colour } : shown ? BOX : NOT_SHOWN} />
      <bdi>{name}</bdi>
      {says.length > 0 && ' '}
      {says.length > 0 && (
        <span style={QUIET}>
          {says.map((words, at) => (
            <Fragment key={at}>
              {at > 0 && ' · '}
              <bdi>{words}</bdi>
            </Fragment>
          ))}
        </span>
      )}
    </span>
  )
}

/** The rows of the map, in the order read. */
export function mapRows(map: CardSays['map']): ReactElement[] {
  return SIDES.flatMap((side) => {
    const { head, tiles, more } = map[side]
    return [
      <span key={side} style={side === SIDES[0] ? { ...QUIET, ...UNDER_A_RULE } : QUIET}>
        {head}
      </span>,
      ...tiles.map((tile, at) => tileRow(tile, `${side} ${at}`)),
      ...(more ? [<span key={`${side} more`}>{more}</span>] : []),
    ]
  })
}
