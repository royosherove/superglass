import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { Group, Mesh } from 'three'
import { lensReading, playhead, useRun } from '../../factory'
import { runNumbersShown } from '../../factory/runNumbers'
import { runHidden, stageWaits } from '../../factory/stage'
import type { ArchDocument, ID } from '../../model/types'
import { usePartOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { legendOf, legendWaits } from '../../ui/factory/legendContent'
import { markOfRow, statesOnStage } from '../../ui/states/rows'
import { moreSaid, STATES_TITLE } from '../../ui/states/words'
import { invalidate } from '../bridge'
import { diagramAsDrawn } from '../stage/drawn'
import { shapeRooms } from '../startEnd/standsThere'
import { useGraphicsEpoch } from '../stageSurface'
import { stageFrame } from './frame'
import { createPlate, loadPlateFonts, setPlate } from './plate'
import { clearCorner, cornerBox, cornersToTry, newPlateHold, plateHoldDrawn, plateHoldLeast } from './plateLayout'
import type { PlateCorner } from './plateLayout'
import { paintLegend } from './platePaint'
import type { LegendStatesSpec } from './platePaint'
import { plateMarks } from './stageMarks'
import { legendCorner, setTextBoxes } from './stageText'
import { signsShown } from './waitSource'

/**
 * The legend in the picture (docs/design/ai-factory-spec.md, 2.7 and 6.5): while a picture or a video is
 * captured, and while presenting, the lens's groups and the kinds of work of the run as one plate at the
 * bottom left of the frame, so that what is exported carries its key. The card that shows the same on the
 * stage (`src/ui/factory/Legend.tsx`) is part of the interface and is not in a picture; both say what
 * `legendOf` says.
 *
 * Under the kinds of work it has the block of what work waits for (ai-factory-toc.md, T2.5 and T2.7), once a
 * sign has been on the open board (this diagram in this view) in the run that is in the picture and while the signs are shown: the
 * signs that have been on that board in this run with their words, each glyph that is
 * on the stage with its word, how many signs and ties are shown when some are left out (one line, as
 * `legendWaits` says it), and one sentence that only the plate has, because nobody can
 * point at a picture: the cause in words, as the stage says it (`stageWaits().says`). That sentence is never
 * folded away. With the signs turned off nothing of them is in the picture, so the
 * plate has no block either.
 *
 * How many signs are shown is the scene's count (`signsShown()`), made as the signs are laid out from the camera
 * of the very drawing, after every `useFrame` has run. So the plate is painted before the drawing with the count
 * of the one before, and once more as it is drawn itself where this drawing's count is another: a picture, which
 * is one drawing and may be framed otherwise than the stage, says the count of what it shows.
 *
 * While a clip of a run that plays is recorded the plate never gets smaller (T2.5: the legend only grows while a
 * run plays): its first line comes with the first sign, the rows under it are there only while a sign is on
 * the stage, and a plate that followed them jumped by three rows from one drawing of a clip to the next. Through
 * one capture it keeps the largest it has been drawn since the run began to move (`PlateHold`), and what has
 * gone leaves its rows blank. A single picture is as large as what it says. For an audience it is the same
 * while the run plays (presenting, the plate is the legend): it grows when the first sign comes and does not
 * shrink until the run rests, when it is the picture of that moment again.
 *
 * While the pictures of a story's slides are taken it stands at the top right instead (`setLegendCorner` of
 * `stageText.ts`): a slide's band of words lies along the bottom. Each of those is a picture
 * of its own, and none keeps the size of the one before.
 *
 * Its last block is the key to the marks of the states ("States": a mark, the word and how many shapes), while
 * a shape that the picture draws has a state: the rows and the words of the card of the stage (src/ui/states),
 * which is part of the interface and in no picture. That block is of the drawing and not of a run: it is there
 * in the Basic interface too, where it is the whole plate, and in a picture that is taken without the run.
 * A plate with that block is not laid on a shape of a picture where another corner is clear of them
 * (`clearCorner` of plateLayout.ts): each picture and each slide of a story takes its own corner, and a clip of
 * a run that plays keeps the one it has when the run begins to move. A plate with no such block stands in the
 * corner it is told, as it always has.
 */

/** Over the plates, under the caption. */
const LEGEND_ORDER = 85
/** Its corner is this far inside the frame's: the lower left one, or the upper right one. */
const LEGEND_INSIDE = 16

const NOTHING_WAITS = Object.freeze({ any: false, causes: Object.freeze([]), shown: null, says: null, seen: Object.freeze([]) })

/** What the stage says of the signs on it; a contract that fails says that nothing waits and that no sign has been on the stage: no block, and the rest of the legend stays. */
function waitsOnStage(): ReturnType<typeof stageWaits> {
  try {
    return stageWaits()
  } catch {
    return NOTHING_WAITS
  }
}

/** The scene's count of the signs it drew, as one word: the same word while the legend's last line is the same. */
function signsKey(): string {
  const signs = signsShown()
  return signs ? `${signs.shown}/${signs.of}` : ''
}

/** A drawing that finds another count than the plate was painted with asks for one more, and not for ever. */
const AGAIN_MOST = 3

/** Whether the run plays right now: for an audience the plate keeps its size for as long as it does. */
function runPlays(): boolean {
  return (useRun.getState() as { playing?: unknown }).playing === true
}

/** The run's time at the playhead, for telling a clip of a run that plays from a picture; a contract that fails says that nothing moves. */
function runTime(): number {
  try {
    const time: unknown = playhead().time
    return typeof time === 'number' && Number.isFinite(time) ? time : 0
  } catch {
    return 0
  }
}

/** What the legend says where no run is in the picture: no lens and no kind of work. */
const NO_RUN = Object.freeze({ title: '', groups: Object.freeze([]), kinds: Object.freeze([]) })

/** The block "States" of a drawing as it is drawn: the rows of the card of the stage. Null where no shape that is shown has a state. */
function statesBlock(drawn: ArchDocument, shownNodeIds: readonly ID[] | null): LegendStatesSpec | null {
  const { rows, more } = statesOnStage(drawn, shownNodeIds)
  if (rows.length === 0) return null
  return { title: STATES_TITLE, rows: rows.map((row) => ({ form: markOfRow(row), word: row.word, count: row.count })), more: more > 0 ? moreSaid(more) : null }
}

/** Whether a shape on a layer that is shown has a state: worked out once for each drawing. */
const answered = new WeakMap<ArchDocument, boolean>()
function anyState(drawn: ArchDocument): boolean {
  let any = answered.get(drawn)
  if (any === undefined) {
    any = statesOnStage(drawn, null).rows.length > 0
    answered.set(drawn, any)
  }
  return any
}

/**
 * The plate where the stage is, in both interfaces: always in AI factory, and in Basic only while a shape on
 * a layer that is shown has a state, so that a drawing with none makes nothing there.
 */
export function PicturePlate() {
  const factory = useUI((s) => s.appMode === 'factory')
  const stated = usePartOnStage(anyState)
  return factory || stated ? <LegendPlate /> : null
}

export function LegendPlate() {
  const plate = useMemo(() => createPlate({ order: LEGEND_ORDER, depthTest: false }), [])
  useEffect(
    () => () => {
      plate.dispose()
      setTextBoxes('legend', [])
    },
    [plate],
  )
  // What it says and whether it is drawn follow these, and none of them draws a frame by itself.
  const exporting = useUI((s) => s.exporting)
  const presenting = useUI((s) => s.presenting)
  const lens = useUI((s) => s.lens[s.factoryView])
  const waitsOn = useUI((s) => s.waits)
  const groups = useRun((s) => s.lensGroups)
  const run = useRun((s) => s.run)
  // The run begins to play or comes to rest: for an audience the plate then keeps its size or lets go of it.
  const playing = useRun((s) => (s as { playing?: unknown }).playing === true)
  const graphics = useGraphicsEpoch()
  useEffect(() => {
    let mounted = true
    const again = (): void => {
      if (!mounted) return
      plate.forget()
      invalidate()
    }
    again()
    void loadPlateFonts().then(again)
    return () => {
      mounted = false
    }
  }, [plate, exporting, presenting, playing, lens, waitsOn, groups, run, graphics])

  /** The scene's count of signs the plate was last painted with, and how many drawings in a row found another. */
  const counted = useRef({ signs: '', again: 0 })
  /** What the plate keeps of its size through a clip, and the size it was last painted with. */
  const held = useRef(newPlateHold())
  const painted = useRef({ width: 0, height: 0 })
  /**
   * The group of the drawing, which the shapes of a picture are seen through; the corner the plate stands in
   * since it was last placed in this capture; and how a plate that looks for a clear corner finds it now.
   */
  const root = useRef<Group>(null)
  const get = useThree((three) => three.get)
  const corner = useRef<PlateCorner | null>(null)
  const seeks = useRef<(() => PlateCorner) | null>(null)
  // Every capture begins with nothing kept, also one that follows another with no drawing between them; and so
  // does every time the plate is shown to an audience.
  useLayoutEffect(() => {
    held.current = newPlateHold()
    corner.current = null
  }, [exporting, presenting])
  const place = useCallback((): void => {
    const ui = useUI.getState()
    const told = legendCorner()
    const { run: onStage, lensGroups } = useRun.getState()
    // Through a clip the plate keeps its size, and for an audience while the run plays; the pictures of a
    // story's slides (top right) are each their own.
    const keeps = ui.exporting ? told !== 'topRight' : ui.presenting && runPlays()
    const least = plateHoldLeast(held.current, keeps, runTime())
    painted.current = { width: 0, height: 0 }
    // Only in a picture and for an audience. Nor in a movie's film, which says that the plate is in no corner.
    seeks.current = null
    if (!(ui.exporting || ui.presenting) || told === 'none') {
      plate.hide()
      setTextBoxes('legend', [])
      return
    }
    const diagram = diagramAsDrawn()
    // Nothing of a run in Basic, nor in a picture that is taken without the run (`hideRun`): its shapes wear no
    // ring of the lens and no work is on it, with a run on the stage or with none.
    const ofRun = ui.appMode === 'factory' && !runHidden()
    const content = ofRun ? legendOf(ui.lens[ui.factoryView], lensReading(), lensGroups, diagram, onStage) : NO_RUN
    // The plate has no line for the ring of a shape at work: a block that lists no sign is no block here.
    const waits = ofRun && ui.waits && runNumbersShown() ? legendWaits(onStage, true, waitsOnStage(), signsShown()) : null
    const states = statesBlock(diagram, ui.shownNodeIds)
    const size = paintLegend(plate, {
      title: content.title,
      groups: content.groups,
      // After the kinds, each mark that work of the run carries: a tile of its colour, "from" and its shape's name.
      kinds: ofRun ? [...content.kinds, ...plateMarks()] : content.kinds,
      // What the stage says of the signs on it at this frame: asked as the frame is drawn, like the looks.
      waits: waits !== null && waits.signs.length > 0 ? waits : null,
      states,
      least,
      resolution: Math.max(1, Math.min(4, Math.ceil(stageFrame.pixelRatio.value))),
    })
    painted.current = size
    counted.current.signs = signsKey()
    // A lens with no groups, no run and no state: nothing to say.
    if (size.width <= 0 || size.height <= 0) {
      plate.hide()
      setTextBoxes('legend', [])
      return
    }
    setPlate(plate, { pinned: 0 })
    const group = root.current
    // With the key to the states, in a picture: a corner in which the plate lies on no shape, looked for in every
    // drawing until the run moves on in this capture (a clip), and kept from then on.
    seeks.current =
      states !== null && ui.exporting && group
        ? () => {
            if (corner.current !== null && held.current.plays) return corner.current
            const { scene, camera } = get()
            return clearCorner(cornersToTry(told), size, stageFrame, LEGEND_INSIDE, [...shapeRooms(diagram, { scene, root: group, camera, size: stageFrame }).values()])
          }
        : null
    const at = seeks.current ? seeks.current() : told
    corner.current = at
    // The corner of the plate that is put in the same corner of the frame, and from there inwards.
    const right = at === 'bottomRight' || at === 'topRight' ? 1 : 0
    const top = at === 'topLeft' || at === 'topRight' ? 1 : 0
    plate.uniforms.anchor.value.set(right, top, 0)
    plate.uniforms.align.value.set(right, top)
    plate.uniforms.shiftPixels.value.set(right ? -LEGEND_INSIDE : LEGEND_INSIDE, top ? -LEGEND_INSIDE : LEGEND_INSIDE)
    plate.show()
    setTextBoxes('legend', [cornerBox(at, size, stageFrame, LEGEND_INSIDE)])
  }, [plate, get])

  // Before the caption is placed (which stands above this plate where the two would cross), after the frame is read.
  useFrame(place, -2)

  // As the plate itself is drawn: the signs of this drawing are laid out by then (before anything see-through),
  // and where they count otherwise than the plate says, it is painted once more for this very drawing. The
  // caption was placed by the plate's size of before; one drawing more puts the two in line on the stage.
  // A capture frames its camera as the drawing begins, after the plate was placed: a plate that would lie on a
  // shape as this very drawing sees them is placed once more too.
  const drawn = useRef<Mesh>(null)
  useEffect(() => {
    const mesh = drawn.current
    if (!mesh) return
    const before = mesh.onBeforeRender
    mesh.onBeforeRender = () => {
      const state = counted.current
      if (signsKey() === state.signs && (seeks.current === null || seeks.current() === corner.current)) {
        state.again = 0
        plateHoldDrawn(held.current, painted.current)
        return
      }
      place()
      // What a clip keeps is the plate as it is drawn, not as it was painted before the signs were counted.
      plateHoldDrawn(held.current, painted.current)
      if (state.again < AGAIN_MOST) {
        state.again += 1
        invalidate()
      }
    }
    return () => {
      mesh.onBeforeRender = before
    }
  }, [place])

  return (
    <>
      <group ref={root} />
      <primitive ref={drawn} object={plate.mesh} />
    </>
  )
}
