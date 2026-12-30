import { ChevronDown, ChevronLeft, ChevronRight, Pin, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { commandUnavailable } from '../../commands/meta'
import { formatChord, getCommand, isEnabled, liveChord, runCommand } from '../../commands/registry'
import { hasOtherTabs, namesOnStrip, TABS_WITH_A_KEY } from '../../docTabs/tabs'
import type { Tab } from '../../docTabs/tabs'
import { closeLabel, goesToIt, KEPT, landingRule, LIST, PINNED, RENAME_BY_DOUBLE_CLICK, STRIP_KEYS, STRIP_NAME, TAB_MENU, TITLE } from '../../docTabs/words'
import { tabSaid } from '../../flags/words'
import type { ID } from '../../model/types'
import { useKeeping } from '../../persistence/status'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { flagCount, useFlags } from '../../store/flags'
import { useUI } from '../../store/uiStore'
import { DiagramNameField, useDiagramName } from '../chrome/DocumentTitle'
import { DiagramGlyph } from '../inspector/glyphs'
import { ContextMenu, IconButton, Popover, Tooltip } from '../kit'
import type { Box } from '../kit/placement'
import { boxOf } from '../kit/useFloating'
import { goToId, MOD_KEY, TABS } from './commands'
import './docTabs.css'
import { FlagPlate } from './FlagPlate'
import { keepNextDeleteOut } from './lastDelete'
import { OpenTabsList } from './OpenTabsList'
import type { ListedTab } from './OpenTabsList'
import { closeTab, keptOnPageOnly } from './openTabs'
import { closePlace, goToPlace, goToTop, placesOnStrip, tabWalkIsUnderWay } from './placeTabs'
import type { PlaceOnStrip } from './placeTabs'
import { notePlaying } from './playing'
import { drawingsKept } from './remembered'
import { useRolling } from './rolling'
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
 * Where the tabs do not all fit, their row rolls sideways (./rolling.ts) and fades into a small arrow at an end
 * where more of them lie, "+" stays in sight after it, and after "+" stands the one button that is there only then: it opens the
 * list of the open tabs, where one is found by its name (./OpenTabsList.tsx).
 * A pinned tab is as wide as a tab at its narrowest, shows the sign of a pin before its name and has no cross.
 * The dot and the number are drawn; a screen reader is given the tooltip's sentences of where the diagram is
 * kept and of how many changes are flagged.
 *
 * A press by the pointer never takes the keyboard: Delete and the arrows stay the selected shape's. Reached by
 * the keyboard the strip is one Tab stop: Left and Right go to the next tab (and to "+" and the list's button), Delete closes: one press, one tab,
 * and where that leaves the one tab that never closes, the keyboard is the stage's again and the same hand's
 * next Delete deletes no shape (./lastDelete.ts).
 *
 * A right click on a tab opens that tab's menu (./tabMenu.ts) under it, and the tab stays where it is. With the
 * keyboard on a tab the keys that open the stage's right-click menu open it: they ask what has the keyboard first.
 *
 * A double click on a tab's name renames its diagram where the name stands: the first click brings the tab to
 * the front as every click does, and once it is there the name turns into the field of "Rename diagram"
 * (`useUI.renamingDocument` is `'tab'`), which keeps the name as it does at the top of the window.
 *
 * A diagram inside a shape that was given a tab (./placeTabs.ts) stands right of the tab of its drawing: the mark
 * that such a shape wears on the stage, the diagram's name as it is now, and a cross; no dot, for its changes are
 * its drawing's. While the stage is inside it, it is the lit tab and its drawing's tab is not; a press on it
 * takes the stage there, and a press on its drawing's tab takes the stage back to the top of the drawing.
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

export function ofKept(kept: Kept, here: ReadonlySet<ID> = drawingsKept()): Pick<Shown, 'mark' | 'kept'> {
  if (kept.workspace !== null) return { mark: 'none', kept: KEPT.workspace }
  if (!hasChangesToLose(kept)) return { mark: 'none', kept: KEPT.noChanges }
  return keptOnPageOnly(kept, here) ? { mark: 'pageOnly', kept: KEPT.pageOnly } : { mark: 'changes', kept: KEPT.onList }
}

/** Where a key moves the keyboard on the strip, from the stop `at` of `last + 1` stops; null for any other key. */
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

/**
 * Keeps the keyboard where it is at a pointer's press: the stage's keys stay the stage's. A name that is being
 * typed for the diagram is let go first: its field keeps the word on its own diagram, as a click elsewhere does,
 * before the press does its work.
 */
const keepFocus = (event: MouseEvent): void => {
  event.preventDefault()
  if (useUI.getState().renamingDocument && document.activeElement instanceof HTMLElement) document.activeElement.blur()
}

/**
 * The name of the tab in front while it is typed: the field of "Rename diagram", where the name stood. It holds
 * the diagram's own name, without the number that the strip gives to tabs of one name. The strip's word `held`
 * stays under it, unseen, and keeps the tab as wide as it was.
 */
function NameTyped({ held }: { held: string }) {
  const name = useDiagramName()
  return (
    <span className="doc-tabs__label doc-tabs__typed">
      <span aria-hidden="true">{held}</span>
      <DiagramNameField name={name} className="doc-tabs__field" />
    </span>
  )
}

/** The tab of a diagram inside a shape: a press goes into the diagram, the cross takes the tab off the strip. Neither takes the keyboard. */
function PlaceTabOnStrip({ shown: { place, name, lit } }: { shown: PlaceOnStrip }) {
  return (
    <div className="doc-tabs__tab" data-place data-front={lit || undefined}>
      <button type="button" role="tab" className="doc-tabs__name" aria-selected={lit} tabIndex={-1} onMouseDown={keepFocus} onClick={() => void goToPlace(place.key)}>
        <span className="doc-tabs__mark" aria-hidden="true">
          <DiagramGlyph />
        </span>
        <span className="doc-tabs__label">{name}</span>
      </button>
      <button
        type="button"
        className="doc-tabs__close"
        aria-label={closeLabel(name)}
        title={closeLabel(name)}
        tabIndex={-1}
        onMouseDown={keepFocus}
        onClick={() => void closePlace(place.key)}
      >
        <X size={12} aria-hidden="true" />
      </button>
    </div>
  )
}

export function DocTabs() {
  const { strip, kept, places } = useDocTabs()
  // What the tabs of diagrams inside its shapes say of the drawing that is open, as a text: a change of the
  // drawing that changes none of it, as each step of a drag, draws no strip.
  useDoc((s) => (places.length > 0 ? JSON.stringify(placesOnStrip(places, s.doc, true).map(({ place, name, lit }) => [place.key, name, lit])) : ''))
  const frontName = useDoc((s) => s.doc.name)
  const frontHasChanges = useDoc(hasChangesToLose)
  const linked = useRemote((s) => s.documentId !== null)
  // Read so that a tab's mark follows the list of recent diagrams as it changes.
  useKeeping((s) => s.recent)
  const runs = useFlags((s) => s.runs)
  const typed = useUI((s) => s.renamingDocument === 'tab')
  const stops = useRef<Array<HTMLButtonElement | null>>([])
  /** The first click of a pair on a tab's name, and whether its tab came to the front: a double click's field waits for that answer. */
  const firstClick = useRef<{ key: string; came: Promise<boolean> } | null>(null)
  const [menu, setMenu] = useState<{ key: string; x: number; y: number; tab: Box | null } | null>(null)

  const names = namesOnStrip(strip.tabs.map((tab) => (tab.key === strip.front ? frontName : (kept[tab.key]?.doc.name ?? ''))))
  // Read once for every tab, at each drawing of the strip.
  const here = drawingsKept()
  const shown: Shown[] = strip.tabs.map((tab, i) => {
    if (tab.key !== strip.front && kept[tab.key]) return { tab, name: names[i], ...ofKept(kept[tab.key], here), flags: flagCount(runs, kept[tab.key].doc.id) }
    if (linked) return { tab, name: names[i], mark: 'none', kept: KEPT.workspace, flags: 0 }
    return { tab, name: names[i], mark: frontHasChanges ? 'changes' : 'none', kept: frontHasChanges ? KEPT.inFront : KEPT.noChanges, flags: 0 }
  })
  const closes = hasOtherTabs(strip)
  const newTab = getCommand(TABS.new)
  const canMakeOne = newTab !== undefined && isEnabled(newTab)

  // What plays on the stage is noted for as long as the strip stands: a tab that goes behind keeps it (./playing.ts).
  useEffect(notePlaying, [])

  // A first press anywhere begins a new pair: two fast clicks that began elsewhere, on a cross whose tab closed,
  // rename no tab that came under the pointer meanwhile.
  useEffect(() => {
    const forget = (event: globalThis.MouseEvent): void => {
      if (event.detail < 2) firstClick.current = null
    }
    document.addEventListener('mousedown', forget, true)
    return () => document.removeEventListener('mousedown', forget, true)
  }, [])

  /** The tabs of diagrams inside shapes that stand right of the tab of a drawing. */
  const placesBeside = (tab: Tab): PlaceOnStrip[] => {
    const inFront = tab.key === strip.front
    // The drawing in front is taken as it is now, and not listened to: the text heard above wakes the strip.
    const doc = inFront ? useDoc.getState().doc : kept[tab.key]?.doc
    return doc ? placesOnStrip(places, doc, inFront) : []
  }

  /** Each drawing's tab with the tabs of the diagrams inside its shapes, and whether it is the lit one: the one whose diagram the stage shows. */
  const cards = shown.map((one) => {
    const beside = placesBeside(one.tab)
    return { ...one, beside, isLit: one.tab.key === strip.front && !beside.some((place) => place.lit) }
  })

  /** Every tab in the strip's order, as the list of the open tabs shows it. */
  const listed = (): ListedTab[] =>
    cards.flatMap(({ tab, name, mark, beside, isLit }) => [
      { key: tab.key, name, mark, lit: isLit, go: () => showDrawing(tab.key, tab.key === strip.front && !isLit) },
      ...beside.map(({ place, name: inside, lit }): ListedTab => ({ key: place.key, name: inside, within: name, mark: 'none', lit, go: () => void goToPlace(place.key) })),
    ])

  const newStop = shown.length
  const listStop = newStop + 1
  const listButton = useRef<HTMLButtonElement | null>(null)
  // What is lit, by its place and its drawing: a diagram that takes the tab in front is brought into sight too.
  const order = cards.flatMap(({ tab, beside, isLit }) => [{ key: `${tab.key} ${tab.drawing}`, lit: isLit }, ...beside.map(({ place, lit }) => ({ key: place.key, lit }))])
  const litAt = order.findIndex((one) => one.lit)
  const { row, rolled, onScroll, onWheel } = useRolling(`${litAt} ${order[litAt]?.key}`, listButton)

  /**
   * A press on the tab of a drawing shows it: its tab comes to the front, and `toTop`, on the tab in front while
   * a diagram inside a shape is the lit tab, the stage goes to the top of its drawing.
   *
   * @returns whether the tab came to the front
   */
  const showDrawing = (key: string, toTop: boolean): Promise<boolean> => {
    const came = bringToFront(key)
    if (toTop || (key === strip.front && tabWalkIsUnderWay())) void goToTop()
    return came
  }

  /**
   * A click on a tab's name goes to the tab at once, and `toTop`, on the tab in front while a diagram inside a
   * shape is the lit tab, to the top of its drawing. The second click of a pair may be refused while the first
   * still brings the tab: the first one's answer counts.
   */
  const goTo = (key: string, event: MouseEvent, toTop: boolean): void => {
    const came = showDrawing(key, toTop)
    if (event.detail < 2) firstClick.current = { key, came }
  }

  /** A double click on a tab's name: once that tab is in front its name is typed there, where "Rename diagram" can run. */
  const renameIn = async (key: string, event: MouseEvent): Promise<void> => {
    const first = firstClick.current
    if (event.button !== 0 || first?.key !== key || !(await first.came)) return
    const rename = getCommand('file.rename')
    if (useDocTabs.getState().strip.front !== key || (rename && !isEnabled(rename))) return
    useUI.getState().setRenamingDocument('tab')
  }

  /** Left and Right walk the tabs, then "+" and the list's button where it stands; a tab that is walked to is shown. */
  const onKeyDown = (event: KeyboardEvent, at: number): void => {
    const to = stopAfter(event.key, at, rolled.overflows ? listStop : newStop)
    if (to !== null) {
      event.preventDefault()
      stops.current[to]?.focus()
      if (to < newStop) void bringToFront(shown[to].tab.key)
      return
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && at < newStop) {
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
    <div className="doc-tabs" role="tablist" aria-label={STRIP_NAME} onWheel={onWheel}>
      <div className="doc-tabs__sight">
        <div ref={row} className="doc-tabs__row" data-before={rolled.before || undefined} data-after={rolled.after || undefined} onScroll={onScroll}>
          {cards.flatMap(({ tab, name, mark, kept: keptWhere, flags, beside, isLit }, i) => {
            const inFront = tab.key === strip.front
            const pinned = tab.pinned === true
            const where = pinned ? `${keptWhere} ${PINNED}` : keptWhere
            const flagged = flags > 0 ? tabSaid(flags) : ''
            const key = i < TABS_WITH_A_KEY ? liveChord(goToId(i + 1)) : undefined
            const signs = (
              <>
                {pinned && <Pin className="doc-tabs__pin" size={12} aria-hidden="true" />}
                {mark !== 'none' && <span className="doc-tabs__dot" data-mark={mark} aria-hidden="true" />}
              </>
            )
            return [
              <div
                key={tab.key}
                className="doc-tabs__tab"
                data-front={isLit || undefined}
                data-pinned={pinned || undefined}
                onContextMenu={(event) => {
                  event.preventDefault()
                  setMenu({ key: tab.key, x: event.clientX, y: event.clientY, tab: boxOf(event.currentTarget) })
                }}
              >
                {typed && inFront ? (
                  <span className="doc-tabs__name" data-typed>
                    {signs}
                    <NameTyped held={name} />
                  </span>
                ) : (
                  <Tooltip
                    side="bottom"
                    content={
                      <span className="doc-tabs__tip">
                        <strong>{name}</strong>
                        <span>{where}</span>
                        {flagged && <span>{flagged}</span>}
                        <span>{RENAME_BY_DOUBLE_CLICK}</span>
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
                      aria-selected={isLit}
                      aria-description={flagged ? `${where} ${flagged}` : where}
                      tabIndex={inFront ? 0 : -1}
                      onMouseDown={keepFocus}
                      onClick={(event) => goTo(tab.key, event, inFront && !isLit)}
                      onDoubleClick={(event) => void renameIn(tab.key, event)}
                      onAuxClick={(event) => {
                        if (event.button === 1) void closeTab(tab.key)
                      }}
                      onKeyDown={(event) => onKeyDown(event, i)}
                    >
                      {signs}
                      <span className="doc-tabs__label">{name}</span>
                      {flags > 0 && <FlagPlate count={flags} />}
                    </button>
                  </Tooltip>
                )}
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
              </div>,
              ...beside.map((place) => <PlaceTabOnStrip key={place.place.key} shown={place} />),
            ]
          })}
        </div>
        {rolled.before && <ChevronLeft className="doc-tabs__more" data-end="before" size={12} aria-hidden="true" />}
        {rolled.after && <ChevronRight className="doc-tabs__more" data-end="after" size={12} aria-hidden="true" />}
      </div>
      <Tooltip
        side="bottom"
        shortcut={liveChord(TABS.new)}
        content={
          <span className="doc-tabs__tip">
            <strong>{TITLE.new}</strong>
            <span>{canMakeOne ? landingRule(MOD_KEY) : `${commandUnavailable(TABS.new) ?? ''}.`}</span>
          </span>
        }
      >
        <button
          ref={(el) => {
            stops.current[newStop] = el
          }}
          type="button"
          className="doc-tabs__new"
          aria-label={TITLE.new}
          aria-disabled={!canMakeOne}
          tabIndex={-1}
          onMouseDown={keepFocus}
          onClick={pressNew}
          onKeyDown={(event) => onKeyDown(event, newStop)}
        >
          <Plus size={14} aria-hidden="true" />
        </button>
      </Tooltip>
      {rolled.overflows && (
        <Popover
          align="end"
          label={LIST.rows}
          className="doc-tabs-list"
          trigger={
            <IconButton
              ref={(el) => {
                stops.current[listStop] = el
                listButton.current = el
              }}
              icon={<ChevronDown />}
              label={LIST.button}
              className="doc-tabs__list"
              tabIndex={-1}
              onMouseDown={keepFocus}
              onKeyDown={(event) => onKeyDown(event, listStop)}
            />
          }
        >
          {({ close }) => <OpenTabsList tabs={listed()} close={close} />}
        </Popover>
      )}
      <ContextMenu items={menu ? tabMenuItems(menu.key) : []} position={menu} onClose={() => setMenu(null)} label={TAB_MENU.name} clearOf={menu?.tab} />
    </div>
  )
}
