// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CameraPose } from '../../model/types'
import type { CameraApi } from '../../scene/bridge'

/*
 * The offer of a first run on a page, in a DOM without layout: when the mount shows it, what it says, that it
 * never takes the keyboard, that the browser remembers it the moment it appears, that a button, an edit or
 * another diagram takes it away for good, and what it asks of the camera over the first-run example. Whether it
 * is due is decided once as the mount is loaded, so each test loads the mount anew, in a page it has set first.
 * Where the card stands, and what of the drawing stands under it, is measured in the running app.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Whether the framing on the stage is still the stage's own, as its rig would answer: each test says it. */
const rig = vi.hoisted(() => ({ automatic: false }))

vi.mock('../../scene/stage/Rig', () => ({ framingIsAutomatic: () => rig.automatic }))

/**
 * The pictures of the shapes (over a thousand files, read as their registry loads) are loaded ONCE for the file.
 * Every test loads the app's modules anew, the offer reads no picture, and loading them anew was most of the
 * file's time (0.4 s of each of its tests).
 * So the registry is the FIRST test's for the whole file, with all it holds (its themes, makers, listeners, caches
 * and version) and with its own copies of what it imports, while every other module, the art's other files among
 * them, is loaded anew by each test. A test that reads official art, registers a shape theme or needs a registry
 * of its own would meet two copies and what an earlier test left: it does not belong in this file.
 */
const pictures = vi.hoisted(() => ({ loaded: null as Promise<unknown> | null }))

vi.mock('../../art/registry', () => (pictures.loaded ??= vi.importActual('../../art/registry')))

const WELCOME_KEY = 'superglass.factoryWelcome'
/** The key that remembers the card that says the app is agent native: a browser that has shown it is offered the tutorials at a first run. */
const AGENT_CARD_KEY = 'superglass.agent.nativeCard'
const TUTORIALS_KEY = 'superglass.tutorials'
const REFERENCE = 'agent-platform-2027'

