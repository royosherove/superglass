import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FACTORY_DOC } from '../model/factory'
import type { ArchDocument, NodeItem, Scenario } from '../model/types'
import { useDoc } from '../store/docStore'
import { shapeOnStage } from '../store/shapeOnStage'
import { useUI } from '../store/uiStore'
import type { Beat } from './engine'
import { factoryDoc, scenario } from './engine/testkit'
import { advancePlayback, shownAt, storyHoldsStage } from './playback'
import { BEAT_REST, BEAT_SECONDS, openScenario, runBeats, useRun } from './runStore'
import { readingSeconds } from './words'

/**
 * The playback on the product's engine (docs/design/ai-factory-spec.md, 15.3): which parts are on the stage
 * while a story builds the factory up (6.6), and how long the playback rests on a step (5.3).
 *
 * A line of five shapes and a note beside it. The story brings the agent, CI, the reviewer and the end onto the
 * stage, each with the step that reaches it; CI is named twice.
 */
function told(): Scenario {
  return scenario({
    id: 's_parts',
    name: 'Part by part',
    steps: [
      { id: 's1', hops: [{ edge: 'e1' }], say: 'A ticket reaches the agent.', shows: [{ node: 'agent' }] },
      { id: 's2', hops: [{ edge: 'e2' }], say: 'CI runs.', shows: [{ node: 'ci' }] },
      { id: 's3', hops: [{ edge: 'e3' }], say: 'A person reads it.', shows: [{ node: 'review' }, { node: 'ci' }] },
      { id: 's4', hops: [{ edge: 'e4' }], say: 'Done.', shows: [{ node: 'done' }] },
    ],
  })
}

function plain(): Scenario {
  return scenario({ id: 's_plain', name: 'Nothing arrives', steps: told().steps.map(({ shows: _shows, ...step }) => step) })
}

function line(scenarios: Scenario[] = [told(), plain()]): ArchDocument {
  const doc = factoryDoc(
    [
      { id: 'tickets', label: 'Tickets', role: 'source', every: 600 },
      { id: 'agent', label: 'Agent', takes: 100 },
      { id: 'ci', label: 'CI', takes: 200 },
      { id: 'review', label: 'Review', takes: 300 },
      { id: 'done', label: 'Done' },
      { id: 'notes', label: 'Notes', role: 'none' },
    ],
    [
      { id: 'e1', from: 'tickets', to: 'agent' },
      { id: 'e2', from: 'agent', to: 'ci' },
      { id: 'e3', from: 'ci', to: 'review' },
      { id: 'e4', from: 'review', to: 'done' },
    ],
  )
  doc.factory = { scenarios, kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
  return doc
}

const FRAME = 1 / 60
const run = () => useRun.getState()
const ui = () => useUI.getState()
const shown = (): string[] | null => ui().shownNodeIds

/** Another view, as the switcher opens it: Story needs its run the moment it opens (5.3). */
function open(view: 'build' | 'story' | 'simulate' | 'observe'): void {
  ui().setFactoryView(view)
  run().ensure()
}

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], presenting: false, exporting: false, shownNodeIds: null, shownBy: null })
  useDoc.getState().setDocument(line())
  useRun.setState({ speed: 1, motion: 'beats', caption: null })
})

afterEach(() => {
  useUI.setState({ presenting: false, exporting: false })
  vi.useRealTimers()
})

