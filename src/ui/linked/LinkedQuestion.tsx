import { useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import type { LinkAddress } from '../../model/linkAddress'
import { Button, Dialog } from '../kit'
import { endQuestion, useLinkedQuestion } from './ask'
import { downloadCopy } from './download'
import type { Outcome } from './download'
import { goKept } from './kept'
import { hasLookAlikeLetters, QUESTION } from './words'
import './linked.css'

/**
 * The question before a linked diagram is downloaded from the web (src/model/linkedDiagram.ts). It shows the
 * host on a line of its own and the whole address, both whole however long they are, and "Not now" holds the
 * focus, so Enter and Esc say no.
 *
 * FOR ITS FIRST MOMENT THE QUESTION TAKES NO PRESS. A press that opened it may be the first of two, and the
 * second would fall where the question's buttons now stand: it must neither say yes nor close the question
 * unread. A key that says no is taken at once.
 */

/** How long the question takes no press, in milliseconds. */
export const TAKES_NO_PRESS_MS = 700

type Stage = { at: 'asking' } | { at: 'downloading' } | ({ at: 'answered' } & Extract<Outcome, { says: string }>)

/** False until `what` has stood on the screen for `TAKES_NO_PRESS_MS`: a press in that moment was aimed at what stood there before. */
function useTakesPresses(what: string): boolean {
  const [stood, setStood] = useState<string | null>(null)
  useEffect(() => {
    const timer = setTimeout(() => setStood(what), TAKES_NO_PRESS_MS)
    return () => clearTimeout(timer)
  }, [what])
  return stood === what
}

function Question({ asked, namedByHost }: { asked: LinkAddress; namedByHost: boolean }) {
  const [stage, setStage] = useState<Stage>({ at: 'asking' })
  const takesPresses = useTakesPresses('the question')
  // What an answer brings stands where "Download" stood a moment ago, so it waits as the question did.
  const answerTakesPresses = useTakesPresses(stage.at)
  const running = useRef<AbortController | null>(null)

  // The dialog tells of Esc, of its close button and of a press beside it in one call: the last two are presses.
  const leaveByPress = (): void => {
    if (takesPresses) endQuestion()
  }
  /** The button that says no: a key on it is taken at once (a click with no press behind it), a press after the wait. */
  const leaveByButton = (e: ReactMouseEvent): void => {
    if (e.detail === 0 || takesPresses) endQuestion()
  }

  useEffect(() => {
    if (takesPresses) return undefined
    // A press in the wait does not take the focus off "Not now" either, so Enter still says no after it.
    const keepFocus = (e: MouseEvent): void => e.preventDefault()
    window.addEventListener('mousedown', keepFocus, true)
    return () => window.removeEventListener('mousedown', keepFocus, true)
  }, [takesPresses])

  useEffect(() => {
    // Esc is a key that says no, so it is taken at once, before the dialog hears of it. The key is the
    // question's alone: the app's own Escape, which lets go of the selection, never hears of it, so the shape
    // stays selected and the key that asked asks again. Nor does any listener of this kind that came after the
    // question; one that was laid before it hears the key first.
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      endQuestion()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      // A question that goes away, however it does, leaves no download behind it: "Stop" is one way of leaving it.
      running.current?.abort()
    }
  }, [])

  const download = async (): Promise<void> => {
    const stop = new AbortController()
    running.current = stop
    setStage({ at: 'downloading' })
    const outcome = await downloadCopy(asked, stop.signal)
    if (outcome === null || stop.signal.aborted) return
    if ('opened' in outcome) endQuestion()
    else setStage({ at: 'answered', ...outcome })
  }

  // Not `disabled` in the wait: a press on a disabled button is not told to the page, and takes the focus off "Not now".
  const downloadByButton = (): void => {
    if (takesPresses && stage.at === 'asking') void download()
  }

  const sentOnTo = stage.at === 'answered' ? stage.to : undefined
  // The other address goes the way of a press on a shape: a copy that is kept of it opens, and only where none
  // is kept is the person asked, with words that are true of a download.
  const askInstead = (): void => {
    if (answerTakesPresses && sentOnTo) void goKept(sentOnTo, true)
  }
  return (
    <Dialog
      open
      onClose={leaveByPress}
      title={QUESTION.title}
      className="linked-ask"
      footer={
        <>
          <Button data-autofocus="" data-linked-no onClick={leaveByButton}>
            {stage.at === 'asking' ? QUESTION.no : stage.at === 'downloading' ? QUESTION.stop : QUESTION.close}
          </Button>
          {/* It keeps its place while the download runs, dim: the second press of a double click lands on it, not on "Stop". */}
          {stage.at !== 'answered' && (
            <Button variant="primary" aria-disabled={!takesPresses || stage.at === 'downloading' || undefined} data-linked-yes onClick={downloadByButton}>
              {QUESTION.yes}
            </Button>
          )}
          {sentOnTo && (
            <Button variant="primary" aria-disabled={!answerTakesPresses || undefined} data-linked-instead onClick={askInstead}>
              {QUESTION.askInstead}
            </Button>
          )}
        </>
      }
    >
      <div className="linked-ask__body" data-takes-presses={takesPresses}>
        <p>{namedByHost ? QUESTION.hostNamedByHost : QUESTION.host}</p>
        <p className="linked-ask__place" data-linked-host>
          {asked.host}
        </p>
        <p>{QUESTION.address}</p>
        <p className="linked-ask__place" data-linked-address>
          {asked.address}
        </p>
        {hasLookAlikeLetters(asked.host) && <p>{QUESTION.lookAlike}</p>}
        {stage.at === 'asking' && <p data-linked-does>{QUESTION.does}</p>}
        {stage.at === 'asking' && <p data-linked-later>{QUESTION.later}</p>}
        {stage.at === 'downloading' && <p role="status">{QUESTION.downloading}</p>}
        {stage.at === 'answered' && (
          <p role="alert" data-linked-says>
            {stage.says}
          </p>
        )}
        {sentOnTo && (
          <>
            <p>{QUESTION.sentOnTo}</p>
            <p className="linked-ask__place" data-linked-to>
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
  const asked = useLinkedQuestion((s) => s.asked)
  const namedByHost = useLinkedQuestion((s) => s.namedByHost)
  return asked ? <Question key={asked.address} asked={asked} namedByHost={namedByHost} /> : null
}
