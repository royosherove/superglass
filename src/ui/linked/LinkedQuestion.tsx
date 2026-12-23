import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import type { LinkAddress } from '../../model/linkAddress'
import { addressLinkedBy, linkAsKept, placeOfLink } from '../../model/linkedDiagram'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { handIsBusy } from '../docTabs/swap'
import { Button, Dialog } from '../kit'
import { endQuestion, useLinkedQuestion } from './ask'
import { downloadCopy } from './download'
import type { Outcome } from './download'
import { useLeaving, useTakesPresses } from './firstMoment'
import { endsBelowView, hostEndSeen } from './hostEnd'
import { goKept } from './kept'
import { useAimedAt, useHearsPointer } from './restingPointer'
import { setLink } from './setLink'
import { hasLookAlikeLetters, QUESTION, WAITS } from './words'
import './linked.css'

/**
 * The question before a linked diagram is downloaded from the web (src/model/linkedDiagram.ts). It shows the
 * host on a line of its own and the whole address, both whole however long they are, and "Not now" holds the
 * focus, so Enter and Esc say no. For its first moment the question takes no press (./firstMoment.ts). A button
 * that downloads or links takes no press of a pointer that has not moved since the button came up under it
 * (./restingPointer.ts): the question then says why, over its buttons. A key on the button is taken.
 *
 * Where the host answers that the diagram is at another address, the host of that address stands on a line of
 * its own under the answer, then the whole address, with one button. For a question that a press on a shape
 * opened, the button links that shape to the address; for any other it asks about the address and writes
 * nothing. The button takes a press only while the end of that host's name is in view (./hostEnd.ts), and the
 * question says why where it is not: it was out of view, it does not fit, or a message lies over it. With the end
 * of the host at the foot of what is in view, the whole address may lie under it: the question then says so.
 *
 * The question that follows such a link is told apart from the first: it has a title of its own, says that the
 * shape now links to the address, and says that "Not now" keeps the new link.
 */

export { TAKES_NO_PRESS_MS } from './firstMoment'

/** The shape whose press opened a question, and the drawing that shape is of: both undefined where no press on a shape did. */
interface Pressed {
  shape: ID | undefined
  drawing: string | undefined
}

type Stage = { at: 'asking' } | { at: 'downloading' } | ({ at: 'answered' } & Extract<Outcome, { says: string }>)

/**
 * The link that the shape behind a question gets where a host names another address: that address as a drawing
 * keeps it. Undefined where the shape cannot be linked to it: no shape stands behind the question, the drawing
 * on the stage is not the one whose shape was pressed, the shape is gone or no longer goes inside to the address
 * that was asked about, or the named address is longer than a drawing keeps of a link.
 */
function linkToNamed(doc: ArchDocument, pressed: Pressed, asked: LinkAddress, named: LinkAddress | undefined): string | undefined {
  const { shape, drawing } = pressed
  if (shape === undefined || doc.id !== drawing || named === undefined || addressLinkedBy(doc.nodes[shape])?.address !== asked.address) return undefined
  const place = placeOfLink(named.address)
  return place.kind === 'address' ? linkAsKept(place) : undefined
}

/**
 * Links the shape behind a question to the address a host named, in one step of Undo, where it can be linked
 * to it as the drawing stands at this moment. Answers the address that the shape links to then, and undefined
 * where nothing was written.
 */
function linkShapeTo(named: LinkAddress, pressed: Pressed, asked: LinkAddress): LinkAddress | undefined {
  const { shape } = pressed
  const kept = linkToNamed(useDoc.getState().doc, pressed, asked, named)
  if (shape === undefined || kept === undefined) return undefined
  setLink(shape, kept)
  // The store has the last word on a change, so the shape is read again.
  const linked = addressLinkedBy(useDoc.getState().doc.nodes[shape])
  return linked?.address === kept ? linked : undefined
}

