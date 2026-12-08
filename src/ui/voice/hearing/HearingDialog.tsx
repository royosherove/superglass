import { useUI } from '../../../store/uiStore'
import { Dialog } from '../../kit'
import { HearingRows } from './HearingRows'
import { DIALOG_TITLE, KEYS } from './words'

function OpenHearingDialog() {
  return (
    <Dialog open onClose={() => useUI.getState().openDialog(null)} title={DIALOG_TITLE} width={640} className="hearing-dialog" footer={<p className="hearing__keys">{KEYS}</p>}>
      <HearingRows />
    </Dialog>
  )
}

/** The dialog "How the app hears": mounted only while it is open, so its trial's track cannot outlive it. */
export function HearingDialog() {
  const open = useUI((s) => s.dialog === 'hearing')
  return open ? <OpenHearingDialog /> : null
}
