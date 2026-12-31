// @vitest-environment jsdom
import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { registerCommands } from '../../commands/registry'
import { phasesOf } from '../../model/phases'
import { useUI, withView } from '../../store/uiStore'
import { exampleCards, exampleTabs, loadThumbnails } from './catalog'
import { card, cards, dialog, dialogOnAPage, doc, focused, inFront, open, press, show, shown, tabs } from './ExamplesDialog.testkit'

/** The tabs and the cards of the examples browser, on the kit's page. Its search has a file of its own. */

const FACTORIES = ['agent-platform-2027', 'ticket-to-pull-request', 'review-bottleneck', 'emails-filtered', 'alarm-at-night', 'agentcore-on-aws', 'ticket-in-three-phases', 'built-the-old-way', 'built-the-fast-lane']

/** The cards under the tab "AI factories": four rows of three, the one to finish last. */
const AI_FACTORIES = [...FACTORIES, 'factory-pack', 'ai-software-factory', 'line-to-finish']

/** The cards of "Start here": the first example of each kind that is marked for it, then the blank diagram. */
const START_HERE = ['agent-platform-2027', 'layered-system', 'event-pipeline', 'workflow-3d', 'release-in-steps', 'blank']

const tabStops = () => cards().filter((c) => c.tabIndex === 0).map((c) => c.getAttribute('data-example'))

dialogOnAPage()

