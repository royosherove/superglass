import { TriangleAlert } from 'lucide-react'
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'
import { nameKeptOpen, onEnterPassedOver } from '../../commands/palette/enterPassed'
import { IS_MAC, keyWord, liveChord, onCommandsChanged, runCommand } from '../../commands/registry'
import { EXAMPLE_IN_FRONT, FIND, FIT, LAYER_SHEETS, SAVES_A_FILE, typeItsName } from '../../factory/words/leanLines'
import { cutTo } from '../../model/line'
import { LiveFact } from '../../sim/bar/LiveFact'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { AwsChip } from '../aws/bar/AwsChip'
import { Boundary } from '../Boundary'
import { CommandButton } from '../chrome/CommandButton'
import { fitFreeRoom } from '../chrome/freeRoom'
import { startsDrawing } from '../chrome/hints'
import { keyNames } from '../chrome/keyNames'
import { KeepingBadge } from '../chrome/KeepingBadge'
import { lineStandsAgain } from '../chrome/leanStands'
import { ShellSwitch } from '../chrome/ShellSwitch'
import { DIMMED_SAYS, focusLabel, PLAYHEAD_SAYS } from '../chrome/statusText'
import { TextSizePair } from '../chrome/TextSizePair'
import { useCommand } from '../chrome/useCommand'
import { keepingFacts, useWhereKept } from '../chrome/useKeeping'
import { openListFromButton, paletteKeyLabel } from '../chrome/usePaletteChord'
import { useFocusCount, usePlayhead, useStatusHint } from '../chrome/useStatus'
import { Button, Tooltip } from '../kit'
import { ModeStatus } from '../modes/ModeStatus'
import { usePartsShown } from '../modes/parts'
import { useRunInHand } from '../runDebug/shown'
import { useGestures } from '../settings/choices'
import { LayerList } from './LayerList'
import { useLetterStartsAName } from './letterStarts'
import { FOOT_FORMS, useLineFit, useLineForm } from './lineFit'
import { useRunOnStage } from './runOnStage'
import { dragsInSimpleWords, footInSimpleWords, layerChangeInSimpleWords } from './simpleWords'

/*
 * THE FOOT LINE of the simple UI (UI-v2), in the status bar's cell at the cell's own height: the sentence of
 * where the keys go (the classic UI's hint for the state, through the table of rewordings; at rest in Build on
 * a drawing that holds a shape, the drag that selects several and the drag that moves the view; for a selection
 * that can change its layer, one sentence of the hint's two, with the whole hint at a rest of the pointer), the
 * facts of a state, then what never gives way: in 3D "Sheets", which shows or hides the layers' sheets and takes its room
 * out of the sentence (never out of that one sentence, which counts whole), the layer in hand on a button that opens the list of layers (./LayerList.tsx), "Fit"
 * with the zoom, "3D", "Find" with its key, where the work is kept in words (the classic UI's own red badge, whose press saves a file, while work
 * would be lost), "Classic UI", the pair "A− A+", and in the distraction-free build the mode's name and its
 * button. Every button of it wears one look, the kit's small framed button; every word that is no button
 * wears none.
 *
 * It wears the classic bar's three classes, on its root, its sentence and its row of facts, so that it has
 * the bar's look in both themes and the mode's own rules; the line itself is laid by the house's measured fit
 * (./lineFit.ts): the root is the room, its one inner row the thing. What gives way stands in a boundary of its
 * own, and so does what never does: a fault of the sentence or of a fact leaves the way back, "3D" and the
 * kept words standing. As it mounts it says that it stands (../chrome/leanStands.ts).
 */

/** The commands the foot line's buttons run: each is the classic UI's own. */
const FIT_ALL = 'view.fit'
const TOGGLE_MODE = 'view.toggleMode'
const FIND_A_COMMAND = 'help.palette'
const PLAY = 'run.toggle'
const DIM = 'layer.focus'
const SHEETS = 'view.sheets'

