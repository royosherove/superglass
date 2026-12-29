import type { Camera, Group } from 'three'
import { sameBox } from '../../hereMarker/place'
import type { Bearer, Box, Size } from '../../hereMarker/place'
import { connectorTextSize } from '../../model/textSize'
import type { ArchDocument, ID, Vec3 } from '../../model/types'
import { shapeIsDrawn } from '../breakpoints/BreakMarks'
import { textBoxesOf } from '../factory/stageText'
import { shapeCorners } from './corners'
import { boxSeen, labelSeen } from './measure'
import type { OnStage } from './measure'

/**
 * What a marker hides where it lies on it and is not its item's own (a marker must not
 * hide what it points beside), each as a box in pixels of the stage: the readable names of the other shapes,
 * the lines under shapes, the other shapes themselves and the words on the other connectors. A zone is ground
 * a marker stands on, as the canvas is. No name moves for a mark: the marker
 * is seen through there instead (./HereMarker.tsx). `routes`: the connectors as they are drawn, each with the
 * place of its words. `onStage`: where on the stage a box is that the drawing says of its words (./measure.ts).
 */
export function neighboursSeen(doc: ArchDocument, routes: Iterable<readonly [ID, { labelAt: Vec3 }]>, bearer: Bearer, own: Box | null, root: Group, camera: Camera, stage: Size, onStage: OnStage): Box[] {
  const names = [...textBoxesOf('hand'), ...textBoxesOf('names')].filter((box) => !sameBox(onStage(box), own))
  const shapes = Object.values(doc.nodes)
    .filter((node) => node.id !== bearer.id && node.kind !== 'zone' && shapeIsDrawn(doc, node))
    .map((node) => boxSeen(shapeCorners(doc, node), root, camera, stage))
  const words = [...routes].filter(([id]) => id !== bearer.id).map(([id, route]) => labelSeen(route.labelAt, doc.edges[id]?.label ?? '', connectorTextSize(doc.edges[id], doc.settings), root, camera, stage))
  return [...[...names, ...textBoxesOf('badges')].map(onStage), ...shapes, ...words].filter((box) => box !== null)
}
