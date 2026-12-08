import type { Box } from '../kit/placement'
import { boxOf } from '../kit/useFloating'

/**
 * Where the sign that says the layer in hand (./LayerSign.tsx) stands in the window while it is up; null while
 * it is not. The sign is no bar of the stage, so nothing that reads the stage's bars finds it: what keeps off
 * its words (the card that says what a shape is, src/ui/whatIs) asks here. The sign is found by the mark its
 * element wears while it is up: ./LayerSign.test.tsx holds that against the element as it is rendered.
 */
export function layerSignBox(): Box | null {
  return boxOf(document.querySelector('.layer-sign[data-shown]'))
}
