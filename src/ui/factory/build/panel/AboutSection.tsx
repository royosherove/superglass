import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { STANDS_FOR_FACT } from '../../../../aws'
import { intendedWords } from '../../../../factory/advice'
import { TEAM_FACT } from '../../../../factory/teams'
import { factsFor } from '../../../../model/factory'
import type { FactSpec } from '../../../../model/factory'
import type { ID, NodeItem } from '../../../../model/types'
import { FACTORY_LIMITS } from '../../../../model/validate'
import { useDoc } from '../../../../store/docStore'
import { ABOUT_FOLD, StandsForRow } from '../../../aws/standsFor'
import { needsHasRow } from '../../../definition/needs'
import { NOTES_OR_EXPLANATION } from '../../../explain/words'
import { Tip } from '../../../inspector/fields'
import { PART_TITLE } from '../../../inspector/partNames'
import { Button, Field, IconButton, Segmented, TextArea, TextField } from '../../../kit'
import { PhaseRows } from '../../../phases/marks'
import { setStatus, unmarkIntended } from '../actions'
import { Fold, MIXED_WORD } from './fields'
import { NO_NEW_FACT, useNewFact } from './newFacts'
import { setFact } from './shapeRows'

/**
 * "About it" (docs/design/ai-factory-build.md, 3.4): what is said about the selected shapes and not used in a
 * run (`facts`): whether they are built yet, the facts of that kind of shape, notes, facts of the person's own,
 * and a chip for each thing that was marked as intended. Folded until asked for, at the foot of "In a run".
 */

/** The fact that says a rule was marked as intended at a shape is named `intended.<the rule's code>`. */
const INTENDED = 'intended.'

type Status = 'built' | 'planned' | 'borrowed'
const STATUSES: ReadonlyArray<{ value: Status; label: string; title: string }> = [
  { value: 'built', label: 'Built', title: 'It exists and works today' },
  { value: 'planned', label: 'Planned', title: 'It is meant to be built' },
  { value: 'borrowed', label: 'Someone else’s', title: 'It exists, and another team or company runs it' },
]

/** What is said about a shape, as stored. */
function factsOf(node: NodeItem): Record<string, string> {
  return node.factory?.facts ?? {}
}

/** One line of text as a fact keeps it. */
function oneLine(text: string, limit: number): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, limit)
}

/** What the selected shapes all say for a fact: the text, '' when none says anything, null when they differ. */
function sharedFact(nodes: readonly NodeItem[], key: string): string | null {
  const first = factsOf(nodes[0])[key] ?? ''
  return nodes.every((node) => (factsOf(node)[key] ?? '') === first) ? first : null
}

interface FactTextProps {
  ids: readonly ID[]
  factKey: string
  /** What the shapes say, or null when they differ. */
  said: string | null
  label?: string
  area?: boolean
}

/** A fact as text: typed as a draft, said to every selected shape when the field is left or on Enter. */
function FactText({ ids, factKey, said, label, area = false }: FactTextProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = said ?? ''
  const commit = (text: string) => {
    setDraft(null)
    const next = area ? text.trim().slice(0, FACTORY_LIMITS.factValue) : oneLine(text, FACTORY_LIMITS.factValue)
    if (next !== shown || said === null) setFact(ids, factKey, next)
  }
  const common = {
    value: draft ?? shown,
    placeholder: said === null ? MIXED_WORD : undefined,
    maxLength: FACTORY_LIMITS.factValue,
    'aria-label': label,
    onChange: setDraft,
    // Only what was typed is handed over: leaving a field that reads "Mixed" untouched must not empty every shape.
    onCommit: (text: string) => {
      if (draft !== null) commit(text)
    },
  }
  return area ? <TextArea rows={2} maxRows={6} {...common} /> : <TextField {...common} />
}

/** The facts every selected shape has a row for: those of the first, when the others have them too. */
function sharedSpecs(nodes: readonly NodeItem[]): FactSpec[] {
  const [first, ...others] = nodes
  const theirs = others.map((node) => new Set(factsFor(node).map((spec) => spec.key)))
  return factsFor(first).filter((spec) => theirs.every((keys) => keys.has(spec.key)))
}

