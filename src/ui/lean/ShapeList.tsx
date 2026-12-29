import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { flushSync } from 'react-dom'
import { isOfficialArt, packArtwork } from '../../art'
import { pointerOnStage } from '../../commands/context'
import { FIND_A_COMMAND } from '../../commands/defs/help'
import { layCfnTypeCommands } from '../../commands/defs/insertCfn'
import { commandHint } from '../../commands/meta'
import { nextCommandIndex } from '../../commands/palette/model'
import type { PaletteItem } from '../../commands/palette/model'
import { allCommands, keyWord, onCommandsChanged, runCommand, shortcutLabel } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { FAMILIES, noShapeFound, SHAPE, SHAPE_FIELD, SHAPE_SAYS, SHAPE_SAYS_TYPED, shapeListKeys, SHAPES, typingCanFind, underFind } from '../../factory/words/leanLines'
import { onPointerCrossesStage } from '../../scene/pointerOver'
import { useActiveLayer } from '../../store/selectors'
import { useShapeGrouping } from '../../store/shapeGrouping'
import { usePartOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { layDoors } from '../chrome/leanStands'
import { useCommand } from '../chrome/useCommand'
import type { CommandState } from '../chrome/useCommand'
import { Button, isImeKey, Popover, TextField } from '../kit'
import { typesText } from '../kit/chord'
import { dropFocus } from '../kit/focus'
import { ArtIcon } from '../rail/ArtIcon'
import { AwsRowSign } from '../rail/AwsRowSign'
import { releaseCapture } from '../rail/carry'
import type { LibraryEntry } from '../rail/library'
import { OwnShapesDoor } from '../rail/OwnShapesDoor'
import { CLOUD_AREA, cloudMakerPacks, heardAsDoor, makerAlone, OPENS } from '../rail/packGroups'
import { recentConcepts } from '../rail/recent'
import { ShapeIcon } from '../rail/ShapeIcon'
import { useShapeTheme } from '../rail/themes'
import { OPEN_SETTINGS } from '../settings/commands'
import { TYPED_LETTERS_PART } from '../settings/TypedLettersPart'
import { SETTINGS } from '../settings/words'
import { AwsHolder } from './AwsHolder'
import { useCutEdges } from './cutEdges'
import { useLetterStartsAName } from './letterStarts'
import { oneLetterTakenBack } from './lettersSaid'
import { useAreaGivesWay } from './namesRoom'
import { awsCount, carryOffTheList, entryOf, familyOf, familyRows, joinedBy, kindRows, landKind, landsSays, lastUsedUnder, lightBegins, namesOf, stripOf, takeInHand, typedKinds, usedBefore } from './shapeRows'
import type { Family } from './shapeRows'

/*
 * “SHAPE…” OF THE TOOL LINE, AND THE LIST OF SHAPES IT OPENS UPWARD (the simple UI, UI-v2): the kit's panel on
 * the kit's button, the kit's field at its head with the keyboard in it. WITH NOTHING TYPED the list shows the
 * library's packs, or its families where this browser groups shapes by category (the Library's choice: the
 * list has no control for it): their names at its left with their counts of kinds, what was used before first,
 * and at the column's foot one area under the words “Cloud services”: AWS's door, its name ending in three
 * dots as a row that opens a list of its own, then each pack of a cloud maker's services, drawn by its maker alone; at its right the kinds of one name at a time. The
 * names above the area roll in the room that it leaves, never less than three names: where the column has no
 * room for both, the area rolls with the names, as their end (./namesRoom.ts). What rolls has a soft edge
 * where it goes on (./cutEdges.ts). WITH LETTERS TYPED the
 * rows are the kinds of shape that the list of commands gives for them, the first lit (./shapeRows.ts). The
 * arrows move the light, and Return or a press on a row puts that kind on the drawing: under the pointer while
 * it rests on the drawing, else in the middle of what is in sight, or at the right of the one selected shape,
 * connected from it; Return with Option held, the key of
 * the list of commands, lands it on its own though a shape is selected. One line under the field says which
 * before the press, and names that key while a shape is selected; a strip under the rows says what the lit kind
 * is and what it goes with. A ROW THAT IS
 * CARRIED OFF THE LIST with the button held closes the list and lands where it is let go on the drawing, joined
 * to nothing; with Shift held at a press on a row the kind stays in the hand instead, for several (the rail's
 * own road: ./shapeRows.ts). Esc closes the list. While an input method puts a word together, the keys of the
 * field are its own: Return then accepts a candidate and lands nothing. A character typed while the keyboard is on
 * a name or on AWS's door goes into the field, which takes the keyboard; Space presses that button. The button is lit while a kind that is no text is in the
 * hand. The list lays its opening as a door (../chrome/leanStands.ts) for as long as the button is in the page,
 * so that a card outside this folder opens what the button opens; with a first text handed to that door the list
 * opens with it in its field, the caret after it and the first kind that it finds lit.
 */

/** The registry's command of AWS's door: the door under the names is that command under its own title. */
const AWS_DOOR = 'insert.aws'

/** The side of a kind's small picture on a row, in px. */
const PICTURE = 16

/** The command whose own `checked` says that a text is in the hand: “Shape…” is not lit for a text. */
const TEXT_IN_HAND = 'insert.text'

/** Every command of the registry: the same array until the registry changes, as a store's snapshot must be. */
let registered: Command[] | null = null
onCommandsChanged(() => {
  registered = null
})
const everyCommand = (): Command[] => (registered ??= allCommands())

/**
 * A kind's small picture: the shape theme's artwork where the library's entry has one, else its outline in the
 * kind's colour, chosen as the rail's own rows choose (../rail/PickList.tsx). A kind that wears a picture of
 * AWS's own, and one that the library does not hold (a service of AWS, a type of AWS CloudFormation, a copied
 * pack's shape), wears what the list of commands draws before its row: that picture where the page starts with
 * it, else the chip of the kind's colour. So opening the list fetches nothing: asking for a picture that comes
 * later would fetch its whole set.
 */
function Picture({ row, entry }: { row: PaletteItem; entry: LibraryEntry | undefined }) {
  if (!entry || isOfficialArt(entry.art)) return row.swatch ? <AwsRowSign commandId={row.command.id} colour={row.swatch} /> : null
  const artwork = packArtwork(entry.art)
  return artwork ? <ArtIcon artwork={artwork} size={PICTURE} /> : <ShapeIcon kind={entry.kind} fill={entry.fill} size={PICTURE} />
}

/** A row: the kind's small picture, its name, whose it is, the word that found it, what it is, and under typed letters its family last. */
function Row({ row, entry, family, id, lit, says, onLight, onPress, onLand }: { row: PaletteItem; entry: LibraryEntry | undefined; family: string | undefined; id: string; lit: boolean; says: string; onLight: () => void; onPress: (e: PointerEvent) => void; onLand: (keep: boolean) => void }) {
  return (
    <div
      id={id}
      role="option"
      aria-selected={lit}
      aria-disabled={!row.enabled || undefined}
      aria-describedby={lit ? says : undefined}
      data-command={row.command.id}
      className="lean-shapes__row"
      onMouseMove={onLight}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        // A finger or a pen captures the pointer for the row it pressed: let go, so that the press can leave the list and the stage sees it arrive and end.
        releaseCapture(e)
        onPress(e)
      }}
      onClick={(e) => onLand(e.shiftKey)}
    >
      <span className="lean-shapes__lead" aria-hidden="true">
        <Picture row={row} entry={entry} />
      </span>
      <span className="lean-shapes__name">{row.command.title}</span>
      {row.whose && <span className="lean-shapes__whose">{row.whose}</span>}
      {row.also && <span className="lean-shapes__whose">also: {row.also}</span>}
      <span className="lean-shapes__is">{row.hint}</span>
      {family !== undefined && <span className="lean-shapes__family">{family}</span>}
    </div>
  )
}

