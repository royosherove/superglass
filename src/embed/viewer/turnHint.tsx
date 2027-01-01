import { addAfterEffect } from '@react-three/fiber'
import { Rotate3d } from 'lucide-react'
import { useEffect, useLayoutEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { keyWord } from '../../commands/registry'
import { canEnter } from '../../model/diagrams'
import { DEFAULT_GESTURES } from '../../pointer/gestures'
import { turnByTouch, turnForAReader } from '../../pointer/words'
import { bridge } from '../../scene/bridge'
import { modelKeeps } from '../../scene/miniature/state'
import { handToTheStage } from '../../scene/readersStage'
import { cubeStands } from '../../scene/stage/cubeShown'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useCardStands } from './card/shapeCard'
import { hearTheFrame } from './frameHearing'
import { INSIDE_WORDS } from './insideWords'
import { PLATE as LOOK } from './plateLook'
import { fromTheKeyboard } from './readerBarActs'
import { HINT_WORDS } from './readerBarWords'

/**
 * How to turn the 3D view, for the reader of an embedded diagram: one line beside the view cube, in the words
 * of the keyboard at hand, or of a finger where the reader has one, and how to go inside a shape where one
 * holds a diagram. It stands in the 3D view alone and goes
 * once the reader has turned the view, by a drag or by the cube, or has closed it. What is left is the small
 * button at its end, which then shows a question mark and brings the line back. No press meets the line, so
 * a drag that begins on it is the drawing's. While the card of a shape or the small model of a diagram inside
 * stands (./card/shapeCard.tsx, src/scene/miniature) nothing of it is drawn: both may want its place, unless the keyboard is on its button, which would lose it. A card in
 * the corner of the cube lies over the cube, for as long as the pointer rests on the shape of the card.
 */

/** The turn of a drag, in degrees, that counts as the reader's: less may be a slip of the hand. */
const A_TURN = 8

/** The least frame in which the line is told unasked, in px: in a smaller one it would stand over most of the drawing. */
export const ROOM_FOR_THE_LINE = { width: 320, height: 200 }
/** The least height of a frame, in px, in which the line says unasked how to go inside a shape too: that makes its plate about two lines taller. A reader who asks is told both in any frame. */
export const ROOM_FOR_INSIDE_TOO = 400

/** How long the line stands in sight, unasked, over a diagram that plays by itself, in milliseconds: long enough to be read twice, and then the drawing is whole. */
export const LINE_LEAVES = 9000

