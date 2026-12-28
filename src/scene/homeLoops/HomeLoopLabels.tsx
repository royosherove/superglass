import { useThree } from '@react-three/fiber'
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Vector3 } from 'three'
import type { Group, Intersection, Raycaster } from 'three'
import { backgroundOf } from '../../model/backgroundOf'
import { homeLoopsOf } from '../../model/homeLoop'
import type { HomeLoopTrip } from '../../model/homeLoop'
import type { Color, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useLoopFaint } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import type { HitPlate } from '../edges/EdgeHit'
import { EdgeLabel } from '../edges/EdgeLabel'
import { DEPTH_SLOTS, DEPTH_STEP } from '../edges/EdgeMesh'
import type { EdgeFade } from '../edges/fade'
import { hitPlate } from '../edges/hitTest'
import { DIMMED_OPACITY } from '../edges/look'
import { plateFor } from '../edges/screen'
import { tintOn } from '../edges/tint'
import { interaction } from '../interaction'
import { HOME_LOOP_LOOK } from './drawn'
import { homeLoopLabelPlace, homeLoopTextSize } from './labelPlace'
import type { LoopForLabel } from './labelPlace'
import { homeLoopTextBlock, homeLoopTextsOnStage, keepLoopTextBlock, plateOfBlock } from './labelsDrawn'
import type { LoopToDraw } from './sheaves'
import type { HomeLoopTextDrawn } from './textAt'

/** How far over the line of its loop a text lies in the flat view, so that its plate covers the line. */
const OVER_THE_LINE = HOME_LOOP_LOOK.width / 2 + 1

/** No lens colours the text of a loop: it wears the colour of its loop. */
const noTint = (): null => null

/** The texts that stand on the stage now, each by its id and its trip: whoever is asked what lies under a press reads it (textAt.ts). */
export type HomeLoopTextsStanding = Map<string, HomeLoopTextDrawn>

interface HitProps {
  id: ID
  trip: HomeLoopTrip
  /** The plate as it is drawn. */
  plate: HitPlate
  standing: HomeLoopTextsStanding
}

/**
 * The plate of one text as the pointer meets it. Nothing is drawn: the object answers a ray cast where the ray
 * passes through the plate, and tells the interaction module of a press and of a double click there, which
 * keeps them from a shape that the text is seen in front of (controller.ts `homeLoopTextPointerDown`). While it
 * stands, its text is in the table of the texts on the stage.
 */
function HomeLoopTextHit({ id, trip, plate, standing }: HitProps) {
  const target = useRef<Group>(null)
  const get = useThree((state) => state.get)
  // In the commit itself: a press right after a text was laid finds it.
  useLayoutEffect(() => {
    const key = `${id} ${trip}`
    const drawn = { id, trip, plate }
    standing.set(key, drawn)
    return () => {
      if (standing.get(key) === drawn) standing.delete(key)
    }
  }, [standing, id, trip, plate])
  const raycast = useCallback(
    (raycaster: Raycaster, intersects: Intersection[]) => {
      const object = target.current
      if (!object) return
      const hit = hitPlate(raycaster.ray, plateFor(plate, raycaster.camera ?? get().camera))
      if (!hit || hit.distance < raycaster.near || hit.distance > raycaster.far) return
      intersects.push({ distance: hit.distance, point: new Vector3(hit.point.x, hit.point.y, hit.point.z), object })
    },
    [get, plate],
  )
  return <group ref={target} name="home-loop-text-hit" raycast={raycast} onPointerDown={interaction.homeLoopTextPointerDown} onDoubleClick={interaction.homeLoopTextDoubleClick} />
}

interface LabelProps {
  id: ID
  trip: HomeLoopTrip
  text: string
  /** Its loop as it is drawn: the place of the text is asked for it. */
  asDrawn: LoopForLabel
  color: Color
  background: Color
  fontSize: number
  flat: boolean
  standing: HomeLoopTextsStanding
}

