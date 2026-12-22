import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { agentReach } from '../../api/connect'
import { AGENT, AGENT_NAME, AGENT_SAYS, AI_FACTORY, BASIC, MENU, MENU_SAYS, NAME_SAYS, ROW_OF_INTERFACES, ROW_OF_PLACES } from '../../factory/words/leanLines'
import { useUI } from '../../store/uiStore'
import type { AnyView, AppMode } from '../../store/uiStore'
import { AppMark } from '../chrome/AppMark'
import { allMenus, beforeMenuOpens, menuBarKey } from '../chrome/AppMenus'
import { CommandButton } from '../chrome/CommandButton'
import { DiagramNameField, useDiagramName } from '../chrome/DocumentTitle'
import { leaveChatIfStillOpen } from '../chrome/TopActions'
import { wordsAreCut } from '../chrome/wholeWords'
import { PICTURES } from '../connect/ConnectStatus'
import { connect, useConnect } from '../connect/store'
import { openView } from '../factory/shell'
import { runOr, useShellCommand, useShellCommands } from '../factory/useShellCommand'
import { MenuButton, Tabs, Tooltip } from '../kit'
import type { TabOption } from '../kit'
import { hasOpenPopup } from '../kit/focus'
import { useScenarioName } from '../modes/scenarioName'
import { MODES, PRESENT_DRAWING_TIP, presentTip } from '../modes/words'
import { openTabPressed } from '../phases/hold'
import { gravestBehind, nameInFront, nameList, useOpenDrawings } from './nameList'
import { usePlaces } from './places'

/*
 * The top line of the simple UI (UI-v2): where a person can go, each control a word. After the app's mark and
 * name, which are no control: "Menu" (the menus as one list), the drawing's name with its list, "Basic" and the seven places (in Basic the two interfaces of the
 * app), "Present" and "Agent". It stands in the top bar's cell, in that bar's place. Every part of it runs a command
 * of the classic UI, and nothing here is a second way: the menus, the name's field and the plug's pictures are
 * the classic UI's own, read from where they stand.
 */

/** The commands that go to each of the app's two interfaces (src/commands/defs/factory.ts): what the classic UI's switch of interfaces runs. */
const GO_TO: Record<AppMode, string> = { basic: 'factory.interface.basic', factory: 'factory.interface.factory' }

/** "Open the menu bar" (../chrome/AppMenus.tsx registers it as the top line mounts): the command whose key opens "Menu". */
const OPEN_MENU_BAR = 'help.menuBar'

const buttonIn = (wrap: RefObject<HTMLElement | null>): HTMLButtonElement | null => wrap.current?.querySelector('button') ?? null

/**
 * Whether the tip of a button that opens a list is to say nothing: while that list is open the tip would lie on
 * it. The kit's tooltip keeps this rule for a button it wraps itself (../kit/Tooltip.tsx); here the tip hangs on
 * the holder round the button, so the holder asks: when the pointer comes to it. The keyboard comes to the
 * button only while its list is closed, or closing.
 */
function useQuietWhileListOpen(wrap: RefObject<HTMLElement | null>): { quiet: boolean; pointerCame: () => void; keyboardCame: () => void } {
  const [quiet, setQuiet] = useState(false)
  return { quiet, pointerCame: () => setQuiet(hasOpenPopup(buttonIn(wrap))), keyboardCame: () => setQuiet(false) }
}

/**
 * "Menu": the classic UI's folded list of the menus, in an element of its own that asks for a shape theme's
 * commands before a menu opens, as the menu bar does. At a rest it says what it holds and the key that opens
 * it: of that command's keys the one on no function key.
 */
function MenuOfMenus() {
  const area = useRef<HTMLSpanElement>(null)
  // The key of "Open the menu bar" opens this list for as long as the top line stands: the top that was mounted last holds it.
  useEffect(() => menuBarKey(area), [])
  const key = useShellCommand(OPEN_MENU_BAR).chord
  const { quiet, pointerCame, keyboardCame } = useQuietWhileListOpen(area)
  return (
    <Tooltip content={quiet ? null : MENU_SAYS} shortcut={key} side="bottom">
      <span
        ref={area}
        className="lean-top__menu"
        onPointerDownCapture={beforeMenuOpens}
        onClickCapture={beforeMenuOpens}
        onKeyDownCapture={beforeMenuOpens}
        onPointerEnter={pointerCame}
        onFocus={keyboardCame}
      >
        <MenuButton label={MENU} items={allMenus} />
      </span>
    </Tooltip>
  )
}

