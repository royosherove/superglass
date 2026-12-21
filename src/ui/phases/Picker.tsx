import type { KeyboardEvent, MouseEvent } from 'react'
import type { Phase } from '../../model/types'
import { Button, Segmented, Tooltip } from '../kit'
import { turnsPhase } from '../turnsPhase'
import { showPhase, stepPhase } from './actions'
import { rename } from './store'
import * as words from './words'

/**
 * THE PHASES TO CHOOSE FROM, BETWEEN TWO ARROWS, "‹" and "›" (the phase before, the phase after): by name, side
 * by side, where the names fit (`fits`), each whole where the row has room, else cut to the letters it has room
 * for (`letters`) with its whole name in its tip; else one name with its place ("‹ Pilot, 2 of 6 ›"). The window shows whichever fits its width; the
 * chip that stays while the window is away shows the second, always. THE TWO ARROWS STAND WHERE THEY ARE WHATEVER
 * PHASE IS IN HAND, so a pointer that pressed one presses it again without a move: the one name stands in the
 * room of the widest line of the drawing's phases (`placeLines`, reserved by ./phases.css), and at the first and
 * the last phase the arrow that has nowhere to go stays and rests. Either way the arrow keys, Home and End move
 * the phase while it has the keyboard, Shift+Enter (F2 too, on a keyboard that has it) and a double press on a
 * name rename, and Escape gives the keyboard back to the stage.
 */
export function Picker({ phases, inHand, fits, letters }: { phases: readonly Phase[]; inHand: Phase | undefined; fits: boolean; letters?: number }) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if ((event.key === 'F2' || (event.key === 'Enter' && event.shiftKey)) && inHand) rename(inHand.id)
    else if (event.key === 'Escape') (document.activeElement as HTMLElement | null)?.blur()
    else if (fits || !stepByKey(event.key, phases)) return
    event.preventDefault()
    event.stopPropagation()
  }
  const onDoubleClick = (event: MouseEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement
    // Two quick presses on an arrow are two steps: a name is renamed by a double press on the name.
    if (target.closest(`.${STEP}`)) return
    const radio = target.closest('[role="radio"]')
    const pressed = radio ? phases[[...event.currentTarget.querySelectorAll('[role="radio"]')].indexOf(radio)] : inHand
    if (pressed) rename(pressed.id)
  }
  const at = inHand ? phases.indexOf(inHand) : -1
  const back = <Step by={-1} resting={at === 0} />
  const next = <Step by={1} resting={at === phases.length - 1} />
  return (
    <div className="ph-picker" onKeyDown={onKeyDown} onDoubleClick={onDoubleClick} {...turnsPhase}>
      {fits ? (
        <>
          {back}
          <Segmented
            aria-label={words.PICKER_NAME}
            value={inHand?.id ?? ''}
            onChange={showPhase}
            options={phases.map((phase) => ({ value: phase.id, label: words.shortName(phase.name, letters), whole: phase.name, title: phase.name }))}
          />
          {next}
        </>
      ) : (
        <div className="ph-compact" role="group" aria-label={words.PICKER_NAME} tabIndex={0} data-testid="phase-compact">
          {back}
          <span className="ph-compact__at" title={inHand?.name} data-room={words.placeLines(phases.map((phase) => phase.name))}>
            {words.placeLine(inHand?.name, at, phases.length)}
          </span>
          {next}
        </div>
      )}
    </div>
  )
}

/** The class of the picker's two arrows: what a double press tells from a name. */
export const STEP = 'ph-step'

/**
 * "‹" or "›": the phase before or the phase after, by one press, named by its command's own words, in the kit's
 * frame and at one size wherever it stands (./phases.css). `resting`: no phase lies that way; the arrow keeps
 * its place and is greyed, and a press on it still says why (`stepPhase`), so it is a button that answers and
 * is not told as unavailable. No tab stop: with the keyboard on the picker the arrow keys do it.
 */
function Step({ by, resting }: { by: 1 | -1; resting: boolean }) {
  const title = by === 1 ? words.TITLES.next : words.TITLES.back
  return (
    <Tooltip content={title}>
      <Button size="sm" className={STEP} tabIndex={-1} aria-label={title} data-resting={resting || undefined} onClick={() => stepPhase(by)}>
        {by === 1 ? '›' : '‹'}
      </Button>
    </Tooltip>
  )
}

/** The keys of the picker where the names do not fit: the same as the kit's `Segmented` has. True when the key was one of them. */
function stepByKey(key: string, phases: readonly Phase[]): boolean {
  if (key === 'ArrowRight' || key === 'ArrowDown') stepPhase(1)
  else if (key === 'ArrowLeft' || key === 'ArrowUp') stepPhase(-1)
  else if (key === 'Home') showPhase(phases[0].id)
  else if (key === 'End') showPhase(phases[phases.length - 1].id)
  else return false
  return true
}