/**
 * One text of a loop, drawn as the text of a connector is: on its plate in the colour of the background, as
 * faint as its loop. It stands where its plate, as the text renderer measured it, is clear of the arrowheads of
 * its loop (labelPlace.ts): the size that was measured is kept for the field that types the text. Its plate takes
 * the pointer for its trip wherever it stands (`HomeLoopTextHit`).
 */
function HomeLoopLabel({ id, trip, text, asDrawn, color, background, fontSize, flat, standing }: LabelProps) {
  const [measured, setMeasured] = useState<{ text: string; fontSize: number; block: { width: number; height: number } } | null>(null)
  const onMeasure = useCallback(
    (width: number, height: number) => {
      const block = keepLoopTextBlock(text, fontSize, width, height)
      setMeasured((known) => (known && known.text === text && known.fontSize === fontSize && known.block === block ? known : { text, fontSize, block }))
    },
    [text, fontSize],
  )
  const block = measured?.text === text && measured.fontSize === fontSize ? measured.block : homeLoopTextBlock(text, fontSize)
  const { halfWidth, halfHeight } = plateOfBlock(block)
  // The layers of the two shapes of its loop: the text is as faint as a line between them.
  const [source, target] = [asDrawn.home.layerId, asDrawn.end.layerId]
  const layers = useMemo(() => ({ source, target }), [source, target])
  const faint = useLoopFaint(layers)
  const fade = useMemo<EdgeFade>(() => ({ layers, opacity: faint ? DIMMED_OPACITY : 1 }), [layers, faint])
  const at = useMemo(() => homeLoopLabelPlace(asDrawn, trip, { halfWidth, halfHeight }), [asDrawn, trip, halfWidth, halfHeight])
  const place = useMemo(() => (flat ? { x: at.x, y: at.y + OVER_THE_LINE, z: at.z } : at), [at, flat])
  const plate = useMemo<HitPlate>(() => ({ centre: place, halfWidth, halfHeight, flat }), [place, halfWidth, halfHeight, flat])
  return (
    // What the text says, where it stands and how far its plate reaches hangs on its group, for whoever asks the scene what it draws.
    <group name="home-loop-label" userData={{ homeLoopLabel: { id, trip, text, at, halfWidth, halfHeight } }}>
      <EdgeLabel
        text={text}
        at={place}
        color={tintOn(color, background)}
        background={background}
        fontSize={fontSize}
        flat={flat}
        halfWidth={halfWidth}
        halfHeight={halfHeight}
        // In front of every line, as the text of a connector is.
        depthBias={-DEPTH_STEP * (DEPTH_SLOTS + 2)}
        fade={fade}
        tint={noTint}
        onMeasure={onMeasure}
      />
      <HomeLoopTextHit id={id} trip={trip} plate={plate} standing={standing} />
    </group>
  )
}

/**
 * The texts that the drawn loops say: each on its trip, before the arrowhead of that trip and clear of it
 * (labelPlace.ts), by the drawer of the text of a connector and at the size of the text on a line. It lies flat
 * in the flat view and faces the camera in the 3D view. The text whose field is open is not drawn under the field.
 * Each text that is drawn stands in the table `standing` while it is.
 */
export function HomeLoopLabels({ drawn, flat, standing }: { drawn: readonly LoopToDraw[]; flat: boolean; standing: HomeLoopTextsStanding }) {
  const doc = useDoc((s) => s.doc)
  const editing = useUI((s) => s.editing)
  const fontSize = homeLoopTextSize(doc.settings)
  const texts = useMemo(() => homeLoopTextsOnStage(homeLoopsOf(doc), drawn), [doc, drawn])
  return texts.map(({ id, trip, text, color, asDrawn }) => {
    if (editing?.type === 'loop' && editing.id === id && editing.trip === trip) return null
    return <HomeLoopLabel key={`${id} ${trip}`} id={id} trip={trip} text={text} asDrawn={asDrawn} color={color} background={backgroundOf(doc)} fontSize={fontSize} flat={flat} standing={standing} />
  })
}