describe('ExamplesDialog', () => {
  it('is not there until the examples dialog is asked for', () => {
    expect(dialog()).toBeNull()
    open()
    expect(dialog()).not.toBeNull()
    expect(dialog()?.textContent).toContain('Examples')
  })

  it('opens on “Start here”: the first example of each kind that is marked for it, its kind said before its facts, then a blank diagram', () => {
    open()
    expect(tabs().map((tab) => [tab.textContent, tab.getAttribute('aria-selected')])).toEqual([
      ['Start here', 'true'],
      ['AI factories', 'false'],
      ['Factory specs', 'false'],
      ['Loop engineering', 'false'],
      ['Architecture', 'false'],
      ['C4', 'false'],
      ['Cloud', 'false'],
      ['Network', 'false'],
      ['Data', 'false'],
      ['Security', 'false'],
      ['Process', 'false'],
      ['Operations', 'false'],
      ['Sankey', 'false'],
      ['Patterns', 'false'],
    ])
    expect(shown()).toEqual(START_HERE)
    expect(card('agent-platform-2027').querySelector('.ex-card__meta')?.textContent).toMatch(/^AI factories\. 8 layers, \d+ shapes$/)
    expect(card('layered-system').querySelector('.ex-card__meta')?.textContent).toMatch(/^Architecture\. 3 layers, \d+ shapes$/)
    expect(card('event-pipeline').querySelector('.ex-card__meta')?.textContent).toMatch(/^Data\. 2 layers, \d+ shapes$/)
    expect(card('workflow-3d').querySelector('.ex-card__meta')?.textContent).toBe('Process. 3 layers, 20 shapes, 3 diagrams inside')
    expect(card('release-in-steps').querySelector('.ex-card__meta')?.textContent).toBe('Operations. 4 phases, 1 layer, 12 shapes')
    expect(card('blank').querySelector('.ex-card__name')?.textContent).toBe('Blank diagram')
    // An empty sheet has nothing to count and is of no kind: the blank card has no line of facts.
    expect(card('blank').querySelector('.ex-card__meta')).toBeNull()
  })

  it('shows every example under the tab of its kind, with its name, its sentence and its facts', () => {
    open()
    show('AI factories')
    expect(shown()).toEqual(AI_FACTORIES)
    const ticket = card('ticket-to-pull-request')
    expect(ticket.querySelector('.ex-card__name')?.textContent).toBe('Ticket to merged pull request')
    expect(ticket.querySelector('.ex-card__desc')?.textContent).toMatch(/^One ticket becomes a merged pull request/)
    expect(ticket.querySelector('.ex-card__meta')?.textContent).toBe('3 layers, 13 shapes')
    expect(card('agent-platform-2027').querySelector('.ex-card__meta')?.textContent).toMatch(/^8 layers, \d+ shapes$/)
    const factory = card('ai-software-factory')
    expect(factory.querySelector('.ex-card__name')?.textContent).toBe('AI software factory')
    expect(factory.querySelector('.ex-card__desc')?.textContent).toMatch(/^Four layers of an AI software factory/)
    expect(factory.querySelector('.ex-card__meta')?.textContent).toBe('4 layers, 42 shapes, 3 diagrams inside')
    // The example made with gaps says what it is and what to do with it.
    const toFinish = card('line-to-finish')
    expect(toFinish.querySelector('.ex-card__name')?.textContent).toBe('A line to finish')
    expect(toFinish.querySelector('.ex-card__desc')?.textContent).toBe('A ticket line with three things left to fix. Open the panel under the drawing and fix them.')
    expect(toFinish.querySelector('.ex-card__meta')?.textContent).toBe('1 layer, 11 shapes')
    for (const id of AI_FACTORIES) expect(card(id).querySelector('.ex-card__meta')?.textContent, id).toMatch(/shapes/)

    show('Process')
    expect(shown()).toEqual(['workflow-3d', 'dev-workflow', 'whiteboard-workflow'])
    const first = card('workflow-3d')
    expect(first.querySelector('.ex-card__name')?.textContent).toBe('Delivery workflow in layers')
    expect(first.querySelector('.ex-card__desc')?.textContent).toMatch(/^From a production issue/)
    expect(first.querySelector('.ex-card__meta')?.textContent).toBe('3 layers, 20 shapes, 3 diagrams inside')
    // The drawing the workflow started as has a card of its own.
    const whiteboard = card('whiteboard-workflow')
    expect(whiteboard.querySelector('.ex-card__name')?.textContent).toBe('Delivery workflow, as drawn on the whiteboard')
    expect(whiteboard.querySelector('.ex-card__meta')?.textContent).toBe('3 layers, 25 shapes, 3 diagrams inside')

    show('Architecture')
    expect(shown()).toEqual(['layered-system', 'bike-share-at-night'])
    const night = card('bike-share-at-night')
    expect(night.querySelector('.ex-card__name')?.textContent).toBe('A bike share at night')
    expect(night.querySelector('.ex-card__desc')?.textContent).toBe('The jobs a bike share runs at night, in the drawing look Dark, with lines that glow, icons in one colour and a title in the monospace font.')
    expect(night.querySelector('.ex-card__meta')?.textContent).toBe('1 layer, 11 shapes')
    show('Data')
    expect(shown()).toEqual(['event-pipeline', 'when-an-event-fails', 'recordings-to-tables', 'apps-to-warehouse'])
  })

  it('shows the release rolled out in steps under “Operations”, its four phases said first of its facts', () => {
    open()
    show('Operations')
    expect(shown()).toEqual(['release-in-steps', 'watched-service-in-layers'])
    const release = card('release-in-steps')
    expect(release.querySelector('.ex-card__name')?.textContent).toBe('A release, rolled out in steps')
    expect(release.querySelector('.ex-card__desc')?.textContent).toBe('A new version takes over from the old one in phases: one server first, then half of them, then all.')
    expect(release.querySelector('.ex-card__meta')?.textContent).toBe('4 phases, 1 layer, 12 shapes')
  })

  it('shows the watched service in layers second under “Operations”, and not on “Start here”, its two layers said first of its facts', () => {
    open()
    expect(shown()).not.toContain('watched-service-in-layers')
    show('Operations')
    const service = card('watched-service-in-layers')
    expect(service.querySelector('.ex-card__name')?.textContent).toBe('A watched service in layers')
    expect(service.querySelector('.ex-card__desc')?.textContent).toBe('A rentals service on two layers: dotted lines lead down from two checks to the load balancer and the server, none to the database.')
    expect(service.querySelector('.ex-card__meta')?.textContent).toBe('2 layers, 7 shapes')
  })

  it('shows the booking site from one server to two regions under “Cloud” alone, before the move to the cloud, and not on “Start here”, its three phases said first of its facts', () => {
    open()
    expect(shown()).not.toContain('one-server-to-two-regions')
    show('Cloud')
    expect(shown()).toEqual(['one-server-to-two-regions', 'moving-to-the-cloud', 'booking-site-in-layers'])
    const site = card('one-server-to-two-regions')
    expect(site.querySelector('.ex-card__name')?.textContent).toBe('From one server to two regions')
    expect(site.querySelector('.ex-card__desc')?.textContent).toBe("A bike share's booking site in the cloud grows in three phases: one server, then a load balancer and two servers, then a second region.")
    expect(site.querySelector('.ex-card__meta')?.textContent).toBe('3 phases, 1 layer, 19 shapes')
  })

  it('shows the booking site in layers third under “Cloud”, and not on “Start here”, its two layers said first of its facts', () => {
    open()
    expect(shown()).not.toContain('booking-site-in-layers')
    show('Cloud')
    const site = card('booking-site-in-layers')
    expect(site.querySelector('.ex-card__name')?.textContent).toBe('A booking site in layers')
    expect(site.querySelector('.ex-card__desc')?.textContent).toBe('A booking site in the cloud on two layers: dotted lines lead down from the site to a server in each of two zones, and from its bookings to a database in only one of them.')
    expect(site.querySelector('.ex-card__meta')?.textContent).toBe('2 layers, 9 shapes')
  })

  it('shows the bike stations on the network under “Network” alone, and not on “Start here”, its three phases said first of its facts', () => {
    open()
    expect(shown()).not.toContain('stations-on-the-network')
    show('Network')
    expect(shown()).toEqual(['stations-on-the-network', 'office-network-in-layers'])
    const network = card('stations-on-the-network')
    expect(network.querySelector('.ex-card__name')?.textContent).toBe('Bike stations on the network')
    expect(network.querySelector('.ex-card__desc')?.textContent).toBe("A bike share's stations, depot and office on one network, in three phases: 4G only, then fibre, then a spare link.")
    expect(network.querySelector('.ex-card__meta')?.textContent).toBe('3 phases, 1 layer, 19 shapes')
  })

  it('shows the office network in layers second under “Network”, and not on “Start here”, its two layers said first of its facts', () => {
    open()
    expect(shown()).not.toContain('office-network-in-layers')
    show('Network')
    const office = card('office-network-in-layers')
    expect(office.querySelector('.ex-card__name')?.textContent).toBe('An office network in layers')
    expect(office.querySelector('.ex-card__desc')?.textContent).toBe('An office network on two layers: staff and guests are on separate networks above, and dotted lines lead down to the one Wi-Fi and switch they share.')
    expect(office.querySelector('.ex-card__meta')?.textContent).toBe('2 layers, 11 shapes')
  })

  it('shows the threats to a rider’s app under “Security”, with the same drawing in layers, the trust levels on storeys, the attack tree, the data flows, the ride request, the stolen access key, the ransomware, the data that leaves through a staff account and the six threats with their responses after it, and not on “Start here”, its two phases said first of its facts', () => {
    open()
    expect(shown()).not.toContain('threats-and-fixes')
    show('Security')
    expect(shown()).toEqual(['threats-and-fixes', 'threats-in-layers', 'threats-by-trust', 'attack-tree', 'data-flows', 'ride-request', 'stolen-access-key', 'ransomware-in-a-cloud-account', 'data-leaves-through-a-staff-account', 'six-threats-and-responses'])
    const layered = card('threats-in-layers')
    expect(layered.querySelector('.ex-card__name')?.textContent).toBe("Threats to a rider's app, in layers")
    expect(layered.querySelector('.ex-card__desc')?.textContent).toBe('The same threat model on two layers, the bike share below and what was found above: in 3D each warning points down at what it strikes.')
    expect(layered.querySelector('.ex-card__meta')?.textContent).toBe('2 phases, 2 layers, 16 shapes')
    const threats = card('threats-and-fixes')
    expect(threats.querySelector('.ex-card__name')?.textContent).toBe("Threats to a rider's app, and the fixes")
    expect(threats.querySelector('.ex-card__desc')?.textContent).toBe("A threat model of a bike share: two trust boundaries, four security threats as they were found, and the same drawing once they are fixed.")
    expect(threats.querySelector('.ex-card__meta')?.textContent).toBe('2 phases, 1 layer, 16 shapes')
  })

  it('lists the showcase of the software factory pack as "Shape pack", and leaves out what is only for developers', () => {
    open()
    show('AI factories')
    const pack = card('factory-pack')
    expect(pack.querySelector('.ex-card__name')?.textContent).toBe('Shape pack')
    expect(pack.querySelector('.ex-card__desc')?.textContent).toMatch(/^Every shape of the software factory pack/)
    expect(pack.querySelector('.ex-card__meta')?.textContent).toMatch(/^1 layer, \d+ shapes$/)
    expect(card('art-test')).toBeNull()
  })

  it('draws the cards of the tab in front alone, under no heading, as one group named by its tab', () => {
    open()
    for (const tab of exampleTabs()) {
      show(tab.name)
      expect(shown(), tab.name).toEqual(tab.cards.map((c) => c.id))
      // A card of “Start here” that is also under its kind’s tab is on the page once: the other tab is not drawn.
      const groups = [...document.querySelectorAll('.ex-grid')]
      expect(groups.map((group) => [group.getAttribute('role'), group.getAttribute('aria-label')]), tab.name).toEqual([['group', tab.name]])
    }
    expect(dialog()?.querySelectorAll('h3')).toHaveLength(0)
  })

  it('lists only examples a person would open: the diagrams kept for tests have no card under any tab', () => {
    open()
    for (const tab of exampleTabs()) {
      show(tab.name)
      for (const id of ['tiny', 'kitchen', 'art-test']) expect(card(id), `${id} under ${tab.name}`).toBeNull()
      // Every card is a full one, with a sentence about the diagram.
      for (const each of cards()) expect(each.querySelector('.ex-card__desc')?.textContent, each.getAttribute('data-example')!).toMatch(/\.$/)
    }
    expect(dialog()?.textContent).not.toContain('For testing')
  })

  it('pictures every example once the thumbnails are drawn, on the background of its own diagram', async () => {
    open()
    await act(async () => {
      await loadThumbnails()
    })
    for (const tab of exampleTabs()) {
      show(tab.name)
      for (const each of tab.cards) {
        expect(card(each.id).querySelector('.ex-card__thumb > svg') !== null, `${each.id} under ${tab.name}`).toBe(each.id !== 'blank')
      }
    }
    const thumb = (id: string) => card(id).querySelector<HTMLElement>('.ex-card__thumb')!
    show('Process')
    expect(thumb('workflow-3d').style.getPropertyValue('--ex-thumb-bg')).toBe('#f3f5f9')
    // The pictures are decoration: the card's text names it.
    expect(thumb('workflow-3d').getAttribute('aria-hidden')).toBe('true')
    show('AI factories')
    for (const id of FACTORIES) expect(thumb(id).style.getPropertyValue('--ex-thumb-bg'), id).toBe('#0f2440')
    expect(thumb('ai-software-factory').style.getPropertyValue('--ex-thumb-bg')).toBe('#0f2440')
    show('Architecture')
    expect(thumb('layered-system').style.getPropertyValue('--ex-thumb-bg')).toBe('#0f2440')
  })

  it('pictures the blank diagram on the background it would start on: Paper in the light theme, Blueprint in the dark one', () => {
    const blankThumb = () => card('blank').querySelector<HTMLElement>('.ex-card__thumb')!
    const before = useUI.getState().theme
    try {
      act(() => useUI.setState({ theme: 'light' }))
      open()
      expect(blankThumb().style.getPropertyValue('--ex-thumb-bg')).toBe('#f3f5f9')
      // And the card opens what it shows.
      act(() => card('blank').click())
      expect(doc().settings.background).toBe('#f3f5f9')

      act(() => useUI.setState({ theme: 'dark' }))
      open()
      expect(blankThumb().style.getPropertyValue('--ex-thumb-bg')).toBe('#0f2440')
      act(() => card('blank').click())
      expect(doc().settings.background).toBe('#0f2440')
    } finally {
      act(() => useUI.setState({ theme: before }))
    }
  })

  it('puts the focus on the first example, and makes the grid a single Tab stop', () => {
    open()
    // The first card is the reference.
    expect(focused()).toBe('agent-platform-2027')
    expect(tabStops()).toEqual(['agent-platform-2027'])
    press('ArrowRight')
    expect(tabStops()).toEqual(['layered-system'])
  })

  it('keeps the tab chosen last in front while the page lives, with the keyboard on its first card as it opens', () => {
    open()
    show('Process')
    act(() => useUI.getState().openDialog(null))
    open()
    expect(inFront().textContent).toBe('Process')
    expect(focused()).toBe('workflow-3d')
  })

  it('makes the first card of a tab that comes in front its Tab stop, wherever the keyboard was before', () => {
    open()
    press('ArrowRight')
    press('ArrowRight')
    expect(focused()).toBe('event-pipeline')
    show('AI factories')
    expect(tabStops()).toEqual(['agent-platform-2027'])
    show('Start here')
    expect(tabStops()).toEqual(['agent-platform-2027'])
  })

  it('changes the tab by Left and Right on the strip and goes round: Left from “Start here” is Patterns', () => {
    open()
    act(() => inFront().focus())
    press('ArrowRight')
    expect(inFront().textContent).toBe('AI factories')
    expect(document.activeElement).toBe(inFront())
    expect(shown()).toEqual(AI_FACTORIES)
    press('ArrowLeft')
    press('ArrowLeft')
    expect(inFront().textContent).toBe('Patterns')
    expect(document.activeElement).toBe(inFront())
    expect(document.querySelectorAll('.ex-card[data-example]')).toHaveLength(0)
    press('ArrowRight')
    expect(inFront().textContent).toBe('Start here')
    expect(shown()).toEqual(START_HERE)
  })

  it('moves between the cards with the arrow keys, Home and End', () => {
    open()
    show('AI factories')
    // A press on a tab leaves the keyboard on the strip: Tab then goes to the tab's first card.
    act(() => card('agent-platform-2027').focus())
    press('ArrowRight')
    expect(focused()).toBe('ticket-to-pull-request')
    press('ArrowDown')
    expect(focused()).toBe('alarm-at-night')
    press('ArrowLeft')
    expect(focused()).toBe('emails-filtered')
    press('ArrowUp')
    expect(focused()).toBe('agent-platform-2027')
    // Down the second column to the last row, along it and back up.
    press('ArrowRight')
    press('ArrowDown')
    press('ArrowDown')
    expect(focused()).toBe('built-the-old-way')
    press('ArrowDown')
    expect(focused()).toBe('ai-software-factory')
    // That is the last row: Down goes no further.
    press('ArrowDown')
    expect(focused()).toBe('ai-software-factory')
    press('ArrowUp')
    expect(focused()).toBe('built-the-old-way')
    // The last card is the one to finish.
    press('End')
    expect(focused()).toBe('line-to-finish')
    press('ArrowRight')
    expect(focused()).toBe('line-to-finish')
    press('ArrowUp')
    expect(focused()).toBe('built-the-fast-lane')
    press('Home')
    expect(focused()).toBe('agent-platform-2027')
    press('ArrowLeft')
    expect(focused()).toBe('agent-platform-2027')
  })

  it('shows every card under one tab or another, and the arrow keys walk the cards of the tab in front from end to end and leave it by neither', () => {
    open()
    const all = new Set<string | null>()
    for (const tab of exampleTabs()) {
      show(tab.name)
      for (const id of shown()) all.add(id)
    }
    expect(all.size).toBe(exampleCards().length)

    show('AI factories')
    act(() => card('agent-platform-2027').focus())
    // Down the first column of its four rows, and no further.
    const down: Array<string | null | undefined> = [focused()]
    for (let i = 0; i < 4; i++) {
      press('ArrowDown')
      down.push(focused())
    }
    expect(down).toEqual(['agent-platform-2027', 'emails-filtered', 'ticket-in-three-phases', 'factory-pack', 'factory-pack'])
    // And back up the same way, to the reference.
    const up: Array<string | null | undefined> = []
    for (let i = 0; i < 4; i++) {
      press('ArrowUp')
      up.push(focused())
    }
    expect(up).toEqual(['ticket-in-three-phases', 'emails-filtered', 'agent-platform-2027', 'agent-platform-2027'])
    // Left and right run on through all twelve and stop at the ends.
    const along: Array<string | null | undefined> = [focused()]
    for (let i = 0; i < AI_FACTORIES.length; i++) {
      press('ArrowRight')
      along.push(focused())
    }
    expect(along).toEqual([...AI_FACTORIES, 'line-to-finish'])
    for (let i = 0; i < AI_FACTORIES.length; i++) press('ArrowLeft')
    expect(focused()).toBe('agent-platform-2027')
    expect(inFront().textContent).toBe('AI factories')
    // One card is the Tab stop the whole time: the one in focus.
    expect(tabStops()).toEqual(['agent-platform-2027'])
  })

  it('leaves the arrow keys alone when a modifier is held', () => {
    open()
    act(() => {
      card('agent-platform-2027').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true }))
    })
    expect(focused()).toBe('agent-platform-2027')
  })

  it('opens the chosen example, closes and says so', () => {
    open()
    act(() => card('layered-system').click())
    expect(doc().name).toBe('Layered system')
    expect(doc().nodes.n_mine).toBeUndefined()
    expect(useUI.getState().dialog).toBeNull()
    expect(dialog()).toBeNull()
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Opened Layered system'])
  })

  it('opens the release rolled out in steps from its card, for a person in Build: in the view “Phases”, on “Before”, and one message says so', () => {
    act(() => useUI.setState({ appMode: 'factory', ...withView('build') }))
    open()
    show('Operations')
    act(() => card('release-in-steps').click())
    expect(dialog()).toBeNull()
    expect(doc().name).toBe('A release, rolled out in steps')
    const { appMode, factoryView, phaseAt, toasts } = useUI.getState()
    expect([appMode, factoryView]).toEqual(['factory', 'phases'])
    expect(phasesOf(doc()).find((phase) => phase.id === phaseAt)?.name).toBe('Before')
    expect(toasts.map((t) => t.message)).toEqual(['Opened A release, rolled out in steps on “Before”, phase 1 of 4. You are in the view “Phases”. The arrows beside the phase names show the next.'])
  })

  it('opens the reference in 3D from the flat view, as it says it opens, and never points at the key for 3D', () => {
    registerCommands([{ id: 'view.3d', title: '3D view', group: 'View', keys: ['3'], run: () => {} }])
    act(() => useUI.setState({ viewMode: '2d' }))
    open()
    // The card in focus when the dialog opens is the reference: Enter there is this click.
    expect(focused()).toBe('agent-platform-2027')
    act(() => card('agent-platform-2027').click())
    expect(doc().name).toBe('Agent platform 2027')
    expect(useUI.getState().viewMode).toBe('3d')
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Opened Agent platform 2027'])
    expect(dialog()).toBeNull()

    // An example that does not say how it opens keeps the view the stage is in: flat stays flat, with the hint.
    act(() => useUI.setState({ viewMode: '2d', toasts: [] }))
    open()
    show('AI factories')
    act(() => card('ticket-to-pull-request').click())
    expect(useUI.getState().viewMode).toBe('2d')
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Opened Ticket to merged pull request. Press 3 to see its 3 layers in 3D.'])
    // And the one to finish, one layer: nothing to lift apart. Its tab, chosen last, is still in front.
    open()
    act(() => card('line-to-finish').click())
    expect(doc().name).toBe('A line to finish')
    expect(useUI.getState().viewMode).toBe('2d')
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Opened A line to finish'])
  })

  it('takes its message about the last example down when it is opened again, and leaves other messages up', () => {
    open()
    act(() => card('layered-system').click())
    act(() => useUI.getState().toast('Saved to this browser', 'success'))
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Opened Layered system', 'Saved to this browser'])
    // Messages are drawn over the dialog, where its last row of cards is: one left up would take their clicks.
    open()
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Saved to this browser'])
  })

  it('starts a blank diagram from the blank card', () => {
    open()
    act(() => card('blank').click())
    expect(Object.keys(doc().nodes)).toEqual([])
    expect(dialog()).toBeNull()
  })

  it('closes on Escape and leaves the diagram alone', () => {
    open()
    press('Escape')
    expect(useUI.getState().dialog).toBeNull()
    expect(dialog()).toBeNull()
    expect(doc().name).toBe('My diagram')
    expect(doc().nodes.n_mine).toBeDefined()
  })

  it('says no sentence at its head and promises no way back, also where the menu has one: the foot says where an opening lands', () => {
    registerCommands([{ id: 'file.reopenPrevious', title: 'Reopen previous diagram', group: 'File', run: () => {} }])
    open()
    expect(dialog()?.querySelector('.k-dialog__desc')).toBeNull()
    expect(dialog()?.textContent).not.toContain('is kept')
    expect(dialog()?.querySelector('.doc-tabs-rule')?.textContent).toContain('then it opens in a new tab')
  })

  it('the card of the AWS example ends where it says that a recorded request plays on it', () => {
    open()
    show('AI factories')
    expect(card('agentcore-on-aws').querySelector('.ex-card__desc')?.textContent).toMatch(/, so a recorded request plays on it\.$/)
  })

  it('explains its keys', () => {
    open()
    const legend = document.querySelector('.ex-keys')!
    expect(legend.textContent).toMatch(/Move.*Open.*The tabs.*Close/)
    expect(legend.querySelectorAll('kbd kbd').length).toBeGreaterThanOrEqual(8)
  })
})
