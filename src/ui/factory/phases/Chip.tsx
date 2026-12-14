import { useRef } from 'react'
import type { MouseEvent } from 'react'
import type { Phase } from '../../../model/types'
import { useUI } from '../../../store/uiStore'
import { Button, keyboardEntry, Tooltip } from '../../kit'
import { pressedByKey, useKeyboardAsked } from '../../phases/keyboardAsked'
import { Picker } from '../../phases/Picker'
import { keyboardOnBar } from '../../phases/store'
import { showWindow } from '../../phases/windowKept'
import { SHOW_PHASES, WINDOW } from '../../phases/words'

/**
 * WHAT STAYS WHILE THE PHASES' WINDOW IS PUT AWAY, in the view's card's place at the top left of the stage, and
 * in another view where a phase holds the stage in the window's own seat at the stage's top (./index.ts): one
 * button whose words say what it does, "Show phases", and the phases' own compact picker ("‹ Pilot, 2 of 3 ›"),
 * so the phases are still stepped with the window away. The keyboard asked onto the phases lands on the picker
 * here ("Next phase" from the list of commands), and its arrows go on from there. The x pressed by a key leaves
 * the keyboard on "Show phases"; that button pressed by a key takes the keyboard with it, onto the window's phases.
 * And the key that moves the keyboard to the next part of the window lands on "Show phases" (`keyboardEntry`).
 */
export function Chip({ phases }: { phases: readonly Phase[] }) {
  const at = useUI((s) => s.phaseAt)
  const chip = useRef<HTMLDivElement>(null)
  useKeyboardAsked(chip)
  return (
    <div ref={chip} className="phv-card phv-chip" data-testid="phases-chip" {...keyboardEntry}>
      <Tooltip content={WINDOW.show.title}>
        <Button size="sm" variant="ghost" aria-label={WINDOW.show.title} onClick={show} data-testid="phases-show">
          {SHOW_PHASES}
        </Button>
      </Tooltip>
      <Picker phases={phases} inHand={phases.find((phase) => phase.id === at)} fits={false} />
    </div>
  )
}

function show(press: MouseEvent): void {
  showWindow()
  if (pressedByKey(press)) keyboardOnBar()
}