/** The strip under the rows: what the lit kind is called, what it is and what it usually goes with. It keeps its room, so that the rows stand still while the light moves. */
function Strip({ id, row }: { id: string; row: PaletteItem | undefined }) {
  const words = row && stripOf(row)
  return (
    <p id={id} className="lean-shapes__strip">
      {words && (
        <>
          <strong title={words.name}>{words.name}</strong>
          {words.is && <span title={words.is}>{words.is}</span>}
          {words.with && <span title={words.with}>{words.with}</span>}
        </>
      )}
    </p>
  )
}

/**
 * AWS's door, under the names, told as a row that opens a list of its own: the registry's own command under its own title, with how
 * many of AWS's services stand behind it, or fit the typed letters. A press closes the list and opens
 * the door where the door stands: on “Shape…” (./AwsHolder.tsx), or on the rail where the open place has its
 * classic bars.
 */
function Door({ door, typed, close }: { door: CommandState; typed: string; close: () => void }) {
  const count = useMemo(() => awsCount(typed), [typed])
  return (
    <Button
      variant="ghost"
      size="sm"
      className="lean-shapes__group lean-shapes__door"
      data-command={AWS_DOOR}
      title={commandHint(AWS_DOOR)}
      aria-label={door.title === undefined ? undefined : heardAsDoor(door.title, count)}
      disabled={!door.enabled}
      onClick={() => {
        close()
        runCommand(AWS_DOOR)
      }}
    >
      <span className="lean-shapes__group-parts">
        <span className="lean-shapes__group-name">{door.title}</span>
        <span className="lean-shapes__opens">{OPENS}</span>
        <span className="lean-shapes__count">{count}</span>
      </span>
    </Button>
  )
}