/** With `bare` the rows stand with no fold round them: for a view that has a frame of its own for this part. */
export function AboutSection({ nodeIds, bare = false }: { nodeIds: readonly ID[]; bare?: boolean }): ReactNode {
  const doc = useDoc((s) => s.doc)
  /** The row of a fact of the person's own and its two boxes: the page's, so that every view of these shapes shows the same (newFacts.ts). */
  const [{ adding, name, value }, setNewFact] = useNewFact(nodeIds)
  /** The row was opened by a press in this mount: only then does it take the keyboard (a row that comes back with its shape leaves the keyboard where it is). */
  const [pressed, setPressed] = useState(false)
  const addButton = useRef<HTMLButtonElement>(null)
  /** The row was just left by a press in it (a fact added, or the row given up): the row is gone, and the keyboard that was in it stays in the section. */
  const left = useRef(false)
  useEffect(() => {
    if (!left.current || adding) return
    left.current = false
    const button = addButton.current
    // On "Add a fact", ready for the next one; with as many facts as a file keeps, in the fact that was added.
    if (button && !button.disabled) button.focus()
    else [...(button?.parentElement?.querySelectorAll<HTMLElement>('.bf-fact input') ?? [])].at(-1)?.focus()
  })
  const nodes = nodeIds.map((id) => doc.nodes[id]).filter((node): node is NodeItem => node !== undefined)
  if (nodes.length === 0) return null
  const ids = nodes.map((node) => node.id)

  const specs = sharedSpecs(nodes)
  // A team has a row of its own over this fold (src/ui/teams/TeamRow.tsx): the family's free field gives way to it.
  const rows = specs.filter((spec) => spec.key !== 'status' && spec.key !== 'notes' && spec.key !== TEAM_FACT)
  const status = sharedFact(nodes, 'status')
  /**
   * The facts of the kinds of shape that are selected. One that not every selected shape has gets no row here
   * (an agent's "Model" beside a check): it is that kind's fact and not a fact of the person's own, and is said
   * with the agent alone selected. `taken`: their keys and their labels as a typed name is held against them,
   * whatever its capitals ("model", "Model").
   */
  const family = new Set<string>([STANDS_FOR_FACT, TEAM_FACT])
  const taken = new Set<string>(['status', 'notes', STANDS_FOR_FACT.toLowerCase(), TEAM_FACT])
  for (const node of nodes) {
    for (const spec of factsFor(node)) {
      family.add(spec.key)
      taken.add(spec.key.toLowerCase())
      taken.add(spec.label.toLowerCase())
    }
  }
  // Facts of the person's own: every other name any of the shapes has, in the order they were said. What slots need has its rows in the part “What it needs”.
  const own: string[] = []
  const intended: string[] = []
  for (const node of nodes) {
    for (const key of Object.keys(factsOf(node))) {
      if (key.startsWith(INTENDED)) {
        if (!intended.includes(key)) intended.push(key)
      } else if (!family.has(key) && key !== 'status' && key !== 'notes' && !needsHasRow(nodes, key) && !own.includes(key)) own.push(key)
    }
  }
  /**
   * A file keeps so many facts about one shape, and a status is one of them: a shape that holds as many and has
   * no status has no room for one (it would be the first to go at the next reload). Then none is offered.
   */
  const noRoom = nodes.some((node) => !Object.hasOwn(factsOf(node), 'status') && Object.keys(factsOf(node)).length >= FACTORY_LIMITS.facts)

  const typedName = oneLine(name, FACTORY_LIMITS.factName)
  // Whatever its capitals: "Model" is the row "Model" a shape of that kind has already.
  const typedKey = typedName.toLowerCase()
  const nameTaken = typedName !== '' && (taken.has(typedKey) || own.some((key) => key.toLowerCase() === typedKey))
  const nameKept = typedKey.startsWith(INTENDED)
  const nameBad = nameKept || nameTaken
  /** Closes the row of a new fact and empties it; the keyboard goes where the effect above puts it. */
  const leaveRow = () => {
    left.current = true
    setNewFact(NO_NEW_FACT)
  }
  const addFact = () => {
    const said = oneLine(value, FACTORY_LIMITS.factValue)
    if (typedName === '' || nameBad || said === '') return
    setFact(ids, typedName, said)
    leaveRow()
  }
  /** Enter in the row of a new fact. The key is used up: it must not go on to press the button the keyboard lands on. */
  const addByEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    event.preventDefault()
    addFact()
  }
  /** A press on the status that is chosen takes it off again: none is chosen until the person says. */
  const offAgain = (event: MouseEvent<HTMLDivElement>) => {
    const pressed = event.target instanceof Element ? event.target.closest('[role="radio"]') : null
    if (pressed?.getAttribute('aria-checked') === 'true') setStatus(ids, null)
  }
  /** Esc in the row of a new fact with nothing typed in it: the row is given up. With something typed it stays. */
  const closeIfEmpty = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && name.trim() === '' && value.trim() === '') setNewFact({ adding: false })
  }

  const body = (
    <>
      <PhaseRows />
      <StandsForRow shape={ids.length === 1 ? ids[0] : null} />
      <Field label="Status" stack hint={noRoom ? `${nodes.length === 1 ? 'It holds' : 'One of these holds'} ${FACTORY_LIMITS.facts} facts, the most a shape can have. Remove one to give it a status.` : undefined}>
        <div className="bf-about__status" onClick={offAgain}>
          <Segmented<Status | ''>
            fill
            disabled={noRoom}
            value={STATUSES.some((each) => each.value === status) ? (status as Status) : ''}
            options={STATUSES.map((each) => ({ value: each.value, label: each.label, title: each.title }))}
            onChange={(next) => {
              if (next !== '' && !noRoom) setStatus(ids, next)
            }}
          />
        </div>
      </Field>
      {rows.map((spec) => (
        <Field key={spec.key} label={spec.label}>
          <Tip text={spec.hint}>
            <FactText ids={ids} factKey={spec.key} said={sharedFact(nodes, spec.key)} />
          </Tip>
        </Field>
      ))}
      <Field label="Notes" stack hint={NOTES_OR_EXPLANATION}>
        <FactText ids={ids} factKey="notes" said={sharedFact(nodes, 'notes')} area />
      </Field>
      {own.map((key) => (
        <Field key={key} label={key}>
          <div className="bf-fact">
            <FactText ids={ids} factKey={key} said={sharedFact(nodes, key)} />
            <IconButton size="sm" icon={<X />} label={`Remove the fact ${key}`} tooltipSide="left" onClick={() => setFact(ids, key, '')} />
          </div>
        </Field>
      ))}
      {adding ? (
        <div className="bf-addfact">
          <TextField
            autoFocus={pressed}
            value={name}
            invalid={nameBad}
            placeholder="Name"
            aria-label="Name of the fact"
            maxLength={FACTORY_LIMITS.factName}
            onChange={(typed) => setNewFact({ name: typed })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addByEnter(e)
              else closeIfEmpty(e)
            }}
          />
          <TextField
            value={value}
            placeholder="What to say"
            aria-label="What the fact says"
            maxLength={FACTORY_LIMITS.factValue}
            onChange={(typed) => setNewFact({ value: typed })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addByEnter(e)
              else closeIfEmpty(e)
            }}
          />
          <Button size="sm" disabled={typedName === '' || nameBad || oneLine(value, FACTORY_LIMITS.factValue) === ''} onClick={addFact}>
            Add
          </Button>
          {/* A row half typed comes back with its shapes (newFacts.ts): this is its way out, and it shows. */}
          <IconButton size="sm" icon={<X />} label="Do not add this fact" tooltipSide="left" onClick={leaveRow} />
        </div>
      ) : (
        <Button
          ref={addButton}
          className="bf-about__add"
          size="sm"
          // A file keeps so many facts about one shape: with all of them said, there is nothing to add to.
          disabled={nodes.every((node) => Object.keys(factsOf(node)).length >= FACTORY_LIMITS.facts)}
          onClick={() => {
            setPressed(true)
            setNewFact({ adding: true })
          }}
        >
          Add a fact
        </Button>
      )}
      {nameTaken && adding && <p className="bf-note bf-note--bad">It already has a fact of that name.</p>}
      {nameKept && adding && <p className="bf-note bf-note--bad">A name that starts with “intended.” is kept for what was marked as intended.</p>}
      {intended.length > 0 && (
        <div className="bf-about__chips">
          {intended.map((key) => {
            const code = key.slice(INTENDED.length)
            const words = intendedWords(code)
            return (
              <span key={key} className="bf-chip">
                <span title={words}>{words}</span>
                <IconButton
                  size="sm"
                  icon={<X />}
                  label={`No longer intended: ${words.replace(/^Intended: /, '')}`}
                  onClick={() => {
                    const diagram = doc.openDiagramId ?? undefined
                    const marked = nodes.filter((node) => Object.hasOwn(factsOf(node), key))
                    // One undo step, however many of the selected shapes carried the mark.
                    const store = useDoc.getState()
                    const opened = marked.length > 1 && !store.inGesture()
                    if (opened) store.begin()
                    try {
                      for (const node of marked) unmarkIntended(diagram ? { node: node.id, diagram } : { node: node.id }, code)
                    } finally {
                      if (opened) useDoc.getState().commit()
                    }
                  }}
                />
              </span>
            )
          })}
        </div>
      )}
    </>
  )
  return bare ? (
    body
  ) : (
    <Fold id={ABOUT_FOLD} title={PART_TITLE.about} hint="Not used in a run.">
      {body}
    </Fold>
  )
}
