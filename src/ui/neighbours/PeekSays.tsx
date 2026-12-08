import { useSyncExternalStore } from 'react'
import { onSaid, saidNow } from './peek'
import './peek.css'

/**
 * The one line at the foot of the map where the pointer is on a neighbour that the drawing cannot show now (the
 * view is held, and the neighbour is out of the window or under the card): so a pointer on a tile that moves
 * nothing never looks broken. It lies over the map's foot and takes no room: no tile moves when it comes.
 */
export function PeekSays() {
  const said = useSyncExternalStore(onSaid, saidNow)
  return (
    <span className="peek-says" role="status">
      {said && <span className="peek-says__line">{said}</span>}
    </span>
  )
}