describe('shownAt: the shapes on the stage at a step of a story that builds the factory up (6.6)', () => {
  /** The beats of the story, as the engine reads them from its run. */
  function beats(): readonly Beat[] {
    run().ensure()
    return runBeats()
  }

  it('each beat tells its step', () => {
    expect(beats().map((beat) => beat.steps)).toEqual([['s1'], ['s2'], ['s3'], ['s4']])
  })

  it('null when no step of the scenario has shows, whatever the beat', () => {
    const all = beats()
    for (const beat of [-1, 0, 2, 3]) expect(shownAt(plain(), all, beat)).toBeNull()
    expect(shownAt(scenario({ id: 'untold' }), all, 1)).toBeNull()
    // A list of nothing brings nothing.
    expect(shownAt(scenario({ id: 'empty', steps: [{ id: 's1', hops: [{ edge: 'e1' }], say: '', shows: [] }] }), all, 0)).toBeNull()
  })

  it('null before the first step: the title shows the finished factory', () => {
    expect(shownAt(told(), beats(), -1)).toBeNull()
  })

  it('otherwise every shape of the open diagram except those a step in a later beat brings', () => {
    const all = beats()
    // The source and the note are named by no step: on the stage throughout.
    expect(shownAt(told(), all, 0)).toEqual(['tickets', 'agent', 'notes'])
    expect(shownAt(told(), all, 1)).toEqual(['tickets', 'agent', 'ci', 'notes'])
    // CI came with the second step: the third names it again and takes nothing away.
    expect(shownAt(told(), all, 2)).toEqual(['tickets', 'agent', 'ci', 'review', 'notes'])
    expect(shownAt(told(), all, 3)).toEqual(['tickets', 'agent', 'ci', 'review', 'done', 'notes'])
    // Past the last beat everything has been told.
    expect(shownAt(told(), all, 9)).toHaveLength(6)
  })

  it('goes by the steps a beat tells: steps folded into one beat arrive together', () => {
    const [first, , third, fourth] = beats()
    const folded: Beat[] = [{ ...first, steps: ['s1', 's2'] }, { ...third, index: 1 }, { ...fourth, index: 2 }]
    expect(shownAt(told(), folded, 0)).toEqual(['tickets', 'agent', 'ci', 'notes'])
    expect(shownAt(told(), folded, 1)).toEqual(['tickets', 'agent', 'ci', 'review', 'notes'])
  })

  it('a step no beat tells holds nothing back', () => {
    // The run stopped after two steps: what the others would have brought is on the stage.
    expect(shownAt(told(), beats().slice(0, 2), 0)).toEqual(['tickets', 'agent', 'review', 'done', 'notes'])
  })

  it('and brings nothing: a shape it names is still held back by a step that is told later', () => {
    // CI is named by the second step and by the third. With the third never told, the second still brings it…
    const untilTwo = beats().slice(0, 2)
    expect(shownAt(told(), untilTwo, 0)).not.toContain('ci')
    expect(shownAt(told(), untilTwo, 1)).toContain('ci')
    // …and a step nobody tells that names the reviewer does not put the reviewer on the stage before its step.
    const extra = told()
    extra.steps = [...extra.steps, { id: 's9', hops: [{ edge: 'e4' }], say: 'Never told.', shows: [{ node: 'review' }, { node: 'notes' }] }]
    const all = beats()
    expect(all.some((beat) => beat.steps.includes('s9'))).toBe(false)
    expect(shownAt(extra, all, 0)).toEqual(['tickets', 'agent', 'notes'])
    expect(shownAt(extra, all, 2)).toEqual(['tickets', 'agent', 'ci', 'review', 'notes'])
  })

  it('a step names shapes of its own diagram: another diagram\'s are not held back here', () => {
    const inside = scenario({
      id: 's_inside',
      steps: [
        { id: 's1', hops: [{ edge: 'e1' }], say: 'In.' },
        { id: 's2', hops: [{ edge: 'e2' }], say: 'On.', shows: [{ node: 'review', diagram: 'g1' }, { node: 'done' }] },
      ],
    })
    expect(shownAt(inside, beats(), 0)).toEqual(['tickets', 'agent', 'ci', 'review', 'notes'])
  })
})