/** Between the left edge of the frame and the cube, with its middle at the middle of the cube. */
const PLACE: CSSProperties = { position: 'absolute', left: '8px', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', pointerEvents: 'none' }
const PLATE: CSSProperties = { ...LOOK, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: '8px', maxWidth: 'min(100%, 25em)', padding: '4px 4px 4px 10px' }
/** What is left once the line has gone: the button alone, on no plate. */
const ALONE: CSSProperties = { ...LOOK, borderRadius: '50%', padding: 0 }
const LINE: CSSProperties = { lineHeight: 1.35 }
const PICTURE: CSSProperties = { flex: 'none', width: '20px', height: '20px' }
const BUTTON: CSSProperties = { appearance: 'none', flex: 'none', width: '28px', height: '28px', margin: 0, padding: 0, border: 0, borderRadius: '50%', font: 'inherit', fontSize: '16px', color: 'inherit', background: 'transparent', cursor: 'pointer', pointerEvents: 'auto' }

/** The size of the frame. It is read anew a picture after the frame has changed it: the bar reads the view that the small frame showed as the change is told, before anything is drawn for it (./viewsOfTheBar.tsx). */
function useFrameSize(): { width: number; height: number } {
  const read = () => ({ width: window.innerWidth, height: window.innerHeight })
  const [size, setSize] = useState(read)
  useEffect(() => {
    let asked = 0
    const changed = (): void => {
      cancelAnimationFrame(asked)
      asked = requestAnimationFrame(() => setSize(read()))
    }
    window.addEventListener('resize', changed)
    return () => {
      cancelAnimationFrame(asked)
      window.removeEventListener('resize', changed)
    }
  }, [])
  return size
}

/** Whether a finger is all that points at this frame, as far as the browser can say before one came. */
const fingerAlone = (): boolean => typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches

/** The way that the camera looks, or nothing before there is one. */
function looksAlong(): number[] | undefined {
  const pose = bridge.camera?.getPose()
  if (!pose) return undefined
  const along = pose.target.map((at, axis) => at - pose.position[axis])
  const far = Math.hypot(...along)
  return along.map((part) => part / far)
}

/** The angle between two ways of looking, in degrees. */
function between(a: readonly number[], b: readonly number[]): number {
  const cosine = a.reduce((sum, part, axis) => sum + part * b[axis], 0)
  return (Math.acos(Math.min(1, Math.max(-1, cosine))) * 180) / Math.PI
}

/**
 * Calls `turned` when a drag that turned the view has ended, and when the cube turned it. A finger that scrolls
 * the page turns the view a little until the browser takes the touch: its press is called off, and is no turn of
 * the reader's. Answers with the way to stop.
 */
function hearTheTurn(turned: () => void): () => void {
  let calledOff = false
  const pressed = (): void => void (calledOff = false)
  const off = (): void => void (calledOff = true)
  window.addEventListener('pointerdown', pressed, true)
  window.addEventListener('pointercancel', off, true)
  let from: number[] | undefined
  const stop = useUI.subscribe((ui, before) => {
    if (ui.gesture === before.gesture) return
    if (ui.gesture === 'orbit') from = looksAlong()
    else if (before.gesture === 'orbit') {
      const to = looksAlong()
      if (!calledOff && from && to && between(from, to) >= A_TURN) turned()
    }
  })
  handToTheStage({ cubeTurned: turned })
  return () => {
    stop()
    window.removeEventListener('pointerdown', pressed, true)
    window.removeEventListener('pointercancel', off, true)
    handToTheStage({ cubeTurned: undefined })
  }
}

/** `leaves`: the line goes by itself after a while where the reader made nothing of it (`LINE_LEAVES`), as over a diagram that plays by itself. */
export function TurnHint({ leaves = false }: { leaves?: boolean }) {
  const in3d = useUI((ui) => ui.viewMode === '3d')
  /** What the reader made of the line: they had it told or sent it away. Until then it is told where the frame has room for it. */
  const [asked, tell] = useState<boolean | null>(null)
  const [byFinger, setByFinger] = useState(fingerAlone)
  const size = useFrameSize()
  const cube = cubeStands(size)
  const told = asked ?? (size.width >= ROOM_FOR_THE_LINE.width && size.height >= ROOM_FOR_THE_LINE.height)
  useLayoutEffect(() => hearTheFrame(window, { over: () => setByFinger(false), touch: () => setByFinger(true) }), [])
  /** The button has the focus, and got it from the keyboard. */
  const [held, hold] = useState(false)
  /** Whether a shape of the open diagram can be gone into: only then there is something to say of it. */
  const opens = useDoc((s) => Object.keys(s.doc.nodes).some((id) => canEnter(s.doc, id)))
  const cardStands = useCardStands((card) => card.stands)
  const [modelStands, setModelStands] = useState(false)
  useEffect(() => addAfterEffect(() => setModelStands(modelKeeps().length > 0)), [])
  useEffect(() => hearTheTurn(() => tell(false)), [])
  const yields = (cardStands || modelStands) && !held
  const inSight = in3d && cube !== null && told && !yields
  useEffect(() => {
    if (!leaves || asked !== null || held || !inSight) return
    const stood = setTimeout(() => tell(false), LINE_LEAVES)
    return () => clearTimeout(stood)
  }, [leaves, asked, held, inSight])
  if (!in3d || !cube) return null
  const turning = byFinger ? turnByTouch() : turnForAReader(DEFAULT_GESTURES, keyWord('Alt'))
  const both = opens ? `${turning} ${byFinger ? INSIDE_WORDS.tap : INSIDE_WORDS.click}` : turning
  const does = told ? HINT_WORDS.close : HINT_WORDS.ask
  return (
    <div style={{ ...PLACE, right: `${cube.reach}px`, bottom: '8px', minHeight: `${2 * (cube.margin - 8)}px`, visibility: yields ? 'hidden' : undefined }}>
      <div data-turn-hint={told ? 'told' : 'asked'} style={told ? PLATE : ALONE}>
        {told && <Rotate3d aria-hidden="true" style={PICTURE} />}
        {told && (
          <span role="note" style={LINE}>
            {asked || size.height >= ROOM_FOR_INSIDE_TOO ? both : turning}
          </span>
        )}
        <button type="button" aria-label={does} aria-expanded={told} title={told ? does : both} style={BUTTON} onFocus={(focus) => hold(fromTheKeyboard(focus.target))} onBlur={() => hold(false)} onClick={() => tell(!told)}>
          {told ? '×' : '?'}
        </button>
      </div>
    </div>
  )
}
