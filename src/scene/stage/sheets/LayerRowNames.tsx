import { Text } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { Group } from 'three'
import { backgroundOf } from '../../../model/backgroundOf'
import { usePartOnStage } from '../../../store/shapeOnStage'
import { useUI } from '../../../store/uiStore'
import { useLayerNamesShown } from '../../../ui/settings/layerNameChoices'
import { labelFont } from '../../fonts'
import { pixelsAt } from '../../inside/rimHit'
import { needsSystemFont } from '../../nodes/labelText'
import { SystemText } from '../../nodes/systemText'
import { WordsWhenRead } from '../../nodes/WordsWhenRead'
import { namesOfRows, visibleElevations } from '../bounds'
import { noRaycast } from './noRaycast'
import { ROW_NAME, ROW_NAMES, rowNameGrowth, rowNameInk } from './rowNames'

/** Wider than a name can be: what the system's fonts paint stays on one line, as what the text renderer lays does. */
const ONE_LINE = 4000

/**
 * The names of the layers on the page of the flat view, where it lays them apart (./rowNames.ts): each in the letters
 * of the drawing, left of its row. They lie on the page and go with it; drawn small they grow, as the names of the
 * 3D view do, so that they can still be read. A mark and no button: a press on a name goes to what lies behind it.
 */
export function LayerRowNames() {
  useLayerNamesShown()
  const flat = useUI((s) => s.viewMode === '2d')
  const rows = usePartOnStage((drawn) => (flat ? namesOfRows(drawn) : null))
  const height = usePartOnStage((drawn) => Math.max(0, ...visibleElevations(drawn)))
  const ink = usePartOnStage((drawn) => rowNameInk(backgroundOf(drawn)))
  const drawnNames = useRef<Group>(null)

  useFrame(({ camera, size }) => {
    if (!rows || !drawnNames.current) return
    const growth = rowNameGrowth(rows.names, pixelsAt(camera, { x: rows.left, y: height, z: rows.names[0].middle }, size.height))
    for (const name of drawnNames.current.children) name.scale.setScalar(growth)
  })

  if (!rows) return null
  return (
    <group ref={drawnNames} name={ROW_NAMES}>
      {rows.names.map(({ layer, text, width, middle }) => {
        const font = needsSystemFont(text) ? null : labelFont(false, false)
        return (
          <group key={layer} position={[rows.left - ROW_NAME.gap, height, middle]} rotation-x={-Math.PI / 2}>
            {/* Called as the tab of a sheet is, with its size, from its lower left corner: what keeps off the names of the layers, and what leaves a cut one out of a picture, finds both. */}
            <group name="sheet-tab" userData={{ layerId: layer, text, width, height: ROW_NAME.height }} position={[-width, -ROW_NAME.height / 2, 0]}>
              <WordsWhenRead font={font} asksAtOnce>
                <group position={[width, ROW_NAME.height / 2, 0]}>
                  {font === null ? (
                    <SystemText text={text} fontSize={ROW_NAME.fontSize} bold={false} italic={false} color={ink} opacity={1} maxWidth={ONE_LINE} anchorX="right" anchorY="middle" pickable={false} />
                  ) : (
                    <Text font={font} fontSize={ROW_NAME.fontSize} color={ink} anchorX="right" anchorY="middle" raycast={noRaycast}>
                      {text}
                    </Text>
                  )}
                </group>
              </WordsWhenRead>
            </group>
          </group>
        )
      })}
    </group>
  )
}
