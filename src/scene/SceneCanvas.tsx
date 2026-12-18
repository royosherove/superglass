import { Canvas, useFrame, useStore, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent, ReactNode, RefObject } from 'react'
import type { Group } from 'three'
import { holdInput, shortcutLabel } from '../commands/registry'
import { RENAME } from '../commands/renameId'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { saidInUse } from '../ui/chrome/leanPlace'
import { Button, EmptyState, Spinner } from '../ui/kit'
import { BoundSign } from './aws/BoundSign'
import { AwsLiveMarks } from './aws/live/AwsLiveMarks'
import { BreakMarks } from './breakpoints/BreakMarks'
import { DecisionMarks } from './decisions/DecisionMarks'
import { HereMarker } from './hereMarker/HereMarker'
import { HoverFlow } from './hoverFlow/HoverFlow'
import { PeekMark } from './peekMark/PeekMark'
import { ReachMark } from './reach/ReachMark'
import { bridge } from './bridge'
import { CornerMarks } from './cornerMarks/CornerMarks'
import { pointerIsOverStage } from './pointerOver'
import { stageContent, useDiagramTransition } from './diagramTransition'
import { EdgesView } from './EdgesView'
import { ChangeFlags } from './flags/ChangeFlags'
import { HooksKeepTheirPlace } from './frameHooks'
import { HomeLoopsView } from './homeLoops/HomeLoopsView'
import { InsideLayer } from './inside/InsideLayer'
import { cancelActiveGesture } from './interaction'
import { InteractionOverlay } from './interaction/InteractionOverlay'
import { InteractionLayer } from './InteractionLayer'
import { Lanes } from './lanes/Lanes'
import { LayerSheets } from './LayerSheets'
import { Miniature } from './miniature/Miniature'
import { NodesView } from './NodesView'
import { PicturePlate } from './factory/LegendPlate'
import { RunView } from './factory/RunView'
import { PacketsView } from './PacketsView'
import { SceneOverlay } from './SceneOverlay'
import { Stage } from './Stage'
import { StageFrameReader } from './StageFrameReader'
import { RoomPass } from './stageRoom/RoomPass'
import { SankeyView } from './sankey/SankeyView'
import { StartEndFlags } from './startEnd/StartEndFlags'
import { noteGraphicsRestored, stageName, stagePixelRatio } from './stageSurface'

/**
 * Composition root of the 3D scene. Each child owns one concern:
 *   Stage            camera rig + controls, lights, background, view cube
 *   LayerSheets      the translucent sheet + grid + name tab of every layer
 *   EdgesView        connectors (line, arrowheads, label)
 *   SankeyView       the bands of every Sankey (its bars are shapes)
 *   NodesView        nodes (shape, outline, label)
 *   CornerMarks      the marks that shapes wear at a corner (a state), all of them one object: nothing where no shape wears one
 *   PacketsView      data-flow packets travelling along connectors (the Basic interface)
 *   RunView          the work of a run, what shapes show, callouts and the caption (the AI factory interface)
 *   PicturePlate     the legend of a picture and of an audience, with the key to the states (both interfaces)
 *   InteractionLayer in-scene editor visuals (guides, placement ghost, connection dots) + selection handles
 *   InteractionOverlay / SceneOverlay   HTML drawn over the canvas (marquee; label editor, context menu, hints)
 *
 * The canvas renders on demand: anything that animates must call `invalidate()` every frame while it animates.
 */

/** Publishes the react-three-fiber store on the bridge so code outside the canvas can reach the scene. */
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

/**
 * Holds everything that belongs to the open diagram, so it can burst open or shrink away as one when a shape is
 * exploded into its diagram or a diagram collapses back (see diagramTransition.ts). Scale is 1 at rest.
 */
function StageContent({ children }: { children: ReactNode }) {
  const group = useRef<Group>(null)
  useFrame(() => {
    const g = group.current
    if (!g) return
    const { scale, centre } = stageContent
    if (g.scale.x === scale) return
    // Scale about the middle of the diagram rather than the world origin.
    g.scale.setScalar(scale)
    g.position.set(centre.x * (1 - scale), centre.y * (1 - scale), centre.z * (1 - scale))
  })
  return <group ref={group}>{children}</group>
}

