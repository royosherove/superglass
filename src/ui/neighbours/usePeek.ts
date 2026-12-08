import { useEffect } from 'react'
import type { RefObject } from 'react'
import type { ID } from '../../model/types'
import { tilesDrawn, watchMap } from './peek'

/**
 * For the ground of a map (its box) in the card of `shape`: the pointer on a neighbour's tile marks that
 * neighbour on the drawing and, once the hand rests, the view goes there and comes home again (./peek.ts).
 */
export function usePeek(map: RefObject<HTMLElement | null>, shape: ID): void {
  useEffect(() => (map.current ? watchMap(map.current, shape) : undefined), [map, shape])
  // After every drawing of the map: a removed tile sends no leave of the pointer.
  useEffect(() => tilesDrawn(map.current))
}
