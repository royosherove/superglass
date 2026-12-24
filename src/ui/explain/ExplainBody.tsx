import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ClipboardEvent as ReactClipboardEvent, MouseEvent as ReactMouseEvent } from 'react'
import { pickImageFiles } from '../../commands/images'
import { explainedSelection } from '../../model/explanation'
import { blocksOfMarks, marksOfBlocks, pictureMark, picturesOfBlocks, readsBack } from '../../model/explanationMarks'
import { EXPLAIN_LIMITS, PICTURES_AT_MOST, VIDEOS_AT_MOST } from '../../model/explanationRead'
import { newId } from '../../model/ids'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Button, Dialog, Switch, useModEnter } from '../kit'
import { audienceSizes } from '../whatIs/sizes'
// The look wears the card's own face.
import '../whatIs/whatIs.css'
import { CardWords } from './CardWords'
import { useCut } from './cut'
import type { Cut } from './cut'
import { MarksField } from './MarksField'
import type { MarksFieldHandle } from './MarksField'
import { newLinks, showingNow, shownNow, showsTheSame, standingThere } from './meanwhile'
import type { Shown } from './meanwhile'
import { pastedPictures, pictureFromFile } from './pictures'
import { linkWaits, ownLine, VIDEO_LINE } from './tools'
import {
  ADD_PICTURE,
  ADD_VIDEO,
  AS_THE_ROOM,
  CANCEL,
  CUT_NOTE,
  dialogTitle,
  DONE,
  FIELD,
  FIELD_HELP,
  forAll,
  forThese,
  KEEP_MINE,
  keepMineFor,
  KEEP_THERE,
  KEEP_WRITING,
  LINK_HELP,
  LOOK,
  LOOK_EMPTY,
  LOSE_WORDS,
  MEANWHILE,
  MEANWHILE_AGAIN,
  newLinksLine,
  NOT_AS_MARKS,
  nowGone,
  nowNone,
  ONE_STAYS,
  othersSentence,
  PICTURE_HELP,
  PICTURE_SHOWS,
  PICTURE_TROUBLE,
  replacesSentence,
  THERE_NOW,
  THROW_AWAY,
  VIDEO_ADDRESS,
  VIDEO_HELP,
} from './words'

/** The stage the look is drawn for where it is asked "as the room sees it": a laptop's, 720 px high, in front of a room. */
const ROOM_STAGE = 720

/** What is there now is drawn whole, as the open card draws its words: no box is measured for a cut. */
const WHOLE: Cut = { box: () => {}, cut: false }

/**
 * The body of the dialog of "Add an explanation…": ONE plain field that holds the explanation as marks under six
 * buttons that wrap what is selected in it (./MarksField.tsx), and beside it the look, drawn after every key by
 * the renderer the card and the side panel use. No element here takes markup: what a web page gives a plain
 * field is words.
 *
 * A PICTURE comes in by the button "Add a picture" or by a paste into the field. Its megabytes never stand in
 * the field: the dialog keeps its pictures in its hand, and the field gets a line that names one by its number.
 *
 * It writes for the items that were selected when it opened. Where items outside them show the same
 * explanation, two buttons of equal weight stand in the place of "Done" and neither is a default.
 *
 * A PRESS THAT WOULD WRITE ASKS THE DRAWING FIRST (./meanwhile.ts): an operation or a second window may have
 * written the explanation of a selected item while the dialog was open. Then nothing is written: the dialog
 * stays, says so, shows what is there now as the card draws it, and the person keeps theirs (for the selected
 * items, under a new id) or what is there. What another wrote is never laid into the field.
 * `typedAhead` is what was typed while this body was on its way: it stands after the words the field begins
 * with, and the keyboard goes on after it.
 */
