// The upright faces of the label font, as the start of the app brings them: the stage paints the names with the faces the page has.
import '@fontsource/barlow-semi-condensed/500.css'
import '@fontsource/barlow-semi-condensed/600.css'
import '@fontsource/barlow-semi-condensed/700.css'
import { Canvas, useStore } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { bridge } from '../../scene/bridge'
import { CornerMarks } from '../../scene/cornerMarks/CornerMarks'
import { DecisionMarks } from '../../scene/decisions/DecisionMarks'
import { EdgesView } from '../../scene/EdgesView'
import { HooksKeepTheirPlace } from '../../scene/frameHooks'
import { HomeLoopsView } from '../../scene/homeLoops/HomeLoopsView'
import { HoverFlow } from '../../scene/hoverFlow/HoverFlow'
import { Lanes } from '../../scene/lanes/Lanes'
import { LayerSheets } from '../../scene/LayerSheets'
import { Miniature } from '../../scene/miniature/Miniature'
import { NodesView } from '../../scene/NodesView'
import { PeekMark } from '../../scene/peekMark/PeekMark'
import { PacketsView } from '../../scene/PacketsView'
import { SankeyView } from '../../scene/sankey/SankeyView'
import { Stage } from '../../scene/Stage'
import { StageContent } from '../../scene/StageContent'
import { StageFrameReader } from '../../scene/StageFrameReader'
import { RoomPass } from '../../scene/stageRoom/RoomPass'
import { StartEndFlags } from '../../scene/startEnd/StartEndFlags'
import { stageName, stagePixelRatio } from '../../scene/stageSurface'
import { useDoc } from '../../store/docStore'
import { tellWhenGraphicsGo } from './graphicsTold'
import { leftDragIsTheCameras, pressIsTheReaders } from './readerPress'
import { trackPointer } from './stillHand'
import { DiagramVeil } from './stillVeil'

/**
 * The still stage: the app's own stage with the parts that a drawing is made of, the data flow, which stands
 * still until its reader presses Play (./playOfTheBar.ts), and none that edits or runs a scenario
 * (./viewerParts.ts says each part once). It shows the drawing that `holdStill` put into the store, which
 * is read only from then on. A press is the reader's and no thing of the drawing takes it (./readerPress.ts);
 * the left drag is the camera's: it moves the view as on the canvas of the app, flat or 3D, wherever it begins,
 * and the right drag, the left one with Alt held (Option on a Mac) and the cube in the corner turn the 3D one. A mouse or a pen at rest on a shape with a diagram inside is answered,
 * in the 3D view, by the small model of that diagram; a click on the model goes into that diagram, as a click
 * on the mark in the shape's corner does, and a press that travels is the camera's drag. The way into a diagram
 * and out of it moves as in the app: the parts of the drawing stand in the group that the move scales
 * (scene/StageContent.tsx), and a veil of the viewer's own (./stillVeil.tsx) covers the swap. While the card
 * of a shape is up (./card/shapeCard.tsx), small dots run along the connectors of that shape that carry, as on
 * the canvas of the app, and arrowheads stand still instead where less motion is asked and on a large drawing
 * (scene/hoverFlow/HoverFlow.tsx); while no card is up they ask for no frame. While the pointer is on the row
 * of a neighbour in the small map of that card, the neighbour wears a band on the drawing and its connectors
 * are lit (scene/peekMark/PeekMark.tsx).
 *
 * It starts nothing of the app: no command, no key of the app, no server, no agent, nothing kept in the browser.
 */

/** Publishes the react-three-fiber store on the bridge, where the camera and the parts of the stage reach the scene. */
function BridgeSync() {
  const store = useStore()
  useLayoutEffect(() => {
    bridge.store = store
    return () => {
      if (bridge.store === store) bridge.store = null
    }
  }, [store])
  return null
}

/** The stage's pixel ratio, kept up to date as the box of the stage changes its size. */
function usePixelRatio(stage: { current: HTMLDivElement | null }): number {
  const [ratio, setRatio] = useState(() => stagePixelRatio(0, 0, window.devicePixelRatio))
  useLayoutEffect(() => {
    const el = stage.current
    if (!el) return
    const measure = () => setRatio(stagePixelRatio(el.clientWidth, el.clientHeight, window.devicePixelRatio))
    measure()
    const resizes = new ResizeObserver(measure)
    resizes.observe(el)
    return () => resizes.disconnect()
  }, [stage])
  return ratio
}

// The same drawing surface and the same first camera as the app's stage (scene/SceneCanvas.tsx; held by a row).
// With a stencil buffer: what is laid once on the stage marks it (edges/fade.ts), and the renderer asks for none unless told.
const GL_OPTIONS = { antialias: true, alpha: true, stencil: true, powerPreference: 'high-performance' } as const
const CAMERA = { position: [520, 640, 860] as [number, number, number], fov: 35, near: 1, far: 100000 }

/** The stage fills the box it is put in. */
const FILLS_ITS_BOX: CSSProperties = { position: 'relative', width: '100%', height: '100%' }

/** What the still stage tells whoever mounted it. */
export interface StillStageTells {
  /** The stage is mounted: what is left is its first picture. */
  mounted?: () => void
  /** The browser took the graphics of the stage away: its picture is gone. */
  graphicsLost?: () => void
}

export function StillStage({ mounted, graphicsLost }: StillStageTells = {}) {
  const stage = useRef<HTMLDivElement>(null)
  const pixelRatio = usePixelRatio(stage)
  const name = useDoc((s) => stageName(s.doc))
  useLayoutEffect(() => (stage.current && graphicsLost ? tellWhenGraphicsGo(stage.current, graphicsLost) : undefined), [graphicsLost])
  useLayoutEffect(() => mounted?.(), [mounted])
  // One element for the life of the stage: a new pixel ratio must not draw the whole scene again.
  const scene = useMemo(
    () => (
      <>
        <BridgeSync />
        <Stage />
        <StageFrameReader />
        <RoomPass />
        <StageContent>
          <LayerSheets />
          <Lanes />
          <EdgesView />
          <SankeyView />
          <HomeLoopsView />
          <CornerMarks>
            <NodesView />
          </CornerMarks>
          <PacketsView />
          <PeekMark />
          <HoverFlow />
          <StartEndFlags />
          <DecisionMarks />
        </StageContent>
        <Miniature />
      </>
    ),
    [],
  )
  return (
    <div
      ref={stage}
      style={FILLS_ITS_BOX}
      data-testid="still-stage"
      role="application"
      aria-label={name}
      onPointerDownCapture={(e) => pressIsTheReaders(e.nativeEvent)}
      onDoubleClickCapture={(e) => pressIsTheReaders(e.nativeEvent)}
      onPointerDown={leftDragIsTheCameras}
      onPointerMove={(e) => trackPointer(e, true)}
      onPointerEnter={(e) => trackPointer(e, true)}
      onPointerLeave={(e) => trackPointer(e, false)}
    >
      <Canvas frameloop="demand" shadows dpr={pixelRatio} gl={GL_OPTIONS} camera={CAMERA}>
        <HooksKeepTheirPlace>{scene}</HooksKeepTheirPlace>
      </Canvas>
      <DiagramVeil />
    </div>
  )
}
