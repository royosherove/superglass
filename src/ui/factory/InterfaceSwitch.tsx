import { Factory, Shapes } from 'lucide-react'
import { useUI } from '../../store/uiStore'
import type { AppMode } from '../../store/uiStore'
import { Segmented } from '../kit'
import { runOr, useShellCommand } from './useShellCommand'
import './factory.css'

const COMMAND: Record<AppMode, string> = { factory: 'factory.interface.factory', basic: 'factory.interface.basic' }

/**
 * The switch between the two interfaces, for the top bar (docs/design/ai-factory-core.md, 1.3): "AI factory" and
 * "Basic". It shows `useUI.appMode` and changes it through the `factory.interface.*` commands, so whatever else
 * they do (stopping what plays on the side being left) always happens.
 *
 * In a top bar too narrow for both words it keeps its two icons (factory.css); the words stay its buttons' names.
 */
export function InterfaceSwitch() {
  const appMode = useUI((s) => s.appMode)
  const factory = useShellCommand(COMMAND.factory)
  const basic = useShellCommand(COMMAND.basic)

  return (
    <Segmented<AppMode>
      className="factory-interface"
      aria-label="Interface"
      value={appMode}
      onChange={(mode) => runOr(COMMAND[mode], () => useUI.getState().setAppMode(mode))}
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
          title: 'Basic: plain diagramming, with data flow',
          shortcut: basic.chord,
          disabled: appMode !== 'basic' && !basic.enabled,
        },
      ]}
    />
  )
}
