import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { stagePicture, useRun } from '../../factory'
import { filmShowsCaptions } from '../../factory/movie/driving'
import { useUI } from '../../store/uiStore'
import { invalidate } from '../bridge'
import { useGraphicsEpoch } from '../stageSurface'
import { stageFrame } from './frame'
import { createPlate, loadPlateFonts, setPlate } from './plate'
import { paintCaption } from './platePaint'
import type { Box } from './plateLayout'
import { CAPTION_ABOVE, CAPTION_INSIDE, CAPTION_SIDES, captionForAudience, captionIsBare, captionLower, captionPlace, setTextBoxes, stageBars, textBoxesOf } from './stageText'

/**
 * The caption (docs/design/ai-factory-spec.md, 6.4 and 6.5): one short paragraph at the bottom centre of the
 * stage, saying what is happening now. Drawn in the scene and fixed to the frame, so an exported picture or
 * video has it.
 *
 * Its words are a share of the frame's height, a third larger for an audience: when the caption says so
 * (`size: 'large'`) and, whatever it says, while someone presents. It stands above whatever stands along the
 * bottom of the stage under it (the playback bar, the legend card, the bars of the view), and on a stage too
 * low for all of that where the least of it is covered (`captionPlace`); in a picture, while presenting and
 * with the interface hidden nothing stands there, and its lower edge is 6% of the frame above the bottom.
 */

/** Drawn over everything else of the run. */
const CAPTION_ORDER = 90
/** The bars and cards on the stage are read from the page four times a second at the most, and when its words are painted. */
const READ_EVERY = 250
/** The view cube keeps the top right corner of the 3D view: its centre 68 px in, 60 px across, turned (ViewCube.tsx). */
const VIEW_CUBE = 120

export function Caption() {
  const plate = useMemo(() => createPlate({ order: CAPTION_ORDER, depthTest: false }), [])
  useEffect(
    () => () => {
      plate.dispose()
      setTextBoxes('caption', [])
    },
    [plate],
  )
  // The words come from the store, which asks for no frame by itself.
  const caption = useRun((s) => s.caption)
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
  }, [plate, caption, graphics])

  // Its size and its place follow these, and none of them draws a frame by itself.
  const presenting = useUI((s) => s.presenting)
  const showUI = useUI((s) => s.showUI)
  const exporting = useUI((s) => s.exporting)
  useEffect(() => invalidate(), [presenting, showUI, exporting])

  const shown = caption !== null && caption.text.trim() !== ''
  useEffect(() => {
    if (!shown) return
    // A bar or a card that comes, goes or grows on the stage draws no frame of the scene: looked for here, and
    // `stageBars` asks for the frame in which the caption is placed again.
    const timer = window.setInterval(() => {
      if (!captionIsBare(useUI.getState())) stageBars()
    }, READ_EVERY)
    return () => window.clearInterval(timer)
  }, [shown])
  /** What lies over the scene in the 3D view: the bars and cards as last read, and the view cube's corner. */
  const over = useRef<{ bars: readonly Box[]; width: number; all: readonly Box[] }>({ bars: [], width: 0, all: [] })

  useFrame(() => {
    const { caption: words, run } = useRun.getState()
    const text = words?.text.trim() ?? ''
    // A run with no picture of it: one is being taken without the run (`hideRun`), so without its words too.
    // A film whose movie leaves its captions out: its words stay in the store, since a rest is as long as they
    // take to read, and are not drawn.
    if (!run || !words || text === '' || !stagePicture() || !filmShowsCaptions()) {
      plate.hide()
      setTextBoxes('caption', [])
      return
    }
    const ui = useUI.getState()
    const ratio = stageFrame.pixelRatio.value
    const { width: frameWidth, height: frameHeight } = stageFrame
    const before = plate.painted
    const size = paintCaption(plate, {
      title: words.title,
      text,
      maxWidth: frameWidth - CAPTION_SIDES,
      stageHeight: frameHeight,
      // Painted as sharp as the frame it is drawn in, on the stage and in an export alike.
      resolution: Math.max(1, Math.min(4, Math.ceil(ratio))),
      // For an audience: once, whether the caption asks for it, someone presents, or both.
      large: captionForAudience(words.size, ui.presenting),
      tone: words.tone,
    })
    if (size.width <= 0 || size.height <= 0) {
      plate.hide()
      setTextBoxes('caption', [])
      return
    }
    let left = (frameWidth - size.width) / 2
    const bare = captionIsBare(ui)
    let lower: number
    if (bare) {
      lower = captionLower(frameHeight, true, 0)
      // The legend plate stands at the bottom left of such a picture. Only where the frame is so narrow that the
      // caption would lie on it does the caption go above it: neither gives way to the other (6.4).
      for (const box of textBoxesOf('legend')) {
        const top = frameHeight - lower - size.height
        if (box.x < left + size.width && box.x + box.width > left && box.y < top + size.height && box.y + box.height > top) lower = Math.max(lower, frameHeight - box.y + CAPTION_ABOVE)
      }
    } else {
      // Among the bars and cards of the interface: read when its words are painted, else as last read.
      let bars = stageBars(plate.painted !== before)
      if (ui.viewMode === '3d') {
        const known = over.current
        if (known.bars !== bars || known.width !== frameWidth) {
          over.current = { bars, width: frameWidth, all: [...bars, { x: frameWidth - VIEW_CUBE, y: 0, width: VIEW_CUBE, height: VIEW_CUBE }] }
        }
        bars = over.current.all
      }
      const place = captionPlace({ width: frameWidth, height: frameHeight }, size, bars)
      left = place.left
      lower = place.lower
    }
    lower = Math.max(0, Math.min(lower, frameHeight - size.height - CAPTION_INSIDE))
    setPlate(plate, { pinned: 0 })
    plate.uniforms.anchor.value.set(0.5, 0, 0)
    plate.uniforms.align.value.set(0.5, 0)
    // From the bottom centre of the frame to the bottom centre of the caption.
    plate.uniforms.shiftPixels.value.set(left + size.width / 2 - frameWidth / 2, lower)
    plate.show()
    setTextBoxes('caption', [{ x: left, y: frameHeight - lower - size.height, width: size.width, height: size.height }])
  })

  return <primitive object={plate.mesh} />
}
