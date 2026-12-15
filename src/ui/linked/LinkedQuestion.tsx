import { useEffect, useRef, useState } from 'react'
import type { LinkAddress } from '../../model/linkAddress'
import { Button, Dialog } from '../kit'
import { endQuestion, useLinkedQuestion } from './ask'
import { downloadCopy } from './download'
import type { Outcome } from './download'
import { useLeaving, useTakesPresses } from './firstMoment'
import { goKept } from './kept'
import { hasLookAlikeLetters, QUESTION } from './words'
import './linked.css'

/**
 * The question before a linked diagram is downloaded from the web (src/model/linkedDiagram.ts). It shows the
 * host on a line of its own and the whole address, both whole however long they are, and "Not now" holds the
 * focus, so Enter and Esc say no. For its first moment the question takes no press (./firstMoment.ts).
 */

export { TAKES_NO_PRESS_MS } from './firstMoment'

type Stage = { at: 'asking' } | { at: 'downloading' } | ({ at: 'answered' } & Extract<Outcome, { says: string }>)

function Question({ asked, namedByHost }: { asked: LinkAddress; namedByHost: boolean }) {
  const [stage, setStage] = useState<Stage>({ at: 'asking' })
  const { takesPresses, leaveByPress, leaveByButton } = useLeaving(endQuestion)
  // What an answer brings stands where "Download" stood a moment ago, so it waits as the question did.
  const answerTakesPresses = useTakesPresses(stage.at)
  const running = useRef<AbortController | null>(null)

  // A question that goes away, however it does, leaves no download behind it: "Stop" is one way of leaving it.
  useEffect(() => () => running.current?.abort(), [])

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