describe('parts arrive with their step, while the stage is telling (6.6, 5.3)', () => {
  it('in Story a step brings its shapes, a step back takes them away, and the story holds the set', () => {
    open('story')
    expect(openScenario().id).toBe('s_parts')
    // The title: the whole factory.
    expect(run().beat).toBe(-1)
    expect(shown()).toBeNull()
    expect(ui().shownBy).toBeNull()
    run().stepForward()
    expect(shown()).toEqual(['tickets', 'agent', 'notes'])
    expect(ui().shownBy).toBe('story')
    run().stepForward()
    expect(shown()).toEqual(['tickets', 'agent', 'ci', 'notes'])
    run().stepForward()
    expect(shown()).toEqual(['tickets', 'agent', 'ci', 'review', 'notes'])
    run().stepBack()
    expect(shown()).toEqual(['tickets', 'agent', 'ci', 'notes'])
    run().stepBack()
    expect(shown()).toEqual(['tickets', 'agent', 'notes'])
    // The same set is not handed to the store again: nothing arrives twice.
    const set = shown()
    ui().setHovered({ nodeId: 'agent' })
    expect(shown()).toBe(set)
    // Back to the title.
    run().restart()
    expect(shown()).toBeNull()
    expect(ui().shownBy).toBeNull()
  })

  it('a step that would leave no shape on the stage shows everything, as the title does, held by nobody', () => {
    // Every shape is named by a step, and the first step names none: at the first step nothing has come yet.
    const bare = told()
    bare.id = 's_bare'
    bare.steps = [
      { id: 's1', hops: [{ edge: 'e1' }], say: 'A ticket reaches the agent.' },
      { id: 's2', hops: [{ edge: 'e2' }], say: 'CI runs.', shows: [{ node: 'tickets' }, { node: 'agent' }, { node: 'ci' }, { node: 'notes' }] },
      { id: 's3', hops: [{ edge: 'e3' }], say: 'A person reads it.', shows: [{ node: 'review' }] },
      { id: 's4', hops: [{ edge: 'e4' }], say: 'Done.', shows: [{ node: 'done' }] },
    ]
    useDoc.getState().setDocument(line([bare]))
    open('story')
    expect(openScenario().id).toBe('s_bare')
    run().stepForward()
    // `shownAt` is to the letter of 6.6: nothing has come yet. The stage shows the whole factory for it.
    expect(shownAt(openScenario(), runBeats(), 0)).toEqual([])
    expect(shown()).toBeNull()
    expect(ui().shownBy).toBeNull()
    // The second step brings its shapes, and the story holds the set from there.
    run().stepForward()
    expect(shown()).toEqual(['tickets', 'agent', 'ci', 'notes'])
    expect(ui().shownBy).toBe('story')
    // A step back: everything again, and the story lets go of the set.
    run().stepBack()
    expect(shown()).toBeNull()
    expect(ui().shownBy).toBeNull()
    // A person's own set at such a step is left alone, as at any other.
    ui().showOnly(['agent'])
    run().stepForward()
    expect(shown()).toEqual(['agent'])
    expect(ui().shownBy).toBe('person')
  })

  it('in Build, Simulate and Observe the stage is whole: the story gives the set back when another view opens', () => {
    // Stepping through the same story in Build hides nothing.
    run().stepForward()
    run().stepForward()
    expect(run().beat).toBe(1)
    expect(shown()).toBeNull()
    open('story')
    run().seekBeat(2)
    expect(shown()).toEqual(['tickets', 'agent', 'ci', 'review', 'notes'])
    // Shift+1 at step 3: the whole stage is back, in Build.
    open('build')
    expect(shown()).toBeNull()
    expect(ui().shownBy).toBeNull()
    for (const view of ['simulate', 'observe'] as const) {
      open('story')
      expect(ui().shownBy).toBe('story')
      open(view)
      expect(shown()).toBeNull()
      expect(ui().shownBy).toBeNull()
    }
    // And when AI factory is left.
    open('story')
    expect(ui().shownBy).toBe('story')
    ui().setAppMode('basic')
    expect(shown()).toBeNull()
    expect(ui().shownBy).toBeNull()
    ui().setAppMode('factory')
    expect(ui().shownBy).toBe('story')
  })

  it('while presenting, from any view; and in a capture that plays in steps', () => {
    run().stepForward()
    expect(shown()).toBeNull()
    ui().setPresenting(true)
    expect(shown()).toEqual(['tickets', 'agent', 'notes'])
    expect(ui().shownBy).toBe('story')
    run().stepForward()
    expect(shown()).toEqual(['tickets', 'agent', 'ci', 'notes'])
    ui().setPresenting(false)
    expect(shown()).toBeNull()
    // A capture that plays in steps (a clip): from the frame the playback is set going, until the capture ends.
    ui().setExporting(true)
    run().play()
    expect(shown()).toEqual(['tickets', 'agent', 'ci', 'notes'])
    expect(ui().shownBy).toBe('story')
    // The playback stops by itself at the end and the clip rests on the last step: still the story's.
    run().pause()
    run().stepForward()
    expect(shown()).toEqual(['tickets', 'agent', 'ci', 'review', 'notes'])
    ui().setExporting(false)
    expect(shown()).toBeNull()
    expect(ui().shownBy).toBeNull()
    // A capture in time is not telling.
    run().setMotion('time')
    ui().setExporting(true)
    run().play()
    expect(shown()).toBeNull()
    run().pause()
    ui().setExporting(false)
  })

  it('a single picture taken in Build, Simulate or Observe shows what the stage shows there: the whole factory', () => {
    run().stepForward()
    run().stepForward()
    expect(run()).toMatchObject({ beat: 1, motion: 'beats', playing: false })
    for (const view of ['build', 'simulate', 'observe'] as const) {
      open(view)
      run().setMotion('beats')
      ui().setExporting(true)
      expect(shown()).toBeNull()
      expect(ui().shownBy).toBeNull()
      ui().setExporting(false)
      expect(shown()).toBeNull()
    }
    // Taken in Story it shows the story's stage: the parts told so far.
    open('story')
    run().setMotion('beats')
    run().seekBeat(1)
    ui().setExporting(true)
    expect(shown()).toEqual(['tickets', 'agent', 'ci', 'notes'])
    ui().setExporting(false)
    expect(shown()).toEqual(['tickets', 'agent', 'ci', 'notes'])
    // One capture that played does not make the next one tell.
    open('build')
    ui().setExporting(true)
    run().play()
    expect(ui().shownBy).toBe('story')
    run().pause()
    ui().setExporting(false)
    ui().setExporting(true)
    expect(shown()).toBeNull()
    ui().setExporting(false)
  })

  it('a person\'s own "Show only" is left alone, and after "Show everything" the story takes the next beat', () => {
    open('story')
    run().stepForward()
    expect(ui().shownBy).toBe('story')
    ui().showOnly(['agent', 'ci'])
    expect(ui().shownBy).toBe('person')
    run().stepForward()
    run().stepForward()
    expect(shown()).toEqual(['agent', 'ci'])
    expect(ui().shownBy).toBe('person')
    // Another view and back: the person's set is not the story's to give away.
    open('build')
    expect(shown()).toEqual(['agent', 'ci'])
    open('story')
    expect(shown()).toEqual(['agent', 'ci'])
    ui().showOnly(null)
    expect(shown()).toBeNull()
    run().stepBack()
    expect(shown()).toEqual(['tickets', 'agent', 'ci', 'notes'])
    expect(ui().shownBy).toBe('story')
  })

  it('"Show everything" under a story\'s set lasts until the next beat', () => {
    open('story')
    run().stepForward()
    expect(shown()).toEqual(['tickets', 'agent', 'notes'])
    ui().showOnly(null)
    expect(shown()).toBeNull()
    // Nothing that is not a beat brings the set back: a pointer, a shape that is moved.
    ui().setHovered({ nodeId: 'ci' })
    useDoc.getState().updateNode('ci', { position: { x: 410, z: 20 } })
    expect(shown()).toBeNull()
    run().stepForward()
    expect(shown()).toEqual(['tickets', 'agent', 'ci', 'notes'])
    expect(ui().shownBy).toBe('story')
  })

  it('follows the scenario in hand: another one with no parts shows everything, and a change of what a step brings is seen at once', () => {
    open('story')
    run().stepForward()
    expect(shown()).toEqual(['tickets', 'agent', 'notes'])
    // The second step now brings the reviewer too… which the third step no longer holds back.
    useDoc.getState().updateScenario('s_parts', (draft) => {
      draft.steps[0].shows = [{ node: 'agent' }, { node: 'review' }]
    })
    expect(shown()).toEqual(['tickets', 'agent', 'review', 'notes'])
    ui().setScenario('s_plain')
    expect(shown()).toBeNull()
    expect(ui().shownBy).toBeNull()
  })

  it('a shape that is added or deleted while the story holds the set joins it or leaves it', () => {
    open('story')
    run().stepForward()
    const added = useDoc.getState().addNode({ kind: 'roundedBox', layerId: useDoc.getState().doc.groundLayerId, x: 100, z: 300, label: 'A new one' })
    expect(shown()).toContain(added)
    expect(ui().shownBy).toBe('story')
    useDoc.getState().removeNodes([added])
    expect(shown()).not.toContain(added)
    expect(ui().shownBy).toBe('story')
  })
})

