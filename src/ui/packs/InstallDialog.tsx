import { Fragment, useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import type { MemberCame, Plan, PlannedMember, PlannedPack } from '../../extend/packs/install'
import type { Sample } from '../../extend/packs/sampleFiles'
import { ruleKind } from '../../extend/rule/kind'
import { kindsWithRow } from '../../extend/ways'
import { insideCurlyMarks } from '../../model/line'
import { Button, Checkbox, Dialog, TextField, Tooltip } from '../kit'
import { isImeKey } from '../kit/chord'
import { NameChip } from '../kit/NameChip'
import { bringsOf, ownNameShown, packNameOf } from '../myShapes/packs'
import { ArtIcon } from '../rail/ArtIcon'
import { ShapeIcon } from '../rail/ShapeIcon'
import './installDialog.css'
import { useInstallOpen } from './installOpen'
import { canAdd, canBeTicked, install, leave, look, tick, tickAdds, useInstall } from './installStore'
import type { Outcome } from './installStore'
import { becameInFewWords } from './becameInFewWords'
import { ADDED_AT_ONCE, ADDRESS, alsoAdd, CAME_FROM, CLOSE, HOW_TO_WRITE, ICON_SET, INSTALL, INSTALLED, INSTALLING, INSTALLING_SAYS, LOOK, LOOKING, LOOKING_SAYS, MEMBERS, MEMBERS_IN_PACK, MEMBERS_SAY, membersOf, NOT_INSTALLED, NOT_NOW, PACK, REPLACES, replacedSays, RULE_CHECKS_ALL, SAME, SAMPLES, SET_DRAWN, STANDS_ALREADY, TITLE } from './installWords'
import { cardNoteLast, keptInFewWords } from './keptInFewWords'
import { useSamplesDrawn } from './samplesDrawn'

/**
 * The name of a pack in its chip: what "My shapes…" and the card call a pack of that name and that folder. It is a
 * stranger's text, so it is laid as text, and never alone where it could be taken for a button: a tick box or
 * words of the app stand before it.
 */
function Named({ pack }: { pack: Pick<PlannedPack, 'id' | 'name'> }) {
  return <NameChip name={insideCurlyMarks(packNameOf(pack))} />
}

/** The names of several packs, each in its chip, with the commas that the app sets between them. */
function NamedAll({ packs }: { packs: readonly Pick<PlannedPack, 'id' | 'name'>[] }) {
  return packs.map((pack, at) => (
    <Fragment key={pack.id}>
      {at > 0 && ', '}
      <Named pack={pack} />
    </Fragment>
  ))
}

/** One of the server's sentences about a row, or the app's own, whole, as text. */
function Why({ children }: { children: string }) {
  return <span className="pack-install__why">{children}</span>
}

/** The side of the picture of a sample and of a concept drawn in an icon set, in px. It does not grow with the text: six stand on one line at every size. */
const SAMPLE_SIDE = 36

/**
 * The place of one small picture of a row, with what it is called: a listener hears that as the name of the
 * picture and the pointer reads it in a hint. A place of whose name nothing shows is hidden from a listener. It
 * takes no press and no stop of the keyboard.
 */
function PicturePlace({ name, children }: { name: string; children: ReactNode }) {
  return (
    <Tooltip content={name}>
      <span className="pack-install__sample" style={{ width: SAMPLE_SIDE, height: SAMPLE_SIDE }} {...(name ? { role: 'img', 'aria-label': name } : { 'aria-hidden': true })}>
        {children}
      </span>
    </Tooltip>
  )
}

/**
 * One sample of a pack: its picture once that was read; until then, and where none is read, the outline of its
 * shape in its colour; where it has no shape either, a plain place. What the sample is called is a stranger's
 * text, laid as text.
 */
function SamplePlace({ sample }: { sample: Sample }) {
  const artwork = useSamplesDrawn(({ drawn }) => drawn.get(sample))
  return <PicturePlace name={ownNameShown(sample.name)}>{artwork ? <ArtIcon artwork={artwork} size={SAMPLE_SIDE} /> : sample.kind && <ShapeIcon kind={sample.kind} fill={sample.fill ?? undefined} size={SAMPLE_SIDE} />}</PicturePlace>
}

/** The samples of a pack on one line, in the order of the answer: its height is that of a picture from the moment the list is drawn. */
function Samples({ samples }: { samples: readonly Sample[] }) {
  return (
    <span className="pack-install__samples" role="group" aria-label={SAMPLES}>
      {samples.map((sample, at) => (
        <SamplePlace key={at} sample={sample} />
      ))}
    </span>
  )
}

/**
 * A few shapes of the app as the icon set of a pack draws them, on one line under what the set holds: the look
 * is seen before the pack is installed. Each is named by the app's own name of the shape. Nothing stands here
 * for a pack of which no set is drawn.
 */
function SetDrawn({ pack }: { pack: string }) {
  const concepts = useSamplesDrawn(({ sets }) => sets.get(pack))
  if (!concepts || concepts.length === 0) return null
  return (
    <span className="pack-install__samples" role="group" aria-label={SET_DRAWN}>
      {concepts.map(({ name, artwork }) => (
        <PicturePlace key={name} name={name}>
          <ArtIcon artwork={artwork} size={SAMPLE_SIDE} />
        </PicturePlace>
      ))}
    </span>
  )
}

interface MemberLineProps {
  /** The app's word for the kind of the member. */
  word: string
  member: PlannedMember
  /** What its button reads. */
  few: string
  unfolded: boolean
  /** Its button is the stop of the Tab key among the lines of its pack. */
  stop: boolean
  onPress: () => void
  /** Its button took the keyboard. */
  onKeyboard: () => void
}

/**
 * One view or rule of a pack: the app's word for its kind, its name in a chip, and a few words of the app: what
 * the workspace keeps under its id, or, after an install, what became of it. The few words are a button: a press unfolds, under the line, the id in
 * round marks and the server's sentence, whole, and a second press folds them. The name, the id and the
 * sentence are laid as text, outside the button. A sentence that ends with a note about the name (letters that
 * can look like others, or a name that shows nothing) keeps that note in sight under a folded line.
 */
function MemberLine({ word, member: { id, name, says }, few, unfolded, stop, onPress, onKeyboard }: MemberLineProps) {
  const under = useId()
  const note = cardNoteLast(says)
  const line = useRef<HTMLSpanElement>(null)
  // What a press unfolds may lie under the foot of the dialog: the line comes into sight with it.
  useEffect(() => {
    if (unfolded) line.current?.scrollIntoView({ block: 'nearest' })
  }, [unfolded])
  return (
    <span ref={line} className="pack-install__member">
      {word} <NameChip name={insideCurlyMarks(name)} />{' '}
      <button type="button" className="pack-install__member-kept" tabIndex={stop ? 0 : -1} aria-expanded={unfolded} aria-controls={unfolded ? under : undefined} onClick={onPress} onFocus={onKeyboard}>
        <span className="pack-install__member-mark" aria-hidden="true" />
        {few}
      </button>
      {unfolded ? (
        <span id={under} className="pack-install__member-whole">
          <span className="pack-install__member-id">({id})</span> <Why>{says}</Why>
        </span>
      ) : (
        note !== undefined && (
          <span className="pack-install__member-whole">
            <Why>{note}</Why>
          </span>
        )
      )}
    </span>
  )
}

/** Where a key leads among the lines of a pack, from a line to a line, each by its place; the last place is handed too. Down and Up stop at the ends. */
const LINE_KEYS: Readonly<Record<string, (from: number, last: number) => number>> = {
  ArrowDown: (from, last) => Math.min(from + 1, last),
  ArrowUp: (from) => Math.max(from - 1, 0),
  Home: () => 0,
  End: (_from, last) => last,
}

interface Line<Member extends PlannedMember> {
  word: string
  member: Member
}

/** The lines of the views and rules of a pack: each with the name of the row of its kind among the kinds of the app. One of a kind that has no row there has no line: a word of an answer is never shown as a word of the app. */
function linesOf<Member extends PlannedMember>(members: readonly Member[]): Line<Member>[] {
  const words = new Map(kindsWithRow().map(({ id, name }) => [id, name]))
  return members.flatMap((member) => {
    const word = words.get(member.kind)
    return word === undefined ? [] : [{ word, member }]
  })
}

interface MembersProps<Member extends PlannedMember> {
  lines: readonly Line<Member>[]
  /** What stands once over the lines. */
  say: ReactNode
  /** What the button of a line reads. */
  fewOf: (member: Member) => string
  /** The place of the line that is unfolded among the lines of this pack, or null. */
  unfolded: number | null
  onPress: (line: number) => void
}

/**
 * The views and rules of a pack: what is said over them, then one line each in the order of the answer. A
 * listener hears the lines of a pack as one group. They are one stop of the Tab key, the first
 * line or the one that the keyboard left; the keys Down, Up, Home and End move from line to line. A list that
 * comes later begins at its first line again: a look takes the list away first.
 */
function Members<Member extends PlannedMember>({ lines, say, fewOf, unfolded, onPress }: MembersProps<Member>) {
  const [left, setLeft] = useState(0)
  const group = useRef<HTMLSpanElement>(null)
  const moveByKey = (event: KeyboardEvent<HTMLSpanElement>): void => {
    if (!Object.hasOwn(LINE_KEYS, event.key) || event.ctrlKey || event.metaKey || event.altKey) return
    const buttons = [...(group.current?.querySelectorAll<HTMLElement>('.pack-install__member-kept') ?? [])]
    const from = buttons.findIndex((button) => button === document.activeElement)
    if (from < 0) return
    event.preventDefault()
    buttons[LINE_KEYS[event.key](from, buttons.length - 1)].focus()
  }
  return (
    <span ref={group} className="pack-install__members" role="group" aria-label={MEMBERS} onKeyDown={moveByKey}>
      <span className="pack-install__members-say">{say}</span>
      {lines.map(({ word, member }, at) => (
        <MemberLine key={at} word={word} member={member} few={fewOf(member)} unfolded={unfolded === at} stop={left === at} onPress={() => onPress(at)} onKeyboard={() => setLeft(at)} />
      ))}
    </span>
  )
}

interface AddsTickProps {
  pack: string
  /** The lines of those that a yes adds. */
  adds: readonly Line<PlannedMember>[]
  checked: boolean
  disabled: boolean
}

/** The tick that adds the views and rules of a pack with its install. Its words, what follows among them, are its name. */
function AddsTick({ pack, adds, checked, disabled }: AddsTickProps) {
  const follows = adds.some(({ member }) => member.kind === ruleKind.id) ? `${ADDED_AT_ONCE} ${RULE_CHECKS_ALL}` : ADDED_AT_ONCE
  return (
    <Checkbox
      className="pack-install__adds"
      checked={checked}
      disabled={disabled}
      onChange={(on) => tickAdds(pack, on)}
      label={
        <>
          {alsoAdd(adds.length)}
          <Why>{follows}</Why>
        </>
      }
    />
  )
}

interface PlanRowProps extends Pick<MembersProps<PlannedMember>, 'unfolded' | 'onPress'> {
  pack: PlannedPack
  ticked: boolean
  /** The tick that adds its views and rules is on. */
  addsToo: boolean
  /** That tick can be turned. */
  addable: boolean
  /** The ticks cannot be turned: it installs. */
  held: boolean
}

/**
 * A pack of the plan: a tick box named by the pack where an install would write it, what it brings, its samples
 * where the answer hands some, what its icon set holds with a few shapes drawn in it, and under them what the
 * server says of it, with a line for each view and rule that it brings before what would be left of it, and
 * under those lines the tick that adds them, where some can be added: grey until the pack is ticked. A pack
 * that is installed already or left out has no tick box of its own, no samples and no shape drawn in its set,
 * and says why. The lines and the tick under them are there for one that is installed already while some can be
 * added.
 */
function PlanRow({ pack, ticked, addsToo, addable, held, unfolded, onPress }: PlanRowProps) {
  const lines = linesOf(pack.members)
  const shown = lines.filter(({ member }) => pack.adds?.includes(member.id))
  // A yes adds every one that the pack adds, so it is asked only where each of them has a line.
  const adds = shown.length === pack.adds?.length ? shown : []
  return (
    <li className="pack-install__row">
      {canBeTicked(pack) ? (
        <Checkbox checked={ticked} disabled={held} onChange={(on) => tick(pack.id, on)} label={<Named pack={pack} />} />
      ) : (
        <span className="pack-install__unticked">
          {PACK}
          <Named pack={pack} />
        </span>
      )}
      <span className="pack-install__brings">{bringsOf(pack.icons, pack.shapes, pack.iconSet !== undefined)}</span>
      {pack.samples.length > 0 && <Samples samples={pack.samples} />}
      {canBeTicked(pack) && pack.iconSet !== undefined && (
        <>
          <span className="pack-install__why">
            {ICON_SET.before}
            {pack.iconSet}
            {ICON_SET.after}
          </span>
          <SetDrawn pack={pack.id} />
        </>
      )}
      {pack.does === 'replace' && (
        <span className="pack-install__why">
          {REPLACES.before}
          <Named pack={{ id: pack.replaces ?? pack.id, name: '' }} />
          {REPLACES.after}
        </span>
      )}
      {pack.does === 'same' && <Why>{adds.length > 0 ? STANDS_ALREADY : SAME}</Why>}
      {pack.why !== null && <Why>{pack.why}</Why>}
      {lines.length > 0 && <Members lines={lines} say={adds.length > 0 ? MEMBERS_IN_PACK : MEMBERS_SAY} fewOf={({ says }) => keptInFewWords(says)} unfolded={unfolded} onPress={onPress} />}
      {adds.length > 0 && <AddsTick pack={pack.id} adds={adds} checked={addsToo} disabled={held || !addable} />}
      {canBeTicked(pack) && pack.left.map((sentence, at) => <Why key={at}>{sentence}</Why>)}
    </li>
  )
}

interface CameProps {
  outcome: Outcome
  /** The line of a view or a rule that is unfolded, by its pack and its place among the lines of that pack. */
  unfolded: { pack: string; line: number } | null
  onPress: (pack: string, line: number) => void
}

/** What an install did: the packs that are new and those that were replaced; or, where it stopped at a pack, those that were installed and those that were not, each of these with the server's sentence about it under its name. Then, for each pack whose views and rules were to be added, what became of each. */
function Came({ outcome, unfolded, onPress }: CameProps) {
  const { did, of } = outcome
  const packOf = (id: string): Pick<PlannedPack, 'id' | 'name'> => of.find((pack) => pack.id === id) ?? { id, name: '' }
  const replaced = did.stopped === null ? did.installed.filter((id) => did.replaced.includes(id)).map(packOf) : []
  const installed = did.installed.map(packOf).filter(({ id }) => !replaced.some((one) => one.id === id))
  const says = replacedSays(replaced.length)
  const ofPacks = [...new Set(did.members.map(({ pack }) => pack))].map((pack) => ({ pack, lines: linesOf<MemberCame>(did.members.filter((member) => member.pack === pack)) }))
  return (
    <>
      {installed.length > 0 && (
        <p className="pack-install__came">
          {INSTALLED.before}
          <NamedAll packs={installed} />
          {INSTALLED.after}
        </p>
      )}
      {replaced.length > 0 && (
        <p className="pack-install__came">
          {says.before}
          <NamedAll packs={replaced} />
          {says.after}
        </p>
      )}
      {did.notInstalled.map(({ id, why }) => (
        <p key={id} className="pack-install__came">
          {NOT_INSTALLED}
          <Named pack={packOf(id)} />
          {why !== '' && <Why>{why}</Why>}
        </p>
      ))}
      {ofPacks.map(
        ({ pack, lines }) =>
          lines.length > 0 && (
            <Members
              key={pack}
              lines={lines}
              say={
                <>
                  {membersOf.before}
                  <Named pack={packOf(pack)} />
                  {membersOf.after}
                </>
              }
              fewOf={becameInFewWords}
              unfolded={unfolded?.pack === pack ? unfolded.line : null}
              onPress={(line) => onPress(pack, line)}
            />
          ),
      )}
    </>
  )
}

/**
 * The dialog "Install packs from GitHub", over Settings: a person writes the address of a folder of packs, sees
 * what an install would do as a list with ticks, and says yes. The server is asked at a press of "Look" or at
 * the key of a new line in the field, once however long that key is held, never while a person types and not
 * when the field is left. Every word of
 * an answer is laid as text, and of a sample of a pack the app shows its own drawing: the outline of its shape,
 * then the artwork that the reader of a pack's picture wrote. Of the icon set of a pack it draws a few shapes
 * from what the check of a set wrote. Nothing more is asked for them. The dialog can be
 * left at any moment: a look is called off, an install runs on, and nothing of a sample is kept. Opened from
 * the row of a pack, the field begins with the address that the pack came from; nothing is asked for it until a
 * person looks.
 */
/** How long the window has stood before its button “Look” takes a press of the pointer, in milliseconds. */
const LOOK_RESTS_MS = 500

/**
 * Whether a click on “Look” is a person's press of it, in a window that came at `came` on the page's clock. The
 * keyboard's press (a count of no clicks) always is. The pointer's is when it is the first click of its run and
 * the window has stood for its rest: a run of clicks that began on what lay under the window, and a click that
 * was on its way as the window came, were not aimed at the button.
 */
const pressesLook = (click: Pick<MouseEvent, 'detail' | 'timeStamp'>, came: number): boolean => click.detail === 0 || (click.detail === 1 && click.timeStamp - came > LOOK_RESTS_MS)

export default function InstallDialog() {
  const [address, setAddress] = useState(() => useInstallOpen.getState().address)
  const { looking, installing, refusal, plan, ticked, addsOf, outcome } = useInstall()
  /** The one line of a view or a rule that is unfolded: the list or what an install came to that it was pressed in, its pack, and its place among the lines of that pack. What came later has none. */
  const [pressed, setPressed] = useState<{ of: Plan | Outcome; pack: string; line: number } | null>(null)
  const shown = plan ?? outcome
  const unfolded = pressed !== null && pressed.of === shown ? pressed : null
  const pressLine = (pack: string, line: number): void => setPressed(shown === null || (unfolded?.pack === pack && unfolded.line === line) ? null : { of: shown, pack, line })
  const hint = useId()
  const field = useRef<HTMLInputElement>(null)
  const rows = useRef<HTMLUListElement>(null)
  /** When the window came, on the page's clock: until it has, no moment is late enough. */
  const came = useRef(Number.POSITIVE_INFINITY)
  useEffect(() => {
    came.current = performance.now()
  }, [])

  // After a refusal, and once an install has said what it did, the keyboard is in the field; when a list comes, on its first tick box, or in the field where no row can be ticked.
  useEffect(() => {
    if (refusal || outcome) field.current?.focus()
  }, [refusal, outcome])
  useEffect(() => {
    if (plan) (rows.current?.querySelector<HTMLElement>('input') ?? field.current)?.focus()
  }, [plan])

  const busy = looking || installing
  const offers = plan?.packs.some((pack) => canBeTicked(pack) || pack.adds) ?? false
  const lookOnNewLine = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== 'Enter' || isImeKey(event.nativeEvent)) return
    event.preventDefault()
    // A key that is held down repeats: only its first press looks.
    if (event.repeat) return
    look(address)
  }
  // The key of a new line is the key that looked, and when a list comes the keyboard is on its first tick box: in the list that key turns no tick. The blank key does, as in every browser.
  const newLineTicksNothing = (event: KeyboardEvent<HTMLUListElement>): void => {
    if (event.key === 'Enter') event.stopPropagation()
  }
  // A button that cannot act now is greyed and not switched off: a button switched off under the hand drops the keyboard to the page.
  const footer = (
    <>
      <Button onClick={leave}>{outcome ? CLOSE : NOT_NOW}</Button>
      <Button variant={offers ? 'default' : 'primary'} aria-disabled={busy || address.trim() === '' || undefined} onClick={(click) => pressesLook(click, came.current) && look(address)}>
        {looking ? LOOKING : LOOK}
      </Button>
      {offers && (
        <Button variant="primary" aria-disabled={installing || ticked.size + addsOf.size === 0 || undefined} onClick={install}>
          {installing ? INSTALLING : INSTALL}
        </Button>
      )}
    </>
  )
  return (
    <Dialog open onClose={leave} title={TITLE} width={520} className="pack-install" footer={footer}>
      <TextField ref={field} data-autofocus aria-label={ADDRESS} aria-describedby={hint} value={address} onChange={setAddress} onKeyDown={lookOnNewLine} invalid={refusal?.marksField} spellCheck={false} autoComplete="off" autoCapitalize="off" />
      <p id={hint} className="pack-install__hint">
        {HOW_TO_WRITE}
      </p>
      <div role="alert" className="pack-install__refusal">
        {refusal?.says.map((sentence, at) => (
          <p key={at}>{sentence}</p>
        ))}
      </div>
      <div role="status" className="pack-install__status">
        {looking && <p>{LOOKING_SAYS}</p>}
        {installing && <p>{INSTALLING_SAYS}</p>}
        {outcome && <Came outcome={outcome} unfolded={unfolded} onPress={pressLine} />}
      </div>
      {plan && (
        <>
          <p className="pack-install__from">
            {CAME_FROM.before}
            <span>{plan.from}</span>
            {plan.folder !== '' && (
              <>
                {CAME_FROM.between}
                <code>{plan.folder}</code>
              </>
            )}
            {CAME_FROM.after}
          </p>
          <ul ref={rows} className="pack-install__rows" onKeyDownCapture={newLineTicksNothing}>
            {plan.packs.map((pack) => (
              <PlanRow
                key={pack.id}
                pack={pack}
                ticked={ticked.has(pack.id)}
                addsToo={addsOf.has(pack.id)}
                addable={canAdd(pack, ticked)}
                held={installing}
                unfolded={unfolded?.pack === pack.id ? unfolded.line : null}
                onPress={(line) => pressLine(pack.id, line)}
              />
            ))}
          </ul>
          {plan.said.map((sentence, at) => (
            <p key={at} className="pack-install__says">
              {sentence}
            </p>
          ))}
        </>
      )}
    </Dialog>
  )
}
