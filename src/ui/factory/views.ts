import { BookOpen, ChartNoAxesGantt, Clapperboard, Funnel, Gauge, Hammer, ScanSearch } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { keyWord } from '../../commands/registry'
import { FACTORY_VIEWS, isBuiltInView } from '../../store/uiStore'
import type { AnyView, FactoryLens, FactoryView } from '../../store/uiStore'
import { factoryViewParts, onFactoryViewsChanged } from './slots'
import { allViews, onViewRowsChanged, registerViewRow, viewRow } from './viewList'
import type { ViewRow } from './viewList'

/**
 * The views of the AI factory interface as the shell names them (docs/design/ai-factory-core.md, 1.1 and
 * 1.3): one table for the strip's tabs, the side panel's tab, tooltips and empty states, so a view is never
 * called two things on one screen. Build, Story, Simulate, Observe and Bottleneck: all five are on the strip
 * from the first paint.
 */
export interface FactoryViewInfo {
  view: FactoryView
  /** The word on its tab. */
  name: string
  /** What a person does there, in one line: the tab's tooltip. */
  about: string
  icon: LucideIcon
  /** The command that opens it (7.1). */
  command: string
  /**
   * True for a view that is offered only from the moment it has registered a card (`viewHasTab`). Absent: the
   * view is always on the strip. No view of the table says it: the fifth view said it while its card was being
   * built, and it was taken away when the card was there. What it does stays built, for a
   * view that is not built yet, and is held by tests that make a view wait themselves (./viewsTestkit.ts).
   */
  needsCard?: true
}

export const FACTORY_VIEW_INFO: Readonly<Record<FactoryView, FactoryViewInfo>> = Object.freeze({
  build: {
    view: 'build',
    name: 'Build',
    about: 'Build: draw the factory and say what each part does in a run',
    icon: Hammer,
    command: 'factory.view.build',
  },
  story: {
    view: 'story',
    name: 'Story',
    about: 'Story: tell one scenario step by step; the drawing stays the same',
    icon: BookOpen,
    command: 'factory.view.story',
  },
  simulate: {
    view: 'simulate',
    name: 'Simulate',
    about: 'Simulate: send work through and see where it waits and what it costs',
    icon: Gauge,
    command: 'factory.view.simulate',
  },
  observe: {
    view: 'observe',
    name: 'Observe',
    about: 'Observe: read a run as a record, every piece of work on a timeline',
    icon: ScanSearch,
    command: 'factory.view.observe',
  },
  bottleneck: {
    view: 'bottleneck',
    name: 'Bottleneck',
    about: 'Bottleneck: find what holds the factory back, and work the theory of constraints on it, five things in order',
    icon: Funnel,
    command: 'factory.view.bottleneck',
  },
  movie: {
    view: 'movie',
    name: 'Movie',
    about: 'Movie: set how the camera moves while the factory works, play it, and export a film',
    icon: Clapperboard,
    command: 'factory.view.movie',
  },
  phases: {
    view: 'phases',
    name: 'Phases',
    about: 'Phases: the drawing itself changes phase by phase: what comes in and what goes, and every phase’s numbers side by side',
    icon: ChartNoAxesGantt,
    command: 'factory.view.phases',
  },
})