/** The curtain that comes down over the stage while one diagram is swapped for another. */
function DiagramVeil() {
  const veil = useDiagramTransition((s) => s.veil)
  const background = useDoc((s) => s.doc.settings.background)
  return (
    <div
      className={veil ? 'app__veil app__veil--down' : 'app__veil'}
      style={{ background, pointerEvents: 'none' }}
      aria-hidden="true"
    />
  )
}

/** The stage's pixel ratio, kept up to date as the stage is resized, the page zoomed or the window changes screen. */
function useStagePixelRatio(stage: RefObject<HTMLDivElement | null>): number {
  const [ratio, setRatio] = useState(() => stagePixelRatio(0, 0, window.devicePixelRatio))
  useLayoutEffect(() => {
    const el = stage.current
    if (!el) return
    const measure = () => setRatio(stagePixelRatio(el.clientWidth, el.clientHeight, window.devicePixelRatio))
    measure()
    const resizes = new ResizeObserver(measure)
    try {
      // The size in device pixels: it changes with the stage, with the page's zoom and with the screen.
      resizes.observe(el, { box: 'device-pixel-content-box' })
    } catch {
      resizes.observe(el)
    }
    // Where that box is not known (Safari), another screen changes the ratio without a resize: ask the media
    // query, which matches one ratio and so is renewed each time.
    let density: MediaQueryList | null = null
    const onDensity = () => {
      measure()
      watchDensity()
    }
    const watchDensity = () => {
      density?.removeEventListener('change', onDensity)
      density = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
      density.addEventListener('change', onDensity)
    }
    watchDensity()
    return () => {
      resizes.disconnect()
      density?.removeEventListener('change', onDensity)
    }
  }, [stage])
  return ratio
}

/** The drawing context: fine, lost and expected back, or lost for good. */
type Graphics = 'ok' | 'restoring' | 'gone'

/** A lost context normally comes back within a second or two. After this long, say what to do instead. */
const GRAPHICS_GONE_AFTER_MS = 5000

/**
 * How long after the context has come back the stage is drawn again. The names on the stage are rebuilt by the
 * text library a moment after the context returns, and it asks for no frame when it has them: that can be after
 * the last frame asked for here (seen: every name gone until the camera next moved).
 */
const GRAPHICS_SETTLE_FRAMES_MS = [100, 300, 800, 2000]

/**
 * Watches the WebGL context. The browser takes it away when the graphics driver restarts or the machine runs
 * short of graphics memory, and usually hands it back a moment later. three.js rebuilds its state when it
 * returns, but nothing redraws a canvas that renders on demand, so this asks for the frames.
 */
function GraphicsWatch({ onChange }: { onChange: (lost: boolean) => void }) {
  const gl = useThree((s) => s.gl)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    const canvas = gl.domElement
    // The frames still owed since the context last came back.
    let settling: number[] = []
    const stopSettling = () => {
      for (const timer of settling) window.clearTimeout(timer)
      settling = []
    }
    const onLost = (e: Event) => {
      // Without this the browser never restores the context.
      e.preventDefault()
      stopSettling()
      onChange(true)
    }
    const onRestored = () => {
      onChange(false)
      // What was painted into a 2D canvas may have been emptied with the context: its owners paint it again.
      noteGraphicsRestored()
      // A few frames: textures and label glyphs are uploaded again as they are first drawn.
      invalidate(3)
      // And a few more while what is rebuilt after that settles.
      stopSettling()
      settling = GRAPHICS_SETTLE_FRAMES_MS.map((ms) => window.setTimeout(() => invalidate(), ms))
    }
    canvas.addEventListener('webglcontextlost', onLost)
    canvas.addEventListener('webglcontextrestored', onRestored)
    if (gl.getContext().isContextLost()) onChange(true)
    return () => {
      stopSettling()
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
    }
  }, [gl, invalidate, onChange])
  return null
}

/**
 * The state of the drawing context, with its consequences: while it is lost no command edits the diagram or
 * moves the view, from the keyboard, the palette or a menu (`holdInput`; saving and the other File commands
 * still run), and the notice below covers the stage so that nothing can be dragged blind.
 */
