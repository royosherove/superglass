import { useId, useMemo, useRef, useState } from 'react'
import { blocksOfMarks } from '../../model/explanationMarks'
import { AS_NOTE } from '../../model/explanationRead'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Explanation } from '../explain/Explanation'
import { newLinks } from '../explain/meanwhile'
import { DONE, LOOK_EMPTY } from '../explain/words'
import { Button, Dialog, TextArea, useModEnter } from '../kit'
import { CUT, withinBound } from './noteDocBound'
import { noteInHand } from './noteDocCommands'
import { keepNote } from './noteDocKeep'
import { FIELD, linksGoTo, LOOK, saidOfLook, TITLE } from './noteDocWords'
import './noteDoc.css'

/**
 * THE BODY OF A STICKY NOTE'S DIALOG: the note's words as Markdown in a plain field and, beside it, how they
 * read, drawn again after every key. The marks are read by the one reader the app has (`blocksOfMarks`) and
 * drawn by its one renderer (`Explanation`), both asked as a note (`AS_NOTE`): the look shows the whole note, and
 * what it leaves out or shows another way is said under the field in the reader's sentences. The renderer is told
 * that nothing can be pressed: a link is drawn as a link and is a span. No markup is made of the text and nothing
 * is fetched: a picture by its address is a link's words.
 *
 * THE FIELD HOLDS AS MUCH AS A LABEL HOLDS (./noteDocBound.ts) and says so when more came: the reader is handed what
 * the field holds, never what was pasted.
 *
 * EVERY WAY OUT KEEPS WHAT WAS TYPED, as the field on the stage does (`commitLabel`): Done, Mod+Enter, Esc, the
 * close button and a press beside the dialog. One step of Undo, and none where nothing was typed. Done and
 * Mod+Enter also settle whether the note reads as Markdown from then on (./noteDocKeep.ts).
 * `typedAhead` is what was typed while this body was on its way: it stands after the note's words.
 */
export default function NoteDocBody({ typedAhead }: { typedAhead: string }) {
  /** The note that was selected as the dialog opened: what is typed is kept in it. */
  const [id] = useState(noteInHand)
  /** The field as it stood before anything was typed: a way out writes only where it differs from this. */
  const [began] = useState(() => withinBound((id === null ? undefined : useDoc.getState().doc.nodes[id]?.label) ?? ''))
  const [typed, setTyped] = useState(() => (typedAhead === '' ? began : withinBound(began.text + typedAhead)))
  const read = useMemo(() => blocksOfMarks(typed.text, [], AS_NOTE), [typed.text])
  const linked = useMemo(() => newLinks(read.blocks, []), [read])
  const root = useRef<HTMLDivElement>(null)
  const lookLabel = useId()

  const keep = (pressedDone: boolean): void => {
    if (id !== null) keepNote(id, typed.text, began.text, pressedDone)
    useUI.getState().openDialog(null)
  }
  // Mod+Enter is Done.
  useModEnter(root, () => keep(true))

  const footer = (
    <Button variant="primary" shortcut="Mod+Enter" onClick={() => keep(true)}>
      {DONE}
    </Button>
  )

  return (
    <Dialog open onClose={() => keep(false)} title={TITLE} footer={footer} width={860}>
      <div ref={root} className="note-doc" data-testid="note-doc">
        <div className="note-doc__write">
          <TextArea data-autofocus aria-label={FIELD} rows={12} maxRows={18} value={typed.text} onChange={(next) => setTyped(withinBound(next))} spellCheck />
          {typed.cut && (
            <p className="note-doc__mind" role="status">
              {CUT}
            </p>
          )}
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
          <div className="note-doc__look" role="group" aria-labelledby={lookLabel} tabIndex={0} data-testid="note-doc-look">
            {read.blocks.length > 0 ? <Explanation blocks={read.blocks} live={false} as={AS_NOTE} /> : <p className="note-doc__empty">{LOOK_EMPTY}</p>}
          </div>
          {linked.links > 0 && <p className="note-doc__help">{linksGoTo(linked.hosts)}</p>}
        </div>
      </div>
    </Dialog>
  )
}