/**
 * The sentence of where the keys go: the classic UI's hint for the state, in the simple UI's words. Where that
 * hint is Build's sentence of rest and the drawing holds a shape, the two drags stand in its place, by the
 * person's own arrangement of the pointer: on an empty drawing there is nothing to drag yet, and Build's
 * sentence stays. Where the hint tells a selection two ways to another layer, the line says one of them, which
 * stands whole at 1,280 px, and `longer` is the hint whole, for a rest of the pointer; null at every other time.
 */
function useSentence(): { says: string; longer: string | null } {
  const enterPassed = useEnterPassedOver()
  const hint = useStatusHint()
  const gestures = useGestures()
  // The sentence of an empty drawing says what a typed letter does: drawn again when that changes.
  useLetterStartsAName()
  const holdsAShape = useDoc((s) => Object.keys(s.doc.nodes).length > 0)
  const keys = keyNames(IS_MAC)
  if (enterPassed !== null) return { says: enterPassed, longer: null }
  if (holdsAShape && hint === startsDrawing(paletteKeyLabel())) return { says: dragsInSimpleWords(gestures, keys.mod), longer: null }
  const whole = footInSimpleWords(hint)
  const short = layerChangeInSimpleWords(hint, keys)
  return short === null ? { says: whole, longer: null } : { says: short, longer: whole }
}

/** What the line says from the moment an Enter was passed over in a new shape's open name until that name is typed in, closed or left (src/commands/palette/enterPassed.ts); null at every other time. */
function useEnterPassedOver(): string | null {
  const name = useSyncExternalStore(onEnterPassedOver, nameKeptOpen)
  return name === null ? null : typeItsName(keyWord('Enter'), name)
}

/**
 * Where a first clause or a first sentence may end: a semicolon, or a full stop that words follow after a
 * space. The dot of a figure (1.5) or of a file's name has no space after it, and the line's last full stop
 * has no words after it.
 */
const MAY_END = /;|\.(?= \S)/g

/** Whether a place of the sentence is inside a name between its marks: a person typed that name, and a full stop in it ends no sentence. */
function insideAName(says: string, at: number): boolean {
  const before = says.slice(0, at)
  return before.lastIndexOf('“') > before.lastIndexOf('”')
}

/**
 * What the sentence keeps where the line is short of room: its first clause, to its semicolon, or its first
 * sentence, to its full stop, whichever ends first, with the mark of the cut. The line's forms give this claim
 * its room before the layer's name and the figure after "Fit" keep theirs (./lineFit.ts); one sentence of one
 * clause claims nothing and gives down to nothing, but for the one sentence of a selection that can change its
 * layer, which `Sentence` lets claim itself whole.
 */
function claimOf(says: string): string | undefined {
  for (const end of says.matchAll(MAY_END)) {
    if (end[0] === ';' || !insideAName(says, end.index)) return `${says.slice(0, end.index + 1)}…`
  }
  return undefined
}

/** How a last sentence begins where it is a way out of what the line says: "Esc shows everything.", "Let go to show everything." */
const WAY_OUT = /^(Esc|Let go)\b/

/**
 * A sentence of one clause and a way out, in its two parts: the clause, and the way out with the space before
 * it. The sheet keeps the way out whole and cuts the clause (./lean.css). Null for every other sentence: one
 * that says more before its way out keeps its first clause, as `claimOf` says.
 */
function wayOutOf(says: string): { before: string; way: string } | null {
  const ends = [...says.matchAll(MAY_END)].filter((end) => end[0] === ';' || !insideAName(says, end.index))
  if (ends.length !== 1 || ends[0][0] !== '.') return null
  const at = ends[0].index
  return WAY_OUT.test(says.slice(at + 2)) ? { before: says.slice(0, at + 1), way: says.slice(at + 1) } : null
}

/** The letters of its clause that a sentence of a clause and a way out keeps before the mark of the cut: enough to say what the way out leaves. */
const CLAUSE_KEPT = 24