describe('a shape wears the look of its step, while the stage is telling', () => {
  const GREY = '#8a8f98'
  const RED = '#d64545'
  /** The same line: the second step closes CI in grey, the third turns it red and leaves its name, the fourth puts it back. */
  function looked(): Scenario {
    const steps = plain().steps.map((step) => ({ ...step }))
    steps[1].looks = [{ node: 'ci', label: 'CI: closed', style: { fill: GREY } }]
    steps[2].looks = [{ node: 'ci', style: { fill: RED } }]
    steps[3].looks = [{ node: 'ci', asDrawn: true }]
    return scenario({ id: 's_looks', name: 'CI closes', steps })
  }
  const ci = (): NodeItem => useDoc.getState().doc.nodes.ci
  /** The name and the fill colour that the stage draws CI with. */
  const drawn = (): [string, string] => {
    const { label, style } = shapeOnStage(useDoc.getState().doc, ci())
    return [label, style.fill]
  }
  const asDrawn = (): [string, string] => [ci().label, ci().style.fill]
  const AT_EACH_BEAT = (): Array<[string, string]> => [asDrawn(), ['CI: closed', GREY], ['CI: closed', RED], asDrawn()]

  beforeEach(() => useDoc.getState().setDocument(line([looked()])))

  it('in Story a shape wears the name and the fill colour of a step from that step on, a later step winning key by key, and is as drawn at the title and after a step that puts it back', () => {
    open('story')
    expect(run().beat).toBe(-1)
    expect(shapeOnStage(useDoc.getState().doc, ci())).toBe(ci())
    const forwards = AT_EACH_BEAT().map(() => {
      run().stepForward()
      return drawn()
    })
    expect(forwards).toEqual(AT_EACH_BEAT())
    expect(shapeOnStage(useDoc.getState().doc, ci())).toBe(ci())
  })

  it('wears the same at a step however the story came there: stepped back and by a jump', () => {
    open('story')
    run().seekBeat(3)
    const back = [drawn()]
    for (let beat = 2; beat >= 0; beat--) {
      run().stepBack()
      back.unshift(drawn())
    }
    expect(back).toEqual(AT_EACH_BEAT())
    for (const beat of [2, 0, 3, 1]) {
      run().seekBeat(beat)
      expect(drawn()).toEqual(AT_EACH_BEAT()[beat])
    }
    run().restart()
    expect(shapeOnStage(useDoc.getState().doc, ci())).toBe(ci())
  })

  it('in Build, Simulate and Observe every shape is as drawn while the step stays in hand, and again where AI factory is left', () => {
    run().stepForward()
    run().stepForward()
    expect(run().beat).toBe(1)
    expect(shapeOnStage(useDoc.getState().doc, ci())).toBe(ci())
    open('story')
    expect(drawn()).toEqual(['CI: closed', GREY])
    for (const view of ['build', 'simulate', 'observe'] as const) {
      open(view)
      expect(shapeOnStage(useDoc.getState().doc, ci())).toBe(ci())
      open('story')
      expect(drawn()).toEqual(['CI: closed', GREY])
    }
    ui().setAppMode('basic')
    expect(shapeOnStage(useDoc.getState().doc, ci())).toBe(ci())
    ui().setAppMode('factory')
    expect(drawn()).toEqual(['CI: closed', GREY])
  })

  it('is worn while presenting from any view and in a capture that plays in steps, and not in a single picture', () => {
    run().stepForward()
    run().stepForward()
    ui().setPresenting(true)
    expect(drawn()).toEqual(['CI: closed', GREY])
    ui().setPresenting(false)
    expect(shapeOnStage(useDoc.getState().doc, ci())).toBe(ci())
    ui().setExporting(true)
    expect(shapeOnStage(useDoc.getState().doc, ci())).toBe(ci())
    run().play()
    expect(drawn()).toEqual(['CI: closed', GREY])
    run().pause()
    ui().setExporting(false)
    expect(shapeOnStage(useDoc.getState().doc, ci())).toBe(ci())
  })

  it('follows the story in hand: a look that a step gains is worn at once, and one that it loses is taken off', () => {
    open('story')
    run().seekBeat(0)
    expect(shapeOnStage(useDoc.getState().doc, ci())).toBe(ci())
    useDoc.getState().apply((draft) => {
      draft.factory!.scenarios[0].steps[0].looks = [{ node: 'ci', label: 'CI: waiting' }]
    })
    expect(drawn()).toEqual(['CI: waiting', ci().style.fill])
    useDoc.getState().apply((draft) => {
      delete draft.factory!.scenarios[0].steps[0].looks
    })
    expect(shapeOnStage(useDoc.getState().doc, ci())).toBe(ci())
  })

  it('lays the name and the fill colour alone: a look that holds a place and a size in memory moves and resizes nothing', () => {
    useDoc.getState().apply((draft) => {
      Object.assign(draft.factory!.scenarios[0].steps[1].looks![0], { position: { x: 9000, z: 9000 }, size: { width: 7, depth: 7, height: 7 } })
    })
    open('story')
    run().seekBeat(1)
    const { position, size, label } = shapeOnStage(useDoc.getState().doc, ci())
    expect({ position, size, label }).toEqual({ position: ci().position, size: ci().size, label: 'CI: closed' })
  })

  it('writes nothing: the document of the store is the text that it was, and Undo gained no step', () => {
    const before = useDoc.getState().doc
    const text = JSON.stringify(before)
    const steps = useDoc.getState().past.length
    open('story')
    for (const beat of [1, 2, 3, 0]) run().seekBeat(beat)
    open('build')
    expect(useDoc.getState().doc).toBe(before)
    expect(JSON.stringify(useDoc.getState().doc)).toBe(text)
    expect(useDoc.getState().past).toHaveLength(steps)
  })
})

