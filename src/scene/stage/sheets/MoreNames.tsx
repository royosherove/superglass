import { Text } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Ref, RefObject } from 'react'
import * as THREE from 'three'
import { backgroundOf } from '../../../model/backgroundOf'
import { inkFor } from '../../../model/colors'
import type { ID } from '../../../model/types'
import { usePartOnStage } from '../../../store/shapeOnStage'
import { labelFont } from '../../fonts'
import { needsSystemFont } from '../../nodes/labelText'
import { SystemText } from '../../nodes/systemText'
import { WordsWhenRead } from '../../nodes/WordsWhenRead'
import { nameDragged } from './nameInHand'
import { MORE_NAMES, moreNamesSays } from './namePlate'
import { noRaycast } from './noRaycast'
import { sheetColors } from './palette'
import { roughTabWidth, TAB } from './tabSlide'

const { fontSize: FONT_SIZE, height: HEIGHT, pad: PAD, radius: RADIUS } = TAB
/** Wider than the words: painted with the system's fonts they stay on one line, as the text renderer keeps them. */
const ONE_LINE = 4000

/** What troika's text mesh exposes that the plate needs. */
interface TextMesh extends THREE.Mesh {
  fillOpacity: number
  textRenderInfo?: { blockBounds: [number, number, number, number] } | null
}

interface MoreNamesProps {
  /** The group of the plate, for the tab that it hangs under: that tab says how far along its own line the plate begins. */
  ref: Ref<THREE.Group>
  /** The layer of the name that the plate hangs under. */
  layerId: ID
  /** How many names the column leaves out. */
  count: number
  /** 0…1: how much of the tab above shows right now. */
  showing: RefObject<number>
  renderOrder: number
}

/** A plate in the XY plane, growing up from the origin, rounded at all four corners: it hangs from no rim. */
function markShape(width: number): THREE.Shape {
  const r = Math.min(RADIUS, width / 2)
  const shape = new THREE.Shape()
  shape.moveTo(r, 0)
  shape.lineTo(width - r, 0)
  shape.quadraticCurveTo(width, 0, width, r)
  shape.lineTo(width, HEIGHT - r)
  shape.quadraticCurveTo(width, HEIGHT, width - r, HEIGHT)
  shape.lineTo(r, HEIGHT)
  shape.quadraticCurveTo(0, HEIGHT, 0, HEIGHT - r)
  shape.lineTo(0, r)
  shape.quadraticCurveTo(0, 0, r, 0)
  return shape
}

function Plate({ ref, layerId, says, font, showing, renderOrder }: Omit<MoreNamesProps, 'count'> & { says: string; font: string | null }) {
  const [width, setWidth] = useState(() => roughTabWidth(says))
  const drawn = useRef<THREE.Group>(null)
  const plate = useRef<THREE.MeshBasicMaterial>(null)
  const words = useRef<THREE.Group>(null)
  const background = usePartOnStage((stage) => backgroundOf(stage))
  // The plate of a layer out of focus with no colour of a layer in it, and the ink of a name that is not in hand.
  const fill = sheetColors(background, inkFor(background), false, true).tab
  const ink = sheetColors(background, inkFor(background), false, false).tabText

  const geometry = useMemo(() => new THREE.ShapeGeometry(markShape(width), 6), [width])
  useEffect(() => () => geometry.dispose(), [geometry])

  useFrame(() => {
    const shown = showing.current
    if (plate.current) plate.current.opacity = shown
    // The words show as much as the plate, whichever drew them: the text renderer's mesh, or the surface they are painted on.
    words.current?.traverse((object) => {
      const drawnWords = object as TextMesh | THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
      if (!drawnWords.isMesh) return
      if ('fillOpacity' in drawnWords) drawnWords.fillOpacity = shown
      else drawnWords.material.opacity = shown
      drawnWords.renderOrder = renderOrder + 1
    })
    // Dragged by its name, the tab above goes with the pointer: the count of its column stays behind, and is not drawn.
    if (drawn.current) drawn.current.visible = nameDragged() !== layerId
  })

  const measured = useCallback((laidOut: Pick<TextMesh, 'textRenderInfo'>) => {
    const bounds = laidOut.textRenderInfo?.blockBounds
    if (bounds) setWidth(Math.ceil(bounds[2] - bounds[0]) + PAD * 2)
  }, [])

  return (
    <group ref={ref} name={MORE_NAMES} userData={{ says, width, height: HEIGHT }} position={[0, -(HEIGHT + TAB.gap), 0]}>
      <group ref={drawn}>
        <mesh geometry={geometry} raycast={noRaycast} renderOrder={renderOrder}>
          <meshBasicMaterial ref={plate} color={fill} transparent depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
        <group ref={words} position={[PAD, HEIGHT / 2, 0.15]}>
          {font === null ? (
            <SystemText text={says} fontSize={FONT_SIZE} bold italic={false} color={ink} opacity={1} maxWidth={ONE_LINE} anchorX="left" anchorY="middle" pickable={false} onSync={measured} />
          ) : (
            <Text font={font} fontSize={FONT_SIZE} color={ink} anchorX="left" anchorY="middle" raycast={noRaycast} onSync={measured}>
              {says}
            </Text>
          )}
        </group>
      </group>
    </group>
  )
}

/**
 * The last plate of a column of layer names that leaves names out (namePlate.ts, `nameColumns`): it says how many
 * more layers the column holds, so that nobody takes the names that are drawn for the whole drawing. It hangs one
 * gap under the lowest name of the column, inside the frame of that tab (NameTab.tsx), and so grows, turns,
 * slides and fades with it; with the names of the layers off it is not there.
 *
 * It is a mark and no tab: it bears no layer, takes no pointer and is in no list of the names (tabHit.ts), so a
 * press on it goes to what lies behind it. Its plate is that of a layer out of focus without the colour of any
 * layer, rounded at every corner. While the tab above is dragged by its name it is not drawn.
 *
 * Its words are drawn as a name is: by the text renderer in the label font, or painted with the system's fonts
 * should they ever hold a letter that the label font lacks.
 */
export function MoreNames({ count, ...plate }: MoreNamesProps) {
  const says = moreNamesSays(count)
  const font = needsSystemFont(says) ? null : labelFont(true, false)
  return (
    <WordsWhenRead font={font} asksAtOnce>
      <Plate {...plate} says={says} font={font} />
    </WordsWhenRead>
  )
}
