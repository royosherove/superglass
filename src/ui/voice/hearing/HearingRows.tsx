import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useStore } from 'zustand'
import { IN_THE_FOLDER } from '../../../files/words'
import type { HearingAbout } from '../../../voice/about'
import { NO_SERVER, SERVE_COMMAND } from '../../agent/words'
import { Button, Segmented } from '../../kit'
import { CopyLine } from '../../kit/CopyLine'
import { sendWay, setSendWay } from '../sendWay'
import type { SendWay } from '../sendWay'
import { aboutHearing } from '../server'
import { beforeTheQuestion, GO_ON, NOT_NOW, soundGoesWords, WRITING } from '../words'
import { trial } from './here'
import { onWindows } from './onWindows'
import { AGENT_PROMPT, MAC_SCRIPT, STEPS } from './steps'
import type { HearingStep } from './steps'
import { trialListens } from './trial'
import * as say from './words'
import '../voice.css'

const copy = (line: string): string => `Copy: ${line}`

/** One step: its lines, each with Copy; the line that checks it; what a person sees when it worked, where a page says it; its pages. */
function Step({ step }: { step: HearingStep }) {
  const sees =
    step.prints !== undefined ? (
      <>
        {say.YOU_SEE}: <code>{step.prints}</code>
      </>
    ) : (
      step.sees
    )
  return (
    <div className="hearing__step" data-hearing-step={step.id}>
      <h4 className="hearing__step-title">{step.title}</h4>
      {step.lines.map((line) => (
        <CopyLine key={line} text={line} label={copy(line)} />
      ))}
      {step.check !== undefined && (
        <>
          <p className="hearing__label">{say.CHECK_IT}</p>
          <CopyLine text={step.check} label={copy(step.check)} />
        </>
      )}
      {sees !== undefined && (
        <p className="hearing__sees" data-hearing-sees="">
          {sees}
        </p>
      )}
      {step.orElse !== undefined && (
        <>
          <p className="hearing__label">{say.IF_MISSING}</p>
          <CopyLine text={step.orElse} label={copy(step.orElse)} />
        </>
      )}
      {step.note !== undefined && <p className="hearing__quiet">{step.note}</p>}
      <p className="hearing__quiet">
        {say.FROM}: {step.pages.join('; ')}
      </p>
    </div>
  )
}

function Steps() {
  return (
    <section className="hearing__part" data-hearing-steps="">
      <h3 className="hearing__head">{say.STEPS_HEAD}</h3>
      {onWindows() ? (
        <p>{say.ON_WINDOWS}</p>
      ) : (
        <>
          <p>{say.SCRIPT_LEAD}</p>
          <CopyLine text={MAC_SCRIPT} label={say.COPY_SCRIPT} />
          <p className="hearing__quiet">{say.SCRIPT_DOES}</p>
          <p className="hearing__label">{say.PROMPT_LEAD}</p>
        </>
      )}
      <CopyLine text={AGENT_PROMPT} label={say.COPY_PROMPT} />
      <p data-hearing-chat-agent="">{say.CHAT_AGENT_CANNOT}</p>
      <p className="hearing__label">{say.STEP_BY_STEP}</p>
      <p>{say.STEPS_LEAD}</p>
      <p className="hearing__plain" data-hearing-nobody-ran="">
        {say.NOBODY_RAN}
      </p>
      {STEPS.map((step) => (
        <Step key={step.id} step={step} />
      ))}
      {say.AFTER_STEPS.map((sentence) => (
        <p key={sentence} className="hearing__quiet">
          {sentence}
        </p>
      ))}
    </section>
  )
}

/**
 * "Try it": one sentence, what was heard of it and how long it took. ONE button stays where it is (the keyboard
 * stays on it): "Try it", then "Go on" under the sentence before the browser's question (where the browser has
 * not allowed the microphone yet), then "Cancel" while the lit line beside it says that the microphone is on.
 */
function TryIt() {
  const state = useStore(trial.store)
  const live = trialListens(state)
  const asking = state.phase === 'asking'
  const level = { '--voice-level': Math.min(1, state.level * 4) } as CSSProperties
  return (
    <section className="hearing__part" data-hearing-trial={state.phase}>
      <h3 className="hearing__head">{say.TRY_HEAD}</h3>
      <p className="hearing__quiet">{say.TRY_LEAD}</p>
      <div className="hearing__row">
        <Button variant={live ? 'default' : 'primary'} aria-disabled={state.phase === 'checking' || undefined} onClick={() => (live ? trial.cancel() : asking ? trial.goOn() : void trial.run())}>
          {live ? say.TRY_CANCEL : asking ? GO_ON : state.phase === 'done' || state.phase === 'fault' ? say.TRY_AGAIN : say.TRY_IT}
        </Button>
        {asking && <Button onClick={trial.cancel}>{NOT_NOW}</Button>}
        {live && (
          <p className="hearing__lit" style={level}>
            <span className="voice-sign__dot" />
            {state.phase === 'writing' ? WRITING : say.TRY_LISTENING}
          </p>
        )}
      </div>
      <div role="status">
        {asking && state.about !== null && (
          <p className="hearing__plain" data-hearing-asking="">
            {beforeTheQuestion(state.about)}
          </p>
        )}
        {state.phase === 'done' && (
          <>
            <p className="hearing__heard" data-hearing-heard="">
              {state.words === '' ? say.TRY_NOTHING : `“${state.words}”`}
            </p>
            <p data-hearing-took="">
              {say.tookWords(state.ms)} {state.about !== null && soundGoesWords(state.about)}
            </p>
          </>
        )}
        {state.phase === 'fault' && state.fault !== null && (
          <p className="hearing__plain" data-hearing-fault="">
            {say.trialFaultWords(state.fault)}
          </p>
        )}
      </div>
    </section>
  )
}