function Question({ asked, namedByHost, pressed, justLinked }: { asked: LinkAddress; namedByHost: boolean; pressed: Pressed; justLinked: boolean }) {
  const [stage, setStage] = useState<Stage>({ at: 'asking' })
  // The question shows something else once the download begins and once the answer comes: for a moment after
  // each, a press beside it or on its close button leaves nothing. "Stop" and Esc are taken at once.
  const stageTakesPresses = useTakesPresses(stage.at)
  const { takesPresses, leaveByPress, leaveByButton } = useLeaving(endQuestion, stageTakesPresses)
  // How often a press found that a person does not see the end of the named host.
  const [unseen, setUnseen] = useState(0)
  // What an answer brings stands where "Download" stood a moment ago, so it waits as the question did. It waits
  // anew after a press that found the end of the named host unseen: the person reads it before a press is taken.
  const answerTakesPresses = useTakesPresses(`${stage.at} ${unseen}`)
  // The press under the named address linked the shape. The look for the kept copy of that address runs, and
  // what it finds ends this question: until then the button takes no second press.
  const [wrote, setWrote] = useState(false)
  // "Download" came with the question, the button under a named address with the answer.
  const aimedAtDownload = useAimedAt('the question')
  const aimedAtNamed = useAimedAt(stage.at)
  // Why the last press on one of those two was not taken, until one is.
  const [waits, setWaits] = useState<keyof typeof WAITS>()
  const namedHost = useRef<HTMLParagraphElement>(null)
  const named = useRef<HTMLDivElement>(null)
  const namedAddress = useRef<HTMLParagraphElement>(null)
  // Whether the whole named address lay under the foot of the body once the end of its host stood in view.
  const [addressBelow, setAddressBelow] = useState(false)
  const running = useRef<AbortController | null>(null)

  // A question that goes away, however it does, leaves no download behind it: "Stop" is one way of leaving it.
  useEffect(() => () => running.current?.abort(), [])

  const download = async (): Promise<void> => {
    const stop = new AbortController()
    running.current = stop
    setWaits(undefined)
    setStage({ at: 'downloading' })
    const outcome = await downloadCopy(asked, stop.signal)
    if (outcome === null || stop.signal.aborted) return
    if ('opened' in outcome) endQuestion()
    else setStage({ at: 'answered', ...outcome })
  }

  // Not `disabled` in the wait: a press on a disabled button is not told to the page, and takes the focus off "Not now".
  const downloadByButton = (press: ReactMouseEvent): void => {
    if (!takesPresses || stage.at !== 'asking') return
    if (aimedAtDownload(press)) void download()
    else setWaits('pointer')
  }

  const downloads = stage.at === 'downloading'
  const sentOnTo = stage.at === 'answered' ? stage.to : undefined
  // The answer may come with the named host under the foot of the dialog: its end comes into view with it. Where
  // it does not fit, the button will take no press, and the question says so from the start.
  // The sentence about the whole address stands under the host, and the sentence that says why a press was not
  // taken takes room from the body: the end is brought into view again with each.
  useLayoutEffect(() => {
    if (!sentOnTo) return
    if (hostEndSeen(namedHost.current, named.current) === 'no-room') setWaits('no-room')
    setAddressBelow(endsBelowView(namedAddress.current))
  }, [sentOnTo, addressBelow, waits])
  // Whether the one button under that address links the shape, as the drawing stands now: it may change while the question stands.
  const links = useDoc((s) => linkToNamed(s.doc, pressed, asked, sentOnTo) !== undefined)
  // The other address goes the way of a press on a shape: a copy that is kept of it opens, and only where none
  // is kept is the person asked, with words that are true of a download. Where the shape that was pressed can be
  // linked to that address, the press links it first, and the address is then asked about as that shape's own link.
  const goToNamed = (press: ReactMouseEvent): void => {
    if (wrote || !answerTakesPresses || !sentOnTo || handIsBusy()) return
    if (!aimedAtNamed(press)) {
      setWaits('pointer')
      return
    }
    const end = hostEndSeen(namedHost.current, named.current)
    if (end !== 'shown') {
      setWaits(end)
      setUnseen((times) => times + 1)
      return
    }
    setWaits(undefined)
    const linked = linkShapeTo(sentOnTo, pressed, asked)
    if (linked) {
      setWrote(true)
      void goKept(linked, false, pressed.shape, true)
    } else void goKept(sentOnTo, true)
  }
  return (
    <Dialog
      open
      onClose={leaveByPress}
      title={justLinked ? QUESTION.titleJustLinked : QUESTION.title}
      className="linked-ask"
      footer={
        <>
          {waits && (
            <p className="linked-ask__waits" role="status" data-linked-waits>
              {WAITS[waits]}
            </p>
          )}
          <Button data-autofocus="" data-linked-no onClick={leaveByButton}>
            {stage.at === 'asking' ? QUESTION.no : stage.at === 'downloading' ? QUESTION.stop : QUESTION.close}
          </Button>
          {/* It keeps its place while the download runs, dim, and the body over it keeps its height: the second press of a double click lands on it, not on "Stop" and not beside the question. */}
          {stage.at !== 'answered' && (
            <Button variant="primary" aria-disabled={!takesPresses || downloads || undefined} data-linked-yes onClick={downloadByButton}>
              {QUESTION.yes}
            </Button>
          )}
          {sentOnTo && (
            <Button variant="primary" aria-disabled={!answerTakesPresses || wrote || undefined} data-linked-instead onClick={goToNamed}>
              {links || wrote ? QUESTION.linkInstead : QUESTION.askInstead}
            </Button>
          )}
        </>
      }
    >
      <div className="linked-ask__body" data-takes-presses={takesPresses}>
        <p>{justLinked ? QUESTION.hostJustLinked : namedByHost ? QUESTION.hostNamedByHost : QUESTION.host}</p>
        <p className="linked-ask__place" data-linked-host>
          {asked.host}
        </p>
        <p>{QUESTION.address}</p>
        <p className="linked-ask__place" data-linked-address>
          {asked.address}
        </p>
        {hasLookAlikeLetters(asked.host) && <p>{QUESTION.lookAlike}</p>}
        {stage.at !== 'answered' && (
          <div className="linked-ask__asking">
            {/* While the download runs the sentences of the asking keep their room, not seen and not said, and the line that says it runs stands in that room. */}
            {downloads && (
              <p className="linked-ask__runs" role="status">
                {QUESTION.downloading}
              </p>
            )}
            {justLinked && (
              <p data-linked-stays aria-hidden={downloads || undefined}>
                {QUESTION.linkStays}
              </p>
            )}
            <p data-linked-does aria-hidden={downloads || undefined}>
              {QUESTION.does}
            </p>
            <p data-linked-later aria-hidden={downloads || undefined}>
              {QUESTION.later}
            </p>
          </div>
        )}
        {stage.at === 'answered' && (
          <p role="alert" data-linked-says>
            {stage.says}
          </p>
        )}
        {sentOnTo && (
          <>
            <p>{QUESTION.sentOnTo}</p>
            <div className="linked-ask__named" ref={named}>
              <p className="linked-ask__place" data-linked-to-host ref={namedHost}>
                {sentOnTo.host}
              </p>
              {hasLookAlikeLetters(sentOnTo.host) && <p data-linked-to-look-alike>{QUESTION.lookAlike}</p>}
              {addressBelow && <p data-linked-to-below>{QUESTION.addressBelow}</p>}
            </div>
            <p>{QUESTION.address}</p>
            <p className="linked-ask__place" data-linked-to ref={namedAddress}>
              {sentOnTo.address}
            </p>
          </>
        )}
      </div>
    </Dialog>
  )
}

/** The question while one is asked. A new address is a new question, which begins its wait anew. */
export function LinkedQuestion() {
  useHearsPointer()
  const asked = useLinkedQuestion((s) => s.asked)
  const namedByHost = useLinkedQuestion((s) => s.namedByHost)
  const shape = useLinkedQuestion((s) => s.shape)
  const drawing = useLinkedQuestion((s) => s.drawing)
  const justLinked = useLinkedQuestion((s) => s.justLinked === true)
  return asked ? <Question key={asked.address} asked={asked} namedByHost={namedByHost} pressed={{ shape, drawing }} justLinked={justLinked} /> : null
}
