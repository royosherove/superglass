import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import type { Group } from 'three'
import type { Run } from '../../flags/flagRules'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { flagsIn, noteOutsideChange, useFlags } from '../../store/flags'
import { useUI } from '../../store/uiStore'
import { invalidate } from '../bridge'
import { seenAt } from '../breakpoints/BreakMarks'
import { HOLD_MS } from '../breakpoints/breakRules'
import { stageFrame } from '../factory/frame'
import { prefersReducedMotion } from '../stage/sheets/pulse'
import { useGraphicsEpoch } from '../stageSurface'
import { createFlagMesh } from './flagMesh'
import type { FlagDrawn, FlagMesh } from './flagMesh'
import { flagsDrawn } from './flagsDrawn'
import { FLAG_PLACES, flagBeat, flagFeet, flagGrown, flagRoom, flagTakes } from './flagStands'
import { keptClear, NOTHING_SEEN, viewMoves } from './keptClear'

/**
 * The flags on the shapes that somebody else changed (an agent, another window), on the stage: a big red
 * pennant on a pole on each such shape of the open diagram, in the 2D and the 3D view, until the person
 * selects the shape, walks to it or clears the flags. WHICH shapes is asked of the page's own memory of what
 * others changed (src/store/flags.ts, through ./flagsDrawn.ts) in every drawing: a flag that leaves that
 * memory is gone from the next drawing, and nothing here takes one away.
 *
 * WHERE a flag stands is the first of its places (`flagFeet`) that is whole on the stage and free, by the one
 * rule of a mark's place (`flagTakes`): clear of the names, of the signs of the breakpoints, of the start and
 * end flags, of the count of changes and of the flags placed before it (./keptClear.ts). AT REST THE PLACE IS
 * ASKED ANEW IN EVERY DRAWING in which a flag stands, with no memory: a flag follows a shape that glides to a
 * new place and is back at its first place as soon as that is free. WHILE THE VIEW MOVES a flag keeps the
 * place it has, and one drawing is asked when the view has come to rest. The graphics card pins each flag to
 * its point; all flags are one object and one draw call (./flagMesh.ts). A flag that is drawn for the first
 * time beats once, by the wall clock, and then stands, whatever place it takes later: the stage rests. It
 * takes no press and is in no picture or film.
 *
 * WITH NO FLAG FOR THE DRAWING IN FRONT NOTHING OF THIS IS IN THE SCENE AND NOTHING OF THE PAGE IS READ: no
 * object, no picture and no frame.
 *
 * The one object says, for whoever looks, which shapes wear a flag in the last drawing, which of its places
 * each took and the room it takes on the page (`userData.flags`); a room is of the camera as the drawing
 * before left it, as the rooms of the signs of the breakpoints are.
 */

const NONE_STANDS: ReadonlyMap<ID, number> = new Map()

function FlagsOnStage({ runs }: { runs: readonly Run[] }) {
  const group = useRef<Group>(null)
  const made = useRef<FlagMesh | null>(null)
  /** Since when each flag of the last drawing stands, by its shape: a flag beats once from then. */
  const since = useRef(NONE_STANDS)
  /** The place each flag of the last drawing took, by its shape: kept while the view moves. */
  const took = useRef(NONE_STANDS)
  const view = useRef({ ...NOTHING_SEEN })
  /** The one drawing asked for when the view has come to rest. */
  const atRest = useRef<ReturnType<typeof setTimeout> | null>(null)
  const forgetRest = () => {
    if (atRest.current !== null) clearTimeout(atRest.current)
    atRest.current = null
  }

  useEffect(
    () => () => {
      forgetRest()
      made.current?.mesh.removeFromParent()
      made.current?.dispose()
      made.current = null
      invalidate()
    },
    [],
  )

  // What a 2D canvas holds can be emptied with the graphics context: the picture is painted again.
  const graphics = useGraphicsEpoch()
  useEffect(() => made.current?.forget(), [graphics])

  // Nothing else draws a frame when a flag comes or goes, or when a picture has been taken.
  const hidden = useUI((s) => s.exporting)
  useEffect(() => {
    invalidate()
  }, [runs, hidden, graphics])

  useFrame(({ camera, size, scene, gl }) => {
    const root = group.current
    if (!root) return
    forgetRest()
    const { doc } = useDoc.getState()
    const shapes = flagsDrawn(flagsIn(runs), doc, useUI.getState())
    if (shapes.length === 0) {
      made.current?.mesh.removeFromParent()
      since.current = NONE_STANDS
      took.current = NONE_STANDS
      view.current = { ...NOTHING_SEEN }
      return
    }
    const flags = (made.current ??= createFlagMesh())
    if (flags.mesh.parent !== root) root.add(flags.mesh)
    flags.paint(Math.max(1, Math.min(4, Math.ceil(stageFrame.pixelRatio.value * 2))))
    const now = performance.now()
    const still = prefersReducedMotion()
    const stage = { scene, root, camera, size }
    const moving = viewMoves(view.current, stage, now)
    const taken = keptClear(doc, stage, gl.domElement)
    const stands = new Map<ID, number>()
    const places = new Map<ID, number>()
    const said: FlagDrawn[] = []
    let beats = false
    shapes.forEach((node, at) => {
      const from = since.current.get(node.id) ?? now
      stands.set(node.id, from)
      const beat = flagBeat(now - from, still)
      if (beat !== null) beats = true
      const feet = flagFeet(doc, node)
      const seen = feet.map((foot) => seenAt(foot, root, camera, size.width, size.height))
      const place = flagTakes(seen, taken, size, moving ? (took.current.get(node.id) ?? null) : null)
      places.set(node.id, place)
      flags.stand(at, feet[place], flagGrown(beat))
      const foot = seen[place]
      const box = foot ? flagRoom(foot) : null
      if (box) taken.push(box)
      said.push({ shape: node.id, place: FLAG_PLACES[place], box })
    })
    since.current = stands
    took.current = places
    flags.show(said)
    if (beats) invalidate()
    else if (moving) atRest.current = setTimeout(invalidate, HOLD_MS - (now - view.current.movedAt) + 1)
  }, -1)

  return <group ref={group} />
}

/**
 * For scripts and the browser tests, `window.__app.changeFlags.noteOutsideChange(before, after, { by })`: the
 * one door by which a change of somebody else comes to the page (src/store/flags.ts), as it is.
 */
function answerScripts(): void {
  const handle = (globalThis as { __app?: Record<string, unknown> }).__app
  if (handle) handle.changeFlags = { noteOutsideChange }
}

export function ChangeFlags() {
  useEffect(answerScripts, [])
  // The drawing in front: another drawing has flags of its own.
  const drawing = useDoc((s) => s.doc.id)
  const runs = useFlags((s) => s.runs[drawing])
  return runs ? <FlagsOnStage runs={runs} /> : null
}
