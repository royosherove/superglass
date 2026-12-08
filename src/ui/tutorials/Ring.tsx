import { addAfterEffect } from '@react-three/fiber'
import { useLayoutEffect, useRef } from 'react'
import { bridge } from '../../scene/bridge'
import { chatCoversPlace, shapeInHand } from '../../tutorials/engine'
import { useTutorial } from '../../tutorials/store'
import { Portal } from '../kit/Portal'
import { boxOf } from './places'
import type { PageBox } from './places'
import { AROUND, drawnRound } from './ringBox'

/**
 * The ring: an outline round what the task in hand points at. It is in the DOM, so it is in no picture of the
 * stage, and it takes no press: what it rings is pressed through it. It stands in the window (not in the stage,
 * which clips): a task may point at a control of the top bar, the rail, the strip or the side panel.
 *
 * A control is ringed at its box. A shape is ringed at the box of its corners on screen, followed right after
 * every frame the scene draws, so the ring moves in the same paint as the shape under it. What cannot be found
 * has no ring, and neither has the side panel while it shows the chat: the ring never stands round the chat.
 */

/** A shape of which the stage shows less than this, either way, is off the stage. */
const LEAST = 6
/** A shape that stood in one place for this many frames running has come to rest. */
const RESTS = 4

/** A shape's box as far as the stage shows it; null when the stage shows nothing of it. */
function onStage(box: PageBox | null): PageBox | null {
  const stage = document.querySelector('.app__stage')?.getBoundingClientRect()
  if (!box || !stage) return box
  const cut = { left: Math.max(box.left, stage.left), top: Math.max(box.top, stage.top), right: Math.min(box.right, stage.right), bottom: Math.min(box.bottom, stage.bottom) }
  return cut.right - cut.left < LEAST || cut.bottom - cut.top < LEAST ? null : cut
}

export function Ring() {
  const tutorial = useTutorial((s) => s.tutorial)
  const index = useTutorial((s) => s.task)
  const phase = useTutorial((s) => s.phase)
  const task = phase === 'task' ? tutorial?.tasks[index] : undefined
  const ring = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const el = ring.current
    if (!el || !task) return
    const { point } = task
    const shape = 'shape' in point
    const region = 'region' in point
    let seen = ''
    let drawn = false
    /** Where the shape stood at the last frame, for how many frames it has stood there, and whether the camera was asked about yet. */
    let stood = ''
    let frames = 0
    let asked = !shape
    // A shape is the one the task holds since it began: what is written on it may be what the task changes.
    // The side panel is the task's place only while it shows the task's tab: asked at every frame, as its box is.
    const where = (): PageBox | null => {
      if (shape) return boxOf(point, shapeInHand(task)?.id ?? null)
      return chatCoversPlace(task) ? null : boxOf(point)
    }

    // A shape that is off the stage as its task begins is brought into view, once; after that the camera is the
    // person's. Not before the shape has come to rest: the app brings a new shape into view itself, and frames a
    // drawing anew when shapes arrive.
    const bringIntoView = (found: PageBox | null): void => {
      if (asked || !('shape' in point)) return
      const at = found ? `${Math.round(found.left)},${Math.round(found.top)},${Math.round(found.right)},${Math.round(found.bottom)}` : ''
      frames = at === stood ? frames + 1 : 0
      stood = at
      if (frames < RESTS) return
      asked = true
      const id = shapeInHand(task)?.id ?? null
      if (id !== null && onStage(found) === null) bridge.camera?.fit([id])
    }

    const sync = (): void => {
      const found = where()
      const box = shape ? onStage(found) : found
      // A part of the window is ringed just inside its edge, a control and a shape just outside.
      const drawnAt = box ? drawnRound(box, region ? -AROUND : AROUND, { width: window.innerWidth, height: window.innerHeight }) : null
      const next = drawnAt ? `${drawnAt.left},${drawnAt.top},${drawnAt.right},${drawnAt.bottom}` : ''
      if (next !== seen) {
        seen = next
        if (box && drawnAt) {
          const { left, top, right, bottom } = drawnAt
          el.style.left = `${left}px`
          el.style.top = `${top}px`
          el.style.width = `${right - left}px`
          el.style.height = `${bottom - top}px`
          el.dataset.shown = ''
          el.toggleAttribute('data-over-menu', box.inMenu === true)
        } else {
          delete el.dataset.shown
        }
      }
      if ((box !== null) !== drawn) {
        drawn = box !== null
        useTutorial.setState({ ring: drawn })
      }
    }

    sync()
    const stopFollowing = addAfterEffect(() => sync())
    // And once a frame for what changes with no frame of the scene: a bar that moves, a window that is resized.
    let frame = requestAnimationFrame(function again() {
      bringIntoView(where())
      sync()
      frame = requestAnimationFrame(again)
    })
    return () => {
      stopFollowing()
      cancelAnimationFrame(frame)
      useTutorial.setState({ ring: false })
    }
  }, [task])

  if (!task) return null
  // A part of the window is the one large target: the sheet lets the halo reach further round it. Round a control,
  // a card or a shape that is merely large on the screen, the wider halo lay over the tutorial's own card beside it.
  const large = 'region' in task.point
  return (
    <Portal>
      <div key={task.id} ref={ring} className="tutorial-ring" data-tutorial-ring={task.id} data-large={large ? '' : undefined} aria-hidden="true" />
    </Portal>
  )
}
