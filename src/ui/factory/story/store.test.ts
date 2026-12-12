import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The Story view's own store (docs/design/ai-factory-spec.md, 9.10): what this browser remembers of how a story
 * is told, what is in hand for the session, and the two readings the pieces of the interface share: "the step on
 * the stage" with the step in hand (`onStage`), and where the story can go next (`waysOnNow`). On the real
 * stores and the real engine, on the engine's own fixture (15.3).
 */

const KEY = 'superglass.story'

// Each test of the settings loads the store afresh: on a busy machine the first load takes a while.
vi.setConfig({ testTimeout: 120_000 })

function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial))
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  }
}

/** A fresh copy of the store, as a page load would make it, over the given storage. */
async function load(storage: unknown) {
  vi.resetModules()
  vi.stubGlobal('localStorage', storage)
  return await import('./store')
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('how a story is told, remembered in this browser', () => {
  it('starts with the dimming, the name tag and "caption as I go" on, and the directed camera and the folded card off', async () => {
    const { useStory, STORY_DEFAULTS } = await load(memoryStorage())
    expect(STORY_DEFAULTS).toEqual({ closeIn: false, dim: true, nameTag: true, captionAsIGo: true, cardFolded: false })
    expect(useStory.getState().settings).toEqual(STORY_DEFAULTS)
    expect(Object.isFrozen(STORY_DEFAULTS)).toBe(true)
  })

  it('starts with nothing in hand for the session', async () => {
    const { useStory } = await load(memoryStorage())
    const { recording, asking, route, angle, picked, focus, draft, opening } = useStory.getState()
    expect({ recording, asking, route, angle, picked, focus, draft, opening }).toEqual({
      recording: false,
      asking: null,
      route: false,
      angle: null,
      picked: null,
      focus: null,
      draft: null,
      opening: null,
    })
  })

  it('keeps a switch that is set, and has it again after a reload', async () => {
    const storage = memoryStorage()
    const first = await load(storage)
    first.useStory.getState().set({ dim: false, closeIn: true, cardFolded: true })
    expect(first.useStory.getState().settings).toMatchObject({ dim: false, closeIn: true, cardFolded: true, nameTag: true })
    expect(JSON.parse(storage.items.get(KEY) ?? 'null')).toEqual({ ...first.STORY_DEFAULTS, dim: false, closeIn: true, cardFolded: true })

    const second = await load(storage)
    expect(second.useStory).not.toBe(first.useStory)
    expect(second.useStory.getState().settings).toEqual({ ...second.STORY_DEFAULTS, dim: false, closeIn: true, cardFolded: true })
  })

  it('keeps a switch whoever sets it, and nothing of the session', async () => {
    const storage = memoryStorage()
    const { useStory, STORY_DEFAULTS } = await load(storage)
    useStory.setState({ settings: { ...STORY_DEFAULTS, cardFolded: true } })
    useStory.setState({ recording: true, route: true, picked: 'st_2', focus: 'notes', draft: { step: 'st_1', say: 'Typing', notes: 'For me.' }, angle: { azimuth: 1, polar: 0.5 } })
    expect(JSON.parse(storage.items.get(KEY) ?? 'null')).toEqual({ ...STORY_DEFAULTS, cardFolded: true })

    const again = await load(storage)
    expect(again.useStory.getState()).toMatchObject({ recording: false, route: false, picked: null, focus: null, draft: null, angle: null })
    expect(again.useStory.getState().settings.cardFolded).toBe(true)
  })

  it('takes only switches it knows: anything else in a patch is left out', async () => {
    const storage = memoryStorage()
    const { useStory, STORY_DEFAULTS } = await load(storage)
    const before = useStory.getState().settings
    useStory.getState().set({ closeIn: 'no', numbers: true, nameTag: undefined, camera: true, buildUp: true, dockOpened: true } as never)
    expect(useStory.getState().settings).toBe(before)
    expect(storage.items.has(KEY)).toBe(false)
    // The same value again is no change either.
    useStory.getState().set({ closeIn: false })
    expect(useStory.getState().settings).toBe(before)
    useStory.getState().set({ closeIn: true, largeCaptions: true } as never)
    expect(useStory.getState().settings).toEqual({ ...STORY_DEFAULTS, closeIn: true })
  })

  it.each([
    ['text that is not JSON', '{closeIn: fal'],
    ['a list', '[true, false]'],
    ['a number', '7'],
    ['null', 'null'],
    ['a string', '"closeIn"'],
  ])('reads %s as the defaults', async (_what, text) => {
    const { useStory, STORY_DEFAULTS } = await load(memoryStorage({ [KEY]: text }))
    expect(useStory.getState().settings).toEqual(STORY_DEFAULTS)
  })

  it('reads a damaged value switch by switch: what is not a switch is the default, what it does not know is dropped', async () => {
    const damaged = { closeIn: true, dim: 'off', nameTag: 0, captionAsIGo: null, cardFolded: [true], numbers: true, __proto__: { cardFolded: true } }
    const storage = memoryStorage({ [KEY]: JSON.stringify({ ...damaged, constructor: true }) })
    const { useStory, STORY_DEFAULTS } = await load(storage)
    expect(useStory.getState().settings).toEqual({ ...STORY_DEFAULTS, closeIn: true })
    expect(Object.keys(useStory.getState().settings).sort()).toEqual(Object.keys(STORY_DEFAULTS).sort())
  })

  it('a browser that remembers the first version’s switches: `camera: true` does not turn the directed camera on, and what gave way is dropped', async () => {
    const first = { camera: true, dim: false, nameTag: true, buildUp: true, captionAsIGo: false, cardFolded: true, dockOpened: true }
    const storage = memoryStorage({ [KEY]: JSON.stringify(first) })
    const { useStory, STORY_DEFAULTS } = await load(storage)
    const { settings } = useStory.getState()
    expect(settings).toEqual({ closeIn: false, dim: false, nameTag: true, captionAsIGo: false, cardFolded: true })
    expect(Object.keys(settings).sort()).toEqual(Object.keys(STORY_DEFAULTS).sort())
    // The next switch that is set is kept under the names this build has, and the old ones are not written back.
    useStory.getState().set({ nameTag: false })
    expect(JSON.parse(storage.items.get(KEY) ?? 'null')).toEqual({ closeIn: false, dim: false, nameTag: false, captionAsIGo: false, cardFolded: true })
  })

  it('works in a browser that keeps nothing, and in one whose storage throws', async () => {
    const none = await load(undefined)
    expect(none.useStory.getState().settings).toEqual(none.STORY_DEFAULTS)
    expect(() => none.useStory.getState().set({ dim: false })).not.toThrow()
    expect(none.useStory.getState().settings.dim).toBe(false)

    const broken = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('full')
      },
    }
    const refused = await load(broken)
    expect(refused.useStory.getState().settings).toEqual(refused.STORY_DEFAULTS)
    expect(() => refused.useStory.getState().set({ nameTag: false })).not.toThrow()
    expect(refused.useStory.getState().settings.nameTag).toBe(false)
  })
})