/** The pose the example opens on, and where the stage's own framing of everything puts the camera: further off, facing the same way. */
const OPENED: CameraPose = { position: [300, 400, 300], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
const FRAMED: CameraPose = { position: [600, 800, 600], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
const TURNED: CameraPose = { position: [0, 1000, 10], target: [0, 0, 0], projection: 'perspective', zoom: 1 }

let host: HTMLDivElement
let root: Root | null = null

interface Page {
  address?: string
  /** `blank`: a first run where the example could not be had. */
  start?: 'firstRun' | 'blank' | 'own' | 'example'
  app?: 'factory' | 'basic'
  /** The open view has not said what it puts in its places yet: the app's start is not over. */
  viewStillToSay?: boolean
  /** The browser has never shown the card that says the app is agent native. */
  agentCardNew?: boolean
}

/** The modules of the app as a page load has them, with the page started as the test says; then the mount, and its layer on the page. */
async function load({ address = '/', start = 'firstRun', app = 'factory', viewStillToSay = false, agentCardNew = false }: Page = {}) {
  vi.resetModules()
  if (!agentCardNew) window.localStorage.setItem(AGENT_CARD_KEY, 'on')
  window.history.replaceState(null, '', address)
  const { useKeeping } = await import('../../persistence/status')
  const { useDoc } = await import('../../store/docStore')
  const { useUI } = await import('../../store/uiStore')
  const registry = await import('../../commands/registry')
  const { registerFactoryView } = await import('../factory/slots')
  useKeeping.setState({ restored: start === 'own', firstRunSample: start === 'firstRun' ? REFERENCE : null, nothingToBringBack: start === 'firstRun' || start === 'blank', browserCopy: start === 'example' ? 'example' : 'kept' })
  useUI.setState({ appMode: app, dialog: null })
  if (start === 'firstRun') {
    // The first-run example's drawing holds the saved view the example says it opens on.
    const { SAMPLES } = await import('../../samples')
    const name = SAMPLES.find((sample) => sample.id === REFERENCE)?.opens?.view ?? ''
    useDoc.setState({ doc: { ...useDoc.getState().doc, views: [{ id: 'v_opening', name, pose: OPENED }] } })
  }
  /** The open view says what it puts in its places, as its folder does when it has loaded. */
  const viewSays = () => act(() => void registerFactoryView(useUI.getState().factoryView, { part: 'lead' }))
  if (!viewStillToSay) viewSays()
  const handles: { tutorials?: { offer: () => string | null } } = {}
  ;(window as unknown as { __app: unknown }).__app = handles
  const ran: string[] = []
  registry.registerCommands([
    { id: 'help.tutorials', title: 'Tutorials', group: 'Help', keys: ['F1'], run: () => void ran.push('help.tutorials') },
    { id: 'help.tutorial.firstSteps', title: 'Tutorial “First steps”', group: 'Help', run: () => void ran.push('help.tutorial.firstSteps') },
  ])
  const { TutorialLayer } = await import('./mount')
  root = createRoot(host)
  await act(async () => {
    // The mount decides in a microtask of its own, after the app's start-up.
    await Promise.resolve()
    root!.render(
      <div className="app__overlay">
        <TutorialLayer />
      </div>,
    )
  })
  // The offer is a chunk of its own: loaded the moment it is due. So is the other card of a first run.
  await act(async () => {
    await import('./Offer')
    await import('../agentNative/Card')
    for (let i = 0; i < 4; i++) await Promise.resolve()
  })
  const offer = () => document.querySelector<HTMLElement>('[data-tutorial-offer]')
  const agentCard = () => document.querySelector<HTMLElement>('[data-agent-native]')
  return {
    agentCard,
    agentCardSays: () => [agentCard()?.querySelector('h2')?.textContent ?? null, ...[...(agentCard()?.querySelectorAll('p > span') ?? [])].map((line) => line.textContent), ...[...(agentCard()?.querySelectorAll('button') ?? [])].map((button) => button.textContent)],
    pressOnAgentCard: (name: string) => act(() => agentCard()!.querySelector<HTMLButtonElement>(`[data-agent-native-button="${name}"]`)!.click()),
    agentCardKept: () => window.localStorage.getItem(AGENT_CARD_KEY),
    useDoc,
    useUI,
    ran,
    offer,
    viewSays,
    due: () => handles.tutorials?.offer() ?? null,
    words: () => [offer()?.querySelector('h2')?.textContent ?? null, offer()?.querySelector('p')?.textContent ?? null],
    // Each button's words, and after a bar the key it shows where it shows one.
    buttons: () =>
      [...(offer()?.querySelectorAll('button') ?? [])].map((button) => {
        const key = button.querySelector('.k-kbd')?.textContent ?? ''
        const words = (button.textContent ?? '').slice(0, (button.textContent ?? '').length - key.length).trim()
        return key === '' ? words : `${words}|${key}`
      }),
    press: (name: string) => act(() => offer()!.querySelector<HTMLButtonElement>(`[data-tutorial-button="${name}"]`)!.click()),
    offered: () => (JSON.parse(window.localStorage.getItem(TUTORIALS_KEY) ?? '{}') as { offered?: boolean }).offered === true,
  }
}

beforeEach(() => {
  rig.automatic = false
  window.localStorage.clear()
  window.sessionStorage.clear()
  host = document.createElement('div')
  document.body.append(host)
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  host.remove()
  window.history.replaceState(null, '', '/')
})

describe('the offer of a first run', () => {
  it('says "Tutorials" and the tutorial it offers to a newcomer on the first-run example, with its three buttons, and never takes the keyboard', async () => {
    const page = await load()
    expect(page.due()).toBe('firstRun')
    // The tutorial's own row says its title, how many tasks it has and what it is about.
    expect(page.words()).toEqual(['Tutorials', 'First steps is 9 small tasks on a practice drawing: you join a new shape to another, name it and watch work travel through them.'])
    expect(page.buttons()).toEqual(['Start First steps', 'All tutorials|F1', 'Not now'])
    const card = page.offer()!
    // A card on the stage, as the welcome card is: the drawing is framed clear of it. A region, not a dialog.
    expect([card.getAttribute('role'), card.hasAttribute('data-stage-bar'), card.getAttribute('data-tutorial-offer')]).toEqual(['region', true, 'firstRun'])
    expect(card.textContent?.startsWith('Tutorials')).toBe(true)
    // It is never the tutorial's own card: the engine looks for that one by its mark.
    expect(card.hasAttribute('data-tutorial-card')).toBe(false)
    // The keyboard is where it was: with the page, not in the card.
    expect(document.activeElement).toBe(document.body)
    // Remembered the moment it appears.
    expect(page.offered()).toBe(true)
  })

  it('says "Tutorials" and what a tutorial is once on a person\'s own drawing, and nothing while the welcome card is due there', async () => {
    window.localStorage.setItem(WELCOME_KEY, 'shown')
    const own = await load({ start: 'own' })
    expect(own.due()).toBe('own')
    expect(own.words()).toEqual(['Tutorials', 'Each is a few small tasks on a practice drawing. Your own drawing is not touched.'])
    expect(own.buttons()).toEqual(['Start First steps', 'All tutorials|F1', 'Not now'])
    expect(own.offered()).toBe(true)
    act(() => root?.unmount())
    // The next load of that browser: it was offered.
    expect((await load({ start: 'own' })).offer()).toBeNull()
    act(() => root?.unmount())
    // A browser with a drawing of its own that has not seen the welcome card: that card alone, and the offer waits.
    window.localStorage.clear()
    const welcomed = await load({ start: 'own' })
    expect([welcomed.due(), welcomed.offer(), welcomed.offered()]).toEqual([null, null, false])
  })

  it('shows nothing in Basic, on an example from a link, with ?sample=, ?doc=, ?ui=0 or ?present=1, and nothing is remembered there', async () => {
    for (const page of [{ app: 'basic' as const }, { start: 'example' as const }, { address: '/?sample=tiny' }, { address: '/?doc=abc' }, { address: '/?ui=0' }, { address: '/?present=1' }]) {
      const seen = await load(page)
      expect([seen.due(), seen.offer(), seen.offered()], JSON.stringify(page)).toEqual([null, null, false])
      act(() => root?.unmount())
      root = null
    }
  })

  it('shows once the open view has said what it puts in its places: the app\'s start, which makes a run on the stage anew, is over by then', async () => {
    const page = await load({ viewStillToSay: true })
    expect([page.due(), page.offer(), page.offered()]).toEqual([null, null, false])
    await page.viewSays()
    await act(async () => {
      for (let i = 0; i < 4; i++) await Promise.resolve()
    })
    expect([page.due(), page.words()[0], page.offered()]).toEqual(['firstRun', 'Tutorials', true])
  })

  it('shows at ?tutorial=offer whatever was remembered, and takes that word out of the address as it appears', async () => {
    window.localStorage.setItem(TUTORIALS_KEY, JSON.stringify({ v: 1, offered: true, done: [], left: {}, last: null }))
    const page = await load({ address: '/?tutorial=offer&theme=dark' })
    expect(page.words()[0]).toBe('Tutorials')
    expect(window.location.search).toBe('?theme=dark')
  })

  it('goes for good on each of its buttons: "Start First steps" runs that tutorial\'s own command, "All tutorials" the list\'s', async () => {
    const first = await load()
    await first.press('start')
    expect([first.offer(), first.due(), first.ran]).toEqual([null, null, ['help.tutorial.firstSteps']])
    act(() => root?.unmount())
    window.localStorage.clear()
    const second = await load()
    await second.press('all')
    expect([second.offer(), second.due(), second.ran]).toEqual([null, null, ['help.tutorials']])
    act(() => root?.unmount())
    window.localStorage.clear()
    const third = await load()
    await third.press('notNow')
    expect([third.offer(), third.due(), third.ran]).toEqual([null, null, []])
  })

  it('goes for good on an edit of the drawing and on another diagram, also while it is not on the page; not for a change undo does not take back', async () => {
    const page = await load()
    // Something that is no edit: the document is another object, and nothing was added to what undo takes back.
    act(() => page.useDoc.setState({ doc: { ...page.useDoc.getState().doc } }))
    expect(page.offer()).not.toBeNull()
    // In Basic nothing of it shows; back in AI factory it is there again.
    act(() => page.useUI.setState({ appMode: 'basic' }))
    expect(page.offer()).toBeNull()
    act(() => page.useUI.setState({ appMode: 'factory' }))
    expect(page.offer()).not.toBeNull()
    // An edit made in Basic, where the card is not on the page: gone for good.
    act(() => page.useUI.setState({ appMode: 'basic' }))
    act(() => {
      const { doc, past } = page.useDoc.getState()
      page.useDoc.setState({ doc: { ...doc, name: 'Edited' }, past: [...past, doc] })
    })
    act(() => page.useUI.setState({ appMode: 'factory' }))
    expect([page.offer(), page.due()]).toEqual([null, null])
    act(() => root?.unmount())
    window.localStorage.clear()
    // Another diagram on the stage.
    const other = await load()
    act(() => other.useDoc.setState({ doc: { ...other.useDoc.getState().doc, id: 'd_other' }, past: [], future: [] }))
    expect([other.offer(), other.due()]).toEqual([null, null])
  })
})

describe('the card that says the app is agent native', () => {
  it('is the one card of a first run in a browser that has not shown it: three lines and two buttons, the keyboard where it was, and the offer of tutorials waits for the next load', async () => {
    const page = await load({ agentCardNew: true })
    expect(page.agentCardSays()).toEqual([
      'Superglass is agent native',
      'Command line: your agent runs superglass commands.',
      'MCP server: your agent gets the Superglass tools.',
      'Skill: it teaches your agent when and how to use them.',
      'Connect your agent',
      'Close',
    ])
    const card = page.agentCard()!
    expect([card.getAttribute('role'), card.hasAttribute('data-stage-bar'), card.hasAttribute('data-tutorial-card')]).toEqual(['region', true, false])
    expect(document.activeElement).toBe(document.body)
    // Remembered the moment it appears; nothing is noted as offered in this load.
    expect([page.agentCardKept(), page.offer(), page.due(), page.offered()]).toEqual(['on', null, null, false])
    act(() => root?.unmount())
    // The next load of that browser: the offer of tutorials, and no second card.
    const next = await load({ agentCardNew: true })
    expect([next.agentCard(), next.due(), next.words()[0]]).toEqual([null, 'firstRun', 'Tutorials'])
  })

  it('"Close" closes it for good and moves nothing; "Connect your agent" closes it and shows the Agent tab', async () => {
    const first = await load({ agentCardNew: true })
    first.useUI.setState({ sidePanel: 'design' })
    await first.pressOnAgentCard('close')
    expect([first.agentCard(), first.useUI.getState().sidePanel, first.ran]).toEqual([null, 'design', []])
    act(() => root?.unmount())
    window.localStorage.clear()
    const second = await load({ agentCardNew: true })
    second.useUI.setState({ sidePanel: 'design' })
    await second.pressOnAgentCard('connect')
    expect([second.agentCard(), second.useUI.getState().sidePanel]).toEqual([null, 'agent'])
  })

  it('goes for good on an edit of the drawing and on another diagram', async () => {
    const edited = await load({ agentCardNew: true })
    act(() => {
      const { doc, past } = edited.useDoc.getState()
      edited.useDoc.setState({ doc: { ...doc, name: 'Edited' }, past: [...past, doc] })
    })
    expect(edited.agentCard()).toBeNull()
    act(() => root?.unmount())
    window.localStorage.clear()
    const other = await load({ agentCardNew: true })
    act(() => other.useDoc.setState({ doc: { ...other.useDoc.getState().doc, id: 'another' } }))
    expect(other.agentCard()).toBeNull()
  })

  it('comes at a first run that started blank, where the example could not be had', async () => {
    const page = await load({ agentCardNew: true, start: 'blank' })
    expect(page.agentCard()).not.toBeNull()
    expect(page.offer()).toBeNull()
  })

  it('shows in Basic as in AI factory, and on a person’s own drawing once neither the welcome card nor the offer of tutorials is due', async () => {
    const basic = await load({ agentCardNew: true, app: 'basic' })
    expect(basic.agentCardSays()[0]).toBe('Superglass is agent native')
    act(() => root?.unmount())
    window.localStorage.clear()
    // A browser with a drawing of its own: the welcome card first, then the offer, then this card, each in its own load.
    const welcomed = await load({ agentCardNew: true, start: 'own' })
    expect([welcomed.agentCard(), welcomed.offer()]).toEqual([null, null])
    act(() => root?.unmount())
    window.localStorage.setItem(WELCOME_KEY, 'shown')
    const offered = await load({ agentCardNew: true, start: 'own' })
    expect([offered.agentCard(), offered.due()]).toEqual([null, 'own'])
    act(() => root?.unmount())
    const third = await load({ agentCardNew: true, start: 'own' })
    expect([third.agentCardSays()[0], third.offer(), third.agentCardKept()]).toEqual(['Superglass is agent native', null, 'on'])
  })

  it('tells the stage that a card of a first run stands for as long as it is on the page, in Basic too, and so does the offer of tutorials: the frame they share says it', async () => {
    const inBasic = await load({ agentCardNew: true, app: 'basic' })
    const stage = await import('../../scene/stage/freeNow')
    expect([inBasic.agentCard() !== null, stage.cardOnBasic(false)]).toEqual([true, true])
    await inBasic.pressOnAgentCard('close')
    expect([inBasic.agentCard(), stage.cardOnBasic(false)]).toEqual([null, false])
    act(() => root?.unmount())
    const offered = await load()
    expect([offered.offer() !== null, (await import('../../scene/stage/freeNow')).cardOnBasic(false)]).toEqual([true, true])
  })

  it('shows nothing on an example from a link, with ?sample=, ?doc=, ?ui=0 or ?present=1, and nothing is remembered there', async () => {
    for (const page of [{ start: 'example' as const }, { address: '/?sample=tiny' }, { address: '/?doc=abc' }, { address: '/?ui=0' }, { address: '/?present=1' }]) {
      const seen = await load({ ...page, agentCardNew: true })
      expect([seen.agentCard(), seen.offer(), seen.agentCardKept()], JSON.stringify(page)).toEqual([null, null, null])
      act(() => root?.unmount())
      root = null
    }
  })

  it('shows at ?agent=native whatever was remembered and takes that word out of the address; where the address asks for the offer of tutorials, the offer is the card', async () => {
    const asked = await load({ address: '/?agent=native&theme=dark' })
    expect(asked.agentCardSays()[0]).toBe('Superglass is agent native')
    expect(window.location.search).toBe('?theme=dark')
    act(() => root?.unmount())
    window.localStorage.clear()
    const both = await load({ address: '/?tutorial=offer&agent=native', agentCardNew: true })
    expect([both.agentCard(), both.words()[0], both.agentCardKept()]).toEqual([null, 'Tutorials', null])
  })
})

describe('room for the card over the first-run example', () => {
  /**
   * The stage of the page that was loaded: its camera stands where the example opened it (or, `framesItself`, the
   * stage still frames by itself). A fit of everything is the stage's own framing; a pose that is set is not.
   */
  async function stage({ framesItself = false } = {}) {
    const { bridge } = await import('../../scene/bridge')
    const { noteWheelTurn } = await import('../../scene/stage/framings')
    const waiting = await import('../../tutorials/waiting')
    waiting.LIMITS.rest = 0
    let pose = OPENED
    rig.automatic = framesItself
    const camera = {
      getPose: () => pose,
      fit: vi.fn(() => {
        pose = FRAMED
        rig.automatic = true
      }),
      setPose: vi.fn(async (next: CameraPose) => {
        pose = next
        rig.automatic = false
      }),
      /** A pan, by whatever distance, is a move of the person's: the view is no longer the stage's to frame. */
      panBy: vi.fn(() => {
        rig.automatic = false
      }),
    }
    bridge.camera = camera as unknown as CameraApi
    return {
      camera,
      /** The app asks for the view the example opens on: the camera is there, and the view is no longer the stage's own framing. */
      exampleOpens: () => {
        pose = OPENED
        rig.automatic = false
      },
      /** The person's hand on the view: it stands elsewhere, and is no longer the stage's to frame. */
      personMoves: (to: CameraPose) => {
        pose = to
        rig.automatic = false
      },
      /** A turn of the view that the stage frames anew (the view cube): elsewhere, and still the stage's own framing. */
      personTurns: (to: CameraPose) => {
        pose = to
      },
      /** A turn of the wheel: the rig notes each move the person asks of it so, and the view is no longer the stage's to frame. */
      personWheels: (to: CameraPose) => {
        noteWheelTurn()
        pose = to
        rig.automatic = false
      },
      /** The person's own fit of everything: the stage's framing again, where the card's fit had put the camera. */
      personFits: () => {
        pose = FRAMED
        rig.automatic = true
      },
      /** Long enough for a framing that is not due to have been asked for, and for the wait for the example's own view to be over. */
      frames: (count = 20) =>
        act(async () => {
          for (let i = 0; i < count; i++) await waiting.frame()
        }),
      /** How long the camera must stand still before it is taken to rest. */
      restsAfter: (ms: number) => {
        waiting.LIMITS.rest = ms
      },
      framed: () => vi.waitFor(() => expect(camera.fit).toHaveBeenCalled()),
    }
  }

  it('frames everything once the view the example opens on has landed: the stage keeps the drawing clear of the card from then on', async () => {
    await load()
    const { camera, framed } = await stage()
    await framed()
    expect(camera.fit.mock.calls).toEqual([['all']])
  })

  it('frames everything where the example\'s own view is asked for a few frames after the stage is up', async () => {
    await load()
    const { frames, framed, exampleOpens } = await stage({ framesItself: true })
    await frames(3)
    exampleOpens()
    await framed()
  })

  it('asks nothing while the stage still frames by itself: it makes room for the card already', async () => {
    await load()
    const { camera, frames } = await stage({ framesItself: true })
    await frames()
    expect(camera.fit).not.toHaveBeenCalled()
  })

  it('takes a view that is moved later for the person\'s own, where the stage framed by itself at first: no view of the example\'s own is coming', async () => {
    await load()
    const { camera, frames, personMoves } = await stage({ framesItself: true })
    await frames()
    personMoves({ ...OPENED, position: [350, 400, 300], target: [50, 0, 0] })
    await frames()
    expect(camera.fit).not.toHaveBeenCalled()
  })

  it('never asks anything of the camera on a person\'s own drawing: that view is theirs', async () => {
    window.localStorage.setItem(WELCOME_KEY, 'shown')
    const page = await load({ start: 'own' })
    const { camera, frames } = await stage()
    await frames()
    await page.press('notNow')
    expect([camera.fit.mock.calls, camera.setPose.mock.calls]).toEqual([[], []])
  })

  it('puts the pose the example opened on back as the card goes', async () => {
    const page = await load()
    const { camera, framed } = await stage()
    await framed()
    await page.press('notNow')
    expect(camera.setPose.mock.calls).toEqual([[OPENED, { animate: true }]])
  })

  it('leaves a view the person has moved since where it is, though it looks the same way', async () => {
    const page = await load()
    const { camera, framed, personMoves } = await stage()
    await framed()
    // Dragged sideways: the camera and what it looks at moved together.
    personMoves({ ...FRAMED, position: [650, 800, 600], target: [50, 0, 0] })
    await page.press('notNow')
    expect(camera.setPose).not.toHaveBeenCalled()
  })

  it('leaves a view the person has turned since where it is, though the stage frames it still', async () => {
    const page = await load()
    const { camera, framed, personTurns } = await stage()
    await framed()
    personTurns(TURNED)
    await page.press('notNow')
    expect(camera.setPose).not.toHaveBeenCalled()
  })

  it('leaves a view the person has made flat where it is, though it looks from the same angles and the stage frames it still', async () => {
    const page = await load()
    const { camera, framed, personTurns } = await stage()
    await framed()
    personTurns({ ...FRAMED, projection: 'orthographic' })
    await page.press('notNow')
    expect(camera.setPose).not.toHaveBeenCalled()
  })

  it('leaves a fit of the person\'s own after a move of theirs where it is, though it is the stage\'s framing again', async () => {
    const page = await load()
    const { camera, framed, personWheels, personFits } = await stage()
    await framed()
    personWheels({ ...FRAMED, position: [500, 700, 500] })
    personFits()
    await page.press('notNow')
    expect(camera.setPose).not.toHaveBeenCalled()
  })

  /** An edit of the drawing: a change that undo takes back. It takes the card away. */
  const edit = (page: Awaited<ReturnType<typeof load>>) =>
    act(() => {
      const { doc, past } = page.useDoc.getState()
      page.useDoc.setState({ doc: { ...doc, name: 'Edited' }, past: [...past, doc] })
    })

  it('puts no pose back after an edit of the drawing, which takes the card away: the hand is at work', async () => {
    const page = await load()
    const { camera, framed } = await stage()
    await framed()
    edit(page)
    expect([page.offer(), camera.setPose.mock.calls]).toEqual([null, []])
  })

  it('makes the view the person\'s after an edit, by a pan by nothing: the stage does not frame anew for the card that has gone', async () => {
    const page = await load()
    const { camera, framed } = await stage()
    await framed()
    edit(page)
    expect(camera.panBy.mock.calls).toEqual([[0, 0, { animate: false }]])
  })

  it('asks nothing of a view the person has moved, after an edit: it is theirs already', async () => {
    const page = await load()
    const { camera, framed, personMoves } = await stage()
    await framed()
    personMoves({ ...FRAMED, position: [650, 800, 600], target: [50, 0, 0] })
    edit(page)
    expect([camera.panBy.mock.calls, camera.setPose.mock.calls]).toEqual([[], []])
  })

  it('asks nothing where the person has moved the view before the card could ask, and puts nothing back: the view is theirs', async () => {
    const page = await load()
    const { camera, frames, personMoves } = await stage()
    personMoves({ ...OPENED, position: [250, 330, 250] })
    await frames()
    await page.press('notNow')
    expect([camera.fit.mock.calls, camera.setPose.mock.calls]).toEqual([[], []])
  })

  it('asks nothing where the person has zoomed the view before the card could ask, though the camera stands where the example put it', async () => {
    await load()
    const { camera, frames, personMoves } = await stage()
    personMoves({ ...OPENED, zoom: 1.5 })
    await frames()
    expect(camera.fit).not.toHaveBeenCalled()
  })

  it('asks nothing where the camera is placed and the example opens on no view of its own', async () => {
    const page = await load()
    act(() => page.useDoc.setState({ doc: { ...page.useDoc.getState().doc, views: [] } }))
    const { camera, frames } = await stage()
    await frames()
    expect(camera.fit).not.toHaveBeenCalled()
  })

  it('asks nothing of the camera where another drawing takes the card away: that one is the stage\'s to frame', async () => {
    const page = await load()
    const { camera, framed } = await stage()
    await framed()
    // As the store puts another document on the stage: another id, and nothing for undo to take back, anew.
    act(() => page.useDoc.setState({ doc: { ...page.useDoc.getState().doc, id: 'd_other' }, past: [], future: [] }))
    expect([page.offer(), camera.setPose.mock.calls, camera.panBy.mock.calls]).toEqual([null, [], []])
  })

  it('asks nothing of the camera after an edit in a diagram inside a shape that was opened since', async () => {
    const page = await load()
    const { camera, framed } = await stage()
    await framed()
    act(() => page.useDoc.setState({ doc: { ...page.useDoc.getState().doc, openDiagramId: 'g_inside' } }))
    edit(page)
    expect([page.offer(), camera.setPose.mock.calls, camera.panBy.mock.calls]).toEqual([null, [], []])
  })

  it('leaves the view of a diagram inside a shape alone, where one was opened since', async () => {
    const page = await load()
    const { camera, framed } = await stage()
    await framed()
    act(() => page.useDoc.setState({ doc: { ...page.useDoc.getState().doc, openDiagramId: 'g_inside' } }))
    await page.press('notNow')
    expect(camera.setPose).not.toHaveBeenCalled()
  })

  it('asks nothing where the card goes before the view the example opens on has landed', async () => {
    const page = await load()
    const { camera, frames } = await stage()
    await page.press('notNow')
    await frames()
    expect([camera.fit.mock.calls, camera.setPose.mock.calls]).toEqual([[], []])
  })

  it('asks nothing where the card goes while the camera comes to rest on that view', async () => {
    const page = await load()
    const { camera, frames, restsAfter } = await stage()
    restsAfter(400)
    await frames(3)
    await page.press('notNow')
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 500))
    })
    expect([camera.fit.mock.calls, camera.setPose.mock.calls]).toEqual([[], []])
  })

  it('frames when the card comes back, where it left the page before it could ask: its one chance is not spent', async () => {
    const page = await load()
    act(() => page.useUI.setState({ appMode: 'basic' }))
    const { frames, framed } = await stage()
    await frames(3)
    act(() => page.useUI.setState({ appMode: 'factory' }))
    await framed()
  })

  it('frames when the card comes back, where it left the page while the camera came to rest: its one chance is not spent', async () => {
    const page = await load()
    const { camera, frames, framed, restsAfter } = await stage()
    restsAfter(400)
    await frames(3)
    act(() => page.useUI.setState({ appMode: 'basic' }))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 500))
    })
    expect(camera.fit).not.toHaveBeenCalled()
    restsAfter(0)
    act(() => page.useUI.setState({ appMode: 'factory' }))
    await framed()
  })

  it('puts the pose back when the card leaves the page for Basic: Basic is as a first run has it', async () => {
    const page = await load()
    const { camera, framed } = await stage()
    await framed()
    act(() => page.useUI.setState({ appMode: 'basic' }))
    expect(camera.setPose.mock.calls).toEqual([[OPENED, { animate: true }]])
  })

  it('frames once in a page load: not again when the card is back from Basic', async () => {
    const page = await load()
    const { camera, framed, frames } = await stage()
    await framed()
    act(() => page.useUI.setState({ appMode: 'basic' }))
    act(() => page.useUI.setState({ appMode: 'factory' }))
    await frames()
    expect(camera.fit).toHaveBeenCalledTimes(1)
  })
})
