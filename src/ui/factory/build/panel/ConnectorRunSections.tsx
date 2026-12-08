import { RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { isOwn, readWriteChange, roleWords, ROLE_ORDER } from '../../../../factory/build'
import { kindsOf } from '../../../../model/factory'
import type { EdgeFactory, ID, LinkRole } from '../../../../model/types'
import { FACTORY_LIMITS, LIMITS } from '../../../../model/validate'
import { oneUndoStep } from '../../../inspector/bind'
import { endGesture } from '../../../inspector/edits'
import { common, isMixed, unmix } from '../../../inspector/mixed'
import { cx, IconButton, isImeKey, Segmented, Select, Switch, TextField } from '../../../kit'
import type { SegmentedOption, SelectOption } from '../../../kit'
import { SignPicture } from '../../../lineSigns/SignPicture'
import { PhaseRows } from '../../../phases/marks'
import { setRole } from '../actions'
import { USUAL_FOR_ALL } from '../buildWords'
import {
  allToUsual,
  ANOTHER,
  ANY_KIND,
  areRecordCalls,
  areStoreCalls,
  askFor,
  askForNew,
  carried,
  carryNewKind,
  connectorRows,
  isWrite,
  keepWords,
  kindWords,
  NEW_KIND,
  onlyOptions,
  outcomeRefusal,
  ownOf,
  patchAll,
  READ_FROM_DRAWING,
  ROLE_NOUNS,
  roleIsRead,
  roleSentenceOf,
  roleTitleOf,
  roleToUsual,
  setWeight,
  useConnectors,
  usualKindWords,
  usualWeightWords,
  waysOf,
  weightAmong,
  weightToUsual,
  weightWords,
  whenToUsual,
} from './connectorRows'
import type { ConnectorRow, Connectors } from './connectorRows'
import { hasRoomForKind } from './factoryRows'
import { CountField, Fold, KindChip, KindSelect, MIXED_WORD, ShareField, UsualRow } from './fields'
import { useKeyboardStays, WORDS } from './shapeRows'
import './connectors.css'
import { CALL_FREES_LABEL, callWaitsSentence } from '../../../../factory/words/callWaits'

/**
 * "In a run" for the selected connectors (docs/design/ai-factory-build.md, 3.4 and 7.6): what each one is (a
 * hand-off, a call, a use or a relation) and the rows of that role. The app reads what a connector is from
 * the drawing; here a person sees the reading, in grey, and corrects it with one click, after which it is
 * theirs, in ink. The properties panel draws the section's title and fold and mounts this afresh for every
 * selection (`src/ui/factory/slots.ts`, `InspectorSections.Connector`).
 *
 * The fields are components of their own (`RoleField`, `WhenField`, `CarriesField`…) over one reading of the
 * selection (`useConnectors` in connectorRows.ts, which also has the edits and the words), because the
 * floating toolbar mounts the same ones a second time (quick/ConnectorQuick.tsx).
 */

/* ----------------------------------------------------------------- the fields */

/** A segmented control shows nothing as chosen when it is given a value none of its options has. */
const NO_CHOICE = ''

interface FieldProps {
  of: Connectors
  size?: 'sm' | 'md'
}

/** The four looks of a connector as small pictures: what a hand-off, a call, a use and a relation are drawn as. */
export function RolePicture({ role }: { role: LinkRole }): ReactNode {
  return (
    <svg className="bc-role-picture" viewBox="0 0 28 16" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {role === 'flow' && (
        <>
          <path d="M3 8h20" strokeWidth="2.25" />
          <path d="M19 3.5 24.5 8 19 12.5" strokeWidth="2.25" />
        </>
      )}
      {role === 'call' && (
        <>
          <path d="M3 8h21" strokeWidth="1.1" />
          <path d="M20 4.5 24.5 8 20 11.5" strokeWidth="1.1" />
        </>
      )}
      {role === 'uses' && (
        <>
          <path d="M3 8h17" strokeWidth="1.75" strokeDasharray="4 3.4" />
          <circle cx="23.5" cy="8" r="2.4" fill="currentColor" stroke="none" />
        </>
      )}
      {role === 'link' && <path d="M3 8h22" strokeWidth="1.9" strokeDasharray="0.1 3.6" />}
    </svg>
  )
}

/**
 * "This is": a hand-off, a call, a use or a relation. In the panel the four are words; on the floating toolbar
 * (`pictures`) they are the four looks, each with the sentence it would mean for this connector as its tooltip.
 *
 * While nothing is stored, what is lit is what the drawing says (docs/design/ai-factory-spec.md, 8.4): a press
 * on any of the four stores the role, the lit one too, whose tooltip in the panel says so ("Keep it a call").
 */
export function RoleField({ of, size, pictures, shortcut }: FieldProps & { pictures?: boolean; shortcut?: string }): ReactNode {
  const lit = of.role
  const next = lit === null ? null : ROLE_ORDER[(ROLE_ORDER.indexOf(lit) + 1) % ROLE_ORDER.length]
  const read = roleIsRead(of)
  const options: Array<SegmentedOption<LinkRole | typeof NO_CHOICE>> = ROLE_ORDER.map((role) => ({
    value: role,
    label: pictures ? undefined : roleWords(role),
    icon: pictures ? <RolePicture role={role} /> : undefined,
    title: pictures ? roleTitleOf(of, role) : read && role === lit ? keepWords(role) : undefined,
    // The chord makes it the next of the four: it stands with the one a press would choose.
    shortcut: pictures && role === next ? shortcut : undefined,
  }))
  /** The kit's control says nothing of a press on the segment that is lit: here that press keeps what is lit. */
  const keep = (event: MouseEvent<HTMLSpanElement>) => {
    if (lit === null) return
    const pressed = event.target instanceof Element ? event.target.closest('[role="radio"]') : null
    if (pressed?.getAttribute('aria-checked') === 'true') setRole(of.ids, lit)
  }
  return (
    <span className="bc-keep" onClick={keep}>
      <Segmented
        className={cx('bc-roles', pictures && 'bc-roles--pictures')}
        fill={!pictures}
        size={size}
        aria-label="This is"
        value={lit ?? NO_CHOICE}
        options={options}
        onChange={(role) => {
          if (role !== NO_CHOICE) setRole(of.ids, role)
        }}
      />
    </span>
  )
}

/**
 * "When" a hand-off is taken: for any way that has no connector of its own, or for one outcome of the shape it
 * leaves, each outcome with the icon its line will wear on the stage. A name the shape does not have can be
 * typed: it is added to the shape.
 */
export function WhenField({ of, size }: FieldProps): ReactNode {
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  /** Esc or Enter has settled what the box holds: leaving it then hands nothing over. */
  const settled = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  const on = common(of.now, (each) => each.on)
  const ways = waysOf(of)
  const names = ways.map((way) => way.value).filter((value) => value !== '')
  const options: Array<SelectOption> = [
    ...ways.map((way) => ({ ...way, icon: way.value === '' ? undefined : <SignPicture outcome={way.value} /> })),
    { value: ANOTHER, label: 'Another way…', description: 'Type its name: it is added to the shape' },
  ]

  const typed = name.trim().replace(/\s+/g, ' ')
  /** A name the shape has already, however it was capitalised: that outcome is the one meant. */
  const known = names.find((each) => each.toLowerCase() === typed.toLowerCase())
  const refusal = typed === '' || known ? null : outcomeRefusal(of, typed)
  const close = () => {
    setNaming(false)
    setName('')
  }
  const hand = () => {
    if (typed === '' || refusal) return false
    if (known) askFor(of, known)
    else askForNew(of, typed)
    close()
    return true
  }

  return (
    <div ref={root} className="bc-when">
      <Select
        value={unmix(on, null)}
        options={options}
        placeholder={MIXED_WORD}
        size={size}
        aria-label="When"
        onChange={(next) => {
          if (next === ANOTHER) setNaming(true)
          else askFor(of, next)
        }}
      />
      {naming && (
        <>
          <TextField
            autoFocus
            value={name}
            invalid={refusal !== null}
            size={size}
            placeholder="Its name: escalated"
            aria-label="Name of another way it can end"
            maxLength={FACTORY_LIMITS.outcomeName}
            autoComplete="off"
            spellCheck={false}
            onChange={setName}
            onKeyDown={(e) => {
              if (isImeKey(e.nativeEvent)) return
              if (e.key === 'Escape') settled.current = true
              if (e.key !== 'Enter') return
              e.preventDefault()
              if (!hand()) return
              // The box goes with the name it handed over: the keyboard stays in the row, on the list.
              settled.current = true
              root.current?.querySelector<HTMLElement>('[role="combobox"]')?.focus()
            }}
            onBlur={() => {
              if (settled.current || !hand()) close()
              settled.current = false
            }}
          />
          {refusal && <p className="bc-note bc-note--bad">{refusal}</p>}
        </>
      )}
    </div>
  )
}

/**
 * "Takes only": the one kind of work a hand-off takes; work of another kind goes another way. "Any kind of
 * work" comes first and is the usual: chosen, nothing is stored (docs/design/ai-factory-spec.md, 8.4).
 */
export function OnlyField({ of, size }: FieldProps): ReactNode {
  const only = common(of.now, (each) => each.only)
  return (
    <KindSelect
      className={WORDS}
      value={unmix(only, null)}
      size={size}
      kinds={kindsOf(of.doc)}
      options={onlyOptions(of)}
      onCommit={(next) => patchAll(of.ids, { factory: { only: next === '' ? undefined : next } })}
    />
  )
}

/**
 * "Share": how often one hand-off is taken beside the others for the same outcome. A weight:
 * what is typed is stored on this connector as typed, from 0 to 100, and on no other; beside it its part
 * among the hand-offs for the same outcome, "in 3, 33%".
 */
export function ShareWeightField({ of, size }: FieldProps): ReactNode {
  const edge = of.edges[0]
  const { weight, total, share } = weightAmong(of.doc, edge)
  return (
    <span className="bc-weight">
      <CountField
        label="Share: how often it is taken beside the others"
        value={weight}
        min={0}
        max={FACTORY_LIMITS.weight}
        // A weight is a number, not a count of things: "0.5" beside "1". It is typed as every other number of
        // a run is (8.4: one way of being typed): "6m", "20 min" and "-3" are not read.
        fraction={3}
        size={size}
        // A usual weight typed again and entered is the person's own, as in every other row.
        unset={!isOwn(edge, 'share')}
        onCommit={(next) => setWeight(edge.id, next)}
        {...oneUndoStep}
      />
      <span className="bc-unit">{weightWords(total, share)}</span>
    </span>
  )
}

/**
 * "Carries": the kind of work that travels along it. The first entry is what a connector carries when nobody
 * said: "What it was" for a hand-off, the usual kind of what is called for a call. Every kind follows, the
 * usual one of a call too, so that it can be chosen and is then the person's own, in ink (section 4: "a value
 * equal to the usual one is still stored once the person has set it"). The last entry, "A new kind…", opens a
 * box for a name: the kind is added to the document and carried, in one undo step.
 */
export function CarriesField({ of, size }: FieldProps): ReactNode {
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  /** Esc or Enter has settled what the box holds: leaving it then hands nothing over. */
  const settled = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  const { stored, usual, inForce } = carried(of)
  const call = of.role === 'call'
  const kinds = kindsOf(of.doc)
  const usualKind = call && !isMixed(usual) ? kinds.find((kind) => kind.id === usual) : undefined
  const first: SelectOption = call
    ? { value: '', label: usualKind?.name ?? 'The usual kind', icon: usualKind && <KindChip kind={usualKind} />, description: usualKindWords(of) }
    : { value: '', label: 'What it was' }
  const options: Array<SelectOption> = [first, ...kinds.map((kind) => ({ value: kind.id, label: kind.name, icon: <KindChip kind={kind} /> }))]
  if (hasRoomForKind(of.doc)) options.push({ value: NEW_KIND, label: 'A new kind…', description: 'Type its name: it is added to the kinds of work' })

  const typed = name.trim().replace(/\s+/g, ' ')
  const close = () => {
    setNaming(false)
    setName('')
  }
  const hand = () => {
    if (typed === '') return false
    carryNewKind(of, typed)
    close()
    return true
  }

  return (
    <div ref={root} className="bc-carries">
      <Select
        className={cx('bf-kindselect', WORDS)}
        // "Mixed" also where nothing is stored and what the calls usually carry is not one kind.
        value={isMixed(inForce) ? null : unmix(stored, null)}
        options={options}
        placeholder={MIXED_WORD}
        size={size}
        aria-label="Carries"
        onChange={(next) => {
          if (next === NEW_KIND) setNaming(true)
          else patchAll(of.ids, { factory: { carries: next } })
        }}
      />
      {naming && (
        <TextField
          autoFocus
          value={name}
          size={size}
          placeholder="Its name: tax form"
          aria-label="Name of the new kind of work"
          maxLength={LIMITS.name}
          autoComplete="off"
          spellCheck={false}
          onChange={setName}
          onKeyDown={(e) => {
            if (isImeKey(e.nativeEvent)) return
            if (e.key === 'Escape') settled.current = true
            if (e.key !== 'Enter') return
            e.preventDefault()
            if (!hand()) return
            // The box goes with the name it handed over: the keyboard stays in the row, on the list.
            settled.current = true
            root.current?.querySelector<HTMLElement>('[role="combobox"]')?.focus()
          }}
          onBlur={() => {
            if (settled.current || !hand()) close()
            settled.current = false
          }}
        />
      )}
    </div>
  )
}

/** A call into a store reads or writes: the two kinds "context read" and "memory write", as two big choices. */
export function ReadsWritesField({ of, size }: FieldProps): ReactNode {
  const { inForce } = carried(of)
  const options: Array<SegmentedOption<'reads' | 'writes' | typeof NO_CHOICE>> = [
    { value: 'reads', label: 'Reads' },
    { value: 'writes', label: 'Writes' },
  ]
  return (
    <Segmented
      className="bc-readwrite"
      fill
      size={size}
      aria-label="Reads or writes"
      value={isMixed(inForce) ? NO_CHOICE : isWrite(inForce) ? 'writes' : 'reads'}
      options={options}
      onChange={(next) => {
        if (next !== NO_CHOICE) patchAll(of.ids, readWriteChange(next === 'writes', areRecordCalls(of)))
      }}
    />
  )
}

/** "Times": how many times one visit makes the call. */
export function TimesField({ of, size, prefix, unit = 'in one visit' }: FieldProps & { prefix?: string; unit?: string }): ReactNode {
  const times = common(of.now, (each) => each.times)
  return (
    <CountField
      label="Times: how many times one visit makes the call"
      size={size}
      prefix={prefix}
      unit={unit === '' ? undefined : unit}
      min={0}
      max={FACTORY_LIMITS.times}
      value={unmix(times, null)}
      onCommit={(next) => patchAll(of.ids, { factory: { times: next } })}
      // A held ↑ or ↓ is one undo step, as in every other row.
      {...oneUndoStep}
    />
  )
}

/** "How often": the share of visits that make the call. */
export function OftenField({ of, size }: FieldProps): ReactNode {
  const share = common(of.now, (each) => each.share)
  return (
    <span className="bc-often">
      <span className="bc-unit">In</span>
      <ShareField
        label="How often: the share of visits that make the call"
        size={size}
        unit="of visits"
        value={unmix(share, null)}
        onCommit={(next) => patchAll(of.ids, { factory: { share: next } })}
        {...oneUndoStep}
      />
    </span>
  )
}

/** "Frees its place while it waits": the caller gives up its place and what it uses until the answer comes. */
export function ParksField({ of }: FieldProps): ReactNode {
  const parks = common(of.now, (each) => each.parks)
  return (
    <Switch
      checked={parks === true}
      label={isMixed(parks) ? MIXED_WORD : undefined}
      aria-label={CALL_FREES_LABEL}
      onChange={(next) => patchAll(of.ids, { factory: { parks: next } })}
    />
  )
}

/* ------------------------------------------------------------------- the rows */

function Row({ row, of }: { row: ConnectorRow; of: Connectors }): ReactNode {
  const own = (key: keyof EdgeFactory) => of.edges.some((edge) => isOwn(edge, key))
  const back = (key: keyof EdgeFactory) => () => patchAll(of.ids, { factory: { [key]: undefined } })
  switch (row) {
    case 'when':
      return (
        <UsualRow label="When" stack own={own('on')} usual="any way" onUsual={() => whenToUsual(of)}>
          <WhenField of={of} />
        </UsualRow>
      )
    case 'only':
      return (
        <UsualRow label="Takes only" own={own('only')} usual={ANY_KIND} onUsual={back('only')}>
          <OnlyField of={of} />
        </UsualRow>
      )
    case 'share': {
      const { siblings } = weightAmong(of.doc, of.edges[0])
      return (
        <UsualRow
          label="Share"
          own={own('share')}
          usual={usualWeightWords(of.doc, of.edges[0])}
          onUsual={() => weightToUsual(of.edges[0].id)}
          hint={siblings.length === 0 ? 'No other hand-off leaves the shape for the same outcome, so this one takes all of it.' : undefined}
        >
          <ShareWeightField of={of} />
        </UsualRow>
      )
    }
    case 'carries': {
      const { usual } = carried(of)
      const store = areStoreCalls(of)
      return (
        <UsualRow
          label="Carries"
          className={cx(store && 'bc-row--lines')}
          own={own('carries')}
          usual={isMixed(usual) ? undefined : kindWords(of.doc, usual)}
          onUsual={back('carries')}
        >
          {store ? (
            <div className="bc-lines">
              <ReadsWritesField of={of} />
              <CarriesField of={of} />
            </div>
          ) : (
            <CarriesField of={of} />
          )}
        </UsualRow>
      )
    }
    case 'times':
      return (
        <UsualRow label="Times" own={own('times')} usual="1" onUsual={back('times')}>
          <TimesField of={of} />
        </UsualRow>
      )
    case 'often':
      return (
        <UsualRow label="How often" own={own('share')} usual="in 100% of visits" onUsual={back('share')}>
          <OftenField of={of} />
        </UsualRow>
      )
    case 'parks': {
      const on = of.now.every((each) => each.parks)
      return (
        <UsualRow
          label={CALL_FREES_LABEL}
          className="bc-row--switch"
          own={own('parks')}
          usual="off"
          onUsual={back('parks')}
          hint={callWaitsSentence(on)}
        >
          <ParksField of={of} />
        </UsualRow>
      )
    }
  }
}

export function ConnectorRunSections({ edgeIds }: { edgeIds: readonly ID[] }): ReactNode {
  const of = useConnectors(edgeIds)
  // A number being scrubbed when the selection goes: its undo step is closed then.
  useEffect(() => endGesture, [])
  // "Put the usual numbers back for everything here" goes grey under the key that pressed it: the keyboard stays in the rows.
  const [section, pressed] = useKeyboardStays()
  if (!of) return null
  const usualRole = common(of.usual, (each) => each.role)
  const rows = connectorRows(of)
  const read = roleIsRead(of)
  return (
    <div ref={section} className="bc-rows" data-build-run="" {...pressed}>
      <UsualRow
        label="This is"
        stack
        className="bc-row--role"
        own={!read}
        usual={isMixed(usualRole) ? undefined : `a ${ROLE_NOUNS[usualRole][0]}`}
        onUsual={() => roleToUsual(of)}
        hint={
          <>
            <span className="bc-sentence">{roleSentenceOf(of)}</span>
            {/* Nobody said what it is: the line goes once a role is chosen, the lit one too. */}
            {read && <span className="bc-read">{READ_FROM_DRAWING}</span>}
          </>
        }
      >
        <RoleField of={of} />
      </UsualRow>
      {rows.lead.map((row) => (
        <Row key={row} row={row} of={of} />
      ))}
      {/* Which phase it comes in with and is gone from: in sight without a scroll, before what is folded. */}
      <PhaseRows />
      {rows.more.length > 0 && (
        <Fold id="connector-more" title="More">
          {rows.more.map((row) => (
            <Row key={row} row={row} of={of} />
          ))}
        </Fold>
      )}
      {/* Last, so that the keyboard comes to the rows first; on a line of its own under them (panel.css). */}
      <IconButton
        className="bf-all"
        size="sm"
        icon={<RotateCcw />}
        label={USUAL_FOR_ALL}
        tooltipSide="left"
        disabled={!of.edges.some((edge) => ownOf(of.doc, edge).length > 0)}
        onClick={() => allToUsual(of.ids)}
      />
    </div>
  )
}