describe('the step on the stage', () => {
  type Loaded = {
    story: typeof import('./store')
    hint: typeof import('./hint')
    useDoc: typeof import('../../../store/docStore').useDoc
    useUI: typeof import('../../../store/uiStore').useUI
    factory: typeof import('../../../factory')
    bridge: typeof import('../../../scene/bridge').bridge
    registry: typeof import('../../../commands/registry')
    cases: typeof import('../../../factory/engine/testcases')
    kit: typeof import('../../../factory/engine/testkit')
    createDocument: typeof import('../../../model/defaults').createDocument
    factoryOf: typeof import('../../../model/factory').factoryOf
  }
  let app: Loaded

  beforeAll(async () => {
    vi.resetModules()
    app = {
      story: await import('./store'),
      hint: await import('./hint'),
      useDoc: (await import('../../../store/docStore')).useDoc,
      useUI: (await import('../../../store/uiStore')).useUI,
      factory: await import('../../../factory'),
      bridge: (await import('../../../scene/bridge')).bridge,
      registry: await import('../../../commands/registry'),
      cases: await import('../../../factory/engine/testcases'),
      kit: await import('../../../factory/engine/testkit'),
      createDocument: (await import('../../../model/defaults')).createDocument,
      factoryOf: (await import('../../../model/factory')).factoryOf,
    }
    // The hint names the chord of the view's command that adds a step, as the registry has it: the view's
    // commands register themselves when their module is read, beside the shared ones.
    const { factoryCommands } = await import('../../../commands/defs/factory')
    const { splitDefs } = await import('../../../commands/meta')
    app.registry.registerCommands(splitDefs(factoryCommands()))
    await import('./commands')
  })

  const run = () => app.factory.useRun.getState()
  const story = () => app.story.useStory.getState()

  /** What the shapes of the engine's fixture are called here, as a drawing would label them. */
  const LABELS: Record<string, string> = {
    ticket: 'New ticket',
    agent: 'Coding agent',
    gateway: 'LLM gateway',
    model: 'Bedrock',
    tools: 'Tools',
    conversation: 'Conversation',
    pr: 'Pull request',
    ci: 'CI pipeline',
    reviewerAgent: 'Reviewer agent',
    reviewer: 'Reviewer',
    merge: 'Main branch',
    production: 'Production',
  }

  /** The told story: CI goes red once, the agent fixes it, a person approves. Thirteen steps, each a stop of its own. */
  const TOLD: ReadonlyArray<readonly [edge: string, title: string]> = [
    ['e1', 'A ticket comes in'],
    ['e2', 'A pickup note'],
    ['e4', 'Ask a model'],
    ['e5', 'The model answers'],
    ['e6', 'Edit and test'],
    ['e7', 'Open a pull request'],
    ['e8', 'CI runs'],
    ['e10', 'CI goes red'],
    ['e7', 'The agent fixes it'],
    ['e8', 'CI runs again'],
    ['e9', 'Green'],
    ['e11', 'A person reads it'],
    ['e13', 'Approved'],
  ]

  /**
   * The engine's fixture "ticket to pull request" (src/factory/engine/testcases.ts) with the names a drawing
   * would give its shapes, and two scenarios of the document's own: `s_told`, a story of thirteen steps, and
   * `s_day`, a stream with no steps. No shipped example is read.
   */
  const example = () => {
    const spec = app.cases.ticketToPr()
    const drawn = app.kit.factoryDoc(
      spec.shapes.map((shape) => ({ ...shape, label: LABELS[shape.id] ?? shape.id })),
      spec.connectors,
    )
    const told = app.kit.scenario({
      id: 's_told',
      name: 'Ticket to merged pull request',
      about: 'One ticket, step by step.',
      steps: TOLD.map(([edge, title], index) => ({ id: `s_told_${index + 1}`, hops: [{ edge }], title, say: `${title}.` })),
    })
    const day = app.kit.scenario({ id: 's_day', name: 'A busy day of tickets', about: 'Tickets all day.', load: 'stream', clock: { lasts: 8 * 3600 } })
    return { ...drawn, factory: { ...app.factoryOf(drawn), scenarios: [told, day] } }
  }

  /** Step 4 of the told story ("The model answers") with its caption emptied: told together with step 3 (4.6). */
  const foldTheFourth = () => {
    app.useDoc.getState().updateScenario('s_told', (draft) => {
      draft.steps[3].say = ''
    })
  }

  beforeEach(() => {
    vi.useFakeTimers()
    app.useUI.setState({ appMode: 'factory', factoryView: 'story', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, exporting: false })
    app.useDoc.getState().setDocument(example())
    app.factory.useRun.setState({ speed: 1, motion: 'beats', lightBeats: true })
    // Story plays the lead alone (2.3): the shell says so when the view opens.
    run().wantPart('lead')
    app.story.useStory.setState({ recording: false, asking: null, route: false, angle: null, picked: null, focus: null, draft: null })
  })

  afterEach(() => {
    app.bridge.camera = null
    vi.useRealTimers()
  })

  it('before any run: the scenario in hand, no beats, the start, no step in hand', () => {
    const stage = app.story.onStage()
    expect(stage.scenario.name).toBe('Ticket to merged pull request')
    expect(stage.own).toBe(true)
    expect(stage.told).toBe(true)
    expect(stage.beats).toEqual([])
    expect(stage.index).toBe(-1)
    expect(stage.beat).toBeNull()
    expect(stage.steps).toEqual([])
    expect(stage.step).toBeNull()
    expect(app.story.runBeats()).toEqual([])
  })

  it('counts the beats the playhead counts: one for each step of a story whose steps all have a caption', () => {
    run().stepForward()
    const told = app.factory.openScenario()
    expect(app.story.runBeats()).toBe(app.factory.runReader()?.beats())
    expect(app.story.runBeats()).toHaveLength(run().beats)
    expect(app.story.runBeats().map((beat) => beat.step)).toEqual(told.steps.map((step) => step.id))
  })

  it('reads the beat the playhead is in, the steps of the document it shows and the step in hand', () => {
    run().stepForward()
    const told = app.factory.openScenario()
    let stage = app.story.onStage()
    expect(stage.index).toBe(0)
    expect(stage.beat).toBe(app.story.runBeats()[0])
    expect(stage.steps).toEqual([told.steps[0]])
    expect(stage.steps[0]).toBe(told.steps[0])
    expect(stage.step).toBe(told.steps[0])

    run().seekBeat(7)
    stage = app.story.onStage()
    expect(stage.index).toBe(7)
    expect(stage.steps.map((step) => step.title)).toEqual(['CI goes red'])
    expect(stage.step?.title).toBe('CI goes red')

    run().restart()
    stage = app.story.onStage()
    expect(stage.index).toBe(-1)
    expect(stage.beat).toBeNull()
    expect(stage.steps).toEqual([])
    expect(stage.step).toBeNull()
    expect(stage.beats).toHaveLength(told.steps.length)
  })

  describe('steps told together (4.6)', () => {
    it('a stop tells the step and the one folded into it: the step in hand is the FIRST of them', () => {
      foldTheFourth()
      run().seekBeat(2)
      const told = app.factory.openScenario()
      const stage = app.story.onStage()
      // Twelve stops for thirteen steps: the number of stops is the beats', not the steps'.
      expect(stage.beats).toHaveLength(12)
      expect(stage.beat?.steps).toEqual([told.steps[2].id, told.steps[3].id])
      expect(stage.steps).toEqual([told.steps[2], told.steps[3]])
      expect(stage.step).toBe(told.steps[2])
      expect(stage.step?.title).toBe('Ask a model')
    })

    it('a step picked among those the stop tells is the one in hand; one the stop does not tell is not', () => {
      foldTheFourth()
      run().seekBeat(2)
      const told = app.factory.openScenario()
      app.story.useStory.setState({ picked: told.steps[3].id })
      expect(app.story.onStage().step).toBe(told.steps[3])
      // A step of another stop, or of no stop: the first the stop tells stays in hand.
      app.story.useStory.setState({ picked: told.steps[8].id })
      expect(app.story.onStage().step).toBe(told.steps[2])
      app.story.useStory.setState({ picked: 'st_gone' })
      expect(app.story.onStage().step).toBe(told.steps[2])
    })

    it('nothing is picked any more once the stop changes', () => {
      foldTheFourth()
      run().seekBeat(2)
      const told = app.factory.openScenario()
      app.story.useStory.setState({ picked: told.steps[3].id })
      run().stepForward()
      expect(story().picked).toBeNull()
      expect(app.story.onStage().index).toBe(3)
      expect(app.story.onStage().step).toBe(told.steps[4])
      // Back on the stop: the first step it tells is in hand again.
      run().seekBeat(2)
      expect(app.story.onStage().step).toBe(told.steps[2])
    })
  })

  it('is the same object for as long as nothing it is read from has changed, and another one after', () => {
    run().stepForward()
    const first = app.story.onStage()
    expect(app.story.onStage()).toBe(first)
    // The playhead's own clock is not what a reading is made from.
    app.factory.useRun.setState({ time: run().time + 0 })
    app.factory.useRun.setState({ speed: 2 })
    expect(app.story.onStage()).toBe(first)
    run().stepForward()
    const second = app.story.onStage()
    expect(second).not.toBe(first)
    expect(second.index).toBe(1)
    app.useDoc.getState().updateScenario(second.scenario.id, (draft) => {
      draft.steps[1].say = 'Other words.'
    })
    const third = app.story.onStage()
    expect(third.steps[0].say).toBe('Other words.')
    // What is picked is part of the reading too.
    app.story.useStory.setState({ picked: third.steps[0].id })
    expect(app.story.onStage()).not.toBe(third)
  })

  it('a built-in scenario is not the document’s own and has no story: its beats are the hops of the lead', () => {
    app.factory.pickScenario('builtin:day')
    run().stepForward()
    const stage = app.story.onStage()
    expect(stage.scenario.id).toBe('builtin:day')
    expect(stage.own).toBe(false)
    expect(stage.told).toBe(false)
    expect(stage.beats.length).toBeGreaterThan(0)
    expect(stage.index).toBe(0)
    expect(stage.beat?.step).toBeUndefined()
    expect(stage.steps).toEqual([])
    expect(stage.step).toBeNull()
  })

  it('with a piece of work followed, the beats are its hops, as the run store has them', () => {
    run().stepForward()
    const told = app.story.runBeats()
    run().follow(0)
    const followed = app.story.runBeats()
    expect(followed).toBe(app.factory.runReader()?.beats({ case: 0 }))
    expect(followed).not.toBe(told)
    expect(followed).toHaveLength(run().beats)
    expect(app.story.onStage().steps).toEqual([])
    run().follow(null)
    expect(app.story.runBeats()).toBe(told)
  })

  it('another document on the stage: nothing of the last one is read', () => {
    run().seekBeat(3)
    expect(app.story.onStage().index).toBe(3)
    app.useDoc.getState().setDocument(app.createDocument('Empty'))
    const stage = app.story.onStage()
    expect(stage.beats).toEqual([])
    expect(stage.index).toBe(-1)
    expect(stage.own).toBe(false)
    expect(stage.scenario.id).toBe('builtin:day')
    expect(app.story.waysOnNow()).toEqual({ from: '', ways: [] })
  })

  it('the hooks give a component what the functions give', async () => {
    const { createElement } = await import('react')
    const { renderToString } = await import('react-dom/server')
    run().seekBeat(7)
    const Probe = () => {
      const stage = app.story.useOnStage()
      const hint = app.hint.useStoryHint()
      const ways = app.story.useWaysOnNow()
      return createElement(
        'p',
        null,
        `${stage.index}|${stage.steps.map((step) => step.title).join()}|${stage === app.story.onStage()}|${hint === app.hint.storyHint()}|${ways === app.story.waysOnNow()}|${ways.from}`,
      )
    }
    expect(renderToString(createElement(Probe))).toBe('<p>7|CI goes red|true|true|true|Main branch</p>')
  })

  describe('the ways on from where the lead is (9.4)', () => {
    it('after the last step of the story: the shape the lead is at by its name, and the engine’s ways, main way first', () => {
      const now = app.story.waysOnNow()
      // The story ends with "Approved": the pull request is merged, and the main branch hands on to production.
      expect(now.from).toBe('Main branch')
      expect(now.ways).toEqual(app.factory.engine.waysOn(app.factory.factoryGraph(), app.factory.openScenario()))
      expect(now.ways[0]).toMatchObject({ kind: 'next', role: 'flow', label: 'Production', hop: { edge: 'e15' }, to: { node: 'production' } })
    })

    it('a scenario with no steps: where the engine starts the lead, and the first hand-off out of it', () => {
      const id = app.useDoc.getState().addScenario({ name: 'A new story' })
      app.factory.pickScenario(id)
      const now = app.story.waysOnNow()
      expect(now.from).toBe('New ticket')
      expect(now.ways[0]).toMatchObject({ kind: 'next', label: 'Coding agent', hop: { edge: 'e1' } })
    })

    it('a tour has no lead: it is nowhere and nothing leads on', () => {
      const id = app.useDoc.getState().addScenario({ name: 'Round the line', steps: [{ id: 'tour_1', hops: [], say: 'Tickets come in here.', at: { node: 'ticket' } }] })
      app.factory.pickScenario(id)
      expect(app.story.waysOnNow()).toEqual({ from: '', ways: [] })
    })

    it('is the same object while the drawing and the scenario are the same, and read again when either changes', () => {
      const first = app.story.waysOnNow()
      expect(app.story.waysOnNow()).toBe(first)
      // The playhead is not what it is read from: the ways are those after the LAST step, wherever the stage is.
      run().seekBeat(4)
      expect(app.story.waysOnNow()).toBe(first)
      // The scenario: its last step taken away, the lead is back at the reviewer.
      const told = app.factory.openScenario()
      app.useDoc.getState().updateScenario(told.id, { steps: told.steps.slice(0, -1) })
      const second = app.story.waysOnNow()
      expect(second).not.toBe(first)
      expect(second.from).toBe('Reviewer')
      expect(second.ways.map((way) => way.label)).toContain('Main branch, on approved')
      // The drawing: the reviewer is called something else.
      app.useDoc.getState().updateNode('reviewer', { label: 'Tech lead' })
      const third = app.story.waysOnNow()
      expect(third).not.toBe(second)
      expect(third.from).toBe('Tech lead')
    })
  })

  describe('the camera’s angle', () => {
    it('is straight down when there is no camera', () => {
      expect(app.story.cameraAngle()).toEqual({ azimuth: 0, polar: 0 })
    })

    it('is read from the camera’s pose: around the vertical axis, and from straight above', () => {
      const pose = { position: [100, 100, 0] as [number, number, number], target: [0, 0, 0] as [number, number, number], projection: 'perspective' as const, zoom: 1 }
      app.bridge.camera = { getPose: () => pose } as never
      const angle = app.story.cameraAngle()
      expect(angle.azimuth).toBeCloseTo(Math.PI / 2, 6)
      expect(angle.polar).toBeCloseTo(Math.PI / 4, 6)
      expect(Object.keys(angle).sort()).toEqual(['azimuth', 'polar'])
    })

    it('is straight down for a camera that looks straight down, as the flat view does', () => {
      const pose = { position: [40, 900, -20] as [number, number, number], target: [40, 0, -20] as [number, number, number], projection: 'orthographic' as const, zoom: 1.2 }
      app.bridge.camera = { getPose: () => pose } as never
      expect(app.story.cameraAngle()).toEqual({ azimuth: 0, polar: 0 })
    })
  })

  describe('the hint of the status bar (9.10)', () => {
    it('says the keys while a story is told', () => {
      expect(app.hint.storyHint()).toBe("' next step, ; back, Space plays by itself")
    })

    it('says what to click while recording: where the work starts for a story that has not begun, else where it goes next', () => {
      app.story.useStory.setState({ recording: true })
      expect(app.hint.storyHint()).toBe('Recording. Click the shape the work goes to next.')
      // No step and no start yet: the first click says where the work starts.
      app.factory.pickScenario('builtin:day')
      expect(app.hint.storyHint()).toBe('Recording. Click the shape the work starts at.')
      const id = app.useDoc.getState().addScenario({ name: 'Begun', starts: [{ at: { node: Object.keys(app.useDoc.getState().doc.nodes)[0] }, when: 0 }] })
      app.factory.pickScenario(id)
      expect(app.hint.storyHint()).toBe('Recording. Click the shape the work goes to next.')
    })

    it('says of a scenario with no steps that it has none yet, with the chord that adds the first as the registry has it', () => {
      app.factory.pickScenario('builtin:day')
      const chord = app.registry.shortcutLabel('story.addStep')
      expect(chord).toBeTruthy()
      expect(app.hint.storyHint()).toBe(`This scenario has no steps yet. ${chord} adds the first step.`)
      // On this machine's keyboard the chord is written out.
      if (chord === 'Shift+6') expect(app.hint.storyHint()).toBe('This scenario has no steps yet. Shift+6 adds the first step.')
    })

    /** Chat message hands the work on three ways, as a drawing that a person tried does. */
    const forked = () =>
      app.kit.factoryDoc(
        [
          { id: 'chat', label: 'Chat message', role: 'source', by: 'system', makes: 'request', every: 600, varies: 0 },
          { id: 'slack', label: 'Slack', by: 'system', takes: 1, varies: 0 },
          { id: 'teams', label: 'Teams', by: 'system', takes: 1, varies: 0 },
          { id: 'email', label: 'Email', by: 'system', takes: 1, varies: 0 },
        ],
        [
          { id: 'e1', from: 'chat', to: 'slack' },
          { id: 'e2', from: 'chat', to: 'teams' },
          { id: 'e3', from: 'chat', to: 'email' },
        ],
      )

    /** A press of a command's key or button: the command runs as the registry has it. */
    const press = (command: string): void => expect(app.registry.runCommand(command)).toBe(true)

    it('never says that the chord adds a step where a press would add none: where several ways lead on it says what the chord asks, the ways named', () => {
      app.useDoc.getState().setDocument(forked())
      app.factory.pickScenario('builtin:day')
      const chord = app.registry.shortcutLabel('story.addStep')
      expect(app.hint.storyHint()).toBe(`This scenario has no steps yet. ${chord} asks where the work goes: Slack, Teams or Email.`)
    })

    it('where no connector leads on from the start it says what to draw first, in the words the greyed button gives', () => {
      app.useDoc.getState().setDocument(
        app.kit.factoryDoc(
          [
            { id: 'chat', label: 'Chat message', role: 'source', by: 'system', makes: 'request', every: 600, varies: 0 },
            { id: 'slack', label: 'Slack', by: 'system', takes: 1, varies: 0 },
          ],
          [],
        ),
      )
      app.factory.pickScenario('builtin:day')
      expect(app.hint.storyHint()).toBe('This scenario has no steps yet. Join Chat message to another shape first: a step moves the work along a connector.')
    })

    it('after a press that added nothing because several ways lead on, the line is the question: the ways by name, and the way that the key takes', () => {
      app.useDoc.getState().setDocument(forked())
      press('story.new')
      const before = app.useDoc.getState().doc
      press('story.addStep')
      expect(app.useDoc.getState().doc).toBe(before)
      expect(app.hint.storyHint()).toBe('Choose where the work goes: Slack, Teams or Email. Enter takes Slack.')
      // A second and a third press ask the same and add nothing.
      press('story.addStep')
      press('story.addStep')
      expect(app.factory.openScenario().steps).toHaveLength(0)
      expect(app.hint.storyHint()).toBe('Choose where the work goes: Slack, Teams or Email. Enter takes Slack.')
    })

    it('the question goes with the step that answers it, and with a selection that settles the way', () => {
      app.useDoc.getState().setDocument(forked())
      press('story.new')
      const chord = app.registry.shortcutLabel('story.addStep')
      press('story.addStep')
      // One shape selected that a way leads to: a press would take that way, and the line says so again.
      const teams = Object.values(app.useDoc.getState().doc.nodes).find((node) => node.label === 'Teams')!.id
      app.useUI.setState({ selection: { nodeIds: [teams], edgeIds: [] } })
      expect(app.hint.storyHint()).toBe(`This scenario has no steps yet. ${chord} adds the first step.`)
      app.useUI.setState({ selection: { nodeIds: [], edgeIds: [] } })
      press('story.addStep')
      expect(app.hint.storyHint()).toMatch(/^Choose where the work goes: /)
      press('story.wayOn.first')
      expect(app.factory.openScenario().steps).toHaveLength(1)
      expect(app.hint.storyHint()).toBe("' next step, ; back, Space plays by itself")
    })

    it('says nothing when there is nothing to step through, in another view and in Basic', () => {
      app.useDoc.getState().setDocument(app.createDocument('Empty'))
      expect(app.hint.storyHint()).toBeNull()
      app.useDoc.getState().setDocument(example())
      app.useUI.setState({ factoryView: 'build' })
      expect(app.hint.storyHint()).toBeNull()
      app.useUI.setState({ factoryView: 'story', appMode: 'basic' })
      expect(app.hint.storyHint()).toBeNull()
    })
  })
})
