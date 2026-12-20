// The upright faces of the label font, as the start of the app brings them: the stage paints the names with the faces the page has.
import '@fontsource/barlow-semi-condensed/500.css'
import '@fontsource/barlow-semi-condensed/600.css'
import '@fontsource/barlow-semi-condensed/700.css'
import { Canvas, useStore } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import { bridge } from '../../scene/bridge'
import { CornerMarks } from '../../scene/cornerMarks/CornerMarks'
import { DecisionMarks } from '../../scene/decisions/DecisionMarks'
import { EdgesView } from '../../scene/EdgesView'
import { HooksKeepTheirPlace } from '../../scene/frameHooks'
import { HomeLoopsView } from '../../scene/homeLoops/HomeLoopsView'
import { Lanes } from '../../scene/lanes/Lanes'
import { LayerSheets } from '../../scene/LayerSheets'
import { NodesView } from '../../scene/NodesView'
import { pointerIsOverStage } from '../../scene/pointerOver'
import { SankeyView } from '../../scene/sankey/SankeyView'
import { Stage } from '../../scene/Stage'
import { StageFrameReader } from '../../scene/StageFrameReader'
import { RoomPass } from '../../scene/stageRoom/RoomPass'
import { StartEndFlags } from '../../scene/startEnd/StartEndFlags'
import { stageName, stagePixelRatio } from '../../scene/stageSurface'
import { useDoc } from '../../store/docStore'
import { tellWhenGraphicsGo } from './graphicsTold'
import { leftDragIsTheCameras, pressIsTheReaders } from './readerPress'

/**
 * The still stage: the app's own stage with the parts that a drawing is made of and none that edits, plays or
 * runs (./viewerParts.ts says each part once). It shows the drawing that `holdStill` put into the store, which
 * is read only from then on. A press is the reader's and no thing of the drawing takes it (./readerPress.ts);
 * the left drag is the camera's: it moves the flat view and turns the 3D one, wherever it begins.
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

/** Tells the stage where the pointer is, and whether it is over the drawing: the wheel zooms about that place. */
function trackPointer(e: PointerEvent<HTMLDivElement>, overStage: boolean): void {
  bridge.pointer.clientX = e.clientX
  bridge.pointer.clientY = e.clientY
  pointerIsOverStage(overStage)
}

// The same drawing surface and the same first camera as the app's stage (scene/SceneCanvas.tsx; held by a row).
const GL_OPTIONS = { antialias: true, alpha: true, powerPreference: 'high-performance' } as const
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
        <LayerSheets />
        <Lanes />
        <EdgesView />
        <SankeyView />
        <HomeLoopsView />
        <CornerMarks>
          <NodesView />
        </CornerMarks>
        <StartEndFlags />
        <DecisionMarks />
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
    </div>
  )
}
