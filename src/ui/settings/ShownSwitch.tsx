import type { Shown } from '../../startEnd/flag/choice'
import { Switch } from '../kit'

interface ShownSwitchProps {
  /** The heading of the part whose thing the switch shows or hides. */
  of: string
  shown: Shown
  onChange: (shown: Shown) => void
}

/**
 * The switch beside a part's heading that shows or hides what the part is about. It is the part's choice
 * "Shown", kept as it always was: on is `always`, off is `never`. Its name is the heading and "shown", so that
 * a screen reader tells it from the heading's own line, which opens the part's rows.
 */
export function ShownSwitch({ of, shown, onChange }: ShownSwitchProps) {
  return <Switch checked={shown === 'always'} onChange={(on) => onChange(on ? 'always' : 'never')} aria-label={`${of}: shown`} />
}