/** What such a sentence keeps where the line is short of room: the beginning of its clause with the mark of the cut, and the way out whole. */
function claimWithWayOut({ before, way }: { before: string; way: string }): string {
  return before.length > CLAUSE_KEPT ? `${cutTo(before, CLAUSE_KEPT)}…${way}` : `${before}${way}`
}

/** The line's last form: no form before it held the row whole (./lineFit.ts). */
const LAST_FORM = FOOT_FORMS[FOOT_FORMS.length - 1]

/** Whether words end early: in the sentence's own box, or in a box inside it where the sheet lays the words as a cell or in two parts. */
const endsEarly = (sentence: HTMLElement): boolean => [sentence, ...sentence.querySelectorAll('*')].some((box) => box.scrollWidth > box.clientWidth)

/**
 * Words that end in an ellipsis where the line is short of room: whole at a rest of the pointer then. They
 * stand in a part of their own, so that the sheet can measure the line by the sentence's claim. A sentence of
 * one clause and a way out claims the way out, and its words stand in two parts. A sentence that stands for a
 * longer hint claims itself whole, with no mark of a cut, and is marked as one that counts whole beside "Sheets"
 * (./lean.css), so that the line gives its other parts before these words; it says the hint at a rest of the
 * pointer whether or not its own words end early. Where no form holds it whole the line is in its last form, and
 * there the words are the hint's, which begins with its first sentence, in the widest room the line has: never
 * the one sentence cut in its middle. The claim stays the one sentence's, and the hint is the longer of the two:
 * fitted again with the hint's words, the line is in its last form again.
 */
function Sentence({ room }: { room: RefObject<HTMLElement | null> }) {
  const { says, longer } = useSentence()
  const enterPassed = useEnterPassedOver()
  const [cut, setCut] = useState(false)
  const noFormHoldsIt = useLineForm(room) === LAST_FORM
  const parts = wayOutOf(says)
  return (
    <>
      <Tooltip content={longer ?? (cut ? says : null)}>
        <p
          className={parts ? 'chrome-status__hint lean-foot__says lean-foot__says--way-out' : 'chrome-status__hint lean-foot__says'}
          data-claim={parts ? claimWithWayOut(parts) : longer === null ? claimOf(says) : says}
          data-whole={longer === null ? undefined : ''}
          onPointerEnter={(e) => setCut(endsEarly(e.currentTarget))}
        >
          {parts ? (
            <span className="lean-foot__words lean-foot__words--way-out">
              <span className="lean-foot__before">{parts.before}</span>
              <span className="lean-foot__way">{parts.way}</span>
            </span>
          ) : (
            <span className="lean-foot__words">{longer !== null && noFormHoldsIt ? longer : says}</span>
          )}
        </p>
      </Tooltip>
      {/* Empty until an Enter is passed over: a screen reader hears that sentence once, as it comes. */}
      <span className="chrome-sr-only" role="status" data-testid="lean-foot-passed">
        {enterPassed}
      </span>
    </>
  )
}

/** The facts of a state, which may give way: live events, the chip of AWS, how far a run in hand has played where no bar on the drawing says it, and the dimmed layers. */
function Facts() {
  const focused = useFocusCount()
  const playhead = usePlayhead()
  const shown = usePartsShown()
  // The foot says of a run what the bar would, where the bar is away: nothing until a run is on the stage, as the
  // bar counts it, and in hand. So Build, whose bar is on the drawing while a run is in hand, has no fact of a
  // run in its foot.
  const runIsOnStage = useRunOnStage()
  const runInHand = useRunInHand()
  const play = useCommand(PLAY)
  const dim = useCommand(DIM)
  return (
    <span className="lean-foot__gives">
      <LiveFact />
      <AwsChip />
      {playhead !== null && runIsOnStage && runInHand && !shown('playbackBar') && (
        <Tooltip content={footInSimpleWords(PLAYHEAD_SAYS)} shortcut={play.chord}>
          <span className="chrome-status__fact chrome-status__playhead">{playhead}</span>
        </Tooltip>
      )}
      {focused > 0 && (
        <Tooltip content={footInSimpleWords(DIMMED_SAYS)} shortcut={dim.chord}>
          <span className="chrome-status__fact lean-foot__dimmed">{focusLabel(focused)}</span>
        </Tooltip>
      )}
    </span>
  )
}

