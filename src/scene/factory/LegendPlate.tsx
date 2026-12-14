import { useFrame } from '@react-three/fiber'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { Mesh } from 'three'
import { lensReading, playhead, useRun } from '../../factory'
import { runHidden, stageWaits } from '../../factory/stage'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { legendOf, legendWaits } from '../../ui/factory/legendContent'
import { invalidate } from '../bridge'
import { useGraphicsEpoch } from '../stageSurface'
import { stageFrame } from './frame'
import { createPlate, loadPlateFonts, setPlate } from './plate'
import { newPlateHold, plateHoldDrawn, plateHoldLeast } from './plateLayout'
import { paintLegend } from './platePaint'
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
  // Every capture begins with nothing kept, also one that follows another with no drawing between them; and so
  // does every time the plate is shown to an audience.
  useLayoutEffect(() => {
    held.current = newPlateHold()
  }, [exporting, presenting])
  const place = useCallback((): void => {
    const ui = useUI.getState()
    const { run: onStage, lensGroups } = useRun.getState()
    // Through a clip the plate keeps its size, and for an audience while the run plays; the pictures of a
    // story's slides (top right) are each their own.
    const keeps = ui.exporting ? legendCorner() !== 'topRight' : ui.presenting && runPlays()
    const least = plateHoldLeast(held.current, keeps, runTime())
    painted.current = { width: 0, height: 0 }
    // Only in a picture and for an audience; and not in a picture that is taken without the run (`hideRun`):
    // its shapes wear no ring of the lens and no work is on it, with a run on the stage or with none.
    // Nor in a movie's film, which says that the plate is in no corner.
    if (!(ui.exporting || ui.presenting) || runHidden() || legendCorner() === 'none') {
      plate.hide()
      setTextBoxes('legend', [])
      return
    }
    const content = legendOf(ui.lens[ui.factoryView], lensReading(), lensGroups, useDoc.getState().doc, onStage)
    // The plate has no line for the ring of a shape at work: a block that lists no sign is no block here.
    const waits = ui.waits ? legendWaits(onStage, true, waitsOnStage(), signsShown()) : null
    const size = paintLegend(plate, {
      title: content.title,
      groups: content.groups,
      // After the kinds, each mark that work of the run carries: a tile of its colour, "from" and its shape's name.
      kinds: [...content.kinds, ...plateMarks()],
      // What the stage says of the signs on it at this frame: asked as the frame is drawn, like the looks.
      waits: waits !== null && waits.signs.length > 0 ? waits : null,
      least,
      resolution: Math.max(1, Math.min(4, Math.ceil(stageFrame.pixelRatio.value))),
    })
    painted.current = size
    counted.current.signs = signsKey()
    // A lens with no groups and no run: nothing to say.
    if (size.width <= 0 || size.height <= 0) {
      plate.hide()
      setTextBoxes('legend', [])
      return
    }
    setPlate(plate, { pinned: 0 })
    // The corner of the plate that is put in the same corner of the frame, and from there inwards.
    const top = legendCorner() === 'topRight'
    const side = top ? 1 : 0
    plate.uniforms.anchor.value.set(side, side, 0)
    plate.uniforms.align.value.set(side, side)
    plate.uniforms.shiftPixels.value.set(top ? -LEGEND_INSIDE : LEGEND_INSIDE, top ? -LEGEND_INSIDE : LEGEND_INSIDE)
    plate.show()
    setTextBoxes('legend', [
      top
        ? { x: stageFrame.width - LEGEND_INSIDE - size.width, y: LEGEND_INSIDE, width: size.width, height: size.height }
        : { x: LEGEND_INSIDE, y: stageFrame.height - LEGEND_INSIDE - size.height, width: size.width, height: size.height },
    ])
  }, [plate])

  // Before the caption is placed (which stands above this plate where the two would cross), after the frame is read.
  useFrame(place, -2)

  // As the plate itself is drawn: the signs of this drawing are laid out by then (before anything see-through),
  // and where they count otherwise than the plate says, it is painted once more for this very drawing. The
  // caption was placed by the plate's size of before; one drawing more puts the two in line on the stage.
  const drawn = useRef<Mesh>(null)
  useEffect(() => {
    const mesh = drawn.current
    if (!mesh) return
    const before = mesh.onBeforeRender
    mesh.onBeforeRender = () => {
      const state = counted.current
      if (signsKey() === state.signs) {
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

  return <primitive ref={drawn} object={plate.mesh} />
}
