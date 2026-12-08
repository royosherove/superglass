import { runCommand } from '../../commands/registry'
import { Button } from '../kit'
import { chordOf } from '../rail/run'
import { OPEN_SETTINGS } from './commands'
import { CHANGE_IN_SETTINGS } from './words'
import './settings.css'

/**
 * One button that leads to Settings from a place that says what Settings sets (the shortcuts sheet's "Mouse"):
 * it runs the command, and shows its key.
 */
export function SettingsDoor() {
  return (
    <div className="settings-door">
      <Button size="sm" shortcut={chordOf(OPEN_SETTINGS)} onClick={() => runCommand(OPEN_SETTINGS)}>
        {CHANGE_IN_SETTINGS}
      </Button>
    </div>
  )
}
