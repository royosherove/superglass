import { Circle, Factory, Shapes } from 'lucide-react'
import { runCommand } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import type { AppMode } from '../../store/uiStore'
import { Segmented } from '../kit'
import { MODES } from '../modes/words'
import { runOr, useShellCommand } from './useShellCommand'
import './factory.css'

const COMMAND: Record<AppMode, string> = { factory: 'factory.interface.factory', basic: 'factory.interface.basic' }

/** "Record" (src/commands/defs/modes.ts): Basic with its one button on the stage. */
const RECORD = MODES.record.command
/** What the row holds: the two interfaces, and Basic's part Record, which is a part of the row and no interface. */
type Part = AppMode | typeof RECORD

/**
 * The switch between the two interfaces, for the top bar (docs/design/ai-factory-core.md, 1.3): "AI factory" and
 * "Basic", and after them "Record", lit in the place of "Basic" while it is on. It shows `useUI.appMode` and
 * changes it through the `factory.interface.*` commands, so whatever else they do (stopping what plays on the
 * side being left) always happens; Record goes on and off through its own command alone, for the same reason.
 * From AI factory one press on "Record" is both: Basic's command, then Record's.
 *
 * In a top bar too narrow for the words it keeps its icons (factory.css); the words stay its buttons' names.
 */
export function InterfaceSwitch() {
  const appMode = useUI((s) => s.appMode)
  const recordOn = useUI((s) => s.record)
  const factory = useShellCommand(COMMAND.factory)
  const basic = useShellCommand(COMMAND.basic)
  const record = useShellCommand(RECORD)
  // What a press on "Record" runs first: from AI factory the way to Basic, in Basic its own command.
  const toRecord = appMode === 'factory' ? basic : record
  const recordRefused = !recordOn && !toRecord.enabled

  const go = (part: Part): void => {
    if (part === RECORD) {
      // Record is not run where the way to Basic refused.
      if (appMode === 'factory' && !runCommand(COMMAND.basic)) return
      return void runCommand(RECORD)
    }
    // A press on "Basic" with Record on turns Record off; the way to AI factory leaves it by itself.
    if (part === 'basic' && recordOn) return void runCommand(RECORD)
    runOr(COMMAND[part], () => useUI.getState().setAppMode(part))
  }

  return (
    <Segmented<Part>
      className="factory-interface"
      aria-label="Interface"
      value={recordOn ? RECORD : appMode}
      onChange={go}
      options={[
        {
          value: 'factory',
          label: 'AI factory',
          icon: <Factory />,
          title: 'AI factory: build, tell, simulate and observe a factory',
          shortcut: factory.chord,
          // The side you are on is never greyed out, whatever its command says.
          disabled: appMode !== 'factory' && !factory.enabled,
        },
        {
          value: 'basic',
          label: 'Basic',
          icon: <Shapes />,
          shortcut: basic.chord,
          disabled: appMode !== 'basic' && !basic.enabled,
        },
        {
          value: RECORD,
          label: MODES.record.title,
          icon: <Circle fill="currentColor" />,
          // Greyed, it says why at a rest, in the words of the command that refuses.
          title: recordRefused ? toRecord.unavailable : undefined,
          disabled: recordRefused,
        },
      ]}
    />
  )
}