/**
 * Where the keyboard goes when the field of "Rename" ends: the classic title's rule (../chrome/useFocusBack.ts,
 * written here a second time), back to the name's button only where the edit began with the keyboard on it and
 * ended by a key; after a press of the pointer the drawing is where the keyboard belongs. Here the edit begins
 * from a row of the name's list, and the list has given the keyboard back to the button before the row runs
 * where a key opened it: so the rule is asked as the flag rises, while the button still stands.
 *
 * @returns what the field is to call once it has ended
 */
function useKeyboardBack(renaming: boolean, wrap: RefObject<HTMLElement | null>): (byKey: boolean) => void {
  const wasOnButton = useRef(false)
  const giveBack = useRef(false)

  useEffect(
    () =>
      useUI.subscribe((now, before) => {
        if (now.renamingDocument && !before.renamingDocument) wasOnButton.current = buttonIn(wrap) !== null && document.activeElement === buttonIn(wrap)
      }),
    [wrap],
  )
  useLayoutEffect(() => {
    if (renaming || !giveBack.current) return
    giveBack.current = false
    buttonIn(wrap)?.focus()
  }, [renaming, wrap])

  return (byKey) => {
    giveBack.current = wasOnButton.current && byKey
    wasOnButton.current = false
  }
}

/**
 * The drawing's name: a button that opens its list (./nameList.ts), cut with an ellipsis where the line is
 * short; while "Rename" is asked, the classic title's field in its place. Before the name stands the mark of a
 * drawing behind it whose changes are not saved, which the strip of open drawings would show as a dot on that
 * drawing's tab. At a rest of the pointer it says, in this order: the whole name where it is cut, what its
 * list holds, and which drawing behind it has changes with where they are kept.
 */
function DrawingName() {
  const name = useDiagramName()
  const renaming = useUI((s) => s.renamingDocument === true)
  const open = useOpenDrawings()
  const wrap = useRef<HTMLSpanElement>(null)
  const ended = useKeyboardBack(renaming, wrap)
  /** Whether the name was cut short when the pointer or the keyboard last came to it. */
  const [cut, setCut] = useState(false)
  const { quiet, pointerCame, keyboardCame } = useQuietWhileListOpen(wrap)

  if (renaming) return <DiagramNameField name={name} className="lean-name__field" onEnded={ended} />

  const shown = nameInFront(open) || name
  const marked = gravestBehind(open)
  /** Looked at when the tooltip is about to be wanted, so it is true of the line as it is now. The wrap is asked: its first child is the button, which is the box that cuts. */
  const lookAtName = () => setCut(wordsAreCut(wrap.current))
  return (
    <Tooltip
      content={
        quiet ? null : (
          <>
            {cut && <span className="chrome-tip__lead">{shown}</span>}
            {NAME_SAYS}
            {marked && <span className="lean-name__behind">{`${marked.name}: ${marked.kept}`}</span>}
          </>
        )
      }
      side="bottom"
    >
      <span
        ref={wrap}
        className="lean-name"
        data-mark={marked?.mark}
        onPointerEnter={() => (lookAtName(), pointerCame())}
        onFocus={() => (lookAtName(), keyboardCame())}
      >
        <MenuButton label={shown} className="lean-name__button" items={nameList} />
      </span>
    </Tooltip>
  )
}

/** The name's zone: the name, which takes the room the line's other parts leave. (The warning that work would be lost stands in the foot line: ./FootLine.tsx.) */
function NameZone() {
  return (
    <div className="lean-top__name">
      <DrawingName />
    </div>
  )
}

/** The seven places and every view that was added, as the kit's tabs: a press runs the view's own command, and a press on the lit one is handed on as the classic tab's is. */
function Places() {
  const view = useUI((s) => s.factoryView)
  const places = usePlaces()
  const commands = useShellCommands(places.map((place) => place.command))
  const tabs = places.map((place, at): TabOption<AnyView> => ({
    value: place.view,
    label: place.name,
    title: place.says,
    shortcut: commands[at]?.chord,
    // The open place is never greyed out, whatever its command says.
    disabled: place.view !== view && commands[at]?.enabled === false,
  }))
  return <Tabs<AnyView> className="lean-places" aria-label={ROW_OF_PLACES} value={view} tabs={tabs} onChange={openView} onPressOpen={openTabPressed} />
}

/** "Record" (src/commands/defs/modes.ts): the tab of Basic that stands between the two interfaces. */
const RECORD = MODES.record.command
/** What the row of the interfaces holds: the two interfaces, and Basic's tab Record. */
type InRow = AppMode | typeof RECORD

