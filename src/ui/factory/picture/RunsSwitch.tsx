import { Switch } from '../../kit'
import { setRunsAsFactory, useNotMeantToRun } from './actions'
import { SWITCH, SWITCH_OFF, SWITCH_ON } from './words'
import './picture.css'

/** The switch of the Design tab, beside "Check the factory": the drawing runs as a factory, or is a picture and rests. */
export function RunsSwitch() {
  const rests = useNotMeantToRun()
  return (
    <div className="factory-runs" data-testid="factory-runs">
      <Switch checked={!rests} onChange={setRunsAsFactory} label={SWITCH} />
      <p className="factory-runs__note">{rests ? SWITCH_OFF : SWITCH_ON}</p>
    </div>
  )
}