describe('playing in steps rests for as long as the caption takes to read (5.3)', () => {
  /**
   * Seconds of watching the playback rests on the second step with these words on the stage, as the clock counts
   * them: from the frame its glide ends until the third step begins. Play leaves the step in hand at once (the
   * rest comes after a step, not before the first), and a view sets the caption of a step when the step comes.
   */
  function restWith(text: string | null, speed = 1): number {
    run().setSpeed(speed)
    run().seekBeat(0)
    run().setCaption(null)
    run().play()
    let frames = 0
    let there = 0
    while (run().beat < 2 && frames < 60 * 14) {
      advancePlayback(FRAME, true)
      frames++
      if (run().beat !== 1) continue
      if (there === 0) run().setCaption(text === null ? null : { text })
      there++
    }
    expect(run().beat).toBe(2)
    run().pause()
    return there * FRAME - BEAT_SECONDS / speed
  }

  it('a longer caption rests longer, each as long as it takes to read, and never under the rest of a step with no words', () => {
    const short = 'CI runs.'
    const long = 'A person reads the change line by line, asks the agent two questions about the tests, and approves it.'
    const none = restWith(null)
    const brief = restWith(short)
    const lengthy = restWith(long)
    expect(Math.abs(none - BEAT_REST)).toBeLessThan(0.06)
    expect(lengthy).toBeGreaterThan(brief + 3)
    expect(brief).toBeGreaterThan(none)
    // The one sum of how long words take to read (words/reading.ts), a frame or two either way.
    expect(readingSeconds(long)).toBeGreaterThan(readingSeconds(short))
    expect(Math.abs(brief - Math.max(BEAT_REST, readingSeconds(short)))).toBeLessThan(0.06)
    expect(Math.abs(lengthy - Math.max(BEAT_REST, readingSeconds(long)))).toBeLessThan(0.06)
    // At twice the speed, half as long.
    expect(Math.abs(restWith(long, 2) - readingSeconds(long) / 2)).toBeLessThan(0.06)
  })

  it('the words on the stage are asked each frame: a caption that grows while the step rests is given its time', () => {
    const long = 'A person reads the change line by line, asks the agent two questions about the tests, and approves it.'
    run().setSpeed(1)
    run().seekBeat(0)
    run().setCaption(null)
    run().play()
    let frames = 0
    let there = 0
    while (run().beat < 2 && frames < 60 * 14) {
      advancePlayback(FRAME, true)
      frames++
      if (run().beat !== 1) continue
      there++
      // Half a second into the rest somebody writes the caption out.
      if (there === Math.round((BEAT_SECONDS + 0.5) / FRAME)) run().setCaption({ text: long })
    }
    run().pause()
    expect(Math.abs(there * FRAME - BEAT_SECONDS - readingSeconds(long))).toBeLessThan(0.06)
  })
})

describe('storyHoldsStage: whether the diagram on the stage is there by the story’s own doing (2.8)', () => {
  it('holds while a step is in hand and the diagram it is told in is the one on the stage', () => {
    open('story')
    // The title: no step is in hand yet.
    expect(storyHoldsStage()).toBe(false)
    run().stepForward()
    expect(storyHoldsStage()).toBe(true)
  })

  it('does not hold once a person has gone into a shape’s diagram: the step in hand is told in another one', () => {
    open('story')
    run().stepForward()
    useDoc.getState().createSubDiagram('agent', 'Inside the agent')
    useDoc.getState().enterDiagram('agent')
    expect(storyHoldsStage()).toBe(false)
  })

  it('does not hold for a run that goes in time: it has no step to open a diagram for', () => {
    open('simulate')
    useRun.setState({ motion: 'time' })
    expect(storyHoldsStage()).toBe(false)
  })
})
