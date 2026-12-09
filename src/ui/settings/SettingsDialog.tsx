import { useEffect, useId, useState, useSyncExternalStore } from 'react'
import { useUI } from '../../store/uiStore'
import { saidInUse } from '../chrome/leanPlace'
import { Button, Dialog, TabPanel, Tabs } from '../kit'
import { tabbables } from '../kit/focus'
import { askedPart, forgetAskedPart } from './openAt'
import { PacksTab } from './PacksTab'
import { allAtDefaults, onAnyChange, resetAll, SETTINGS_PARTS } from './parts'
import { holdsParts, PACKS_TAB, SETTINGS_TABS, tabOf } from './tabs'
import type { SettingsTabId } from './tabs'
import { DEFAULTS_ARE_BACK, DONE, DRAWINGS_OWN_LOOK, RESET, SETTINGS } from './words'
import './settings.css'

/**
 * The dialog's foot: the reset of every part, greyed while nothing differs from the defaults, and the way out.
 * The reset and its line are drawn only where `resets` says that the tab that shows holds a part. The line is
 * empty until a press on the reset has brought the defaults back.
 */
function Foot({ resets, onDone }: { resets: boolean; onDone: () => void }) {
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
      {resets && (
        <>
          <span className="settings__defaults" role="status" aria-live="polite">
            {atDefaults && wasReset && DEFAULTS_ARE_BACK}
          </span>
          {/* Greyed and not switched off: a button that is switched off under the hand drops the keyboard to the page. */}
          <Button aria-disabled={atDefaults || undefined} onClick={reset}>
            {RESET}
          </Button>
        </>
      )}
      <Button variant="primary" onClick={onDone}>
        {DONE}
      </Button>
    </>
  )
}

/** The tab whose last line says where a drawing's own look is set: what a person may look for among these parts. */
const ENDS_WITH_DRAWINGS_LOOK: SettingsTabId = 'look'

/**
 * The dialog while it is open: the strip of tabs and, under it, the parts of each tab (./tabs.ts), each part
 * under its heading. It is drawn anew whenever the dialog opens: the tab of the part that Settings was asked to
 * open at shows (./openAt.ts), else the first. Every part stays in the page while another tab shows, so that it
 * keeps what was typed into it and what it has read; a tab that does not show takes no room and no key. The tab
 * of the icon packs is rows of words with a fold among them: its panel is itself a stop of the Tab key, so that
 * the keys that scroll have somewhere to work. The foot follows the tab that shows. No sentence stands under
 * the title: the one line that is no part's own ends a tab, in the words of the interface in use.
 */
function Opened({ onClose }: { onClose: () => void }) {
  const strip = useId()
  const [shown, setShown] = useState(() => tabOf(askedPart() ?? '') ?? SETTINGS_TABS[0].id)
  return (
    <Dialog open onClose={onClose} title={SETTINGS} width={600} className="settings" footer={<Foot resets={holdsParts(shown)} onDone={onClose} />}>
      <Tabs id={strip} value={shown} tabs={SETTINGS_TABS.map(({ id, title }) => ({ value: id, label: title }))} onChange={setShown} aria-label={SETTINGS} />
      {SETTINGS_TABS.map((tab) => (
        <TabPanel key={tab.id} tabs={strip} value={tab.id} hidden={tab.id !== shown} className="settings__panel" tabIndex={tab.id === PACKS_TAB ? 0 : undefined}>
          {tab.id === PACKS_TAB && <PacksTab shown={shown === PACKS_TAB} />}
          {tab.parts
            .flatMap((part) => SETTINGS_PARTS.filter(({ id }) => id === part))
            .map(({ id, title, Body }) => (
              <section key={id} className="settings__part" aria-label={title} data-settings-part={id}>
                <h3 className="settings__part-head">{title}</h3>
                <Body />
              </section>
            ))}
          {tab.id === ENDS_WITH_DRAWINGS_LOOK && <p className="settings__flag-whose">{saidInUse(DRAWINGS_OWN_LOOK)}</p>}
        </TabPanel>
      ))}
    </Dialog>
  )
}

/**
 * The dialog "Settings" (opened by Cmd+, as in other apps): the app's one place for a
 * person's own choices, which this browser keeps and no drawing carries. Its parts (./parts.ts) stand on three
 * tabs and a fourth shows the icon packs; the dialog is as tall on each. A choice holds at once, so the foot has
 * no "Save": "Reset to defaults" brings every part's defaults back, and "Done" closes.
 */
export function SettingsDialog() {
  const open = useUI((s) => s.dialog === 'settings')
  const close = (): void => useUI.getState().openDialog(null)
  // The keyboard starts on a row, not on the strip of tabs: on the first row of the part that Settings was asked to
  // open at (./openAt.ts), which comes to the top of its tab, else of the tab that shows. The dialog's own opening
  // focus is set by a child's effect, so this one runs after it.
  useEffect(() => {
    if (!open) return forgetAskedPart()
    const asked = document.querySelector<HTMLElement>(`[data-settings-part="${askedPart()}"]`)
    asked?.scrollIntoView({ block: 'start' })
    const opensAt = asked ?? document.querySelector<HTMLElement>('.settings__panel:not([hidden])')
    if (opensAt) tabbables(opensAt)[0]?.focus({ preventScroll: true })
  }, [open])
  return open ? <Opened onClose={close} /> : null
}
