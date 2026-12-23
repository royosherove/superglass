import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { MouseEvent } from 'react'
import { useDoc } from '../../store/docStore'
import { useLeanInUse } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { saidInUse } from '../chrome/leanPlace'
import { Button, cx, Dialog, TabPanel, Tabs } from '../kit'
import { FieldContext } from '../kit/fieldContext'
import { tabbables } from '../kit/focus'
import { CLOSE_WITHOUT, GO_BACK } from '../shapeOptions/words'
import { ASKS_CLASS, useClosingKept } from './closingKept'
import type { ClosingKept } from './closingKept'
import { closedLine } from './closedLine'
import { FoldLine, FoldRows, FoldSays } from './Fold'
import { askedPart, askedTab, forgetAskedPart } from './openAt'
import { PacksTab } from './PacksTab'
import type { SettingsPart } from './part'
import { onPartsChange, partsAtDefaults, partsSayUnusual, partsThere, resetParts } from './parts'
import { PACKS_TAB, resetLeaves, resetReaches, SETTINGS_TABS } from './tabs'
import type { PartsBehindHeading, SettingsTabId } from './tabs'
import { BACK_EXCEPT_DRAWING, DEFAULTS_ARE_BACK, DONE, DRAWINGS_OWN_LOOK, NOT_RESET, RESET, SETTINGS } from './words'
import './settings.css'

/**
 * The dialog's foot: the reset of the tab that shows, greyed while none of that tab's parts differs from its
 * defaults, and the way out. `resets` names the parts that the reset brings back (./tabs.ts): where it names
 * none, the reset and its line are not drawn. The line is empty until a press on the reset has brought the
 * defaults back; while a choice that the reset leaves (`leaves`) is not the usual one, the line says that too,
 * and follows the drawing that keeps the choice. The dialog draws a foot anew for each tab, so what one tab's foot says never stands on another.
 * Above the buttons, on a line of its own, stands what a closing waits for or asks (./closingKept.ts): that
 * the style guide is read or the typed text is being kept, or the question over a field that does not take its words, with its two
 * answers. The line is in the page only while it says something.
 */
function Foot({ resets, leaves, closing: { leave, question, waitsFor, goBack }, onCloseWithout }: { resets: readonly string[]; leaves: readonly string[]; closing: ClosingKept; onCloseWithout: () => void }) {
  const onChange = useCallback((reader: () => void) => onPartsChange(resets, reader), [resets])
  const atDefaults = useSyncExternalStore(onChange, () => partsAtDefaults(resets))
  const leftUnusual = useSyncExternalStore(useDoc.subscribe, () => partsSayUnusual(leaves))
  /** True from a press on the reset until the next choice: what the greyed button's line says to who cannot see it. */
  const [wasReset, setWasReset] = useState(false)
  // A choice made after the reset ends its sentence: defaults a person then picks by hand were not brought back by it.
  useEffect(() => onChange(() => setWasReset(false)), [onChange])
  const reset = (): void => {
    if (atDefaults) return
    // In this order: the reset is itself a change, and its sentence is said after that change is told.
    resetParts(resets)
    setWasReset(true)
  }
  return (
    <>
      {(question || waitsFor) && (
        <span className={ASKS_CLASS} role="alert">
          {question ? (
            <>
              {question}
              <span className="settings__answers">
                <Button size="sm" variant="primary" onClick={goBack}>
                  {GO_BACK}
                </Button>
                <Button size="sm" onClick={onCloseWithout}>
                  {CLOSE_WITHOUT}
                </Button>
              </span>
            </>
          ) : (
            waitsFor
          )}
        </span>
      )}
      {resets.length > 0 && (
        <>
          <span className="settings__defaults" role="status" aria-live="polite">
            {atDefaults && wasReset && (leftUnusual ? BACK_EXCEPT_DRAWING : DEFAULTS_ARE_BACK)}
          </span>
          {/* Greyed and not switched off: a button that is switched off under the hand drops the keyboard to the page. */}
          <Button aria-disabled={atDefaults || undefined} onClick={reset}>
            {RESET}
          </Button>
        </>
      )}
      <Button variant={question ? 'default' : 'primary'} onClick={leave}>
        {DONE}
      </Button>
    </>
  )
}

