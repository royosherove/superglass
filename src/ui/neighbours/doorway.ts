import { fromOutside } from '../../model/neighbours'
import type { Joined } from '../../model/neighbours'
import type { ArchDocument, EdgeItem, ID } from '../../model/types'
import { drawnRim } from '../../scene/inside/rimSource'
import { useUI } from '../../store/uiStore'

/**
 * What leads to a shape of the open diagram from OUTSIDE it, and where the shape leads to outside, as the stage
 * shows it at the rim: the connectors of the diagram above whose end at the doorway names the shape
 * (`fromOutside`), and those whose end names none and whose work the app sends to the shape. WHICH shape the
 * app chooses is the rim arrow's to say (`drawnRim`, the arrows the stage draws: the one place that works it
 * out), so a card never says "Nothing comes in" of the shape a rim arrow points at. IN THE RIM'S ORDER, the
 * order a person sees the arrows in: of two connectors from one shape outside, the first is the one a press on
 * that shape's tile leaves by. A connector the rim draws no arrow for comes after those it draws. In Basic as
 * in AI factory: the rim is asked as the interface in use draws it.
 */
export function fromOutsideNow(doc: ArchDocument, nodeId: ID): Joined[] {
  const { appMode, activeLayerId } = useUI.getState()
  const arrows = drawnRim(doc, appMode === 'factory', activeLayerId)
  const arrowAt = (connector: EdgeItem, end: Joined['end']): number => arrows.findIndex((arrow) => arrow.edgeId === connector.id && arrow.end === end)
  const placeAtRim = ({ connector, end }: Joined): number => {
    const at = arrowAt(connector, end)
    return at < 0 ? arrows.length : at
  }
  return fromOutside(doc, nodeId, (connector, end) => arrows[arrowAt(connector, end)]?.chosen ?? null).sort((a, b) => placeAtRim(a) - placeAtRim(b))
}
