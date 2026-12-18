import { Button } from '../kit'
import { chordOf } from '../rail/run'
import { OPEN_SETTINGS } from './commands'
import { openSettingsAt } from './openAt'
import { POINTER_PART } from './parts'
import { CHANGE_IN_SETTINGS } from './words'
import './settings.css'

/**
 * One button that leads to Settings from a place that says what Settings sets (the shortcuts sheet's "Mouse"):
 * it opens Settings at the part of the mouse, whose rows show at once, and shows the key that opens Settings.
 */
export function SettingsDoor() {
  return (
    <div className="settings-door">
      <Button size="sm" shortcut={chordOf(OPEN_SETTINGS)} onClick={() => openSettingsAt(POINTER_PART)}>
        {CHANGE_IN_SETTINGS}
      </Button>
    </div>
  )
}
