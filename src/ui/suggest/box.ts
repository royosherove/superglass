import type { Box } from '../kit/placement'
import { boxOf } from '../kit/useFloating'

/**
 * Where the offers beside a shape (./Offers.tsx) stand in the window while they are drawn; null while they are
 * not. The offers are no bar of the stage, so nothing that reads the stage's bars finds them: what gives way to
 * them (the card that says what a shape is, a message of the app) asks here, or by the mark `.offers[data-shown]`.
 */
export function offersBox(): Box | null {
  return boxOf(document.querySelector('.offers[data-shown]'))
}
