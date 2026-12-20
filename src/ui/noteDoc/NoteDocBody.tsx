import { useId, useMemo, useRef, useState } from 'react'
import { blocksOfMarks } from '../../model/explanationMarks'
import { AS_NOTE } from '../../model/explanationRead'
import { LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Explanation } from '../explain/Explanation'
import { MarksField } from '../explain/MarksField'
import { newLinks } from '../explain/meanwhile'
import { linkWaits } from '../explain/tools'
import { DONE, LINK_HELP, LOOK_EMPTY } from '../explain/words'
import { Button, Dialog, Segmented, useModEnter } from '../kit'
import { keepsWhatIsRead } from './asLooks/noteDocSteps'
import { NoteLooksSurface } from './asLooks/NoteLooksSurface'
import { noSteps } from './asLooks/noteLooksTyping'
import { CUT, NO_ROOM, withinBound } from './noteDocBound'
import { noteInHand } from './noteDocCommands'
import { keepNote } from './noteDocKeep'
import { FIELD, linksGoTo, LOOK, LOOKS_FIELD, MODE, MODES, NOT_AS_IT_LOOKS, saidOfLook, TITLE } from './noteDocWords'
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
 */
export default function NoteDocBody({ typedAhead }: { typedAhead: string }) {
  /** The note that was selected as the dialog opened: what is typed is kept in it. */
  const [id] = useState(noteInHand)
  /** The field as it stood before anything was typed: a way out writes only where it differs from this. */
  const [began] = useState(() => withinBound((id === null ? undefined : useDoc.getState().doc.nodes[id]?.label) ?? ''))
  const [typed, setTyped] = useState(() => (typedAhead === '' ? began : withinBound(began.text + typedAhead)))
  /** The last press of a button was refused for room: said until the field changes. */
  const [noRoom, setNoRoom] = useState(false)
  const read = useMemo(() => blocksOfMarks(typed.text, [], AS_NOTE), [typed.text])
  const linked = useMemo(() => newLinks(read.blocks, []), [read])
  const [mode, setMode] = useState<Mode>('markdown')
  /** The steps taken in the look: kept while the way is switched, let go where the Markdown itself is typed into. */
  const looksSteps = useRef(noSteps())
  const typedAsItLooks = useMemo(() => read.notes.length === 0 && keepsWhatIsRead(read.blocks), [read])
  const root = useRef<HTMLDivElement>(null)
  const lookLabel = useId()

  const type = (next: string): void => {
    setTyped(withinBound(next))
    setNoRoom(false)
  }
  const typeMarkdown = (next: string): void => {
    looksSteps.current = noSteps()
    type(next)
  }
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

  const look = (
    <div className="note-doc__look" role="group" aria-labelledby={lookLabel} tabIndex={0} data-testid="note-doc-look">
      {read.blocks.length > 0 ? <Explanation blocks={read.blocks} live={false} as={AS_NOTE} /> : <p className="note-doc__empty">{LOOK_EMPTY}</p>}
    </div>
  )
  const whereLinksGo = linked.links > 0 && <p className="note-doc__help">{linksGoTo(linked.hosts)}</p>

  return (
    <Dialog open onClose={() => keep(false)} title={TITLE} footer={footer} width={860}>
      <div ref={root} className="note-doc" data-testid="note-doc">
        <Segmented className="note-doc__mode" size="sm" aria-label={MODE} value={mode} options={MODES} onChange={setMode} />
        {mode === 'looks' && (
          <div className="note-doc__see note-doc__see--alone">
            {typedAsItLooks ? (
              <NoteLooksSurface text={typed.text} blocks={read.blocks} onType={type} label={LOOKS_FIELD} steps={looksSteps} />
            ) : (
              <>
                <p id={lookLabel} className="note-doc__mind" role="status">
                  {NOT_AS_IT_LOOKS}
                </p>
                {look}
              </>
            )}
            {whereLinksGo}
          </div>
        )}
        {mode === 'markdown' && (
          <>
            <div className="note-doc__write">
              <MarksField label={FIELD} rows={12} maxRows={18} value={typed.text} onChange={typeMarkdown} atMost={LIMITS.label} onRefused={() => setNoRoom(true)} />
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
              {linkWaits(typed.text) && <p className="note-doc__help">{LINK_HELP}</p>}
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
