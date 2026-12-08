import { useEffect, useState, useSyncExternalStore } from 'react'
import { useUI } from '../../store/uiStore'
import { saidInUse } from '../chrome/leanPlace'
import { Button, Dialog } from '../kit'
import { tabbables } from '../kit/focus'
import { askedPart, forgetAskedPart } from './openAt'
import { allAtDefaults, onAnyChange, resetAll, SETTINGS_PARTS } from './parts'
import { DEFAULTS_ARE_BACK, DONE, RESET, SETTINGS, THESE_ARE_THE_DEFAULTS, WHOSE } from './words'
import './settings.css'

/** The dialog's foot: the reset of every part, greyed while nothing differs from the defaults, and the way out. */
function Foot({ onDone }: { onDone: () => void }) {
  const atDefaults = useSyncExternalStore(onAnyChange, allAtDefaults)
  /** True from a press on the reset until the next choice: what the greyed button's line says to who cannot see it. */
  const [wasReset, setWasReset] = useState(false)
  // A choice made after the reset ends its sentence: defaults a person then picks by hand were not brought back by it.
  useEffect(() => onAnyChange(() => setWasReset(false)), [])
  const reset = (): void => {
    if (atDefaults) return
    // In this order: the reset is itself a change, and its sentence is said after that change is told.
    resetAll()
    setWasReset(true)
  }
  return (
    <>
      <span className="settings__defaults" role="status" aria-live="polite">
        {atDefaults && (wasReset ? DEFAULTS_ARE_BACK : THESE_ARE_THE_DEFAULTS)}
      </span>
      {/* Greyed and not switched off: a button that is switched off under the hand drops the keyboard to the page. */}
      <Button aria-disabled={atDefaults || undefined} onClick={reset}>
        {RESET}
      </Button>
      <Button variant="primary" onClick={onDone}>
        {DONE}
      </Button>
    </>
  )
}

/**
 * The dialog "Settings" (opened by Cmd+, as in other apps): the app's one place for a
 * person's own choices, which this browser keeps and no drawing carries. It draws the parts of ./parts.ts one
 * under the other, each under its heading; a choice holds at once, so the foot has no "Save": "Reset to
 * defaults" brings every part's defaults back, and "Done" closes.
 */
export function SettingsDialog() {
  const open = useUI((s) => s.dialog === 'settings')
  const close = (): void => useUI.getState().openDialog(null)
  // Asked to open at a part (./openAt.ts): that part comes to the top and its first row takes the keyboard. The
  // dialog's own opening focus is set by a child's effect, so this one runs after it.
  useEffect(() => {
    if (!open) return forgetAskedPart()
    const section = document.querySelector<HTMLElement>(`[data-settings-part="${askedPart()}"]`)
    if (!section) return
    section.scrollIntoView({ block: 'start' })
    tabbables(section)[0]?.focus({ preventScroll: true })
  }, [open])
  return (
    <Dialog open={open} onClose={close} title={SETTINGS} description={saidInUse(WHOSE)} width={600} className="settings" footer={<Foot onDone={close} />}>
      {SETTINGS_PARTS.map(({ id, title, Body }) => (
        <section key={id} className="settings__part" aria-label={title} data-settings-part={id}>
          <h3 className="settings__part-head">{title}</h3>
          <Body />
        </section>
      ))}
    </Dialog>
  )
}
