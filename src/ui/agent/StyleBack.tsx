import { useState } from 'react'
import { agentApi } from '../../remote/agent'
import { useUI } from '../../store/uiStore'
import { Button } from '../kit'
import { PUT_BACK, STYLE_IS_BACK, WAS_PUT_BACK } from '../settings/agentStyleWords'

/** The turn a change of the style guide was made in, as the server names both. */
export interface StyleTurn {
  chatId: string
  turn: string
}

/**
 * "Put back" beside a turn's change of the person's style guide: one press has the server make it what it was
 * before that turn. What the server answers is said in the app's voice: that it is back, or why it is not
 * (the person changed it since; the server was started anew and knows no more what it was).
 */
export function PutBackStyle({ chatId, turn }: StyleTurn) {
  const [state, setState] = useState<'there' | 'asking' | 'back'>('there')
  const putBack = (): void => {
    if (state !== 'there') return
    setState('asking')
    agentApi.putStyleBack(chatId, turn).then(
      () => {
        setState('back')
        useUI.getState().toast(STYLE_IS_BACK, 'info')
      },
      (error: unknown) => {
        setState('there')
        useUI.getState().toast(error instanceof Error ? error.message : String(error), 'error')
      },
    )
  }
  // Greyed and not switched off: a button that is switched off under the hand drops the keyboard to the page.
  return (
    <Button size="sm" variant="ghost" data-agent-style-back="" aria-disabled={state !== 'there' || undefined} onClick={putBack}>
      {state === 'back' ? WAS_PUT_BACK : PUT_BACK}
    </Button>
  )
}
