import type { LinkAddress } from '../../model/linkAddress'
import { Button, Dialog } from '../kit'
import { useLeaving } from './firstMoment'
import { forgetByAnswer, leaveForget, useForgetQuestion } from './forget'
import { FORGET, QUESTION } from './words'
import './linked.css'

/**
 * The question before the copy that the workspace keeps of a linked diagram is forgotten, in the form of the
 * question before a download (./LinkedQuestion.tsx): the host on a line of its own and the whole address, both
 * whole however long they are, and what goes. "Keep it" holds the focus, so Enter and Esc keep, and for its
 * first moment the question takes no press (./firstMoment.ts).
 */
function Question({ asked }: { asked: LinkAddress }) {
  const { takesPresses, leaveByPress, leaveByButton } = useLeaving(leaveForget)
  // Not `disabled` in the wait: a press on a disabled button is not told to the page, and takes the focus off "Keep it".
  const forgetByButton = (): void => {
    if (takesPresses) void forgetByAnswer(asked)
  }
  return (
    <Dialog
      open
      onClose={leaveByPress}
      title={FORGET.title}
      className="linked-ask"
      footer={
        <>
          <Button data-autofocus="" data-forget-no onClick={leaveByButton}>
            {FORGET.keep}
          </Button>
          <Button variant="danger" aria-disabled={!takesPresses || undefined} data-forget-yes onClick={forgetByButton}>
            {FORGET.forget}
          </Button>
        </>
      }
    >
      <div className="linked-ask__body" data-takes-presses={takesPresses}>
        <p>{FORGET.host}</p>
        <p className="linked-ask__place" data-linked-host>
          {asked.host}
        </p>
        <p>{QUESTION.address}</p>
        <p className="linked-ask__place" data-linked-address>
          {asked.address}
        </p>
        <p data-forget-goes>{FORGET.goes}</p>
        <p data-forget-after>{FORGET.after}</p>
      </div>
    </Dialog>
  )
}

/** The question while one is asked. A new address is a new question, which begins its wait anew. */
export function ForgetQuestion() {
  const asked = useForgetQuestion((s) => s.asked)
  return asked ? <Question key={asked.address} asked={asked} /> : null
}