/** The parts with these ids that are there in the interface in use, in the order of the ids. */
const partsBy = (ids: readonly string[]): SettingsPart[] => ids.flatMap((part) => partsThere().filter(({ id }) => id === part))

/**
 * What stands behind a heading whose line is a fold, the rows of a part or the parts of a tab's heading alike:
 * whether it shows, the section that it opens in, and the press on the heading's line. Each opens and closes
 * alone. What opens comes into sight, and what closes under the keyboard hands it to the heading's line.
 * While it is closed the line says the values of the parts behind it, by these ids, as one line
 * (./closedLine.ts): `closedSays`, with its id in the page and the line's button for a press on the words; empty while
 * the line is open, where its rows say the values, and where no part behind it says one. The words follow a
 * choice of those parts and the drawing itself, which keeps some of the values and changes by Undo, by an
 * agent and when another drawing opens.
 */
function useBehindHeading(rows: string, openAtFirst: boolean, parts: readonly string[]) {
  const [open, setOpen] = useState(openAtFirst)
  const section = useRef<HTMLElement>(null)
  const line = useRef<HTMLButtonElement>(null)
  const hear = useCallback(
    (reader: () => void) => {
      const ends = [onPartsChange(parts, reader), useDoc.subscribe(reader)]
      return () => ends.forEach((end) => end())
    },
    [parts],
  )
  const said = useSyncExternalStore(hear, () => closedLine(partsBy(parts).flatMap((part) => part.closedSays?.() ?? [])))
  // Rows that open under the lower edge of the tab are brought into sight: a press that showed nothing would look like no press.
  useEffect(() => {
    if (open) section.current?.scrollIntoView({ block: 'nearest' })
  }, [open])
  const press = ({ currentTarget }: MouseEvent<HTMLButtonElement>): void => {
    // Closed under the keyboard, the line takes the keyboard: a row that is hidden cannot keep it.
    if (document.getElementById(rows)?.contains(document.activeElement)) currentTarget.focus()
    setOpen(!open)
  }
  const show = useCallback(() => setOpen(true), [])
  return { open, section, press, show, line, closedSays: open ? '' : said, saysId: `${rows}-says` }
}

/**
 * One part as its tab draws it: its heading, what the part says beside the heading, and its rows. Where the rows
 * stand behind the heading (`folds`), the heading is the line of a fold: a button in the heading, so that it
 * stays a heading to a screen reader. Such a part is closed as the dialog is drawn, but for the part that
 * Settings was asked to open at (./openAt.ts). What the part's own choice stands in beside the heading is outside
 * the button: a press on it does not open the rows. What a closed line says of its values stands there too, and a
 * press on those words is a press on the line (./Fold.tsx). Rows that say what a person must not miss open by themselves (`onMustShow`), and
 * the heading does not close over them while they say it (`mustShow`).
 */