/** How the playhead of each of the five moves when the view opens (4.3). */
const MOTION: Readonly<Record<FactoryView, 'beats' | 'time'>> = { build: 'beats', story: 'beats', simulate: 'time', observe: 'time', bottleneck: 'time', movie: 'beats', phases: 'beats' }
/** The lens each of the five starts with: what src/store/uiStore.ts starts the store with. */
const START_LENS: Readonly<Record<FactoryView, FactoryLens>> = { build: 'none', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' }

/*
 * The five are the first five rows of the list of views (./viewList.ts): the same registry a view that is added
 * while the app runs joins. From here on whoever asks what a view is called, whether it has a tab and how its
 * playhead moves asks that list. What the table says of a view is asked of the table each time, never copied:
 * a test makes a view wait by saying so there (./viewsTestkit.ts).
 */
for (const view of FACTORY_VIEWS) {
  const info = FACTORY_VIEW_INFO[view]
  if (viewRow(view)) continue
  registerViewRow({
    view,
    get name() {
      return info.name
    },
    get about() {
      return info.about
    },
    get icon() {
      return info.icon
    },
    get command() {
      return info.command
    },
    motion: MOTION[view],
    lens: START_LENS[view],
    get needsCard() {
      return info.needsCard
    },
  })
}

/** What the views a person added are called together: their row of the Factory menu, their section of the cheat sheet. */
export const MORE_VIEWS = 'More views'

/** A view's name as the list of views has it: the word on its tab. The id itself for a view with no row; asking never throws. */
export function viewName(view: AnyView): string {
  return viewRow(view)?.name ?? view
}

/**
 * How the playhead moves when a view opens (4.3): Build and Story from beat to beat, Simulate, Observe and
 * Bottleneck in time, an added view as its row says. From beat to beat for a view with no row.
 */
export function viewMotion(view: AnyView): 'beats' | 'time' {
  return viewRow(view)?.motion ?? 'beats'
}

/**
 * Whether a view is on the strip. Build, Story, Simulate, Observe and Bottleneck always are, from the first
 * paint, before their folders have loaded. A view that says `needsCard` (ai-factory-toc.md, T9.8, item 4) is
 * there once its folder has put a card on the stage, and until then nothing offers it: no tab, no command that
 * can run or be found, no row of a menu, no word of the welcome card, and it cannot be the open view
 * (lifecycle.ts). So a view whose card is not built yet is never an empty tab.
 */
export function viewHasTab(view: AnyView): boolean {
  const row = viewRow(view)
  // A view with no row is on no strip: one that was taken out, or an id nobody registered.
  return row !== undefined && (row.needsCard !== true || factoryViewParts(view).Card !== undefined)
}

/** The views that are on the strip, in the order of their tabs: the five first, then the added ones as they came. */
export function viewsWithTab(): AnyView[] {
  return allViews()
    .map((row) => row.view)
    .filter(viewHasTab)
}

/** Tells when the strip may have changed: a view registers its parts or takes them back, a row comes, is replaced or goes. */
function onTabsChanged(listener: () => void): () => void {
  const stops = [onFactoryViewsChanged(listener), onViewRowsChanged(listener)]
  return () => {
    for (const stop of stops) stop()
  }
}

/** The strip as it was answered last: the same array for as long as the list of views and the tabs are the same. */
let tabsSeen: { rows: readonly ViewRow[]; ids: string; tabs: readonly AnyView[] } | null = null

function tabsNow(): readonly AnyView[] {
  const rows = allViews()
  const tabs = viewsWithTab()
  const ids = tabs.join(' ')
  if (tabsSeen && tabsSeen.rows === rows && tabsSeen.ids === ids) return tabsSeen.tabs
  tabsSeen = { rows, ids, tabs }
  return tabs
}

/** The same for a component: it draws again when a view registers a card or takes it back, and when a row comes, is replaced or goes. */
export function useViewsWithTab(): readonly AnyView[] {
  return useSyncExternalStore(onTabsChanged, tabsNow, tabsNow)
}

const HOW_MANY: readonly string[] = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven']

/**
 * The welcome card's sentence about the views (docs/design/ai-factory-spec.md, 2.11), for the views that are on
 * the strip: how many there are, their names, and the keys that move between them.
 */
export function viewsSentence(views: readonly AnyView[]): string {
  // The sentence is about the five, to the letter what it was; the views a person added follow in one of their own.
  const five = views.filter(isBuiltInView)
  const added = views.filter((view) => !isBuiltInView(view))
  const names = five.map(viewName).join(', ')
  const keys = five.includes('bottleneck') ? `Shift+1 to Shift+4 and ${keyWord('Alt')}+Shift+5` : 'Shift+1 to Shift+4'
  // Movie and Phases have no key (the keyboard trial fails for Alt+Shift with a digit): the sentence says where they are found.
  const found = five.filter((view) => view === 'movie' || view === 'phases')
  const keyed = five.length - found.length
  const moves = found.length > 0 ? `${keys} move between the first ${(HOW_MANY[keyed] ?? String(keyed)).toLowerCase()}; ${found.map(viewName).join(' and ')} ${found.length === 1 ? 'is' : 'are'} in the strip of tabs and in Factory, Views.` : `${keys} move between them.`
  const sentence = `${HOW_MANY[five.length] ?? five.length} views of this diagram: ${names}. ${moves}`
  if (added.length === 0) return sentence
  return `${sentence} And ${added.length === 1 ? 'one' : added.length} of your own: ${added.map(viewName).join(', ')}.`
}
