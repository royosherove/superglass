import { describe, expect, it } from 'vitest'
import type { HearingAbout } from '../../../voice/about'
import { TRIAL_AT_MOST_MS } from '../../../voice/pause'
import { scriptedRecogniser } from '../../../voice/testing/scriptedRecogniser'
import { clock } from '../../agent/testing/fakeAgent'
import { createTrial, trialListens } from './trial'

const ABOUT: HearingAbout = { way: 'whisper', where: 'this machine', answers: true }

function setup() {
  const time = clock()
  const { recogniser, hear } = scriptedRecogniser()
  const world = { about: ABOUT as HearingAbout | null, allowed: true }
  const trial = createTrial({ recogniser, about: async () => world.about, allowedBefore: async () => world.allowed, now: time.now, setTimeout: time.setTimeout, clearTimeout: time.clearTimeout })
  return { trial, hear, world, time, state: () => trial.store.getState() }
}

describe('"Try it"', () => {
  it('opens no track where nothing can hear, and says why', async () => {
    const { trial, hear, state } = setup()
    hear.answers = 'nothing-answers'
    await trial.run()
    expect(hear.started).toBe(0)
    expect(state()).toMatchObject({ phase: 'fault', fault: 'nothing-answers' })
  })

  it('opens no track where the app’s server says nothing of hearing', async () => {
    const { trial, hear, world, state } = setup()
    world.about = null
    await trial.run()
    expect(hear.started).toBe(0)
    expect(state()).toMatchObject({ phase: 'fault', fault: 'nothing-answers' })
  })

  it('takes one sentence: its words, how long writing it down took and where the sound went, and closes its track', async () => {
    const { trial, hear, time, state } = setup()
    await trial.run()
    expect(state()).toMatchObject({ phase: 'listening', about: ABOUT })
    hear.news('began')
    hear.news('writing')
    expect(state().phase).toBe('writing')
    await time.advance(412)
    hear.settled(' Add a gate after the builder. ')
    expect(state()).toMatchObject({ phase: 'done', words: 'Add a gate after the builder.', ms: 412, about: ABOUT })
    expect(hear.cancelled).toBe(1)
  })

  it('has what was said so far written down when a person talks on for ten seconds', async () => {
    const { trial, hear, time } = setup()
    await trial.run()
    hear.news('began')
    await time.advance(TRIAL_AT_MOST_MS - 1)
    expect(hear.stopped).toBe(0)
    await time.advance(1)
    expect(hear.stopped).toBe(1)
  })

  it('where the browser has not allowed the microphone yet, shows the sentence first and opens the track at "Go on", once in a visit', async () => {
    const { trial, hear, world, state } = setup()
    world.allowed = false
    await trial.run()
    expect(state()).toMatchObject({ phase: 'asking', about: ABOUT })
    expect(hear.started).toBe(0)
    trial.goOn()
    expect(state().phase).toBe('listening')
    expect(hear.started).toBe(1)
    hear.level(0.2)
    trial.cancel()
    await trial.run()
    expect(state().phase).toBe('listening')
  })

  it('where nothing is heard for ten seconds from the press, closes its track and says so', async () => {
    const { trial, hear, time, state } = setup()
    await trial.run()
    await time.advance(TRIAL_AT_MOST_MS - 1)
    expect(state().phase).toBe('listening')
    await time.advance(1)
    expect(state()).toMatchObject({ phase: 'fault', fault: 'silent' })
    expect(hear.cancelled).toBe(1)
    expect(hear.stopped).toBe(0)
  })

  it('waits anew after a click that is no sentence, and counts the ten seconds from the sentence that follows', async () => {
    const { trial, hear, time, state } = setup()
    await trial.run()
    await time.advance(TRIAL_AT_MOST_MS - 1)
    hear.news('began')
    hear.news('too-short')
    await time.advance(TRIAL_AT_MOST_MS - 1)
    expect(hear.stopped).toBe(0)
    expect(state().phase).toBe('listening')
    hear.news('began')
    await time.advance(TRIAL_AT_MOST_MS)
    expect(hear.stopped).toBe(1)
  })

  it('says so when the sentence could not be written down, and when the microphone is refused', async () => {
    const first = setup()
    await first.trial.run()
    first.hear.news('began')
    first.hear.news('writing')
    first.hear.news('refused')
    expect(first.state()).toMatchObject({ phase: 'fault', fault: 'refused' })
    expect(first.hear.cancelled).toBe(1)

    const second = setup()
    await second.trial.run()
    second.hear.fault('no-leave')
    expect(second.state()).toMatchObject({ phase: 'fault', fault: 'no-leave' })
  })

  it('on cancel closes its track and shows nothing of the trial', async () => {
    const { trial, hear, time, state } = setup()
    await trial.run()
    hear.news('began')
    trial.cancel()
    expect(hear.cancelled).toBe(1)
    expect(state().phase).toBe('idle')
    await time.advance(TRIAL_AT_MOST_MS)
    expect(hear.stopped).toBe(0)
  })

  it('says that it holds a track from the moment the track is asked for until the sentence is written down, a bound ends it or it is cancelled, and at no other time', async () => {
    const { trial, hear, world, time, state } = setup()
    const holds = (): boolean => trialListens(state())
    expect(holds()).toBe(false)
    world.allowed = false
    await trial.run()
    expect(state().phase).toBe('asking')
    expect(holds()).toBe(false)
    trial.goOn()
    expect(hear.started).toBe(1)
    expect(holds()).toBe(true)
    hear.news('began')
    hear.news('writing')
    expect(holds()).toBe(true)
    hear.settled('Add a gate.')
    expect(holds()).toBe(false)

    world.allowed = true
    await trial.run()
    expect(holds()).toBe(true)
    await time.advance(TRIAL_AT_MOST_MS)
    expect(state()).toMatchObject({ phase: 'fault', fault: 'silent' })
    expect(holds()).toBe(false)

    await trial.run()
    expect(holds()).toBe(true)
    trial.cancel()
    expect(holds()).toBe(false)
  })
})
