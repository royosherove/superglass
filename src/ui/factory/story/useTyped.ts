import { useEffect, useRef, useState } from 'react'
import { scenariosOf } from '../../../model/factory'
import type { ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { WordsFieldProps } from './StoryHeader'

/**
 * A value of the scenario in hand that is typed over: what the field shows meanwhile, and what Enter, leaving
 * and Escape do. `scenario`: the one the words are typed for. When the head goes while words are still being
 * typed because another change removed that scenario (an agent, an undo: 5.6), the field closes with it, the
 * words are written nowhere and a toast says so, in the sentence Simulate has for the same case. A scenario
 * that is still there was put aside by somebody's choice of another: nothing is said. `onTyped` (optional) hears
 * the words at each key, and null once they are kept or dropped, or the field is gone.
 */
export function useTyped(value: string, write: (text: string) => void, scenario: ID, onTyped?: (text: string | null) => void): Pick<WordsFieldProps, 'value' | 'onChange' | 'onDone' | 'onCancel'> {
  const [typed, setTyped] = useState<string | null>(null)
  /** What was typed, as the handlers of this very moment see it (leaving follows a key in the same breath). */
  const latest = useRef<string | null>(null)
  const set = (text: string | null): void => {
    latest.current = text
    setTyped(text)
    onTyped?.(text)
  }
  /** The scenario the field was last shown for: the one its words are typed for when the head goes. */
  const typedFor = useRef(scenario)
  /** Who hears what is typed, as the field was last shown. */
  const heard = useRef(onTyped)
  useEffect(() => {
    typedFor.current = scenario
    heard.current = onTyped
  })
  useEffect(
    () => () => {
      if (latest.current === null) return
      // The field goes with words still in it: nothing is typed any more.
      heard.current?.(null)
      const gone = typedFor.current
      if (scenariosOf(useDoc.getState().doc).some((one) => one.id === gone)) return
      useUI.getState().toast('The scenario you were writing was removed by another change.')
    },
    [],
  )
  return {
    value: typed ?? value,
    onChange: set,
    onDone: () => {
      const text = latest.current
      if (text === null) return
      set(null)
      if (text !== value) write(text)
    },
    onCancel: () => set(null),
  }
}
