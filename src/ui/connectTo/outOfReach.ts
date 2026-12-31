import { nameInMarksWhole } from '../../api/labelSaid'
import type { Barred, Obstacle } from './words'

/**
 * Why a shape the keyboard cannot reach cannot be chosen.
 * @param name the shape's name
 * @param layer its layer's name; empty where the layer has none
 */
export function outOfReach(obstacle: Obstacle, name: string, layer: string): Barred {
  const onLayer = (state: string): string => `${name} is on ${layer ? `the ${state} layer ${nameInMarksWhole(layer)}` : `a ${state} layer`}`
  switch (obstacle) {
    case 'hidden':
      return { row: 'On a hidden layer', why: onLayer('hidden'), cure: 'Show the layer to reach it.' }
    case 'locked':
      return { row: 'On a locked layer', why: onLayer('locked'), cure: 'Unlock the layer to reach it.' }
    case 'dimmed':
      return { row: 'On a dimmed layer', why: onLayer('dimmed') }
    case 'faded':
      return { row: 'On a layer the zoom has faded', why: `${name} is on ${layer ? `${nameInMarksWhole(layer)}, ` : ''}a layer the zoom has faded`, cure: 'Zoom out to reach it.' }
    case 'away':
      return { row: 'Not showing now', why: `${name} is not showing now` }
  }
}