/**
 * "Fit" and the zoom as the scene publishes it: a small part of its own, so that the line is not drawn again
 * while the wheel turns. Its tip and its name for speech are one sentence, which says the zoom: where the line
 * is short of room the figure leaves, and a rest of the pointer still says it.
 */
function FitButton() {
  const zoom = useUI((s) => s.zoomPercent)
  const title = useCommand(FIT_ALL).title ?? FIT
  const says = `Zoom ${zoom}%. ${title}`
  return (
    <CommandButton command={FIT_ALL} label={says} aria-label={says} size="sm" className="lean-foot__button">
      {FIT}
      <span className="lean-foot__zoom">{zoom}%</span>
    </CommandButton>
  )
}

/** The key of "Find a command" as the registry prints it now; undefined where it has none. */
const findKey = (): string | undefined => liveChord(FIND_A_COMMAND)

const SAVE = 'file.save'

/**
 * The classic badge's button under words of the simple UI's own: its class, its picture, its tone and its
 * press, which saves a file. (The badge draws the classic UI's words and takes none: ../chrome/KeepingBadge.tsx.)
 */
function SavesAFile({ says }: { says: { label: string; detail: string } }) {
  const save = useCommand(SAVE)
  return (
    <Tooltip content={says.detail} shortcut={save.chord}>
      <Button
        variant="ghost"
        size="sm"
        icon={<TriangleAlert />}
        className="chrome-keeping"
        data-tone="risk"
        data-place="nowhere"
        aria-label={`${says.label}. ${SAVES_A_FILE}`}
        disabled={save.registered && !save.enabled}
        onClick={() => runCommand(SAVE)}
      >
        {says.label}
      </Button>
    </Tooltip>
  )
}

/**
 * Where the work is kept: in words, in the text's own ink; while work would be lost, the classic UI's own
 * badge, whose press saves a file. Of an example opened by its link, while it is in front, the simple UI says
 * it in words of its own (their file says why): the classic words say "not kept" of a drawing that the list
 * under the name says is kept, the moment another is in front.
 */
function Kept() {
  // Read here on every draw: the watcher looks at the document only while somebody reads it.
  const kept = useWhereKept()
  const atRisk = kept.tone === 'risk'
  const example = kept.place === 'nowhere' && keepingFacts().browserCopy === 'example' ? EXAMPLE_IN_FRONT[atRisk ? 'changed' : 'untouched'] : null
  if (atRisk) {
    return (
      <span className="lean-foot__kept" data-tone="risk">
        {example ? <SavesAFile says={example} /> : <KeepingBadge />}
      </span>
    )
  }
  const says = example ?? kept
  return (
    <Tooltip content={says.detail}>
      <span className="chrome-status__fact lean-foot__kept" data-tone={kept.tone}>
        {says.label}
      </span>
    </Tooltip>
  )
}

/** The foot line's own "Sheets", as the page finds it. */
const SHEETS_ON_THE_LINE = `.lean-foot__row > button[data-command="${SHEETS}"]`
/** How wide "Sheets" stands, said on the line while it stands: the sheet takes that room out of the sentence (./lean.css). */
const SHEETS_WIDTH = '--lean-foot-sheets'

/**
 * "Sheets", in 3D only: lit while the drawing shows its layer sheets, under the same word on and off, as "3D"
 * is. The flat view draws no sheets, so it has no button for them. In 3D the button's room comes out of the
 * sentence and out of nothing else (./lean.css; a sentence that stands for a longer hint counts whole): the line keeps the form that it has flat, and no button after
 * "Sheets" moves under the pointer when "3D" is pressed. For that the line is told how wide the button stands,
 * and is fitted again whenever that changes (the size of the text, a font). Laid flat while it holds the
 * keyboard, the button hands the keyboard to the next button of the line, the layer's.
 */