const SEND_OPTIONS = (Object.keys(say.SEND_OPTIONS) as SendWay[]).map((value) => ({ value, label: say.SEND_OPTIONS[value] }))

/** The row "Send": when a spoken message goes. */
function SendRow() {
  const way = useStore(sendWay, (s) => s.way)
  return (
    <section className="hearing__part" data-hearing-send={way}>
      <h3 className="hearing__head">{say.SEND_HEAD}</h3>
      <Segmented aria-label={say.SEND_LABEL} value={way} onChange={setSendWay} options={SEND_OPTIONS} />
      <p className="hearing__quiet">{say.SEND_SAYS[way]}</p>
    </section>
  )
}

/**
 * The rows of "How the app hears", which its part of Settings draws (../../settings/HearsPart.tsx): the
 * way in use and where the sound goes, whether a Whisper program answers, the script, the prompt and the steps
 * that start one on a person's own computer, "Try it", and when a spoken message is sent. What a person does next stands
 * first: the script and the steps while nothing answers, "Try it" once something does.
 *
 * `shown` is false while the rows are in the page and out of sight (behind a closed line, on a tab that does not
 * show): they ask the server nothing then and hold no trial. Each time they come into sight they ask anew,
 * because a Whisper program may have been started since.
 */
export function HearingRows({ shown = true }: { shown?: boolean }) {
  /** What the server says of hearing: undefined while it is asked, null where no server answers. */
  const [about, setAbout] = useState<HearingAbout | null | undefined>(undefined)
  const [checking, setChecking] = useState(false)
  const ask = useCallback(
    () =>
      aboutHearing().then((now) => {
        setAbout(now)
        setChecking(false)
      }),
    [],
  )
  useEffect(() => {
    if (shown) void ask()
    else trial.cancel()
  }, [ask, shown])
  const look = (): void => {
    setChecking(true)
    void ask()
  }
  // The trial's track never outlives the rows that show its lit line.
  useEffect(() => () => trial.cancel(), [])

  const face = about === undefined ? 'looking' : about === null ? 'no-server' : about.answers ? 'answers' : 'no-answer'
  // While nothing answers the steps stand first, for the keyboard too: "Try it" is the first control of the rows
  // until the server has answered; a keyboard that reached it by then goes to "Check again", at the steps' head.
  const checkAgain = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (face === 'no-answer' && document.activeElement?.closest('[data-hearing-trial]')) checkAgain.current?.focus()
  }, [face])
  const setUp = about == null ? null : say.stepsAreYours(about) ? <Steps /> : <p className="hearing__plain">{about.answers ? say.SERVER_HEARS : say.SERVER_CANNOT}</p>
  return (
    <div className="hearing" data-hearing={face}>
      <section className="hearing__part">
        <p>{say.WAY}</p>
        {about === undefined && <p className="hearing__quiet">{say.LOOKING}</p>}
        {about === null && (
          <>
            <p className="hearing__plain">{`${NO_SERVER}. Start it ${IN_THE_FOLDER}:`}</p>
            <CopyLine text={SERVE_COMMAND} label={copy(SERVE_COMMAND)} />
          </>
        )}
        {about != null && (
          <>
            <p>{soundGoesWords(about)}</p>
            <div className="hearing__row">
              <p className="hearing__state" data-hearing-answers={about.answers ? 'yes' : 'no'}>
                {about.answers ? say.ANSWERS : say.NO_ANSWER}
              </p>
              <Button ref={checkAgain} size="sm" aria-disabled={checking || undefined} onClick={() => void (checking || look())}>
                {checking ? say.CHECKING : say.CHECK_AGAIN}
              </Button>
            </div>
          </>
        )}
      </section>
      {about?.answers !== true && setUp}
      <TryIt />
      <SendRow />
      {about?.answers === true && setUp}
      <section className="hearing__part">
        <h3 className="hearing__head">{say.GOOD_TO_KNOW}</h3>
        {say.KNOW.map((sentence) => (
          <p key={sentence} className="hearing__quiet">
            {sentence}
          </p>
        ))}
      </section>
    </div>
  )
}