function Part({ part: { id, title, Beside, Body, folds = false, mustShow, onMustShow }, strip }: { part: SettingsPart; strip: string }) {
  const head = `${strip}-head-${id}`
  const rows = `${strip}-rows-${id}`
  const { open, section, press, show, line, closedSays, saysId } = useBehindHeading(rows, folds && (askedPart() === id || (mustShow?.() ?? false)), useMemo(() => (folds ? [id] : []), [folds, id]))
  useEffect(() => onMustShow?.(show), [onMustShow, show])
  return (
    <section ref={section} className="settings__part" aria-label={title} data-settings-part={id}>
      {Beside || folds ? (
        <div className="settings__part-line">
          <h3 id={head} className="settings__part-head">
            {folds ? (
              <FoldLine ref={line} open={open} rows={rows} says={closedSays ? saysId : undefined} onPress={(pressed) => !(open && mustShow?.()) && press(pressed)}>
                {title}
              </FoldLine>
            ) : (
              title
            )}
          </h3>
          {closedSays && (
            <FoldSays id={saysId} line={line}>
              {closedSays}
            </FoldSays>
          )}
          {Beside && (
            // A control of the kit on the heading's line is named by the heading, as a row's control is by the row's name.
            <FieldContext value={{ labelId: head }}>
              <Beside />
            </FieldContext>
          )}
        </div>
      ) : (
        <h3 className="settings__part-head">{title}</h3>
      )}
      {folds ? (
        <FoldRows id={rows} open={open}>
          <Body />
        </FoldRows>
      ) : (
        <Body />
      )}
    </section>
  )
}

/** The parts with these ids that are there in the interface in use, in the order of the ids, each as its tab draws it. */
const partsDrawn = (ids: readonly string[], strip: string) => partsBy(ids).map((part) => <Part key={part.id} part={part} strip={strip} />)

/**
 * A heading of a tab with parts behind it (./tabs.ts), drawn as a part whose rows fold: the heading is the line
 * that opens and closes them, with what its parts say of their values beside it while it is closed. Where the
 * reset of the tab leaves its parts, the line says so right after the heading, closed and open. The parts are closed as the dialog is drawn, unless
 * Settings was asked to open at the heading or at one of them (./openAt.ts), and stay in the page while they are hidden. The
 * sentence of the heading, where it has one, is the first line behind it.
 */
function PartsBehind({ line: { id, heading, says, notReset, parts }, strip }: { line: PartsBehindHeading; strip: string }) {
  const rows = useId()
  const noteId = `${rows}-note`
  const asked = askedPart() ?? ''
  const { open, section, press, line, closedSays, saysId } = useBehindHeading(rows, asked === id || parts.includes(asked), parts)
  return (
    <section ref={section} className="settings__part" aria-label={heading} data-settings-heading={id}>
      <div className="settings__part-line">
        <h3 className="settings__part-head">
          <FoldLine ref={line} open={open} rows={rows} says={[notReset && noteId, closedSays && saysId].filter(Boolean).join(' ') || undefined} onPress={press}>
            {heading}
          </FoldLine>
        </h3>
        {notReset && (
          <FoldSays id={noteId} line={line} note>
            {NOT_RESET}
          </FoldSays>
        )}
        {closedSays && (
          <FoldSays id={saysId} line={line}>
            {closedSays}
          </FoldSays>
        )}
      </div>
      <FoldRows id={rows} open={open}>
        {says && <p className="settings__flag-whose">{says}</p>}
        {partsDrawn(parts, strip)}
      </FoldRows>
    </section>
  )
}

/**
 * Puts the keyboard on a row, not on the strip of tabs: on the first stop of the part that Settings was asked to
 * open at (./openAt.ts), which comes to the top of its tab, or on the line of the heading that was, else on the
 * first stop of the tab that shows. The first stop of a part that folds is the line of its heading. A tab whose
 * panel is itself a stop of the Tab key takes the keyboard there: it is rows to read, and the keys that scroll
 * them work at once. It runs as an effect of the dialog's own component (`Opened`), after the opening focus of
 * the kit's dialog, which is a child's effect, each time those effects run: so the keyboard lands here from the
 * drawing and from a field alike, and goes back to where it was when the dialog closes.
 */
function keyboardToItsPlace(): void {
  const asked = document.querySelector<HTMLElement>(`[data-settings-part="${askedPart()}"], [data-settings-heading="${askedPart()}"]`)
  asked?.scrollIntoView({ block: 'start' })
  const opensAt = asked ?? document.querySelector<HTMLElement>('.settings__panel:not([hidden])')
  const firstStop = opensAt?.tabIndex === 0 ? opensAt : opensAt && tabbables(opensAt)[0]
  firstStop?.focus({ preventScroll: true })
}

