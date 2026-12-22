import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { ClipboardEvent as ReactClipboardEvent, DragEvent as ReactDragEvent, MouseEvent as ReactMouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { pickFiles } from '../../commands/images'
import { carriesFiles } from '../../drop/carried'
import { blocksOfMarks, pictureMark } from '../../model/explanationMarks'
import { AS_NOTE } from '../../model/explanationRead'
import { noteDocBlocks, picturesInHand } from '../../model/noteDocBlocks'
import { picturesThere } from '../../model/noteDocPictures'
import { LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Explanation } from '../explain/Explanation'
import { MarksField } from '../explain/MarksField'
import type { MarksFieldHandle } from '../explain/MarksField'
import { newLinks } from '../explain/meanwhile'
import { droppedWithWords, pastedPictures, pictureFromFile } from '../explain/pictures'
import { linkWaits, ownLine } from '../explain/tools'
import { ADD_PICTURE, DONE, KEEP_MINE, KEEP_THERE, LINK_HELP, LOOK_EMPTY, MEANWHILE, MEANWHILE_AGAIN, nowGone, ONE_STAYS, PICTURE_HELP, PICTURE_SHOWS, THERE_NOW } from '../explain/words'
import { Button, Dialog, Segmented, useModEnter } from '../kit'
import { keepsWhatIsRead } from './asLooks/noteDocSteps'
import { NoteLooksSurface } from './asLooks/NoteLooksSurface'
import type { NoteLooksHandle } from './asLooks/NoteLooksSurface'
import { noSteps } from './asLooks/noteLooksTyping'
import { CUT, NO_ROOM, NOTE_HAS_AS_MANY, PICTURE_TROUBLES, restNotTried, withinBound } from './noteDocBound'
import { noteInHand } from './noteDocCommands'
import { handOf, PICTURE_TYPES, placeForPicture, roomForPicture, sameAsOne, TAKEN_UP_AT_MOST } from './noteDocHand'
import { handWithin } from './noteDocHandLetters'
import { handSteps, wayOfInput } from './noteDocHandSteps'
import type { Way } from './noteDocHandSteps'
import { keepNote } from './noteDocKeep'
import { keepModeUsed, modeLastUsed } from './noteDocLastMode'
import { holdsTheSame, noteThereNow } from './noteDocMeanwhile'
import type { NoteThere } from './noteDocMeanwhile'
import { DRAWING_IS_FULL, FIELD, HOLDS_CODE, linksGoTo, LOOK, LOOKS_FIELD, MODE, MODES, NO_WORDS_NOW, NOT_A_NOTE_NOW, NOT_AS_IT_LOOKS, NOT_OF_FOUR_KINDS, saidOfLook, TITLE } from './noteDocWords'
import type { Mode } from './noteDocWords'
import './noteDoc.css'

/**
 * THE BODY OF A STICKY NOTE'S DIALOG: the note's words as Markdown in a plain field under the six buttons of an
 * explanation's field (../explain/MarksField.tsx) and, beside it, how they read, drawn again after every key. The marks are read by the one reader the app has (`blocksOfMarks`) and
 * drawn by its one renderer (`Explanation`), both asked as a note (`AS_NOTE`): the look shows the whole note, and
 * what it leaves out or shows another way is said under the field in the reader's sentences. The renderer is told
 * that nothing can be pressed: a link is drawn as a link and is a span. No markup is made of the text and nothing
 * is fetched: a picture by its address is a link's words.
 *
 * THE FIELD HOLDS AS MUCH AS A LABEL HOLDS (./noteDocBound.ts) and says so when more came: the reader is handed what
 * the field holds, never what was pasted. A button whose marks have no room lays nothing, and the dialog says so.
 *
 * EVERY WAY OUT KEEPS WHAT WAS TYPED, as the field on the stage does (`commitLabel`): Done, Mod+Enter, Esc, the
 * close button and a press beside the dialog. One step of Undo, and none where nothing was typed. Done and
 * Mod+Enter also settle whether the note reads as Markdown from then on (./noteDocKeep.ts).
 *
 * EVERY WAY OUT ASKS THE DRAWING FIRST (./noteDocMeanwhile.ts): an operation or a second window may have written
 * the note under the open dialog. Where one did and words were typed, nothing is written: the dialog stays, says
 * so, shows what is there now over the words of the person, and two choices stand where Done stood. Where
 * nothing was typed the dialog closes and writes nothing at all: nothing of the person's is lost.
 * `typedAhead` is what was typed while this body was on its way: it stands after the note's words.
 *
 * A SWITCH OF TWO AT THE HEAD: "Markdown" is the field with the look beside it; "As it looks" is the look alone,
 * typed into (./asLooks/NoteLooksSurface.tsx). One truth under both: the Markdown of this body. The switch itself
 * changes no letter of it; a key in the look writes it anew from what it reads as, so the look is typed into
 * only where that loses nothing: where the reader left nothing out and reads its own writing as the same note.
 * The dialog opens the way the switch was last pressed in this browser (./noteDocLastMode.ts), with the keyboard
 * where a person types; a note that cannot be typed as it looks opens under Markdown that once.
 *
 * A PICTURE comes in by the button "Add a picture", by a paste that carries one or as a file that is let go on
 * the editor (the field, the look beside it, the look that is typed into), under either way of typing, through
 * the app's one door for pictures (../explain/pictures.ts): it is drawn again before it is kept, and a pasted or
 * dropped text never makes one. Its megabytes never stand in the field: the dialog keeps its pictures in its hand
 * (./noteDocHand.ts) and the note gets a line that names one by its place there. A file that is none of the
 * four kinds a note keeps, a picture that is too large as the door wrote it, and one for which the note or the
 * drawing has no room add nothing, and the dialog says which. The door is handed no file once the note has no
 * place for a picture, and of the files that come at once no more than a few (`TAKEN_UP_AT_MOST`): the dialog
 * says why the last of them added nothing, where one added nothing, and that the rest were not tried. Under "As it looks" a file that holds the bytes of one that came with it is
 * not drawn a second time. Once the dialog is closed no file is taken up and none that is on its way is laid.
 * Of files that are let go nothing but the pictures comes in: no name, no path, no word;
 * where words of the person's own came with them, a drop is its words, as a paste is. A look that cannot be
 * typed into takes no file.
 *
 * A STEP BACK OR AHEAD, of the look or of the field, brings each text with the pictures it had: the hands that
 * stood are kept beside the texts (./noteDocHandSteps.ts) until the dialog closes, their pictures within a
 * bound of letters (./noteDocHandLetters.ts).
 */
export default function NoteDocBody({ typedAhead }: { typedAhead: string }) {
  /** The note that was selected as the dialog opened: what is typed is kept in it. */
  const [id] = useState(noteInHand)
  /** The field as it stood before anything was typed: a way out writes only where it differs from this. */
  const [began] = useState(() => withinBound((id === null ? undefined : useDoc.getState().doc.nodes[id]?.label) ?? ''))
  const [typed, setTyped] = useState(() => (typedAhead === '' ? began : withinBound(began.text + typedAhead)))
  /** The last press of a button was refused for room: said until the field changes. */
  const [noRoom, setNoRoom] = useState(false)
  /** The pictures in the dialog's hand: those of the note as it opened and those that came in since. "picture 2" of the field is the second. */
  const [pictures, setPictures] = useState(() => handOf(useDoc.getState().doc, id))
  /** The hand and the text as they stand this moment: several pictures may come in before the dialog is drawn again. */
  const hand = useRef(pictures)
  const text = useRef(typed.text)
  /** The hand as it stood with every text that the dialog has been through: a step back or ahead is handed the one of its text. */
  const stood = useRef(handSteps(typed.text, pictures))
  /** What the field's last change said of itself: a step of the browser's own history, or a new text. */
  const fieldWay = useRef<Way>('new')
  /** Why the last picture did not come in: said until the next one is chosen or pasted. */
  const [trouble, setTrouble] = useState<string | null>(null)
  const inHand = useMemo(() => picturesInHand(pictures), [pictures])
  const read = useMemo(() => blocksOfMarks(typed.text, inHand, AS_NOTE), [typed.text, inHand])
  const linked = useMemo(() => newLinks(read.blocks, []), [read])
  /** The steps taken in the look: kept while the way is switched, let go where the Markdown itself is typed into. */
  const looksSteps = useRef(noSteps())
  const holdsCode = useMemo(() => read.blocks.some((block) => block.block === 'code'), [read])
  const typedAsItLooks = useMemo(() => read.notes.length === 0 && !holdsCode && keepsWhatIsRead(read.blocks), [read, holdsCode])
  /** As the dialog opens, the way last pressed in this browser; Markdown this once where the note as it opens cannot be typed as it looks. */
  const [mode, setMode] = useState<Mode>(() => (typedAsItLooks ? modeLastUsed() : 'markdown'))
  /** True until the switch is pressed: the look that stands as the dialog opens takes the keyboard, one that a press brings leaves it where it is. */
  const [asOpened, setAsOpened] = useState(true)
  /** A press on the switch: this browser keeps the way from that press on, however the dialog is then left. */
  const chooseMode = (to: Mode): void => {
    keepModeUsed(to)
    setAsOpened(false)
    setMode(to)
  }
  /** What the note held as the dialog opened: a press that would write asks whether it still does. */
  const [opened] = useState<NoteThere>(() => (id === null ? 'gone' : noteThereNow(useDoc.getState().doc, id)))
  /** What another wrote into the note meanwhile, as a press found it and the dialog now shows it: the next press is asked against it. */
  const [met, setMet] = useState<{ now: NoteThere; times: number } | null>(null)
  /** The note is out of the drawing, or no sticky note any more: the person's words have nothing left to be written on. */
  const noneLeft = met !== null && typeof met.now === 'string'
  const root = useRef<HTMLDivElement>(null)
  const marksField = useRef<MarksFieldHandle>(null)
  const looks = useRef<NoteLooksHandle>(null)
  const firstOfTwo = useRef<HTMLButtonElement>(null)
  const lookLabel = useId()
  const thereLabel = useId()
  /** True while this dialog stands: the files that came at once are taken up one after another, and it may close before the last. */
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])

  const type = (next: string, way: Way = 'new'): void => {
    const held = withinBound(next)
    text.current = held.text
    hand.current = handWithin(stood.current, held.text, hand.current, way)
    setPictures(hand.current)
    setTyped(held)
    setNoRoom(false)
  }
  const typeMarkdown = (next: string): void => {
    looksSteps.current = noSteps()
    type(next, fieldWay.current)
    fieldWay.current = 'new'
  }
  const close = (): void => useUI.getState().openDialog(null)
  /** A way out. While the two choices stand it writes nothing and loses nothing: the keyboard goes to the first of them. */
  const keep = (pressedDone: boolean): void => {
    if (met) return firstOfTwo.current?.focus()
    if (id !== null) {
      const now = noteThereNow(useDoc.getState().doc, id)
      if (holdsTheSame(opened, now)) keepNote(id, typed.text, began.text, pressedDone, hand.current)
      else if (typed.text !== began.text) return setMet({ now, times: 1 })
    }
    close()
  }
  /** Asked again at a choice, against what the dialog shows as there now: changed once more, nothing is written and the dialog shows that. */
  const stands = (shown: NoteThere): boolean => {
    const now = id === null ? shown : noteThereNow(useDoc.getState().doc, id)
    if (holdsTheSame(shown, now)) return true
    setMet({ now, times: (met?.times ?? 0) + 1 })
    return false
  }
  /** The words of the person and the hand of the dialog, wherever they differ from what is there now: one step of Undo brings that back. */
  const keepMine = (): void => {
    if (id === null || !met || typeof met.now === 'string' || !stands(met.now)) return
    keepNote(id, typed.text, met.now.label, true, hand.current)
    close()
  }
  /** What another wrote stays, and the person's words go with the dialog: only what they have seen there is kept so. */
  const keepThere = (): void => {
    if (met && stands(met.now)) close()
  }
  /**
   * A choice takes no press that the browser counts as the second of a double press: that press began on Done,
   * which stood there a moment before, and the person has not seen the choice.
   */
  const chosen = (take: () => void) => (e: ReactMouseEvent): void => {
    if (e.detail < 2) take()
  }
  // The press that first finds another's write leaves the keyboard on the first of the two choices. Where the note
  // was changed again it stays on the choice the person pressed; with nothing left to write on it goes to the one that is left.
  useEffect(() => {
    if (met && (met.times === 1 || noneLeft)) firstOfTwo.current?.focus()
  }, [met, noneLeft])

  /** The place that one more picture would take in the hand this moment, by the text as it was last typed; null where the note has none. */
  const placeNow = (): number | null => placeForPicture(text.current, hand.current)
  const take = (at: number, picture: string): void => {
    hand.current = [...hand.current.slice(0, at), picture, ...hand.current.slice(at + 1)]
    setPictures(hand.current)
  }
  /**
   * Takes a picture into the hand, where the note and the drawing have room for it, and names it on a line of
   * its own: in the field with what it shows selected to be typed over, in the look after the line of the caret.
   * Answers why not, where the note or the drawing has no room for it.
   */
  const layPicture = (picture: string): string | null => {
    const field = marksField.current?.field
    const at = placeNow()
    if (at === null) return NOTE_HAS_AS_MANY
    if (picture.length > roomForPicture(useDoc.getState().doc, id, hand.current, at)) return DRAWING_IS_FULL
    if (!field) {
      // The look writes a picture by its place in the hand: the picture is there, and drawn, before its line is laid.
      flushSync(() => take(at, picture))
      flushSync(() => looks.current?.layPicture(picture))
      return null
    }
    const next = ownLine(field.value, field.selectionEnd, pictureMark(PICTURE_SHOWS, at + 1), PICTURE_SHOWS)
    if (next.value.length > LIMITS.label) {
      setNoRoom(true)
      return null
    }
    take(at, picture)
    marksField.current?.lay(next.at, next.at, next)
    return null
  }
  const addPictures = async (files: readonly Blob[]): Promise<void> => {
    setTrouble(null)
    /** The files of this call that the door was handed, and how many it took up: those, and each that was found equal to one of them. */
    const handed: Blob[] = []
    let takenUp = 0
    /** Why the last file of this call that added nothing did not: it stays said, first, where the files after the few are passed over. */
    let why: string | null = null
    const say = (sentence: string): void => {
      why = sentence
      setTrouble(sentence)
    }
    for (const file of files) {
      if (!here.current) return
      if (!PICTURE_TYPES.includes(file.type)) {
        say(NOT_OF_FOUR_KINDS)
        continue
      }
      // Thousands of files may be let go at once: none is drawn for a note that has no place for it, and few are drawn in all.
      if (placeNow() === null) return setTrouble(NOTE_HAS_AS_MANY)
      if (takenUp === TAKEN_UP_AT_MOST) return setTrouble(restNotTried(why))
      takenUp += 1
      // The look names an equal picture by the place of the first, so no place fills: such a file is not drawn again.
      const again = !marksField.current?.field && (await sameAsOne(file, handed))
      if (again || !here.current) continue
      handed.push(file)
      const arrived = await pictureFromFile(file)
      if (!here.current) return
      const whyNot = 'trouble' in arrived ? PICTURE_TROUBLES[arrived.trouble] : layPicture(arrived.picture)
      if (whyNot !== null) say(whyNot)
    }
  }
  /** A paste that carries a picture adds the picture; any other paste is the field's own, as words. */
  const onFieldPaste = (e: ReactClipboardEvent<HTMLTextAreaElement>): void => {
    const files = pastedPictures(e.clipboardData)
    if (files.length === 0) return
    e.preventDefault()
    void addPictures(files)
  }
  /**
   * Under "Markdown" the field and the look beside it take a held drag that carries files: the pointer says copy,
   * and the browser is kept from opening a file that is let go. A drag of words alone is the browser's, as ever.
   */
  const onFilesOver = (e: ReactDragEvent): void => {
    if (!carriesFiles(e.nativeEvent)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }
  /** Files let go there are handed on as the pictures of a paste are; where words of the person's own came with them nothing is laid. */
  const onFilesDrop = (e: ReactDragEvent): void => {
    if (!carriesFiles(e.nativeEvent)) return
    e.preventDefault()
    const { files, ownWords } = droppedWithWords(e.dataTransfer)
    if (!ownWords) void addPictures(files)
  }
  // Mod+Enter is Done.
  useModEnter(root, () => keep(true))

  const footer = met ? (
    <>
      <Button ref={noneLeft ? undefined : firstOfTwo} disabled={noneLeft} onClick={chosen(keepMine)}>
        {KEEP_MINE}
      </Button>
      <Button ref={noneLeft ? firstOfTwo : undefined} aria-describedby={thereLabel} onClick={chosen(keepThere)}>
        {KEEP_THERE}
      </Button>
    </>
  ) : (
    <Button variant="primary" shortcut="Mod+Enter" onClick={() => keep(true)}>
      {DONE}
    </Button>
  )
  const meanwhile = met && (
    <div className="note-doc__meanwhile">
      <p key={met.times} className="note-doc__mind" role="alert">
        {`${met.times > 1 ? MEANWHILE_AGAIN : MEANWHILE} ${ONE_STAYS}`}
      </p>
      <p id={thereLabel} className="note-doc__label">
        {THERE_NOW}
      </p>
      <div className="note-doc__look note-doc__there" role="group" aria-labelledby={thereLabel} tabIndex={0} data-testid="note-doc-there">
        <ThereNow there={met.now} />
      </div>
    </div>
  )

  const look = (
    <div className="note-doc__look" role="group" aria-labelledby={lookLabel} tabIndex={0} data-testid="note-doc-look">
      {read.blocks.length > 0 ? <Explanation blocks={read.blocks} live={false} as={AS_NOTE} /> : <p className="note-doc__empty">{LOOK_EMPTY}</p>}
    </div>
  )
  const whereLinksGo = linked.links > 0 && <p className="note-doc__help">{linksGoTo(linked.hosts)}</p>
  // The press leaves the keyboard, and what is selected, where a person types.
  const addPicture = (
    <Button size="sm" onMouseDown={(event) => event.preventDefault()} onClick={() => void pickFiles(PICTURE_TYPES.join(',')).then(addPictures)}>
      {ADD_PICTURE}
    </Button>
  )
  const whyNoPicture = trouble !== null && (
    <p className="note-doc__mind" role="status">
      {trouble}
    </p>
  )

  return (
    <Dialog open onClose={() => keep(false)} title={TITLE} footer={footer} width={860}>
      <div ref={root} className="note-doc" data-testid="note-doc">
        {meanwhile}
        <Segmented className="note-doc__mode" size="sm" aria-label={MODE} value={mode} options={MODES} onChange={chooseMode} />
        {mode === 'looks' && (
          <div className="note-doc__see note-doc__see--alone">
            {typedAsItLooks ? (
              <NoteLooksSurface ref={looks} text={typed.text} blocks={read.blocks} pictures={inHand} onPictures={(files) => void addPictures(files)} onType={type} label={LOOKS_FIELD} steps={looksSteps} keyboardAtOpening={asOpened}>
                {addPicture}
              </NoteLooksSurface>
            ) : (
              <>
                <p id={lookLabel} className="note-doc__mind" role="status">
                  {holdsCode ? HOLDS_CODE : NOT_AS_IT_LOOKS}
                </p>
                {look}
              </>
            )}
            {whyNoPicture}
            {whereLinksGo}
          </div>
        )}
        {mode === 'markdown' && (
          <>
            <div className="note-doc__write" onDragOver={onFilesOver} onDrop={onFilesDrop} onInputCapture={(event) => (fieldWay.current = wayOfInput(event.nativeEvent))}>
              <MarksField ref={marksField} label={FIELD} rows={12} maxRows={18} value={typed.text} onChange={typeMarkdown} atMost={LIMITS.label} onRefused={() => setNoRoom(true)} onPaste={onFieldPaste}>
                {addPicture}
              </MarksField>
              {typed.cut && (
                <p className="note-doc__mind" role="status">
                  {CUT}
                </p>
              )}
              {noRoom && (
                <p className="note-doc__mind" role="status">
                  {NO_ROOM}
                </p>
              )}
              {whyNoPicture}
              {linkWaits(typed.text) && <p className="note-doc__help">{LINK_HELP}</p>}
              {picturesThere(pictures) > 0 && <p className="note-doc__help">{PICTURE_HELP}</p>}
              {saidOfLook(read.notes).map((sentence) => (
                <p key={sentence} className="note-doc__mind" role="status">
                  {sentence}
                </p>
              ))}
            </div>
            <div className="note-doc__see" onDragOver={onFilesOver} onDrop={onFilesDrop}>
              <p id={lookLabel} className="note-doc__label">
                {LOOK}
              </p>
              {look}
              {whereLinksGo}
            </div>
          </>
        )}
      </div>
    </Dialog>
  )
}

/**
 * The note as it is in the drawing now, where another wrote it under the open dialog: read as the look of this
 * dialog reads every text and drawn by the one renderer, told that nothing can be pressed.
 */
function ThereNow({ there }: { there: NoteThere }) {
  if (there === 'gone') return <p className="note-doc__empty">{nowGone(1, 1)}</p>
  if (there === 'turned') return <p className="note-doc__empty">{NOT_A_NOTE_NOW}</p>
  const blocks = noteDocBlocks(there.label, there.pictures)
  return blocks.length > 0 ? <Explanation blocks={blocks} live={false} as={AS_NOTE} /> : <p className="note-doc__empty">{NO_WORDS_NOW}</p>
}