/**
 * What the list says where no kind fits what was typed. While a typed letter starts the name of a shape the word
 * may have been meant for a shape that is on the drawing, so it goes on with where one is found, and ends with
 * where typing is made to find one: the dialog by its name and its key, and the part by its heading.
 */
function noneSays(typed: string, door: string | undefined, typing: boolean): string {
  const none = noShapeFound(typed, door)
  if (!typing) return none
  return [none, underFind(shortcutLabel(FIND_A_COMMAND)), typingCanFind(SETTINGS, shortcutLabel(OPEN_SETTINGS), TYPED_LETTERS_PART.title)].join(' ')
}

/** The open list: the field, the line of where a press lands, the families' names, the rows and the strip. `first`: the text that its field begins with, where the door was handed one. */
function List({ close, first }: { close: () => void; first: string }) {
  const plain = useUI((s) => s.appMode !== 'factory')
  // The list shows the diagram's shape theme, as the library does.
  const themeId = useShapeTheme()
  // The rows follow the registry: a command that is registered while the list is open is a row without a second opening.
  const commands = useSyncExternalStore(onCommandsChanged, everyCommand)
  // The commands of CloudFormation's resource types are made the first time a list asks for them, as the list of commands makes them.
  useLayoutEffect(() => layCfnTypeCommands(), [])
  const grouping = useShapeGrouping()
  const families = useMemo(() => namesOf(grouping, plain, themeId), [grouping, plain, themeId])
  // What was used before is read as the list opens, as the library reads it: a pick is remembered at once, and taking it in would move the names under the pointer.
  const [used] = useState(() => usedBefore(families, recentConcepts(), lastUsedUnder(grouping)))
  const names = useMemo(() => (used ? [used, ...families] : families), [used, families])
  const [typed, setTyped] = useState(first)
  // The light begins on what was used before; else on the kind that leads by category, under the name that holds it.
  const [begins] = useState(() => (used ? { name: used.name, at: 0 } : lightBegins(families, plain, themeId)))
  const [shown, setShown] = useState(begins.name)
  // A first text is a word typed: the first kind that it finds is lit.
  const [lit, setLit] = useState(first === '' ? begins.at : 0)
  const searching = typed.trim() !== ''
  const adds = useMemo(() => kindRows(commands), [commands])
  const kinds = useMemo(() => (searching ? typedKinds(commands, typed) : familyRows(names.find((family) => family.name === shown) ?? names[0], adds)), [searching, commands, typed, names, shown, adds])
  const noneFits = searching && kinds.length === 0
  const listId = useId()
  const landsId = useId()
  const stripId = useId()
  const areaId = useId()
  const parts = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const rows = useRef<HTMLDivElement>(null)
  const column = useRef<HTMLDivElement>(null)
  const groups = useRef<HTMLUListElement>(null)
  /** The packs of cloud makers' services: their names stand under AWS's door in one area at the column's foot, and the other names roll above it. */
  const makers = useMemo(() => cloudMakerPacks().map((pack) => pack.group), [])
  const [rolled, ofMakers] = useMemo(() => [names.filter((family) => !makers.includes(family.name)), names.filter((family) => makers.includes(family.name))], [names, makers])
  // Where the column has no room for three names and what stands under them, that gives way: the column rolls, not the names alone.
  const areaRolls = useAreaGivesWay(groups)
  // Where what rolls is more than its room holds, it shows at which edge it goes on.
  const goesOn = useCutEdges(areaRolls ? column : groups, true, rolled.length)
  /** The soft edges, for the one box that rolls. */
  const softEdges = (rolls: boolean) => (rolls ? { 'data-more-above': goesOn.above || undefined, 'data-more-below': goesOn.below || undefined, onScroll: goesOn.measure } : undefined)
  const layer = useActiveLayer()
  const door = useCommand(AWS_DOOR)
  // Where a typed letter starts the name of a shape, a word that finds none may have been meant for the list of commands: the sentence of no shape then names the foot's button of that list, with its key.
  const typing = useLetterStartsAName()
  // What the line says hangs on what is selected, on the shapes' names and on whether the pointer rests on the drawing: read again when one of them changes.
  useUI((s) => s.selection)
  usePartOnStage((drawn) => drawn.nodes)
  useSyncExternalStore(onPointerCrossesStage, pointerOnStage)
  const at = Math.min(lit, kinds.length - 1)
  const rowId = (index: number): string => `${listId}-${index}`

  // The lit row and the lit name are in sight, however far the arrows walked.
  useLayoutEffect(() => {
    rows.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [at, kinds])
  useLayoutEffect(() => {
    column.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [shown, areaRolls])

  /** A press on a row, or Return on the lit one: the list closes, the keyboard is the drawing's, and the kind lands with its name open; with Option held at Return (`alone`) it lands on its own though a shape is selected; with Shift held at the press (`keep`) it stays in the hand instead. A row that cannot run stays, with the list. */
  const land = (row: PaletteItem | undefined, { keep = false, alone = false, byEnter = false } = {}): void => {
    if (!row?.enabled) return
    close()
    if (keep) takeInHand(row)
    else landKind(row, { connected: !alone, byEnter })
  }

  /** A press went down on a row: it is followed, and where it leaves the list's box the row's kind goes with it. */
  const follow = (e: PointerEvent, row: PaletteItem): void => {
    if (parts.current) carryOffTheList({ pointerId: e.pointerId, pointerType: e.pointerType, currentTarget: parts.current }, row, close)
  }

  /** A name of the list: its family's kinds stand at the right, the first lit, and the field is empty. */
  const show = (family: string): void => {
    setTyped('')
    setShown(family)
    setLit(0)
  }

  /** A name of the column as a quiet button, lit while its kinds stand at the right. A cloud maker's name draws its maker alone: a screen reader hears the pack's whole name with its count. */
  const nameOf = (family: Family, maker: boolean) => (
    <Button variant="ghost" size="sm" className="lean-shapes__group" aria-current={!searching && family.name === shown ? 'true' : undefined} aria-label={maker ? `${family.name} ${family.kinds.length}` : undefined} onClick={() => show(family.name)}>
      <span className="lean-shapes__group-parts">
        <span className="lean-shapes__group-name">{maker ? makerAlone(family.name) : family.name}</span>
        <span className="lean-shapes__count">{family.kinds.length}</span>
      </span>
    </Button>
  )

  /** A word in the field: the kinds that it finds stand at the right, the first lit. Where a first text is taken out again, the list is as it opens with none: the light is where it begins, unless another name was pressed since. */
  const find = (word: string): void => {
    setTyped(word)
    setLit(word === '' && first !== '' && shown === begins.name ? begins.at : 0)
  }
  // A first text is a word begun: the caret stands after it.
  useLayoutEffect(() => field.current?.setSelectionRange(first.length, first.length), [first])

  /** A key of the open list. Esc that takes back the one letter which opened the list is told (./lettersSaid.ts). One typed in the field is the field's. A character typed while the keyboard is on one of the list's buttons is a word begun, as on the rail: it stands in the field after what stood there, the field has the keyboard with the caret after it, and the press is cancelled, so that no shortcut runs behind the list and the field does not take the character twice. Space presses the button that it is on. */
  const onButtonKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    // Esc closes the list in the panel around this box, which hears the key after it. Where one typed letter opened the list and stands alone in its field still, the hand may have meant a shortcut.
    if (e.key === 'Escape' && !isImeKey(e.nativeEvent) && [...first].length === 1 && typed === first) oneLetterTakenBack()
    const input = field.current
    if (!input || e.target === input || isImeKey(e.nativeEvent) || e.key === ' ' || !typesText(e)) return
    e.preventDefault()
    const word = typed + e.key
    // Drawn before the caret is set: the field then holds the word.
    flushSync(() => find(word))
    input.focus()
    input.setSelectionRange(word.length, word.length)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    // While an input method puts a word together its keys are its own: Return accepts a candidate and the arrows walk them.
    if (isImeKey(e.nativeEvent)) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setLit(nextCommandIndex(kinds, at, e.key === 'ArrowDown' ? 1 : -1))
    } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && typed === '') {
      // With nothing typed the two keys have no caret to move: they step from name to name, through those that roll and then the cloud makers', and stop at the first and the last.
      e.preventDefault()
      const from = names.findIndex((family) => family.name === shown)
      show(names[Math.min(names.length - 1, Math.max(0, from + (e.key === 'ArrowRight' ? 1 : -1)))].name)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      // Option held: the list of commands' key for a pick on its own (PICK_ON_ITS_OWN_CHORD), read as that list reads it.
      land(kinds[at], { alone: e.altKey, byEnter: true })
    }
  }

  return (
    <div ref={parts} className="lean-shapes__parts" data-status-hint={shapeListKeys(keyWord('Enter'))} onKeyDown={onButtonKeyDown}>
      <TextField
        ref={field}
        className="lean-shapes__field"
        autoFocus
        role="combobox"
        aria-label={SHAPE_FIELD}
        aria-expanded={kinds.length > 0}
        aria-controls={listId}
        aria-activedescendant={kinds.length > 0 ? rowId(at) : undefined}
        aria-describedby={landsId}
        placeholder={SHAPE_FIELD}
        spellCheck={false}
        autoComplete="off"
        value={typed}
        onChange={find}
        onKeyDown={onKeyDown}
      />
      <p id={landsId} className="lean-shapes__lands" aria-live="polite">
        {landsSays(layer, joinedBy(kinds[at]))}
      </p>
      {/* A press on a name or on a row leaves the keyboard in the field. */}
      <div className="lean-shapes__body" onMouseDown={(e) => e.preventDefault()}>
        <div ref={column} className="lean-shapes__names" data-area-rolls={areaRolls || undefined} {...softEdges(areaRolls)}>
          <ul ref={groups} className="lean-shapes__groups" aria-label={FAMILIES} {...softEdges(!areaRolls)}>
            {rolled.map((family) => (
              <li key={family.name}>{nameOf(family, false)}</li>
            ))}
          </ul>
          {ofMakers.length === 0 ? (
            // Where no pack of a cloud maker comes with the app, the door alone stands under the names: where the registry has its command.
            door.registered && <Door door={door} typed={typed} close={close} />
          ) : (
            <div className="lean-shapes__cloud" role="group" aria-labelledby={areaId}>
              {/* The words are paint: no row of the list and no stop of the keys. */}
              <p id={areaId} className="lean-shapes__area">
                {CLOUD_AREA}
              </p>
              {door.registered && <Door door={door} typed={typed} close={close} />}
              <ul className="lean-shapes__makers">
                {ofMakers.map((family) => (
                  <li key={family.name}>{nameOf(family, true)}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="lean-shapes__kinds">
          <div ref={rows} id={listId} role="listbox" aria-label={SHAPES} className="lean-shapes__rows">
            {kinds.map((row, index) => (
              <Row key={row.command.id} row={row} entry={entryOf(row, families)} family={searching ? familyOf(row) : undefined} id={rowId(index)} lit={index === at} says={stripId} onLight={() => setLit(index)} onPress={(e) => follow(e, row)} onLand={(keep) => land(row, { keep })} />
            ))}
            {noneFits && <p className="lean-shapes__none">{noneSays(typed.trim(), door.title, typing)}</p>}
          </div>
          {/* Where no kind fits there is no lit kind to say: in the strip's place stands the way to shapes of one's own. */}
          {noneFits ? <OwnShapesDoor leave={close} className="lean-shapes__own" /> : <Strip id={stripId} row={kinds[at]} />}
        </div>
      </div>
    </div>
  )
}

export function ShapeList() {
  /** Whether the list is open, and the text that its field begins with: what the door was handed, else none. */
  const [{ open, first }, setList] = useState({ open: false, first: '' })
  /** The list opens, with a first text where one is given, or closes. Asked to open while it is open, it stays as it is, its field too. */
  const setOpen = useCallback((next: boolean, text = '') => setList((was) => (was.open === next ? was : { open: next, first: text })), [])
  /** “Shape…” itself: where the simple UI has no rail, AWS's door hangs on it (./AwsHolder.tsx). */
  const button = useRef<HTMLButtonElement>(null)
  // Lit while a kind of shape that is no text is in the hand, by whatever road it came there.
  const kindInHand = useUI((state) => state.tool === 'place' && state.placing !== null)
  const textInHand = useCommand(TEXT_IN_HAND).checked === true
  const typing = useLetterStartsAName()
  // The door of the cards: laid for as long as the button stands.
  useLayoutEffect(() => {
    // With a first text the list is drawn before the door answers: the field holds the text and has the keyboard, so the next key of a fast hand is the field's.
    layDoors({ shapes: (text) => (text ? flushSync(() => setOpen(true, text)) : setOpen(true)) })
    return () => layDoors({ shapes: undefined })
  }, [setOpen])
  /** The list closes for a deed of its own, and the keyboard is the drawing's: what the deed opens takes it from there. */
  const close = (): void => {
    dropFocus()
    setOpen(false)
  }
  return (
    <>
      <Popover
        open={open}
        onOpenChange={setOpen}
        side="top"
        label={SHAPES}
        className="lean-shapes"
        trigger={
          <Button ref={button} className="lean-tools__button" title={typing ? SHAPE_SAYS_TYPED : SHAPE_SAYS} aria-pressed={kindInHand && !textInHand}>
            {SHAPE}
          </Button>
        }
      >
        <List close={close} first={first} />
      </Popover>
      <AwsHolder shape={button} listOpen={open} setListOpen={setOpen} />
    </>
  )
}
