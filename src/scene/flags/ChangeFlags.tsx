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
import { stageFrame } from '../factory/frame'
import { prefersReducedMotion } from '../stage/sheets/pulse'
import { useGraphicsEpoch } from '../stageSurface'
import { createFlagMesh } from './flagMesh'
import type { FlagDrawn, FlagMesh } from './flagMesh'
import { flagsDrawn } from './flagsDrawn'
import { flagBeat, flagFoot, flagGrown, flagRoom } from './flagStands'

/**
 * The flags on the shapes that somebody else changed (an agent, another window), on the stage: a big red
 * pennant on a pole on each such shape of the open diagram, in the 2D and the 3D view, until the person
 * selects the shape, walks to it or clears the flags. WHICH shapes is asked of the page's own memory of what
 * others changed (src/store/flags.ts, through ./flagsDrawn.ts) in every drawing: a flag that leaves that
 * memory is gone from the next drawing, and nothing here takes one away.
 *
 * WHERE a flag stands is `flagFoot` as the drawing's camera sees it: asked in every drawing in which a flag
 * stands, so a flag follows a shape that glides to a new place, and the graphics card pins it there. All flags
 * are one object and one draw call (./flagMesh.ts). A flag that is drawn for the first time beats once, by the
 * wall clock, and then stands: the stage rests. It takes no press and is in no picture or film.
 *
 * WITH NO FLAG FOR THE DRAWING IN FRONT NOTHING OF THIS IS IN THE SCENE: no object, no picture and no frame.
 *
 * The one object says, for whoever looks, which shapes wear a flag in the last drawing and the room each takes
 * on the page (`userData.flags`); a room is of the camera as the drawing before left it, as the rooms of the
 * signs of the breakpoints are.
 */

const NONE_STANDS: ReadonlyMap<ID, number> = new Map()

function FlagsOnStage({ runs }: { runs: readonly Run[] }) {
  const group = useRef<Group>(null)
  const made = useRef<FlagMesh | null>(null)
  /** Since when each flag of the last drawing stands, by its shape: a flag beats once from then. */
  const since = useRef(NONE_STANDS)

  useEffect(
    () => () => {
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

  useFrame(({ camera, size }) => {
    const root = group.current
    if (!root) return
    const { doc } = useDoc.getState()
    const shapes = flagsDrawn(flagsIn(runs), doc, useUI.getState())
    if (shapes.length === 0) {
      made.current?.mesh.removeFromParent()
      since.current = NONE_STANDS
      return
    }
    const flags = (made.current ??= createFlagMesh())
    if (flags.mesh.parent !== root) root.add(flags.mesh)
    flags.paint(Math.max(1, Math.min(4, Math.ceil(stageFrame.pixelRatio.value * 2))))
    const now = performance.now()
    const still = prefersReducedMotion()
    const stands = new Map<ID, number>()
    const said: FlagDrawn[] = []
    let beats = false
    shapes.forEach((node, at) => {
      const from = since.current.get(node.id) ?? now
      stands.set(node.id, from)
      const beat = flagBeat(now - from, still)
      if (beat !== null) beats = true
      const foot = flagFoot(doc, node)
      flags.stand(at, foot, flagGrown(beat))
      const seen = seenAt(foot, root, camera, size.width, size.height)
      said.push({ shape: node.id, box: seen ? flagRoom(seen) : null })
    })
    since.current = stands
    flags.show(said)
    if (beats) invalidate()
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