/**
 * The app's two interfaces lead the row, and say which of the two a person is in. In Basic: "Basic", lit, then
 * "Record", lit in its place while it is on (a press on "Basic" turns it off), and "AI factory". In AI factory: "Basic" alone, the way back to the plain diagram, with its key; the factory's
 * own places stand after it, where "AI factory" stood. A press runs the interface's command, as the classic
 * UI's switch does.
 */
function Interfaces({ inBasic }: { inBasic: boolean }) {
  const toBasic = useShellCommand(GO_TO.basic)
  const toFactory = useShellCommand(GO_TO.factory)
  const toRecord = useShellCommand(RECORD)
  const recordOn = useUI((s) => s.record)
  const basic: TabOption<InRow> = inBasic ? { value: 'basic', label: BASIC } : { value: 'basic', label: BASIC, shortcut: toBasic.chord, disabled: !toBasic.enabled }
  // The lit one is never greyed out, whatever its command says.
  const record: TabOption<InRow> = { value: RECORD, label: MODES.record.title, disabled: !recordOn && !toRecord.enabled }
  const factory: TabOption<InRow> = { value: 'factory', label: AI_FACTORY, shortcut: toFactory.chord, disabled: !toFactory.enabled }
  const go = (to: InRow): void => {
    if (to === RECORD) return void runOr(RECORD, () => useUI.getState().setRecord(true))
    // A press on "Basic" leaves Record; the way to AI factory leaves it by itself.
    if (inBasic && to === 'basic') return useUI.getState().setRecord(false)
    runOr(GO_TO[to], () => useUI.getState().setAppMode(to))
  }
  return <Tabs<InRow> className="lean-places" aria-label={ROW_OF_INTERFACES} value={inBasic ? (recordOn ? RECORD : 'basic') : 'factory'} tabs={inBasic ? [basic, record, factory] : [basic]} onChange={go} />
}

/** The row of the interfaces and the places in its holder, which rolls sideways where the line has no room for it, with the lit one in sight. */
function PlacesRow() {
  const lit = useUI((s) => (s.appMode === 'factory' ? s.factoryView : null))
  const holder = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const tab = holder.current?.querySelector('[aria-selected="true"]')
    // A page without layout has no such move to make.
    if (tab && typeof tab.scrollIntoView === 'function') tab.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [lit])
  return (
    <div ref={holder} className="lean-top__places">
      <Interfaces inBasic={lit === null} />
      {lit !== null && <Places />}
    </div>
  )
}

/** "Present": at a rest it names what a press presents, the scenario in AI factory and the drawing in Basic. */
function Present() {
  const factory = useUI((s) => s.appMode === 'factory')
  const scenario = useScenarioName()
  return (
    <CommandButton command={MODES.present.command} label={factory ? presentTip(scenario) : PRESENT_DRAWING_TIP} tooltipSide="bottom">
      {MODES.present.title}
    </CommandButton>
  )
}

/**
 * "Agent": the way to the chat and back, lit while the chat is in front, as in the classic top bar. Its picture
 * is the classic UI's plug, which says whether an agent of the person's own can connect: none until the first
 * answer is in, its place kept. It begins the watch that the classic status begins, which asks the app's own
 * server alone. The plug's dialog is not a press on it here: Menu, Agent has its row.
 */
function Agent() {
  const facts = useConnect((s) => s.facts)
  const known = useConnect((s) => s.known)
  const at = useConnect((s) => s.at)
  const chatting = useUI((s) => s.sidePanel === 'agent')
  useEffect(() => connect.watch(), [])
  const reach = agentReach(facts, at)
  const Picture = PICTURES[reach.state]
  return (
    <CommandButton
      command="agent.chat"
      label={known ? `${AGENT_SAYS}. ${reach.detail}` : AGENT_SAYS}
      aria-label={AGENT_NAME}
      icon={known ? <Picture /> : <svg viewBox="0 0 24 24" />}
      className="chrome-agent"
      tooltipSide="bottom"
      pressed={chatting}
      keepFocus
      afterRun={chatting ? leaveChatIfStillOpen : undefined}
    >
      {AGENT}
    </CommandButton>
  )
}

export function TopLine() {
  // The line says which interface it is in, as the classic top bar does: its row of places is wider in AI factory, so the app's name gives way sooner there (./lean.css).
  const appMode = useUI((s) => s.appMode)
  return (
    <div className="lean-top" data-testid="lean-top" data-interface={appMode}>
      {/* Which app this is: the mark and the name, no control, and the first thing of the line to give way. */}
      <span className="lean-top__app">
        <AppMark />
      </span>
      <MenuOfMenus />
      <NameZone />
      <PlacesRow />
      <div className="lean-top__ends">
        <Present />
        <Agent />
      </div>
    </div>
  )
}