/** The tab whose last line says what the Design tab holds for a drawing: what a person may look for among these parts. */
const ENDS_WITH_DRAWINGS_LOOK: SettingsTabId = 'look'

/**
 * The dialog while it is open: the strip of tabs and, under it, the lines of each tab (./tabs.ts): each part
 * under its heading, and the parts that a heading of the tab holds behind that heading. It is drawn anew whenever the dialog opens: the tab that was asked for shows, or the tab of
 * the part that was (./openAt.ts), else the first. Every part that is there in the interface in use stays in the
 * page while another tab shows, so that it keeps what was typed into it and what it has read; a tab that does not
 * show takes no room and no key. The tab
 * of the packs is rows of words with a fold among them: its panel is itself a stop of the Tab key, so that
 * the keys that scroll have somewhere to work. The foot is the tab's own: its reset reaches the parts of the tab
 * that shows and no other. No sentence stands under the title: the one line that is no part's own ends a tab, in
 * the words of the interface in use. Every door of the dialog leaves by one way, which keeps what was typed
 * before Settings closes (./closingKept.ts).
 */
function Opened({ onClose }: { onClose: () => void }) {
  const strip = useId()
  const [shown, setShown] = useState(() => askedTab() ?? SETTINGS_TABS[0].id)
  useEffect(keyboardToItsPlace, [])
  // The interface may change under the open dialog: the parts that are there now are drawn, and the foot is laid
  // anew so that it counts, hears and resets those parts and no other.
  const lean = useLeanInUse()
  const closing = useClosingKept(onClose, setShown)
  return (
    <Dialog
      open
      onClose={closing.leave}
      title={SETTINGS}
      width={600}
      className={cx('settings', closing.question && 'settings--asks')}
      footer={<Foot key={`${shown} ${lean}`} resets={resetReaches(shown)} leaves={resetLeaves(shown)} closing={closing} onCloseWithout={onClose} />}
    >
      <Tabs id={strip} value={shown} tabs={SETTINGS_TABS.map(({ id, title }) => ({ value: id, label: title }))} onChange={setShown} aria-label={SETTINGS} />
      {SETTINGS_TABS.map((tab) => (
        <TabPanel key={tab.id} tabs={strip} value={tab.id} hidden={tab.id !== shown} className="settings__panel" tabIndex={tab.id === PACKS_TAB ? 0 : undefined}>
          {tab.id === PACKS_TAB && <PacksTab shown={shown === PACKS_TAB} />}
          {tab.lines.map((line) => (typeof line === 'string' ? partsDrawn([line], strip) : <PartsBehind key={line.heading} line={line} strip={strip} />))}
          {tab.id === ENDS_WITH_DRAWINGS_LOOK && <p className="settings__flag-whose">{saidInUse(DRAWINGS_OWN_LOOK)}</p>}
        </TabPanel>
      ))}
    </Dialog>
  )
}

/**
 * The dialog "Settings" (opened by Cmd+, as in other apps): the app's one place for a
 * person's own choices, which this browser keeps and no drawing carries. Its parts (./parts.ts) stand on three
 * tabs and a fourth shows the packs; the dialog is as tall on each. A choice holds at once, so the foot has
 * no "Save": "Reset this tab to defaults" brings back the defaults of the tab that shows, where that tab has choices to
 * bring back, and "Done" closes.
 */
export function SettingsDialog() {
  const open = useUI((s) => s.dialog === 'settings')
  const close = (): void => useUI.getState().openDialog(null)
  // Closed, it forgets where it was asked to open: the next time it opens where it always does.
  useEffect(() => {
    if (!open) forgetAskedPart()
  }, [open])
  return open ? <Opened onClose={close} /> : null
}
