import { BookmarkPlus, Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode, SyntheticEvent } from 'react'
import { commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled } from '../../commands/registry'
import { selectionIsTheStorys } from '../../commands/storySelection'
import { scenariosOf } from '../../model/factory'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { isImeKey, MenuButton, TextField, Tooltip } from '../kit'
import type { MenuItem } from '../kit'
import {
  deleteScenarioInHand,
  duplicateScenarioInHand,
  newScenario,
  renameScenario,
  scenarioInHand,
  scenarioName,
  scenarioRows,
  takeScenario,
} from './scenarios'
import type { ScenarioRow } from './scenarios'
import { PICKER_BUTTON, renameScenarioInHand, stopRenamingScenario, useShell } from './shell'
import { ARRIVING_FOR_A_DAY, ARRIVING_FOR_A_WEEK, KEEP_PATH_TITLE, SCENARIO_IS } from './shellWords'
import { runOr, useShellCommand, workingChord } from './useShellCommand'

/**
 * The scenario picker in the strip (docs/design/ai-factory-spec.md, 2.4; docs/design/ai-factory-core.md, 1.3):
 * a button with the name of the scenario in hand that opens a list: the document's scenarios in their order,
 * then the built-in one, each with what it holds ("told in 12 steps", "40 at once", "work keeps arriving for 5 days") in
 * muted ink beside its name and what it is about on a line of its own; at the bottom New, which holds every way
 * of making a scenario, then Duplicate, Rename and Delete; and above New, where Shift+7 would make no scenario,
 * that command under its own title (`keepsPathInHand`). The list is a kit menu, so its keyboard is the kit's:
 * arrows, Home and End, typing a name, Enter, Esc.
 *
 * Renaming happens where the name stands: the button gives way to a field (Enter or clicking away keeps the
 * name, Esc puts the old one back).
 *
 * A document may hold dozens of scenarios, and the owner's reference has ten, each with two lines. So the list
 * is the kind of menu that picks one of its rows (the kit's `startAtChecked`): opened with the pointer it shows
 * the scenario in hand, and the first arrow key goes on from there. And its last group is pinned: New,
 * Duplicate, Rename and Delete stay in view while the scenarios scroll, and the list hangs under its button
 * and does not lie over it.
 *
 * The tip names the picker while the pointer or the keyboard is on the picker itself. The list is the picker's
 * child only as React sees it: a tip that took the pointer on a row for the pointer on the picker came up after
 * the row was taken, and after "A new story" stood over the stage card while the name was typed.
 */
export function ScenarioPicker() {
  const [onItself, setOnItself] = useState(false)
  const whereItIs = (e: SyntheticEvent<HTMLElement>): void => setOnItself(e.target instanceof Node && e.currentTarget.contains(e.target))
  const all = useDoc((s) => scenariosOf(s.doc))
  const scenarioId = useUI((s) => s.scenarioId)
  const renaming = useShell((s) => s.renamingScenario)
  const pick = useShellCommand('scenario.pick')

  const inHand = (scenarioId === null ? undefined : all.find((scenario) => scenario.id === scenarioId)) ?? all[0]
  const name = scenarioName(inHand)

  return (
    <div className="factory-picker" role="group" aria-label="Scenario" data-testid="scenario-picker">
      <span className="factory-picker__word" aria-hidden="true">
        Scenario
      </span>
      {renaming === inHand.id ? (
        <ScenarioNameField key={inHand.id} id={inHand.id} name={inHand.name} />
      ) : (
        <Tooltip content={onItself ? `“${name}”. Choose a scenario. ${SCENARIO_IS}` : ''} shortcut={pick.chord} side="bottom">
          <span className="factory-picker__wrap" onPointerEnter={whereItIs} onFocus={whereItIs}>
            <MenuButton label={name} className={PICKER_BUTTON} items={pickerItems} startAtChecked />
          </span>
        </Tooltip>
      )}
    </div>
  )
}

/** The rows of the list, read from the stores at the moment it opens. */
function pickerItems(): MenuItem[] {
  const { doc } = useDoc.getState()
  const { scenario, builtIn } = scenarioInHand()
  const rows = scenarioRows(doc, scenario.id)
  // Three parts, each in a place of its own (the kit's `note`): the name, what it holds, what it is about.
  const row = (r: ScenarioRow): MenuItem => ({
    id: `scenario:${r.id}`,
    label: r.name,
    note: r.holds,
    description: r.about || undefined,
    checked: r.inHand,
    onSelect: () => takeScenario(r.id),
  })
  const items: MenuItem[] = []
  if (rows.own.length > 0) items.push({ type: 'label', label: 'In this diagram' }, ...rows.own.map(row))
  if (rows.builtIn.length > 0) items.push({ type: 'label', label: 'Built in' }, ...rows.builtIn.map(row))
  const keepsPath = keepsPathInHand()
  items.push(
    // From here on the rows stay in view however long the list of scenarios is.
    { type: 'separator', pin: true },
    ...(keepsPath ? [action(FROM_HERE, KEEP_PATH_TITLE, <BookmarkPlus />)] : []),
    { id: 'scenario.new.ways', label: 'New', icon: <Plus />, submenu: newScenarioItems(!keepsPath) },
    action('scenario.duplicate', 'Duplicate', <Copy />, duplicateScenarioInHand),
    action('scenario.rename', 'Rename', <Pencil />, renameScenarioInHand, {
      whyNot: builtIn ? 'A built-in scenario keeps its name: duplicate it to have one of your own' : undefined,
    }),
    action('scenario.delete', 'Delete', <Trash2 />, deleteScenarioInHand, {
      whyNot: builtIn ? 'A built-in scenario is always there' : undefined,
      danger: true,
    }),
  )
  return items
}

