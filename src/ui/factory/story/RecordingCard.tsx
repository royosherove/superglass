import { useEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import { factoryGraph } from '../../../factory'
import { questionOf } from '../../../factory/story/clicks'
import { useDoc } from '../../../store/docStore'
import { useDocWithShapesOnStage } from '../../../store/shapeOnStage'
import { useUI } from '../../../store/uiStore'
import { Button, Checkbox, Kbd } from '../../kit'
import { graphAsDrawn } from '../../lineCard/graphAsDrawn'
import { runOr, useShellCommand } from '../useShellCommand'
import { record } from './actions'
import { answer, recordingKeys, useKeysInCaption, useRecordingNote, useWaysNow, wayNote } from './recording'
import { useStory } from './store'
import type { Asking } from './store'
import { Choices, WaysOn } from './WaysOn'
import type { Choice } from './WaysOn'
import './recording.css'

/**
 * The recording part of the stage card (docs/design/ai-factory-story.md, 3.3 and 3.7), under "One piece of work": what
 * to do next, the ways on from where the work is, "Caption each step as I go", "Undo step" and "Done". When a
 * step cannot simply be added it asks in place of the list: which way, whether to add a long chain, whether to
 * draw a connector, whether to replace the steps that would no longer follow.
 *
 * Shows nothing unless a story is being recorded or there is something to ask, and never while presenting (the
 * shared presenting, `useUI.presenting`: docs/design/ai-factory-spec.md, 2.8) or while a picture or a video is
 * being made. Escape with the keyboard in the card takes back what it asks, then ends recording, and does
 * nothing else: a diagram that is open stays open until the next press. A click that added nothing is answered
 * here, under the instruction (rule 8: "the card says where the work is"). No caption field: a caption is typed
 * in the Story tab. "Done" shows the chord of `story.record` when that command has one (it has none: Shift+6 is
 * "Add the next step" in every view's grammar, 2.6).
 *
 * After a click that records, "Caption each step as I go" has the cursor in that caption (rule 13), and a
 * person who looks at the stage cannot see it: P, Shift+5 and the step keys then type. The head of the card
 * says where the keyboard is for as long as it is there, in the head's own row so that nothing under it moves.
 */

/** Said in the head of the card while the caption of the step just recorded has the cursor. */
const KEYS_IN_CAPTION = 'The keyboard is in the caption'
/** The same at length, for whoever points at it. */
const KEYS_IN_CAPTION_MORE = 'What you type replaces the caption of the step just added. Enter keeps it and gives the keyboard back to the stage; Escape puts the written sentence back.'

/** What the card asks, in place of the list, by the names that the stage draws. */
function Question({ asking }: { asking: Asking }) {
  const drawn = useDocWithShapesOnStage()
  const buttons = useRef<HTMLDivElement>(null)
  const wanted = useStory((state) => state.focus === 'waysOn')
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the graph and its names are the drawing's: read again when it changes
  const sentence = useMemo(() => questionOf(graphAsDrawn(factoryGraph()), asking), [asking, drawn])

  // Asked from the keyboard: the first answer takes it. ("Which way?" is a list, and takes it itself.)
  useEffect(() => {
    if (!wanted || asking.kind === 'which') return
    buttons.current?.querySelector('button')?.focus({ preventScroll: true })
    useStory.setState({ focus: null })
  }, [wanted, asking])

  /** An answer given from the keyboard leaves the keyboard with the card. */
  const settle = (choice: Parameters<typeof answer>[0], byKeyboard: boolean): void => {
    answer(choice)
    if (byKeyboard && useStory.getState().focus === null) useStory.setState({ focus: 'waysOn' })
  }
  const press = (choice: Parameters<typeof answer>[0]) => (e: { detail: number }) => settle(choice, e.detail === 0)

  let answers: ReactNode
  let list: ReactNode = null
  if (asking.kind === 'which') {
    const choices: Choice[] = asking.ways.map((way, index) => ({
      key: `which:${index}:${way.label}`,
      label: way.label,
      note: wayNote(way),
      choose: () => answer(index),
    }))
    list = <Choices label="Which way" choices={choices} />
    answers = (
      <Button size="sm" onClick={press('cancel')}>
        Not now
      </Button>
    )
  } else if (asking.kind === 'far') {
    answers = (
      <>
        <Button size="sm" variant="primary" onClick={press('add')}>
          Add them
        </Button>
        <Button size="sm" onClick={press('connect')}>
          Connect them
        </Button>
        <Button size="sm" onClick={press('cancel')}>
          Not now
        </Button>
      </>
    )
  } else if (asking.kind === 'connect') {
    answers = (
      <>
        <Button size="sm" variant="primary" onClick={press('connect')}>
          Connect them
        </Button>
        <Button size="sm" onClick={press('cancel')}>
          Not now
        </Button>
      </>
    )
  } else {
    answers = (
      <>
        <Button size="sm" variant="primary" onClick={press('replace')}>
          {asking.lost === 1 ? 'Replace it' : 'Replace them'}
        </Button>
        <Button size="sm" onClick={press('cancel')}>
          Cancel
        </Button>
      </>
    )
  }

  return (
    <div className="story-recording__ask" role="group" aria-label={sentence} data-testid="recording-ask" data-asking={asking.kind}>
      <p className="story-recording__say">{sentence}</p>
      {list}
      <div ref={buttons} className="story-recording__answers">
        {answers}
      </div>
    </div>
  )
}

/** The list and what to do with it, while a story is being recorded and nothing is asked. */
function Next() {
  const now = useWaysNow()
  const said = useRecordingNote()
  const tool = useUI((state) => state.tool)
  const selecting = useShellCommand('tool.select')

  let instruction: ReactNode
  if (tool !== 'select') {
    instruction = (
      <>
        Recording waits while another tool is in hand.
        {selecting.chord !== undefined && (
          <>
            {' '}
            Press <Kbd chord={selecting.chord} /> for the Select tool.
          </>
        )}
      </>
    )
  } else if (!now.begun) instruction = 'A step is one move of the work. Click where it starts, then each shape it goes to.'
  else if (now.startsAt !== null) instruction = `Starts at ${now.startsAt}. Click the shape the work goes to next.`
  else instruction = 'Click the shape the work goes to next.'

  return (
    <>
      <p className="story-recording__say" data-testid="recording-instruction">
        {instruction}
      </p>
      {/* Why the last click added nothing, said where the person is told what to click. Always there, empty or not, so that it is read out when it changes. */}
      <p className="story-recording__note" role="status" data-testid="recording-note">
        {said}
      </p>
      <WaysOn now={now} />
    </>
  )
}

export function RecordingCard() {
  const recording = useStory((state) => state.recording)
  const asking = useStory((state) => state.asking)
  const captionAsIGo = useStory((state) => state.settings.captionAsIGo)
  const presenting = useUI((state) => state.presenting)
  const exporting = useUI((state) => state.exporting)
  const inCaption = useKeysInCaption()
  const undo = useShellCommand('edit.undo')
  const done = useShellCommand('story.record')

  if ((!recording && !asking) || presenting || exporting) return null

  return (
    <section
      className="story-recording"
      aria-label={recording ? 'Recording' : 'Add a step'}
      data-testid="recording-card"
      data-recording={recording ? '' : undefined}
      onKeyDown={recordingKeys}
    >
      <div className="story-recording__head">{recording ? 'Recording' : 'Add a step'}</div>
      {recording && inCaption && (
        <span className="story-recording__keys" title={KEYS_IN_CAPTION_MORE} data-testid="recording-keys">
          {KEYS_IN_CAPTION}
        </span>
      )}
      {asking ? <Question asking={asking} /> : <Next />}
      {recording && (
        <>
          <Checkbox className="story-recording__option" checked={captionAsIGo} onChange={(on) => useStory.getState().set({ captionAsIGo: on })} label="Caption each step as I go" />
          <div className="story-recording__foot">
            <Button size="sm" shortcut={undo.chord} disabled={!undo.enabled} onClick={() => runOr('edit.undo', () => useDoc.getState().undo())}>
              Undo step
            </Button>
            <Button size="sm" shortcut={done.chord} onClick={() => runOr('story.record', () => record(false))}>
              Done
            </Button>
          </div>
        </>
      )}
    </section>
  )
}
