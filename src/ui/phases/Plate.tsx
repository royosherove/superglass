import { useEffect, useLayoutEffect, useReducer, useRef } from 'react'
import type { ReactNode } from 'react'
import { useRun } from '../../factory/runStore'
import type { Phase } from '../../model/types'
import { bridge, stageOnPage } from '../../scene/bridge'
import { standsBeforeARoom } from '../../scene/stage/freeNow'
import { useUI } from '../../store/uiStore'
import { closingSlide, onPhaseFactChanged, phaseFact } from './barParts'
import { InRoomOf } from './InRoomOf'
import { usePhaseBar } from './store'
import { useStoryLine } from './useStoryLine'
import * as words from './words'

/**
 * THE PLATE A ROOM READS. While presenting the interface is hidden, and the bar with it: so the phase that holds
 * the stage is named ON the stage, large enough for the back of a room: its name, its place among the phases,
 * its one fact where a teller is registered (./barParts.ts: the roadmap's number with what it was, or why there
 * is none) and, WHILE THE STORY IS TOLD (a step of it is in hand, or it plays) and has steps that cannot happen as
 * of the phase, the bar's own line that says so: a walk through the phases tells no story until Play is pressed, and
 * then the room is told. Where no phase holds the stage there is no plate: the picture is of every phase. After the last phase
 * of a walk (./walk.ts) the closing slide stands in its place, over the last phase's drawing.
 *
 * WHAT A ROOM LOOKS AT IS NEVER UNDER THE PLATE: the plate stands in a band of its own (`PlateRoom`), and the
 * camera's fit frames the drawing under that band.
 */
export function Plate({ phases }: { phases: readonly Phase[] }) {
  const held = useUI((s) => s.phaseHolds?.phase)
  const phase = phases.find((one) => one.id === held)
  const cannot = useStoryLine(phase)
  const storyTold = useRun((s) => s.run !== null && (s.playing || s.beat >= 0))
  const closing = usePhaseBar((s) => s.closing)
  if (!phase) return null
  if (closing)
    return (
      <div className="ph-closing" data-testid="phase-closing">
        {closingSlide()?.()}
      </div>
    )
  return (
    <PlateRoom>
      <div className="ph-plate" role="status" data-testid="phase-plate">
        <PhaseNamed phase={phase} phases={phases} from />
        {cannot && storyTold && <div className="ph-plate__cannot">{cannot.says}</div>}
      </div>
    </PlateRoom>
  )
}

/**
 * THE PHASE NAMED: its name, its place among the phases and its one fact, at a room's sizes on the plate and at
 * the app's own in the window's head (./phases.css). ONE part: the plate mounts it, and so does the head of the phases' window (./PhaseBar.tsx),
 * which leaves out what the number is from (`from`): the dock of the view "Phases" says that once. The window also
 * leaves the fact out where it draws none (`factDrawn`: ./factDrawn.ts).
 */
export function PhaseNamed({ phase, phases, factDrawn = true, from = false }: { phase: Phase; phases: readonly Phase[]; factDrawn?: boolean; from?: boolean }) {
  const [, drawAgain] = useReducer((times: number) => times + 1, 0)
  // The fact is worked out off the frame: whoever tells it says when it may read otherwise.
  useEffect(() => onPhaseFactChanged(drawAgain), [])
  const fact = factDrawn ? phaseFact(phase.id) : null
  return (
    <>
      <div className="ph-plate__head">
        <span className="ph-plate__name" title={phase.name}>
          {phase.name}
        </span>
        <span className="ph-plate__at">{words.placeOf(phases.indexOf(phase), phases.length)}</span>
      </div>
      {fact && (
        <div className="ph-plate__fact" title={fact.say}>
          <InRoomOf stood={fact.stood}>{fact.say}</InRoomOf>
        </div>
      )}
      {from && fact?.from && <div className="ph-plate__from">{fact.from}</div>}
    </>
  )
}

/**
 * THE PLATE'S ROOM: the band the plate stands in, from the stage's top to a little under the plate and as wide
 * as the stage (./phases.css). It is told to the camera's fit as what stands before a room (`standsBeforeARoom`
 * of scene/stage/freeNow.ts): a bar along the top, so the drawing is framed under the plate. As wide as the
 * stage whatever the plate says, so that a longer name on the next slide moves nothing; told again when the
 * plate grows (the fact arrives, a story is told) and taken back when the plate goes.
 */
function PlateRoom({ children }: { children: ReactNode }) {
  const band = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = band.current
    if (!element) return
    const tell = () => {
      const corner = stageOnPage()?.toPage(0, 0)
      const box = element.getBoundingClientRect()
      standsBeforeARoom(corner ? { x: box.left - corner.x, y: box.top - corner.y, width: box.width, height: box.height } : null)
      // The fit looks at what floats when a frame is drawn: a plate that grew asks for one.
      bridge.root?.invalidate()
    }
    tell()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(tell)
    observer?.observe(element)
    return () => {
      observer?.disconnect()
      standsBeforeARoom(null)
    }
  }, [])
  return (
    <div ref={band} className="ph-plate-band">
      {children}
    </div>
  )
}
