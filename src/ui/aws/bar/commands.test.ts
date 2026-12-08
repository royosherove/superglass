import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAwsLive } from '../../../aws/live/store'
import { resetAwsLive } from '../../../aws/live/take'
import { PLAY_STOPPED, STOPPED_PLAYING } from '../../../aws/live/words'
import { resetLiveFeed, stopLiveEvents } from '../../../sim/liveFeed'
import { loadSample, SAMPLES } from '../../../samples'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { awsBarCommands, whyNotPlay } from './commands'

const EXAMPLE = SAMPLES.find((sample) => sample.id === 'agentcore-on-aws')!.name

function open(sample: string): void {
  useDoc.getState().setDocument(loadSample(sample)!)
  useUI.setState({ appMode: 'factory', toasts: [] })
  resetLiveFeed()
  resetAwsLive()
}

const run = () => awsBarCommands()[0].run()
const toasts = () => useUI.getState().toasts.map((shown) => shown.message)

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  resetAwsLive()
  vi.useRealTimers()
})

describe('the command "Play the recorded request (AWS)"', () => {
  it('is titled as the button\'s row, with whose recording it is', () => {
    expect(awsBarCommands().map((command) => [command.id, command.title])).toEqual([['aws.playRecorded', 'Play the recorded request (AWS)']])
  })

  it('takes the recording in on the example, whose shapes stand for what it calls, and says nothing', () => {
    open('agentcore-on-aws')
    expect(whyNotPlay()).toBeUndefined()
    run()
    expect(useAwsLive.getState().source?.frame.state).toBe('recorded')
    expect(toasts()).toEqual([])
  })

  it('on a drawing none of whose shapes stands for what the recording calls, takes nothing in and says so at once, with the example\'s name', () => {
    open('agent-platform-2027')
    run()
    expect(useAwsLive.getState().source).toBeNull()
    expect(toasts()).toEqual([`No shape of this drawing stands for what the recording calls. Open the example "${EXAMPLE}" to see it play.`])
    expect(whyNotPlay()).toBe(toasts()[0])
  })

  it('run while the recording plays, stops it: its marks leave the stage, no hop is lit after, and it says so', () => {
    open('agentcore-on-aws')
    run()
    vi.advanceTimersByTime(700)
    const lit = useAwsLive.getState().counts.hops
    expect(useAwsLive.getState().plates.length).toBeGreaterThan(0)
    run()
    expect(useAwsLive.getState()).toMatchObject({ plates: [], rings: [], undrawn: [] })
    expect(toasts()).toEqual([STOPPED_PLAYING])
    vi.advanceTimersByTime(20_000)
    expect(useAwsLive.getState()).toMatchObject({ plates: [], counts: { hops: lit } })
  })

  it('counts each play alone, and says once which hop of it had no shape on the drawing', () => {
    open('agentcore-on-aws')
    run()
    vi.advanceTimersByTime(20_000)
    const { counts, noShape } = useAwsLive.getState()
    expect(counts.hops).toBe(8)
    // The recording's one call of a tool that is not drawn, by the name the stream gives it.
    expect(noShape).toEqual(['the tool refunds___list_refunds'])
    run()
    vi.advanceTimersByTime(20_000)
    expect(useAwsLive.getState()).toMatchObject({ counts, noShape })
  })

  it('while a person has stopped live events, takes nothing in and says how to start them', () => {
    open('agentcore-on-aws')
    stopLiveEvents(true)
    run()
    expect(useAwsLive.getState().source).toBeNull()
    expect(toasts()).toEqual([PLAY_STOPPED])
  })
})