/** The command of Shift+7, which is titled by what a press of it makes (src/commands/defs/factory.ts). */
const FROM_HERE = 'scenario.fromHere'

/**
 * True where a press of Shift+7 makes no scenario: it writes the path into the scenario in hand, which is the
 * document's own and has no steps, and the command is titled for that. Its row then stands above "New" under
 * the command's own title, and "New" does not offer it: a row under "New" that makes nothing new would not be
 * true.
 */
function keepsPathInHand(): boolean {
  return getCommand(FROM_HERE)?.title === KEEP_PATH_TITLE
}

/**
 * True while the person has selected nothing, as `scenario.fromHere` reads it (`nothingSelected` in
 * src/commands/defs/factory.ts, word for word): no shape and no connector is selected, or only the shape a
 * story's own swap of diagrams left selected, which the person did not select.
 */
function nothingSelected(): boolean {
  const { selection } = useUI.getState()
  return (selection.nodeIds.length === 0 && selection.edgeIds.length === 0) || selectionIsTheStorys()
}

/** Story's own command that makes a scenario: the Story tab comes to the front with the name ready for typing (src/ui/factory/story/commands.ts). */
const NEW_STORY = 'story.new'

/**
 * The first row of "New". In the view Story a new scenario is a new story, and a person who has made one must
 * see how to add to it: the row is the view's command, which makes the same
 * scenario and shows the tab where a step is added. In the other views, and where that command is not
 * registered, it is an empty scenario whose name is typed in the strip.
 */
function emptyOrStory(): MenuItem {
  const inStory = useUI.getState().factoryView === 'story' && getCommand(NEW_STORY) !== undefined
  return inStory ? action(NEW_STORY, 'A new story', undefined) : action('scenario.new', 'An empty scenario', undefined, newScenario)
}

/**
 * "New": the one place a scenario is made, in every view (2.4). Each row is its command. From what is here is
 * one command with two meanings, and the row says the one a press would have: the scenario told along what is
 * selected, shapes or connectors, or with nothing selected the path the run took. `fromHere`: false where a
 * press of that command makes no scenario, and its row stands above "New" (`keepsPathInHand`).
 */
function newScenarioItems(fromHere: boolean): MenuItem[] {
  return [
    emptyOrStory(),
    ...(fromHere ? [action(FROM_HERE, nothingSelected() ? 'From the path this run took' : 'From the selection', undefined)] : []),
    action('scenario.new.day', ARRIVING_FOR_A_DAY, undefined),
    action('scenario.new.week', ARRIVING_FOR_A_WEEK, undefined),
  ]
}

/**
 * A row that runs a command, with its chord. A row whose command cannot run is greyed and says why, in the
 * command's own words. While no such command exists the row does the plain thing (`otherwise`), and is greyed
 * when there is none, or when the plain thing cannot be done (`whyNot`).
 */
function action(
  id: string,
  label: string,
  icon: ReactNode,
  otherwise?: () => unknown,
  opts: { whyNot?: string; danger?: boolean } = {},
): MenuItem {
  const command = getCommand(id)
  const off = command ? !isEnabled(command) : otherwise === undefined || opts.whyNot !== undefined
  return {
    id,
    label,
    icon,
    description: off ? ((command ? commandUnavailable(id) : undefined) ?? opts.whyNot) : undefined,
    shortcut: workingChord(command?.keys),
    disabled: off,
    danger: opts.danger,
    onSelect: () => runOr(id, () => void otherwise?.()),
  }
}

/** The scenario's name being typed, in place of the picker's button. It takes the keyboard as it appears. */
function ScenarioNameField({ id, name }: { id: ID; name: string }) {
  const [value, setValue] = useState(name)
  const input = useRef<HTMLInputElement>(null)
  /** Enter, Esc and the blur that follows them must not each end the edit: the first one decides. */
  const finished = useRef(false)

  useLayoutEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [])

  const finish = (keep: boolean, typed = value) => {
    if (finished.current) return
    finished.current = true
    // An emptied field means "never mind", not "take the name away".
    if (keep) renameScenario(id, typed)
    stopRenamingScenario()
  }

  return (
    <TextField
      ref={input}
      className="factory-picker__field"
      value={value}
      onChange={setValue}
      aria-label="Scenario name"
      maxLength={120}
      spellCheck={false}
      autoComplete="off"
      onBlur={() => finish(true)}
      // The kit says when a command is about to run from the keyboard with something typed: the name is kept
      // there and then, as with Enter.
      onCommit={(typed) => finish(true, typed)}
      onKeyDown={(e) => {
        if (isImeKey(e.nativeEvent)) return
        if (e.key === 'Enter' || e.key === 'Escape') {
          // Handled here in full, and kept from the stage, where Esc would clear the selection.
          e.preventDefault()
          e.stopPropagation()
          finish(e.key === 'Enter')
        }
      }}
    />
  )
}
