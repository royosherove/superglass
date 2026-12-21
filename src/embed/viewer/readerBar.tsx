import { useEffect, useLayoutEffect, useReducer, useState } from 'react'
import type { CSSProperties, SyntheticEvent } from 'react'
import { useUI } from '../../store/uiStore'
import { beAGoodGuest } from './guestManners'
import { BAR_ACTS, controlOfKey, keyShown } from './readerBarActs'
import { barStands, hearing, NOTHING_HEARD, TOUCH_STANDS } from './readerBarShows'
import type { Heard } from './readerBarShows'
import { BAR_NAME, BAR_WORDS } from './readerBarWords'
import type { BarControl } from './readerBarWords'
import { LINE_PLATE, LINE_STANDS, wheelLine } from './wheelLine'

/**
 * What stands over the stage of an embedded diagram for its reader: a bar that turns the view between 2D and
 * 3D, fits the drawing and zooms it, and under it the one line that says how the wheel zooms. The bar is drawn
 * only while the pointer is over the frame, while one of its controls has the keyboard, and for a while after
 * a touch (./readerBarShows.ts); the touch that brings it presses none of its controls. The keyboard reaches it
 * at any time, and its keys are heard while the frame has the keyboard (./readerBarActs.ts).
 *
 * It keeps the manners of a guest for as long as it stands (./guestManners.ts), and it stands beside the stage:
 * where the stage throws, the bar, its keys and the manners go with it.
 */

/** The top of the frame, from side to side: the bar in its middle, the line under the bar. No press meets the place itself. */
const PLACE: CSSProperties = { position: 'absolute', top: '8px', left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', padding: '0 12px', pointerEvents: 'none' }

/** A plate of the browser's own colours, light or dark as the reader has set them, as the line and the sentences are. */
const BAR: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '2px',
  padding: '2px',
  border: '1px solid GrayText',
  borderRadius: '8px',
  font: '14px/1 system-ui, sans-serif',
  colorScheme: 'light dark',
  color: 'CanvasText',
  background: 'Canvas',
}
const STANDS: CSSProperties = { opacity: 1, pointerEvents: 'auto' }
/** Not drawn, and no press meets it; the keyboard still finds its controls, and then it stands. */
const AWAY: CSSProperties = { opacity: 0, pointerEvents: 'none' }

const CONTROL: CSSProperties = { appearance: 'none', minWidth: '40px', height: '34px', margin: 0, padding: '0 8px', border: 0, borderRadius: '6px', font: 'inherit', color: 'inherit', background: 'transparent', cursor: 'pointer' }
const IN_USE: CSSProperties = { color: 'HighlightText', background: 'Highlight' }
const SIGN: CSSProperties = { fontSize: '18px' }
const RULE: CSSProperties = { alignSelf: 'stretch', width: '1px', margin: '4px 2px', background: 'GrayText' }

/** Tells what the frame hears of its reader, and runs the act of a key of the bar. Answers with the way to stop. */
function hearTheFrame(frame: Window, hear: (heard: Heard) => void): () => void {
  const root = frame.document.documentElement
  const byTouch = (pointer: Event): boolean => (pointer as PointerEvent).pointerType === 'touch'
  const over = (pointer: Event): void => void (byTouch(pointer) || hear('pointer over'))
  const away = (pointer: Event): void => void (byTouch(pointer) || hear('pointer away'))
  const touch = (pointer: Event): void => void (byTouch(pointer) && hear('touch'))
  const key = (pressed: KeyboardEvent): void => {
    const control = controlOfKey(pressed)
    if (!control) return
    pressed.preventDefault()
    BAR_ACTS[control].run()
  }
  root.addEventListener('pointerenter', over)
  root.addEventListener('pointermove', over)
  root.addEventListener('pointerleave', away)
  frame.addEventListener('pointerdown', touch, true)
  frame.addEventListener('keydown', key)
  return () => {
    root.removeEventListener('pointerenter', over)
    root.removeEventListener('pointermove', over)
    root.removeEventListener('pointerleave', away)
    frame.removeEventListener('pointerdown', touch, true)
    frame.removeEventListener('keydown', key)
  }
}

/**
 * Whether the focus that a control has is one that the browser shows with a ring: it came from the keyboard,
 * not from a press or a touch. A browser that does not know the question is taken to say yes: there the bar
 * stands for any focus, rather than for none.
 */
function fromTheKeyboard(control: Element): boolean {
  try {
    return control.matches(':focus-visible')
  } catch {
    return true
  }
}

/** Whether the line of the wheel is said: from the first plain wheel that was left to the page, for a while. The manners of a guest are kept here. */
function useWheelLine(): boolean {
  const [said, say] = useState(false)
  useLayoutEffect(() => beAGoodGuest(window, () => say(true)), [])
  useEffect(() => {
    if (!said) return
    const gone = setTimeout(() => say(false), LINE_STANDS)
    return () => clearTimeout(gone)
  }, [said])
  return said
}

export function ReaderBar() {
  const in3d = useUI((ui) => ui.viewMode === '3d')
  const [heard, hear] = useReducer(hearing, NOTHING_HEARD)
  /** The press of the touch that brought the bar goes no further than the bar: the touch is heard on its way down, so the bar stands before a browser makes the press. */
  const letGo = (press: SyntheticEvent): void => {
    if (!heard.brought) return
    press.stopPropagation()
    hear('press let go')
  }
  const lineSaid = useWheelLine()
  useLayoutEffect(() => hearTheFrame(window, hear), [])
  useEffect(() => {
    if (heard.touches === 0) return
    const rested = setTimeout(() => hear('touch rested'), TOUCH_STANDS)
    return () => clearTimeout(rested)
  }, [heard.touches])

  const control = (name: BarControl, more?: { inUse?: boolean; sign?: boolean }) => (
    <button
      type="button"
      data-control={name}
      aria-label={BAR_WORDS[name].does}
      aria-pressed={more?.inUse}
      aria-keyshortcuts={BAR_ACTS[name].keys.join(' ')}
      title={`${BAR_WORDS[name].does} (${keyShown(name)})`}
      style={{ ...CONTROL, ...(more?.inUse ? IN_USE : undefined), ...(more?.sign ? SIGN : undefined) }}
      onClick={BAR_ACTS[name].run}
    >
      {BAR_WORDS[name].shows}
    </button>
  )
  return (
    <div style={PLACE}>
      <div role="toolbar" aria-label={BAR_NAME} style={{ ...BAR, ...(barStands(heard) ? STANDS : AWAY) }} onClickCapture={letGo} onFocus={(focus) => hear(fromTheKeyboard(focus.target) ? 'focus by the keyboard' : 'focus gone')} onBlur={() => hear('focus gone')}>
        {control('flat', { inUse: !in3d })}
        {control('space', { inUse: in3d })}
        <span style={RULE} />
        {control('fit')}
        <span style={RULE} />
        {control('zoomOut', { sign: true })}
        {control('zoomIn', { sign: true })}
      </div>
      {lineSaid && (
        <p role="status" style={LINE_PLATE}>
          {wheelLine()}
        </p>
      )}
    </div>
  )
}