function SheetsButton() {
  const shown = useDoc((s) => s.doc.settings.showLayerPlanes)
  const title = useCommand(SHEETS).title ?? LAYER_SHEETS
  useLayoutEffect(() => {
    const button = document.querySelector<HTMLElement>(SHEETS_ON_THE_LINE)
    const room = button?.closest<HTMLElement>('.lean-foot')
    if (!room || !button) return
    const pays = (): void => {
      room.style.setProperty(SHEETS_WIDTH, `${button.getBoundingClientRect().width}px`)
      fitFreeRoom(room, FOOT_FORMS)
    }
    pays()
    // Nothing to watch in a page without layout.
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(pays)
    resized?.observe(button)
    return () => {
      resized?.disconnect()
      room.style.removeProperty(SHEETS_WIDTH)
      // The button is still in the page here: it leaves after this.
      if (document.activeElement === button) (button.nextElementSibling as HTMLElement | null)?.focus()
    }
  }, [])
  return (
    <CommandButton command={SHEETS} label={title} aria-label={title} size="sm" pressed={shown} className="chrome-agent lean-foot__button lean-foot__sheets">
      {LAYER_SHEETS}
    </CommandButton>
  )
}

/** What never gives way: it cannot shrink and holds the row's end. */
function Stays() {
  const threeD = useUI((s) => s.viewMode === '3d')
  const inMode = useUI((s) => s.buildOnly)
  const mode = useCommand(TOGGLE_MODE)
  const find = useCommand(FIND_A_COMMAND)
  const chord = useSyncExternalStore(onCommandsChanged, findKey, findKey)
  return (
    <span className="lean-foot__stays">
      <FitButton />
      {/* Lit while the view is 3D, in the house's one look of a lit worded button. */}
      <CommandButton command={TOGGLE_MODE} label={mode.title ?? ''} size="sm" pressed={threeD} className="chrome-agent lean-foot__button">
        3D
      </CommandButton>
      {/* The tip says the key too: where the line is short of room the key leaves the button (./lean.css) and the word stays. */}
      <Tooltip content={find.title ?? FIND} shortcut={chord}>
        {/* The list is a door to shapes: Enter after a pick must reach the stage, not this button. */}
        <Button size="sm" className="lean-foot__button lean-foot__find" shortcut={chord} disabled={!find.enabled} onClick={openListFromButton}>
          {FIND}
        </Button>
      </Tooltip>
      <Kept />
      <ShellSwitch />
      <TextSizePair />
      {/* In the distraction-free build: the mode's name and its button, the classic UI's own. */}
      {inMode && (
        <span className="lean-foot__mode">
          <ModeStatus />
        </span>
      )}
    </span>
  )
}

export function FootLine() {
  const room = useRef<HTMLDivElement>(null)
  const mode = useUI((s) => s.buildOnly)
  const threeD = useUI((s) => s.viewMode === '3d')
  useLineFit(room, FOOT_FORMS)
  // Said twice (the development server mounts twice), it is said once.
  useLayoutEffect(() => lineStandsAgain('foot'), [])
  return (
    <div className="chrome-status lean-foot" data-testid="lean-foot" data-mode={mode ? '' : undefined} ref={room}>
      <div className="lean-foot__row">
        <Boundary name="Status line">
          <Sentence room={room} />
          <div className="chrome-status__facts lean-foot__facts lean-foot__may-give">
            <Facts />
          </div>
        </Boundary>
        <Boundary name="Status line’s buttons">
          {threeD && <SheetsButton />}
          <LayerList />
          <div className="chrome-status__facts lean-foot__facts">
            <Stays />
          </div>
        </Boundary>
      </div>
    </div>
  )
}
