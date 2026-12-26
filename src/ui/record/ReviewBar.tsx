import { useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { timeSaid } from '../../record/take'
import { pauseOrPlayTake, pullTake, pullTakeBegins, pullTakeEnds, useTake } from '../../record/takeSession'
import { ariaKeyShortcut, Button, Slider, Tooltip } from '../kit'
import { LOOK_KEYS, LOOK_TIPS, MOMENT, momentSaid, PAUSE, PLAY } from './recordWords'

/**
 * The bar of a take that is looked at: in the corner of Record, after its one button, for as long as the take
 * plays and at no other time. One button reads Pause while the take runs and Play while it stands; the track
 * beside it goes from the press to the end of the take and is pulled to any moment of it. The time is said on
 * the one button of the corner, so the track shows no number.
 *
 * THE KEYBOARD. Where the keyboard is inside the corner when the bar comes into the page (on the one button,
 * which reads Stop from then on, or on Play of a row of the list), it goes to Pause: Space there pauses and
 * plays, as it does anywhere else on the page. Where it is in the bar when the look ends, it goes back to the
 * one button. A keyboard that is elsewhere is not moved.
 */

/** One step of the track, in milliseconds of the take: an arrow moves the look by it, and Shift with an arrow, Page Up and Page Down by ten. */
export const TRACK_STEP_MS = 100

/** The class of the one button of the corner (./RecordCorner.tsx), where the keyboard goes back to. */
export const MAIN_BUTTON = 'record-corner__main'

interface ReviewBarProps {
  /** The moment of the take that the look is at, and the length of the take, in milliseconds. */
  ms: number
  length: number
  /** The corner that the bar is in. */
  corner: RefObject<HTMLElement | null>
  /** Told at every pull: the time is read anew. */
  onPulled: () => void
}

export function ReviewBar({ ms, length, corner, onPulled }: ReviewBarProps) {
  const stands = useTake((s) => s.stands)
  const bar = useRef<HTMLDivElement>(null)
  const turn = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => {
    const around = corner.current
    const own = bar.current
    if (around?.contains(document.activeElement)) turn.current?.focus()
    return () => {
      if (own?.contains(document.activeElement)) around?.querySelector<HTMLElement>(`.${MAIN_BUTTON}`)?.focus()
    }
  }, [corner])

  const pull = (to: number): void => {
    pullTake(to)
    onPulled()
  }
  return (
    <div ref={bar} className="record-review">
      <Tooltip content={stands ? LOOK_TIPS.play : LOOK_TIPS.pause} shortcut={LOOK_KEYS.pauseOrPlay} side="bottom">
        <Button ref={turn} size="sm" className="record-review__turn" aria-keyshortcuts={ariaKeyShortcut(LOOK_KEYS.pauseOrPlay)} onClick={pauseOrPlayTake}>
          {stands ? PLAY : PAUSE}
        </Button>
      </Tooltip>
      <Slider
        className="record-review__track"
        aria-label={MOMENT}
        value={Math.round(Math.min(ms, length))}
        min={0}
        max={length}
        step={TRACK_STEP_MS}
        showValue={false}
        format={(at) => momentSaid(timeSaid(at), timeSaid(length))}
        onChangeStart={pullTakeBegins}
        onChange={pull}
        onChangeEnd={pullTakeEnds}
      />
    </div>
  )
}
