import { ChevronDown } from 'lucide-react'
import { sameName } from '../../model/shapeFilter'
import { READY_STATES } from '../../model/shapeState'
import { MenuButton } from '../kit'
import type { MenuItem } from '../kit'
import { NO_STATE, READY_STATES_BUTTON } from './stateWords'

interface ReadyStatesProps {
  /** The state of each shape that the list stands for, undefined for a shape with none. */
  states: readonly (string | undefined)[]
  /** A row was pressed: its ready state, or nothing for the row "None". */
  onPick: (word?: string) => void
  /** Whether the list begins with the row "None". */
  none: boolean
}

/**
 * The list of the ready states, at the end of the field of a state: one button that opens the ready states,
 * after the row "None" where the caller offers it. The row in use is ticked: the one that every shape says, in
 * any capitals. The row "State" of the properties panel and the hand of a step in the Story tab both mount it.
 */
export function ReadyStates({ states, onPick, none }: ReadyStatesProps) {
  const allSay = (word?: string) => states.every((state) => (word === undefined ? state === undefined : state !== undefined && sameName(state, word)))
  const offer = (label: string, word?: string): MenuItem => ({ id: label, label, checked: allSay(word), onSelect: () => onPick(word) })
  return <MenuButton label={READY_STATES_BUTTON} icon={<ChevronDown />} size="sm" align="end" items={() => [...(none ? [offer(NO_STATE)] : []), ...READY_STATES.map((word) => offer(word, word))]} />
}