function useGraphics(): [Graphics, (lost: boolean) => void] {
  const [graphics, setGraphics] = useState<Graphics>('ok')
  const onChange = useCallback(
    (lost: boolean) => setGraphics((was) => (lost ? (was === 'ok' ? 'restoring' : was) : 'ok')),
    [],
  )
  const wasLost = useRef(false)
  useEffect(() => {
    if (graphics === 'ok') {
      if (wasLost.current) useUI.getState().toast('The graphics are back.')
      wasLost.current = false
      return
    }
    // A drag that was under way can no longer be seen: put the diagram back as it was before it.
    if (!wasLost.current) cancelActiveGesture()
    wasLost.current = true
    const release = holdInput('graphics')
    const timer = graphics === 'restoring' ? window.setTimeout(() => setGraphics('gone'), GRAPHICS_GONE_AFTER_MS) : 0
    return () => {
      release()
      window.clearTimeout(timer)
    }
  }, [graphics])
  return [graphics, onChange]
}

/** Covers the stage while there is nothing to see on it, and says why and what to do. */
function GraphicsNotice({ graphics }: { graphics: Graphics }) {
  if (graphics === 'ok') return null
  const save = shortcutLabel('file.save')
  return (
    <div className="app__stage-notice" role="alert" data-testid="graphics-notice">
      {graphics === 'restoring' ? (
        <EmptyState
          icon={<Spinner size="sm" label="Restoring" />}
          title="The graphics were interrupted"
          hint="Bringing the stage back. Your diagram is not affected."
        />
      ) : (
        <EmptyState
          title="The graphics did not come back"
          hint={`Save your work${save ? ` (${save})` : ''}, then reload the page to get the stage back.`}
          action={<Button onClick={() => window.location.reload()}>Reload the page</Button>}
        />
      )}
    </div>
  )
}

const GL_OPTIONS = { antialias: true, alpha: true, powerPreference: 'high-performance' } as const
const CAMERA = { position: [520, 640, 860] as [number, number, number], fov: 35, near: 1, far: 100000 }

export function SceneCanvas() {
  const stage = useRef<HTMLDivElement>(null)
  const pixelRatio = useStagePixelRatio(stage)
  const name = useDoc((s) => stageName(s.doc))
  const [graphics, onGraphicsChange] = useGraphics()
  const trackPointer = (e: PointerEvent<HTMLDivElement>, overStage: boolean) => {
    bridge.pointer.clientX = e.clientX
    bridge.pointer.clientY = e.clientY
    pointerIsOverStage(overStage)
  }
  // One element for the life of the stage: a new name or pixel ratio must not re-render the whole scene.
  const scene = useMemo(
    () => (
      <>
        <BridgeSync />
        <GraphicsWatch onChange={onGraphicsChange} />
        <Stage />
        <StageFrameReader />
        <RoomPass />
        <StageContent>
          <LayerSheets />
          <Lanes />
          <EdgesView />
          <SankeyView />
          <HomeLoopsView />
          <InsideLayer />
          <CornerMarks>
            <NodesView />
          </CornerMarks>
          <PacketsView />
          <RunView />
          <PicturePlate />
          <BreakMarks />
          <HereMarker />
          <PeekMark />
          <ReachMark />
          <HoverFlow />
          <StartEndFlags />
          <ChangeFlags />
          <BoundSign />
          <AwsLiveMarks />
          <DecisionMarks />
          <InteractionLayer />
        </StageContent>
        <Miniature />
      </>
    ),
    [onGraphicsChange],
  )
  return (
    <>
      <div
        ref={stage}
        className="app__canvas"
        data-testid="stage"
        data-graphics={graphics}
        role="application"
        aria-label={name}
        aria-describedby="app-stage-keys"
        onPointerMove={(e) => trackPointer(e, true)}
        onPointerEnter={(e) => trackPointer(e, true)}
        onPointerLeave={(e) => trackPointer(e, false)}
      >
        <Canvas frameloop="demand" shadows dpr={pixelRatio} gl={GL_OPTIONS} camera={CAMERA}>
          <HooksKeepTheirPlace>{scene}</HooksKeepTheirPlace>
        </Canvas>
      </div>
      <p id="app-stage-keys" className="app__hidden-text">
        {saidInUse(`Press Tab to move through the shapes, Enter for a shape's options, ${shortcutLabel(RENAME) ?? ''} to rename it, and the question mark for every keyboard shortcut.`)}
      </p>
      <div className="app__overlay" data-testid="stage-overlay">
        <DiagramVeil />
        <InteractionOverlay />
        <SceneOverlay />
      </div>
      <GraphicsNotice graphics={graphics} />
    </>
  )
}
