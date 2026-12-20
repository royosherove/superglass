import { useId, useMemo, useRef, useState } from 'react'
import type { ClipboardEvent as ReactClipboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { pickFiles } from '../../commands/images'
import { blocksOfMarks, pictureMark } from '../../model/explanationMarks'
import { AS_NOTE } from '../../model/explanationRead'
import { picturesInHand } from '../../model/noteDocBlocks'
import { picturesThere } from '../../model/noteDocPictures'
import { LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Explanation } from '../explain/Explanation'
import { MarksField } from '../explain/MarksField'
import type { MarksFieldHandle } from '../explain/MarksField'
import { newLinks } from '../explain/meanwhile'
import { pastedPictures, pictureFromFile } from '../explain/pictures'
import { linkWaits, ownLine } from '../explain/tools'
import { ADD_PICTURE, DONE, LINK_HELP, LOOK_EMPTY, PICTURE_HELP, PICTURE_SHOWS } from '../explain/words'
import { Button, Dialog, Segmented, useModEnter } from '../kit'
import { keepsWhatIsRead } from './asLooks/noteDocSteps'
import { NoteLooksSurface } from './asLooks/NoteLooksSurface'
import type { NoteLooksHandle } from './asLooks/NoteLooksSurface'
import { noSteps } from './asLooks/noteLooksTyping'
import { CUT, NO_ROOM, NOTE_HAS_AS_MANY, PICTURE_TROUBLES, withinBound } from './noteDocBound'
import { noteInHand } from './noteDocCommands'
import { handOf, PICTURE_TYPES, placeForPicture, roomForPicture } from './noteDocHand'
import { handWithin } from './noteDocHandLetters'
import { handSteps, wayOfInput } from './noteDocHandSteps'
import type { Way } from './noteDocHandSteps'
import { keepNote } from './noteDocKeep'
import { DRAWING_IS_FULL, FIELD, linksGoTo, LOOK, LOOKS_FIELD, MODE, MODES, NOT_AS_IT_LOOKS, NOT_OF_FOUR_KINDS, saidOfLook, TITLE } from './noteDocWords'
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
 * `typedAhead` is what was typed while this body was on its way: it stands after the note's words.
 *
 * A SWITCH OF TWO AT THE HEAD: "Markdown" is the field with the look beside it; "As it looks" is the look alone,
 * typed into (./asLooks/NoteLooksSurface.tsx). One truth under both: the Markdown of this body. The switch itself
 * changes no letter of it; a key in the look writes it anew from what it reads as, so the look is typed into
 * only where that loses nothing: where the reader left nothing out and reads its own writing as the same note.
 *
 * A PICTURE comes in by the button "Add a picture" or by a paste that carries one, under either way of typing,
 * through the app's one door for pictures (../explain/pictures.ts): it is drawn again before it is kept, and a
 * pasted text never makes one. Its megabytes never stand in the field: the dialog keeps its pictures in its hand
 * (./noteDocHand.ts) and the note gets a line that names one by its place there. A picture that is none of the
 * four kinds a note keeps, one that is too large as the door wrote it, and one for which the note or the
 * drawing has no room add nothing, and the dialog says which.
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
  const [mode, setMode] = useState<Mode>('markdown')
  /** The steps taken in the look: kept while the way is switched, let go where the Markdown itself is typed into. */
  const looksSteps = useRef(noSteps())
  const typedAsItLooks = useMemo(() => read.notes.length === 0 && keepsWhatIsRead(read.blocks), [read])
  const root = useRef<HTMLDivElement>(null)
  const marksField = useRef<MarksFieldHandle>(null)
  const looks = useRef<NoteLooksHandle>(null)
  const lookLabel = useId()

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
  const keep = (pressedDone: boolean): void => {
    if (id !== null) keepNote(id, typed.text, began.text, pressedDone, hand.current)
    useUI.getState().openDialog(null)
  }

  const take = (at: number, picture: string): void => {
    hand.current = [...hand.current.slice(0, at), picture, ...hand.current.slice(at + 1)]
    setPictures(hand.current)
  }
  /**
   * Takes a picture into the hand, where the note and the drawing have room for it, and names it on a line of
   * its own: in the field with what it shows selected to be typed over, in the look after the line of the caret.
   */
  const layPicture = (picture: string): void => {
    const field = marksField.current?.field
    const at = placeForPicture(field?.value ?? text.current, hand.current)
    if (at === null) return setTrouble(NOTE_HAS_AS_MANY)
    if (picture.length > roomForPicture(useDoc.getState().doc, id, hand.current, at)) return setTrouble(DRAWING_IS_FULL)
    if (!field) {
      // The look writes a picture by its place in the hand: the picture is there, and drawn, before its line is laid.
      flushSync(() => take(at, picture))
      flushSync(() => looks.current?.layPicture(picture))
      return
    }
    const next = ownLine(field.value, field.selectionEnd, pictureMark(PICTURE_SHOWS, at + 1), PICTURE_SHOWS)
    if (next.value.length > LIMITS.label) return setNoRoom(true)
    take(at, picture)
    marksField.current?.lay(next.at, next.at, next)
  }
  const addPictures = async (files: readonly Blob[]): Promise<void> => {
    setTrouble(null)
    for (const file of files) {
      if (!PICTURE_TYPES.includes(file.type)) {
        setTrouble(NOT_OF_FOUR_KINDS)
        continue
      }
      const arrived = await pictureFromFile(file)
      if ('trouble' in arrived) setTrouble(PICTURE_TROUBLES[arrived.trouble])
      else layPicture(arrived.picture)
    }
  }
  /** A paste that carries a picture adds the picture; any other paste is the field's own, as words. */
  const onFieldPaste = (e: ReactClipboardEvent<HTMLTextAreaElement>): void => {
    const files = pastedPictures(e.clipboardData)
    if (files.length === 0) return
    e.preventDefault()
    void addPictures(files)
  }
  // Mod+Enter is Done.
  useModEnter(root, () => keep(true))

  const footer = (
    <Button variant="primary" shortcut="Mod+Enter" onClick={() => keep(true)}>
      {DONE}
    </Button>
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
        <Segmented className="note-doc__mode" size="sm" aria-label={MODE} value={mode} options={MODES} onChange={setMode} />
        {mode === 'looks' && (
          <div className="note-doc__see note-doc__see--alone">
            {typedAsItLooks ? (
              <NoteLooksSurface ref={looks} text={typed.text} blocks={read.blocks} pictures={inHand} onPictures={(files) => void addPictures(files)} onType={type} label={LOOKS_FIELD} steps={looksSteps}>
                {addPicture}
              </NoteLooksSurface>
            ) : (
              <>
                <p id={lookLabel} className="note-doc__mind" role="status">
                  {NOT_AS_IT_LOOKS}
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
            <div className="note-doc__write" onInputCapture={(event) => (fieldWay.current = wayOfInput(event.nativeEvent))}>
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
            <div className="note-doc__see">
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
