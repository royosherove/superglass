import { Pin, Plus, X } from 'lucide-react'
import { useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { commandUnavailable } from '../../commands/meta'
import { formatChord, getCommand, isEnabled, runCommand } from '../../commands/registry'
import { hasOtherTabs, namesOnStrip, TABS_WITH_A_KEY } from '../../docTabs/tabs'
import type { Tab } from '../../docTabs/tabs'
import { closeLabel, goesToIt, KEPT, landingRule, PINNED, STRIP_KEYS, STRIP_NAME, TAB_MENU, TITLE } from '../../docTabs/words'
import { tabSaid } from '../../flags/words'
import { useKeeping } from '../../persistence/status'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { flagCount, useFlags } from '../../store/flags'
import { useUI } from '../../store/uiStore'
import { ContextMenu, Tooltip } from '../kit'
import type { Box } from '../kit/placement'
import { boxOf } from '../kit/useFloating'
import { goToId, MOD_KEY, TABS } from './commands'
import './docTabs.css'
import { FlagPlate } from './FlagPlate'
import { keepNextDeleteOut } from './lastDelete'
import { closeTab, keptOnPageOnly } from './openTabs'
import { useDocTabs } from './store'
import type { Kept } from './store'
import { bringToFront } from './swap'
import { tabMenuItems } from './tabMenu'
import { hasChangesToLose } from './taken'

/**
 * The strip of the diagrams that are open, under the top bar in the classic UI and under the top line in the
 * simple UI. It stands with one diagram open too, so that the tabs are in sight before a second is made:
 * then it holds that one tab and "+".
 *
 * Cards, not the views' tabs: no icon, no accent underline. In a tab: a dot where the diagram has changes the
 * tabs keep (`hasChangesToLose`, the keeper's own rule, for the tab in front as for the others; in the warning
 * colour where they are in the page's memory alone), its name, on a tab that is not in front the number of
 * changes by others that are still flagged in its diagram (./FlagPlate.tsx; in front the count on the stage says
 * it), and beside it a cross, which the only tab does not have (the last tab never closes); after the last tab, "+".
 * A pinned tab is as wide as a tab at its narrowest, shows the sign of a pin before its name and has no cross.
 * The dot and the number are drawn; a screen reader is given the tooltip's sentences of where the diagram is
 * kept and of how many changes are flagged.
 *
 * A press by the pointer never takes the keyboard: Delete and the arrows stay the selected shape's. Reached by
 * the keyboard the strip is one Tab stop: Left and Right go to the next tab (and to "+"), Delete closes: one press, one tab,
 * and where that leaves the one tab that never closes, the keyboard is the stage's again and the same hand's
 * next Delete deletes no shape (./lastDelete.ts).
 *
 * A right click on a tab opens that tab's menu (./tabMenu.ts) under it, and the tab stays where it is. With the
 * keyboard on a tab the keys that open the stage's right-click menu open it: they ask what has the keyboard first.
 */

/** What the strip shows of one tab. */
interface Shown {
  tab: Tab
  name: string
  /** `'none'`, `'changes'` (not saved to a file, kept by the browser) or `'pageOnly'` (kept until the page goes). */
  mark: 'none' | 'changes' | 'pageOnly'
  kept: string
  /** How many changes by others are still flagged in its diagram; always 0 for the tab in front. */
  flags: number
}

export function ofKept(kept: Kept): Pick<Shown, 'mark' | 'kept'> {
  if (kept.workspace !== null) return { mark: 'none', kept: KEPT.workspace }
  if (!hasChangesToLose(kept)) return { mark: 'none', kept: KEPT.noChanges }
  return keptOnPageOnly(kept) ? { mark: 'pageOnly', kept: KEPT.pageOnly } : { mark: 'changes', kept: KEPT.onList }
}

/** Where a key moves the keyboard on the strip, from the stop `at` of `last + 1` stops ("+" is the last); null for any other key. */
function stopAfter(key: string, at: number, last: number): number | null {
  if (key === 'ArrowRight') return Math.min(at + 1, last)
  if (key === 'ArrowLeft') return Math.max(at - 1, 0)
  if (key === 'Home') return 0
  return key === 'End' ? last : null
}

/** A press on "+": a new tab, or where none can be made the reason, said once (a greyed "+" still answers a press). */
function pressNew(): void {
  const why = commandUnavailable(TABS.new)
  if (!runCommand(TABS.new) && why) useUI.getState().toast(`${why}.`)
}

/** Keeps the keyboard where it is at a pointer's press: the stage's keys stay the stage's. */
const keepFocus = (event: MouseEvent): void => event.preventDefault()

export function DocTabs() {
  const { strip, kept } = useDocTabs()
  const frontName = useDoc((s) => s.doc.name)
  const frontHasChanges = useDoc(hasChangesToLose)
  const linked = useRemote((s) => s.documentId !== null)
  // Read so that a tab's mark follows the list of recent diagrams as it changes.
  useKeeping((s) => s.recent)
  const runs = useFlags((s) => s.runs)
  const stops = useRef<Array<HTMLButtonElement | null>>([])
  const [menu, setMenu] = useState<{ key: string; x: number; y: number; tab: Box | null } | null>(null)

  const names = namesOnStrip(strip.tabs.map((tab) => (tab.key === strip.front ? frontName : (kept[tab.key]?.doc.name ?? ''))))
  const shown: Shown[] = strip.tabs.map((tab, i) => {
    if (tab.key !== strip.front && kept[tab.key]) return { tab, name: names[i], ...ofKept(kept[tab.key]), flags: flagCount(runs, kept[tab.key].doc.id) }
    if (linked) return { tab, name: names[i], mark: 'none', kept: KEPT.workspace, flags: 0 }
    return { tab, name: names[i], mark: frontHasChanges ? 'changes' : 'none', kept: frontHasChanges ? KEPT.inFront : KEPT.noChanges, flags: 0 }
  })
  const closes = hasOtherTabs(strip)
  const newTab = getCommand(TABS.new)
  const canMakeOne = newTab !== undefined && isEnabled(newTab)

  /** Left and Right walk the tabs and "+", which is the last stop; a tab that is walked to is shown. */
  const onKeyDown = (event: KeyboardEvent, at: number): void => {
    const last = shown.length
    const to = stopAfter(event.key, at, last)
    if (to !== null) {
      event.preventDefault()
      stops.current[to]?.focus()
      if (to < last) void bringToFront(shown[to].tab.key)
      return
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && at < last) {
      event.preventDefault()
      // One press closes one tab: what the keyboard repeats of a key that is held closes no second.
      if (event.repeat) return
      void closeTab(shown[at].tab.key).then(() => {
        if (!hasOtherTabs(useDocTabs.getState().strip)) keepNextDeleteOut()
        else stops.current.find((stop) => stop?.getAttribute('aria-selected') === 'true')?.focus()
      })
    }
  }

  return (
    <div className="doc-tabs" role="tablist" aria-label={STRIP_NAME}>
      {shown.map(({ tab, name, mark, kept: keptWhere, flags }, i) => {
        const inFront = tab.key === strip.front
        const pinned = tab.pinned === true
        const where = pinned ? `${keptWhere} ${PINNED}` : keptWhere
        const flagged = flags > 0 ? tabSaid(flags) : ''
        const key = i < TABS_WITH_A_KEY ? getCommand(goToId(i + 1))?.keys?.[0] : undefined
        return (
          <div
            key={tab.key}
            className="doc-tabs__tab"
            data-front={inFront || undefined}
            data-pinned={pinned || undefined}
            onContextMenu={(event) => {
              event.preventDefault()
              setMenu({ key: tab.key, x: event.clientX, y: event.clientY, tab: boxOf(event.currentTarget) })
            }}
          >
            <Tooltip
              side="bottom"
              content={
                <span className="doc-tabs__tip">
                  <strong>{name}</strong>
                  <span>{where}</span>
                  {flagged && <span>{flagged}</span>}
                  <span>{[key && !inFront ? goesToIt(formatChord(key)) : '', STRIP_KEYS].filter(Boolean).join(' ')}</span>
                </span>
              }
            >
              <button
                ref={(el) => {
                  stops.current[i] = el
                }}
                type="button"
                role="tab"
                className="doc-tabs__name"
                aria-selected={inFront}
                aria-description={flagged ? `${where} ${flagged}` : where}
                tabIndex={inFront ? 0 : -1}
                onMouseDown={keepFocus}
                onClick={() => void bringToFront(tab.key)}
                onAuxClick={(event) => {
                  if (event.button === 1) void closeTab(tab.key)
                }}
                onKeyDown={(event) => onKeyDown(event, i)}
              >
                {pinned && <Pin className="doc-tabs__pin" size={12} aria-hidden="true" />}
                {mark !== 'none' && <span className="doc-tabs__dot" data-mark={mark} aria-hidden="true" />}
                <span className="doc-tabs__label">{name}</span>
                {flags > 0 && <FlagPlate count={flags} />}
              </button>
            </Tooltip>
            {closes && !pinned && (
              <button
                type="button"
                className="doc-tabs__close"
                aria-label={closeLabel(name)}
                title={closeLabel(name)}
                tabIndex={-1}
                onMouseDown={keepFocus}
                onClick={() => void closeTab(tab.key)}
              >
                <X size={12} aria-hidden="true" />
              </button>
            )}
          </div>
        )
      })}
      <Tooltip
        side="bottom"
        shortcut={newTab?.keys?.[0]}
        content={
          <span className="doc-tabs__tip">
            <strong>{TITLE.new}</strong>
            <span>{canMakeOne ? landingRule(MOD_KEY) : `${commandUnavailable(TABS.new) ?? ''}.`}</span>
          </span>
        }
      >
        <button
          ref={(el) => {
            stops.current[shown.length] = el
          }}
          type="button"
          className="doc-tabs__new"
          aria-label={TITLE.new}
          aria-disabled={!canMakeOne}
          tabIndex={-1}
          onMouseDown={keepFocus}
          onClick={pressNew}
          onKeyDown={(event) => onKeyDown(event, shown.length)}
        >
          <Plus size={14} aria-hidden="true" />
        </button>
      </Tooltip>
      <ContextMenu items={menu ? tabMenuItems(menu.key) : []} position={menu} onClose={() => setMenu(null)} label={TAB_MENU.name} clearOf={menu?.tab} />
    </div>
  )
}