export default function ExplainBody({ typedAhead }: { typedAhead: string }) {
  // What was selected when the dialog opened, and what it showed then: to change the set, cancel and select again.
  const [ids] = useState(() => {
    const { nodeIds, edgeIds } = useUI.getState().selection
    return { nodeIds: [...nodeIds], edgeIds: [...edgeIds] }
  })
  const [opened] = useState(() => explainedSelection(useDoc.getState().doc, ids.nodeIds, ids.edgeIds))
  /** What each selected item showed when the dialog opened: a press that would write asks whether it still does. */
  const [openedShown] = useState(() => shownNow(useDoc.getState().doc, ids.nodeIds, ids.edgeIds))
  /** What another wrote here meanwhile, as a press found it and the dialog now shows it: the next press is asked against it. */
  const [met, setMet] = useState<{ now: Shown[]; times: number } | null>(null)
  const doc = useDoc((state) => state.doc)
  const [written] = useState(() => (opened.shared ? marksOfBlocks(opened.shared.blocks) : ''))
  const [asMarks] = useState(() => !opened.shared || readsBack(opened.shared.blocks))
  const [marks, setMarks] = useState(written + typedAhead)
  /** The pictures in the dialog's hand, in the order they came: the field's "picture 2" is the second. */
  const [pictures, setPictures] = useState(() => (opened.shared ? picturesOfBlocks(opened.shared.blocks) : []))
  /** The hand as it stands this moment: several pictures may come in before the dialog is drawn again. */
  const hand = useRef(pictures)
  /** Why the last file that was chosen or pasted did not come in. */
  const [trouble, setTrouble] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const read = useMemo(() => blocksOfMarks(marks, pictures), [marks, pictures])
  const added = useMemo(() => newLinks(read.blocks, opened.shared?.blocks ?? []), [read, opened])
  /** True while the field holds the line of a video: one that is read as a video, or the one the button laid with no address yet. */
  const holdsVideoLine = marks.includes(VIDEO_LINE) || read.blocks.some((block) => block.block === 'video')
  const { box, cut } = useCut()
  /** The look as the room sees the card while someone presents, a caption's sizes; else as it is at the desk. */
  const [forRoom, setForRoom] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const marksField = useRef<MarksFieldHandle>(null)
  const firstOfTwo = useRef<HTMLButtonElement>(null)
  const thereLabel = useId()

  const selected = opened.shapes + opened.connectors
  const shared = opened.shared
  /** Who shows the opened explanation as the drawing stands: the sentence and the button say the number a press changes. */
  const showing = shared ? showingNow(doc, shared.id, ids.nodeIds, ids.edgeIds) : { all: 0, others: 0 }
  const twoButtons = showing.others > 0
  const changed = marks !== written
  const there = met && standingThere(met.now)
  /** Every selected item is gone: the person's words have nothing left to be written on. */
  const noneLeft = met !== null && met.now.every((one) => one === undefined)

  const close = (): void => useUI.getState().openDialog(null)
  /**
   * Asked at every press that would write, of the drawing as it stands at that press: does each selected item
   * still show what the dialog last showed of it? Where another wrote here meanwhile, nothing is written: the
   * dialog stays and shows what is there now, and the next press is asked against that.
   */
  const stands = (): boolean => {
    const now = shownNow(useDoc.getState().doc, ids.nodeIds, ids.edgeIds)
    if (showsTheSame(met?.now ?? openedShown, now)) return true
    setMet({ now, times: (met?.times ?? 0) + 1 })
    return false
  }
  /** For every item that shows the explanation: its words are changed, or with none left it leaves them all. */
  const writeForAll = (): void => {
    if (shared && changed) {
      if (!stands()) return
      useDoc.getState().setExplanation({ id: shared.id, blocks: read.blocks })
    }
    close()
  }
  /**
   * For the selected items alone: an explanation of their own, or none where the field was emptied. A field that
   * held no explanation and holds no words takes nothing off: there was nothing of the field's to empty. At the
   * choice it does: the person keeps theirs, which is none, and what another wrote there goes.
   */
  const writeForThese = (): void => {
    const none = read.blocks.length === 0
    if (!none || shared || met) {
      if (!stands()) return
      useDoc.getState().explain(ids.nodeIds, ids.edgeIds, none ? null : { id: newId('x'), blocks: read.blocks })
    }
    close()
  }
  /** What another wrote stays, and the person's words go with the dialog: only what they have seen there is kept so. */
  const keepThere = (): void => {
    if (stands()) close()
  }
  /**
   * A choice takes no press that the browser counts as the second of a double press: that press began on what
   * stood there a moment before (the choice comes where Done stood), and the person has not seen the choice.
   */
  const chosen = (take: () => void) => (e: ReactMouseEvent): void => {
    if (e.detail < 2) take()
  }
  const done = (): void => {
    if (met || twoButtons) firstOfTwo.current?.focus()
    else if (shared) writeForAll()
    else if (changed) writeForThese()
    else close()
  }
  const leave = (): void => {
    if (asking) {
      setAsking(false)
      marksField.current?.field?.focus()
    } else if (changed) setAsking(true)
    else close()
  }
  // Mod+Enter writes, as Done does.
  useModEnter(root, done)

  // The press that first finds another's write leaves the keyboard on the first of the two choices. Where it was
  // changed again the keyboard stays on the choice the person pressed, so that their next Return never takes the
  // other one; only where nothing is left to write on does it go to the one choice that is left.
  useEffect(() => {
    if (met && (met.times === 1 || noneLeft)) firstOfTwo.current?.focus()
  }, [met, noneLeft])

  // The keyboard goes on after what the field begins with: the explanation's own words, then those typed ahead of it.
  useLayoutEffect(() => {
    const el = marksField.current?.field
    el?.setSelectionRange(el.value.length, el.value.length)
  }, [])

  /** Takes a picture into the hand and names it on a line of its own, with what it shows selected to be typed over. */
  const layPicture = (picture: string): void => {
    const el = marksField.current?.field
    if (!el) return
    // A picture past the bound would not be kept (the reader leaves it out): it gets no line to be named in, and the reader's own sentence says why.
    if (picturesOfBlocks(blocksOfMarks(el.value, hand.current).blocks).length >= EXPLAIN_LIMITS.pictures) return setTrouble(PICTURES_AT_MOST)
    hand.current = [...hand.current, picture]
    setPictures(hand.current)
    const next = ownLine(el.value, el.selectionEnd, pictureMark(PICTURE_SHOWS, hand.current.length), PICTURE_SHOWS)
    marksField.current?.lay(next.at, next.at, next)
  }
  /** Lays the line of a video as a line of its own, with the place of its address selected: the next paste is the address. */
  const layVideo = (): void => {
    const el = marksField.current?.field
    if (!el) return
    // A video past the bound would not be kept (the reader leaves it out): it gets no line, and the reader's own sentence says why.
    if (blocksOfMarks(el.value, hand.current).blocks.filter((block) => block.block === 'video').length >= EXPLAIN_LIMITS.videos) return setTrouble(VIDEOS_AT_MOST)
    setTrouble(null)
    const next = ownLine(el.value, el.selectionEnd, VIDEO_LINE, VIDEO_ADDRESS)
    marksField.current?.lay(next.at, next.at, next)
  }
  const addPictures = async (files: readonly Blob[]): Promise<void> => {
    setTrouble(null)
    for (const file of files) {
      const arrived = await pictureFromFile(file)
      if ('trouble' in arrived) setTrouble(PICTURE_TROUBLE[arrived.trouble])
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
  const footer = asking ? (
    <div className="explain-dialog__ask" role="alert">
      <span>{LOSE_WORDS}</span>
      <Button data-autofocus autoFocus onClick={leave}>
        {KEEP_WRITING}
      </Button>
      <Button variant="danger" onClick={close}>
        {THROW_AWAY}
      </Button>
    </div>
  ) : met ? (
    <>
      <Button variant="ghost" onClick={leave}>
        {CANCEL}
      </Button>
      <Button ref={noneLeft ? undefined : firstOfTwo} disabled={noneLeft} onClick={chosen(writeForThese)}>
        {twoButtons ? keepMineFor(selected) : KEEP_MINE}
      </Button>
      <Button ref={noneLeft ? firstOfTwo : undefined} aria-describedby={thereLabel} onClick={chosen(keepThere)}>
        {KEEP_THERE}
      </Button>
    </>
  ) : twoButtons ? (
    <>
      <Button variant="ghost" onClick={leave}>
        {CANCEL}
      </Button>
      <Button ref={firstOfTwo} onClick={writeForAll}>
        {forAll(showing.all)}
      </Button>
      <Button onClick={writeForThese}>{forThese(selected)}</Button>
    </>
  ) : (
    <>
      <Button variant="ghost" onClick={leave}>
        {CANCEL}
      </Button>
      <Button variant="primary" shortcut="Mod+Enter" onClick={done}>
        {DONE}
      </Button>
    </>
  )

  return (
    <Dialog open onClose={leave} title={dialogTitle(opened)} footer={footer} width={820}>
      <div ref={root} className="explain-dialog" data-testid="explain-dialog">
        <div className="explain-dialog__write">
          {met && (
            <p key={met.times} className="explain-dialog__mind" role="alert">
              {`${met.times > 1 ? MEANWHILE_AGAIN : MEANWHILE} ${ONE_STAYS}`}
            </p>
          )}
          {twoButtons && <p className="explain-dialog__mind">{othersSentence(showing.others)}</p>}
          {!shared && opened.explained > 0 && <p className="explain-dialog__mind">{replacesSentence(opened)}</p>}
          {!asMarks && <p className="explain-dialog__mind">{NOT_AS_MARKS}</p>}
          <MarksField ref={marksField} className="explain-dialog__field" label={FIELD} rows={7} maxRows={14} value={marks} onChange={setMarks} onPaste={onFieldPaste}>
            <Button size="sm" onClick={() => void pickImageFiles().then(addPictures)}>
              {ADD_PICTURE}
            </Button>
            <Button size="sm" onClick={layVideo}>
              {ADD_VIDEO}
            </Button>
          </MarksField>
          {added.links > 0 && (
            <p className="explain-dialog__mind" role="status">
              {newLinksLine(added.links, added.hosts)}
            </p>
          )}
          <p className="explain-dialog__help">{FIELD_HELP}</p>
          {linkWaits(marks) && <p className="explain-dialog__help">{LINK_HELP}</p>}
          {pictures.length > 0 && <p className="explain-dialog__help">{PICTURE_HELP}</p>}
          {holdsVideoLine && <p className="explain-dialog__help">{VIDEO_HELP}</p>}
          {trouble && (
            <p className="explain-dialog__mind" role="status">
              {trouble}
            </p>
          )}
          {read.notes.map((note, i) => (
            <p key={i} className="explain-dialog__mind" role="status">
              {note}
            </p>
          ))}
        </div>
        <div className="explain-dialog__see">
          {there && (
            <>
              <p id={thereLabel} className="explain-dialog__label">
                {THERE_NOW}
              </p>
              <div className="whatis-face explain-look explain-there" role="group" aria-labelledby={thereLabel} tabIndex={0} data-testid="explain-there">
                {there.explanations.map((one) => (
                  <CardWords key={one.id} blocks={one.blocks} {...WHOLE} />
                ))}
                {there.none > 0 && <p className="explain-look__empty">{nowNone(there.none, selected)}</p>}
                {there.gone > 0 && <p className="explain-look__empty">{nowGone(there.gone, selected)}</p>}
              </div>
            </>
          )}
          <p className="explain-dialog__label">{LOOK}</p>
          <div className="whatis-face explain-look" data-testid="explain-look" data-audience={forRoom ? '' : undefined} style={forRoom ? audienceSizes(ROOM_STAGE) : undefined}>
            {read.blocks.length > 0 ? <CardWords blocks={read.blocks} box={box} cut={cut} /> : <p className="explain-look__empty">{LOOK_EMPTY}</p>}
          </div>
          {cut && <p className="explain-dialog__note">{CUT_NOTE}</p>}
          <Switch checked={forRoom} onChange={setForRoom} label={AS_THE_ROOM} />
        </div>
      </div>
    </Dialog>
  )
}
