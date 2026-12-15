import { afterEach, describe, expect, it, vi } from 'vitest'

/** A fresh copy of the store, as a page load would make it, over the given storage. */
async function load(storage: unknown) {
  vi.resetModules()
  vi.stubGlobal('localStorage', storage)
  const { useUI } = await import('./uiStore')
  return () => useUI.getState()
}

function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial))
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('toasts', () => {
  it('does not say the same thing twice while it is still up, and keeps it up for as long again', async () => {
    vi.useFakeTimers()
    try {
      const ui = await load(memoryStorage())
      ui().toast('Connect some shapes first.')
      vi.advanceTimersByTime(3000)
      ui().toast('Connect some shapes first.')
      ui().toast('Connect some shapes first.')
      expect(ui().toasts.map((t) => t.message)).toEqual(['Connect some shapes first.'])
      // it would have gone at 3200 ms; said again at 3000, it stays until 6200
      vi.advanceTimersByTime(3000)
      expect(ui().toasts).toHaveLength(1)
      vi.advanceTimersByTime(300)
      expect(ui().toasts).toHaveLength(0)
      // once it is gone it can be said again
      ui().toast('Connect some shapes first.')
      expect(ui().toasts).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps different messages, and the same words in another tone, apart', async () => {
    vi.useFakeTimers()
    try {
      const ui = await load(memoryStorage())
      ui().toast('Saved.')
      ui().toast('Saved.', 'success')
      ui().toast('Exported.')
      expect(ui().toasts.map((t) => `${t.tone}: ${t.message}`)).toEqual(['info: Saved.', 'success: Saved.', 'info: Exported.'])
      const first = ui().toasts[0].id
      ui().dismissToast(first)
      expect(ui().toasts).toHaveLength(2)
      vi.advanceTimersByTime(7000)
      expect(ui().toasts).toHaveLength(0)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('viewing switches remembered across reloads', () => {
  it('starts with the fade on and reveal off when nothing was saved', async () => {
    const ui = await load(memoryStorage())
    expect(ui().dive).toBe(true)
    expect(ui().reveal).toBe(false)
  })

  it('remembers the fade and reveal the way the user set them', async () => {
    const storage = memoryStorage()
    const ui = await load(storage)
    ui().setDive(false)
    ui().setReveal(true)
    const again = await load(storage)
    expect(again().dive).toBe(false)
    expect(again().reveal).toBe(true)
    again().setDive(true)
    again().setReveal(false)
    const third = await load(storage)
    expect(third().dive).toBe(true)
    expect(third().reveal).toBe(false)
  })

  it('ignores a saved value it does not understand', async () => {
    const ui = await load(memoryStorage({ 'superglass.dive': 'maybe', 'superglass.reveal': '' }))
    expect(ui().dive).toBe(true)
    expect(ui().reveal).toBe(false)
  })

  it('does not remember what an export switches for its own pictures', async () => {
    const storage = memoryStorage()
    const ui = await load(storage)
    ui().setDive(false)
    ui().setExporting(true)
    ui().setDive(true)
    ui().setReveal(true)
    expect(ui().dive).toBe(true)
    const again = await load(storage)
    expect(again().dive).toBe(false)
    expect(again().reveal).toBe(false)
  })

  it('does not remember show only or the side panel tab', async () => {
    const storage = memoryStorage()
    const ui = await load(storage)
    ui().showOnly(['n_1'])
    ui().setSidePanel('agent')
    expect([...storage.items.keys()]).toEqual([])
    const again = await load(storage)
    expect(again().shownNodeIds).toBeNull()
    expect(again().sidePanel).toBe('design')
  })

  it('works when storage is missing or refuses', async () => {
    const none = await load(undefined)
    none().setDive(false)
    expect(none().dive).toBe(false)

    const refusing = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    }
    const ui = await load(refusing)
    expect(ui().dive).toBe(true)
    expect(ui().reveal).toBe(false)
    ui().setReveal(true)
    ui().setDive(false)
    expect(ui().reveal).toBe(true)
    expect(ui().dive).toBe(false)
  })
})

describe('an armed shape', () => {
  it('carries "keep" for as long as it is armed, and lets go of it with the tool', async () => {
    const ui = await load(memoryStorage())
    ui().startPlacing({ concept: 'agent', keep: true })
    expect(ui().tool).toBe('place')
    expect(ui().placing).toEqual({ concept: 'agent', keep: true })
    // picking the same tool again changes nothing; any other tool ends it
    ui().setTool('place')
    expect(ui().placing?.keep).toBe(true)
    ui().setTool('select')
    expect(ui().placing).toBeNull()
    // armed without it, the spec is as it always was
    ui().startPlacing({ kind: 'box' })
    expect(ui().placing).toEqual({ kind: 'box' })
  })
})

describe('the lens (docs/design/ai-factory-spec.md, 2.7 and 5.1)', () => {
  it('has every lens, in the order 9 steps through them', async () => {
    vi.resetModules()
    const { FACTORY_LENSES } = await import('./uiStore')
    expect(FACTORY_LENSES).toEqual(['none', 'setup', 'by', 'memory', 'unattended', 'record', 'people', 'waiting', 'load', 'cost', 'time', 'outcomes', 'teams'])
  })

  it('starts each view on its own: Build and Story on nothing, Simulate on waiting, Observe on time, Bottleneck on waiting', async () => {
    const ui = await load(memoryStorage())
    expect(ui().lens).toEqual({ build: 'none', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' })
  })

  it('is set for the open view alone, and each view keeps its own', async () => {
    const ui = await load(memoryStorage())
    ui().setFactoryView('build')
    ui().setLens('memory')
    expect(ui().lens).toEqual({ build: 'memory', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' })
    ui().setFactoryView('observe')
    ui().setLens('people')
    expect(ui().lens).toEqual({ build: 'memory', story: 'none', simulate: 'waiting', observe: 'people', bottleneck: 'waiting', movie: 'none', phases: 'none' })
    ui().setFactoryView('build')
    expect(ui().lens.build).toBe('memory')
    // the lens that is on already changes nothing: nobody who follows the store is told
    const before = ui().lens
    ui().setLens('memory')
    expect(ui().lens).toBe(before)
  })

  it('is not remembered across reloads', async () => {
    const storage = memoryStorage()
    const ui = await load(storage)
    ui().setFactoryView('simulate')
    ui().setLens('cost')
    expect([...storage.items.keys()]).toEqual(['superglass.factoryView'])
    const again = await load(storage)
    expect(again().lens.simulate).toBe('waiting')
  })
})

describe('presenting (2.8)', () => {
  it('starts off, is turned on and off, and is not remembered', async () => {
    const storage = memoryStorage()
    const ui = await load(storage)
    expect(ui().presenting).toBe(false)
    ui().setPresenting(true)
    expect(ui().presenting).toBe(true)
    ui().setPresenting(false)
    expect(ui().presenting).toBe(false)
    ui().setPresenting(true)
    expect([...storage.items.keys()]).toEqual([])
    const again = await load(storage)
    expect(again().presenting).toBe(false)
  })
})

describe('who holds "show only" (5.1, 6.6)', () => {
  it('is a person unless a story says so, and nobody while everything is shown', async () => {
    const ui = await load(memoryStorage())
    expect(ui().shownBy).toBeNull()
    // every caller there was before the second argument goes on as it was
    ui().showOnly(['n_1', 'n_2', 'n_1'])
    expect(ui().shownNodeIds).toEqual(['n_1', 'n_2'])
    expect(ui().shownBy).toBe('person')
    ui().showOnly(['n_3'], 'story')
    expect(ui().shownNodeIds).toEqual(['n_3'])
    expect(ui().shownBy).toBe('story')
    ui().showOnly(['n_3'], 'person')
    expect(ui().shownBy).toBe('person')
  })

  it('shows everything for null or an empty list, whoever held the set, and then nobody holds it', async () => {
    const ui = await load(memoryStorage())
    ui().showOnly(['n_1'], 'story')
    ui().showOnly(null)
    expect(ui().shownNodeIds).toBeNull()
    expect(ui().shownBy).toBeNull()
    ui().showOnly(['n_1'])
    ui().showOnly([])
    expect(ui().shownNodeIds).toBeNull()
    expect(ui().shownBy).toBeNull()
    // "by" with nothing to show holds nothing
    ui().showOnly(null, 'story')
    expect(ui().shownBy).toBeNull()
    ui().showOnly([], 'story')
    expect(ui().shownBy).toBeNull()
  })
})

describe('each view’s dock, and what the browser keeps of it (2.9)', () => {
  const kept = (storage: ReturnType<typeof memoryStorage>) => JSON.parse(storage.items.get('superglass.dock.2') ?? 'null')
  const closed = { open: false, height: 240 }

  it('keeps only the dock that was changed: the other views have had nothing chosen for them', async () => {
    const storage = memoryStorage()
    const ui = await load(storage)
    ui().setFactoryView('simulate')
    expect(kept(storage)).toBeNull()
    ui().setDock({ open: true })
    expect(kept(storage)).toEqual({ simulate: { open: true, height: 240 } })
    ui().setFactoryView('observe')
    ui().setDock({ height: 300.4 })
    expect(kept(storage)).toEqual({ simulate: { open: true, height: 240 }, observe: { open: false, height: 300 } })
    // A change that changes nothing keeps nothing new.
    ui().setFactoryView('build')
    ui().setDock({ open: false })
    expect(Object.keys(kept(storage))).toEqual(['simulate', 'observe'])
  })

  it('goes on keeping what it kept when the page loaded, and reads it back the same way', async () => {
    const storage = memoryStorage({ 'superglass.dock.2': JSON.stringify({ story: { open: true, height: 180 }, build: 'nonsense' }) })
    const ui = await load(storage)
    expect(ui().dock.story).toEqual({ open: true, height: 180 })
    // No entry, or one that is not a dock: closed, at the standard height, until its view says how it starts.
    expect(ui().dock.build).toEqual({ open: false, height: 240 })
    ui().setFactoryView('observe')
    ui().setDock({ open: true })
    expect(kept(storage)).toEqual({ story: { open: true, height: 180 }, observe: { open: true, height: 240 } })
    const again = await load(storage)
    expect(again().dock).toEqual({
      build: { open: false, height: 240 },
      story: { open: true, height: 180 },
      simulate: { open: false, height: 240 },
      observe: { open: true, height: 240 },
      bottleneck: { open: false, height: 240 },
      movie: { open: false, height: 240 },
      phases: { open: false, height: 240 },
    })
  })

  /*
   * What the first wave's app kept of the docks, under a key of its own, without a person choosing anything
   * (read from that app at 1280 x 720 on 23 November): all four views the moment it loaded, and each view's own
   * start of then once every view had been opened. Neither is a choice, and this build keeps its docks under
   * `superglass.dock.2`. That app spelled its key with the word before today's; here the record lies under
   * today's word, and the door treats every word alike (src/store/wordInUse.test.ts).
   */
  it.each([
    [
      'the moment it loaded',
      { build: { open: false, height: 200 }, story: { open: false, height: 240 }, simulate: { open: false, height: 240 }, observe: { open: false, height: 240 } },
    ],
    [
      'once every view had been opened',
      { build: { open: false, height: 200 }, story: { open: true, height: 132 }, simulate: { open: false, height: 160 }, observe: { open: true, height: 200 } },
    ],
  ])('takes nothing of what the first wave’s app kept of the docks %s, and leaves it as it was found', async (_when, record) => {
    const firstWave = JSON.stringify(record)
    const storage = memoryStorage({ 'superglass.dock': firstWave })
    const ui = await load(storage)
    // Nothing is kept for any view: closed, at the standard height, until its view says how it starts.
    expect(ui().dock).toEqual({ build: closed, story: closed, simulate: closed, observe: closed, bottleneck: closed, movie: closed, phases: closed })
    expect(kept(storage)).toBeNull()
    // A choice made here is kept under this build's own key, for the view it was made in and no other…
    ui().setFactoryView('observe')
    ui().setDock({ open: true, height: 300 })
    expect(kept(storage)).toEqual({ observe: { open: true, height: 300 } })
    // …and is read again after a reload, where the other views still have nothing chosen for them.
    const again = await load(storage)
    expect(again().dock).toEqual({ build: closed, story: closed, simulate: closed, observe: { open: true, height: 300 }, bottleneck: closed, movie: closed, phases: closed })
    again().setDock({ open: false })
    expect(kept(storage)).toEqual({ observe: { open: false, height: 300 } })
    // The first wave's record is where it was and as it was: that app may still be opened in this browser.
    expect(storage.items.get('superglass.dock')).toBe(firstWave)
    expect([...storage.items.keys()].sort()).toEqual(['superglass.dock', 'superglass.dock.2', 'superglass.factoryView'])
  })

  it('puts every view’s dock back as a fresh window has it and keeps none of them: a reload starts them the same way', async () => {
    const storage = memoryStorage({ 'superglass.dock.2': JSON.stringify({ build: { open: true, height: 180 }, simulate: { open: true, height: 300 } }) })
    const ui = await load(storage)
    const starts = { build: closed, story: closed, simulate: closed, observe: { open: true, height: 200 }, bottleneck: closed, movie: closed, phases: closed }
    ui().putDocksBack(starts)
    expect(ui().dock).toEqual(starts)
    expect(kept(storage)).toEqual({})
    // Nothing is chosen for any view: each dock is closed at the standard height until its view says how it starts.
    const again = await load(storage)
    expect(Object.values(again().dock)).toEqual([closed, closed, closed, closed, closed, closed, closed])
  })

  it('a start that is written past `setDock` is not kept when another view’s dock is changed', async () => {
    const storage = memoryStorage()
    const ui = await load(storage)
    const { useUI } = await import('./uiStore')
    // What the shell does for a view nobody has chosen for: the view's own start, straight into the store.
    useUI.setState({ dock: { ...ui().dock, simulate: { open: true, height: 160 } } })
    ui().setFactoryView('build')
    ui().setDock({ open: true })
    expect(kept(storage)).toEqual({ build: { open: true, height: 240 } })
    expect(ui().dock.simulate).toEqual({ open: true, height: 160 })
  })

  it('works when storage refuses', async () => {
    const ui = await load({
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    })
    ui().setDock({ open: true })
    expect(ui().dock.build.open).toBe(true)
  })
})

describe('the views of the AI factory', () => {
  it('are five in the order of their tabs, Bottleneck last, and the one this browser kept is read back', async () => {
    const { FACTORY_VIEWS } = await import('./uiStore')
    expect(FACTORY_VIEWS).toEqual(['build', 'story', 'simulate', 'observe', 'bottleneck', 'movie', 'phases'])
    // The store keeps what it was told. Whether that view can be the open one is the shell's to say: while
    // Bottleneck has no card, Build opens in its place (src/ui/factory/lifecycle.ts).
    const ui = await load(memoryStorage({ 'superglass.factoryView': 'bottleneck' }))
    expect(ui().factoryView).toBe('bottleneck')
    expect(ui().lens.bottleneck).toBe('waiting')
    expect(ui().dock.bottleneck).toEqual({ open: false, height: 240 })
  })
})

describe('what work waits for: the switch, and what the card of a wait shows for', () => {
  it('is on at first, and what a person chose is kept in this browser under superglass.waits', async () => {
    const storage = memoryStorage()
    const ui = await load(storage)
    expect(ui().waits).toBe(true)
    expect(storage.items.has('superglass.waits')).toBe(false)
    ui().setWaits(false)
    expect(ui().waits).toBe(false)
    expect(storage.items.get('superglass.waits')).toBe('off')
    const again = await load(storage)
    expect(again().waits).toBe(false)
    again().setWaits(true)
    expect(storage.items.get('superglass.waits')).toBe('on')
    expect((await load(storage))().waits).toBe(true)
  })

  it('takes anything else that is kept there as never chosen, and works when storage refuses', async () => {
    expect((await load(memoryStorage({ 'superglass.waits': 'nonsense' })))().waits).toBe(true)
    const ui = await load({
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    })
    expect(ui().waits).toBe(true)
    ui().setWaits(false)
    expect(ui().waits).toBe(false)
  })

  it('shows no card at first: a card says what it shows for when it shows, and clears it when it goes', async () => {
    const ui = await load(memoryStorage())
    expect(ui().waitCard).toBeNull()
    ui().setWaitCard({ node: 'reviewer' })
    expect(ui().waitCard).toEqual({ node: 'reviewer' })
    // The same thing said again changes nothing: whoever reads the store is not told twice.
    const before = ui().waitCard
    ui().setWaitCard({ node: 'reviewer' })
    expect(ui().waitCard).toBe(before)
    // A connector and a shape of one id are two things, and so is a piece of work.
    ui().setWaitCard({ edge: 'reviewer' })
    expect(ui().waitCard).toEqual({ edge: 'reviewer' })
    ui().setWaitCard({ item: 12 })
    expect(ui().waitCard).toEqual({ item: 12 })
    ui().setWaitCard(null)
    expect(ui().waitCard).toBeNull()
  })

  it('keeps nothing of the card in the browser', async () => {
    const storage = memoryStorage()
    const ui = await load(storage)
    ui().setWaitCard({ node: 'a' })
    ui().setWaitCard(null)
    expect([...storage.items.keys()]).toEqual([])
  })
})

describe('each view’s dock while the simple UI (UI-v2) is in use: nothing of it is kept in the browser', () => {
  const KEPT = JSON.stringify({ build: { open: true, height: 180 } })
  const closed = { open: false, height: 240 }
  const starts = { build: closed, story: closed, simulate: closed, observe: { open: true, height: 200 }, bottleneck: closed, movie: closed, phases: closed }
  /** The store over what the browser keeps, with the interface in use as the page's start lays it. */
  async function loadIn(shell: 'lean' | null, storage: ReturnType<typeof memoryStorage>) {
    const ui = await load(storage)
    const { startShell } = await import('./shellChoice')
    startShell(shell)
    return { ui, startShell }
  }

  it('a dock that is changed changes in the store, and what the browser keeps stays to the letter, also where it kept nothing', async () => {
    for (const before of [KEPT, undefined]) {
      const storage = memoryStorage(before === undefined ? {} : { 'superglass.dock.2': before })
      const { ui } = await loadIn('lean', storage)
      ui().setFactoryView('simulate')
      ui().setDock({ open: true, height: 300 })
      expect(ui().dock.simulate).toEqual({ open: true, height: 300 })
      expect(storage.items.get('superglass.dock.2')).toBe(before)
    }
  })

  it('“putDocksBack” lays the starts and empties nothing of what the browser keeps', async () => {
    const storage = memoryStorage({ 'superglass.dock.2': KEPT })
    const { ui } = await loadIn('lean', storage)
    ui().putDocksBack(starts)
    expect(ui().dock).toEqual(starts)
    expect(storage.items.get('superglass.dock.2')).toBe(KEPT)
  })

  it('with the classic UI in use again both keep as they always did (a guard)', async () => {
    const storage = memoryStorage({ 'superglass.dock.2': KEPT })
    const { ui, startShell } = await loadIn('lean', storage)
    startShell(null)
    ui().setFactoryView('simulate')
    ui().setDock({ open: true })
    expect(JSON.parse(storage.items.get('superglass.dock.2')!)).toEqual({ build: { open: true, height: 180 }, simulate: { open: true, height: 240 } })
    ui().putDocksBack(starts)
    expect(storage.items.get('superglass.dock.2')).toBe('{}')
  })
})

describe('who hid a layer here', () => {
  it('knows which of the hidden layers the person hid, and takes every other for an agent’s', async () => {
    const { hiddenByPerson } = await import('./uiStore')
    const ui = await load(memoryStorage())
    ui().setLayersAside(['data', 'tools', 'people'], ['tools', 'gone'])
    expect(ui().asideLayerIds).toEqual(['data', 'tools', 'people'])
    expect(hiddenByPerson(ui())).toEqual(['tools'])
  })

  it('takes a set that was laid past the writer for agents’ layers alone', async () => {
    const { useUI, hiddenByPerson } = await import('./uiStore')
    useUI.getState().setLayersAside(['data', 'tools'], ['tools'])
    useUI.setState({ asideLayerIds: ['tools'] })
    expect(hiddenByPerson(useUI.getState())).toEqual([])
  })

  it('brings every layer back for an empty list, whoever hid it, and keeps nothing of who hid', async () => {
    const { hiddenByPerson } = await import('./uiStore')
    const storage = memoryStorage()
    const ui = await load(storage)
    ui().setLayersAside(['data', 'tools'], ['tools'])
    ui().setLayersAside([])
    expect(ui().asideLayerIds).toEqual([])
    ui().setLayersAside(['tools'])
    expect(hiddenByPerson(ui())).toEqual([])
    expect([...storage.items.values()].join(' ')).not.toContain('tools')
  })
})
