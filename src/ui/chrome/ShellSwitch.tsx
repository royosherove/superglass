import { useCallback, useRef } from 'react'
import type { RefCallback } from 'react'
import { runCommand } from '../../commands/registry'
import { SHELL_FULL, SHELL_LEAN } from '../../commands/shellSwitch'
import { TO_CLASSIC_SAYS, TO_CLASSIC_SHORT, TO_SIMPLE_SAYS, TO_SIMPLE_SHORT } from '../../factory/words/shellSwitch'
import { asSentence } from '../../model/shapeWords'
import { useLeanInUse } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { useShellCommand } from '../factory/useShellCommand'
import { Button, Tooltip } from '../kit'
import { SWITCH, SWITCH_WORDS } from './pairFit'
import './shellSwitch.css'

/** Whether the keyboard was on the switch that has just left the page: so only within the drawing in which it left. */
let keyboardLeftWithIt = false

/**
 * The keyboard stays on the switch through a switch: a ref for its button. The bar the switch stands in leaves
 * the page when the other bar takes the cell, and the keyboard would fall to the page with it: a person who went
 * there by Enter could not go back by Enter. So a switch that leaves notes whether the keyboard was on it, and
 * the switch that comes in the same drawing takes it. One that comes later takes nothing, and a pointer's press
 * leaves the keyboard where it was.
 */
function useKeyboardStays(): RefCallback<HTMLButtonElement> {
  const button = useRef<HTMLButtonElement | null>(null)
  return useCallback((now: HTMLButtonElement | null) => {
    if (now) {
      if (keyboardLeftWithIt) now.focus()
      keyboardLeftWithIt = false
    } else if (document.activeElement === button.current) {
      keyboardLeftWithIt = true
      queueMicrotask(() => {
        keyboardLeftWithIt = false
      })
    }
    button.current = now
  }, [])
}

/**
 * The switch between the advanced UI and the simple one (UI-v2), in the status bar directly before the pair
 * "A− A+": one button that says what a press does, in the title of the command that it runs, and says more at
 * a rest. Where its bar is short of room it reads its short words, the name of the interface a press goes to:
 * both wordings are in the button, the whole words as its text and its name, and the bar's own rule says which
 * is drawn (./pairFit.ts; in the simple UI the foot line's forms). The classic bar draws one and the simple UI's foot line one
 * of its own (../lean/FootLine.tsx), at the same place: the foot line's takes the classic bar's place in one
 * drawing when the simple UI's lines have come, and the classic bar's comes back with its bar. So a pointer at
 * rest on it has the way back under it, a double press is one switch, and the keyboard that was on the one that
 * left is on the one that came. What it runs is the command of the other interface. Where that command cannot
 * run (a tutorial, which is laid out for the classic UI) it stays, greyed for a person and not disabled for the
 * browser, so that a resting pointer still reaches it: its name then says why, and a press says the reason once
 * and does nothing else. No button while no command is registered. Whether the bar has room for it is the bar's
 * own rule (./pairFit.ts).
 */
export function ShellSwitch() {
  // The choice is no store, and a command's `enabled` is asked again only when a store changes: the button follows the choice itself.
  const lean = useLeanInUse()
  const command = lean ? SHELL_FULL : SHELL_LEAN
  const { registered, title, enabled, unavailable } = useShellCommand(command)
  const keyboardStays = useKeyboardStays()
  if (!registered || !title) return null
  const why = !enabled && unavailable ? `${title}. ${asSentence(unavailable)}` : null
  return (
    <Tooltip content={why ?? (lean ? TO_CLASSIC_SAYS : TO_SIMPLE_SAYS)}>
      <Button
        ref={keyboardStays}
        size="sm"
        className={SWITCH}
        aria-label={why ?? title}
        aria-disabled={!enabled || undefined}
        data-command={command}
        onClick={(event) => {
          // The two words stand under one resting pointer: the second press of a double press would undo the first.
          if (event.detail > 1) return
          if (!runCommand(command) && unavailable) useUI.getState().toast(asSentence(unavailable))
        }}
      >
        <span className={SWITCH_WORDS.both} data-short={lean ? TO_CLASSIC_SHORT : TO_SIMPLE_SHORT}>
          <span className={SWITCH_WORDS.whole}>{title}</span>
        </span>
      </Button>
    </Tooltip>
  )
}
