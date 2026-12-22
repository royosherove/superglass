import { NAME } from '../../name.mjs'
import { EXPORT_WHAT } from '../index'
import type { ExportFormat, ExportWhat } from '../index'

/**
 * The formats the export dialog offers, in the order and groups it lists them.
 *
 * In AI factory the dialog has a switch at its top, "What to export" (docs/design/ai-factory-spec.md, 13), and
 * the list is the list of the entry that is chosen: the diagram has every format it always had, the story a
 * clip, slides and text, the results a picture, a clip and text, the trace, the factory and the bottleneck text
 * alone. Basic has no switch: there the list is the diagram's.
 * (The exporter also knows WebP; it is left out here because nobody asks a diagram tool for it.)
 */

/** Which set of options a format has. `'text'` has none: the dialog shows the first lines of the text itself. */
export type FormatKind = 'picture' | 'drawing' | 'pages' | 'video' | 'model' | 'data' | 'text'

export interface FormatEntry {
  id: ExportFormat
  /** As people say it. */
  name: string
  /** One line: what you get. */
  description: string
  kind: FormatKind
}

export interface FormatGroup {
  title: string
  formats: FormatEntry[]
}

/**
 * The entry of a take of Record. It is the window's own: no export that is asked for by name knows it, so it is
 * no member of `ExportWhat`, and it stands on the switch only while a take is held.
 */
export const RECORDING = 'recording'

/** What the window can be on: an entry of an export, or the take. */
export type WindowEntry = ExportWhat | typeof RECORDING

/** The entries of the switch, in its order. */
export const WHAT_ORDER: readonly ExportWhat[] = ['diagram', 'story', 'movie', 'results', 'trace', 'factory', 'bottleneck']

/** The entries that are one view's own, each with that view: the bottleneck is the Bottleneck view's (ai-factory-toc.md, T8.2). */
const VIEW_OF_ENTRY: Partial<Record<ExportWhat, string>> = { bottleneck: 'bottleneck' }

/**
 * The entries the switch lists, in its order: all of them but one that is a view's own while that view is not on
 * the strip (ai-factory-toc.md, T9.8, item 4: "The bottleneck" is not listed under "What to export" until the
 * Bottleneck view has its tab). `views`: the views that have a tab (`viewsWithTab` of src/ui/factory/views.ts).
 */
export function entriesListed(views: readonly string[], movie = false): ExportWhat[] {
  return WHAT_ORDER.filter((what) => {
    // "The movie" is listed in a document that has a movie (`movie`), and in no other.
    if (what === 'movie') return movie
    const view = VIEW_OF_ENTRY[what]
    return view === undefined || views.includes(view)
  })
}

/**
 * The entries of the switch as the window draws it: those that are listed, and the take last while one is held.
 * A switch of one entry is not drawn.
 */
export function switchEntries(listed: readonly ExportWhat[], recording: boolean): WindowEntry[] {
  return recording ? [...listed, RECORDING] : [...listed]
}

/** The diagram's formats: the whole list in Basic, and under "The diagram" in AI factory. */
export const FORMAT_GROUPS: FormatGroup[] = [
  {
    title: 'Image',
    formats: [
      { id: 'png', name: 'PNG', description: 'A sharp picture of the view', kind: 'picture' },
      { id: 'jpeg', name: 'JPEG', description: 'A smaller picture, without transparency', kind: 'picture' },
      { id: 'svg', name: 'SVG', description: 'A flat drawing that scales to any size', kind: 'drawing' },
    ],
  },
  {
    title: 'Document',
    formats: [
      { id: 'pptx', name: 'PowerPoint', description: 'Slides you can keep editing', kind: 'pages' },
      { id: 'pdf', name: 'PDF', description: 'Pages to print or share, with real text', kind: 'pages' },
    ],
  },
  {
    title: 'Video',
    formats: [
      { id: 'mp4', name: 'MP4', description: 'A video that plays everywhere', kind: 'video' },
      { id: 'webm', name: 'WebM', description: 'A smaller video for the web', kind: 'video' },
      { id: 'gif', name: 'GIF', description: 'A looping animation, no player needed', kind: 'video' },
    ],
  },
  {
    title: '3D model',
    formats: [
      { id: 'glb', name: 'GLB', description: 'A 3D model for slides and 3D tools', kind: 'model' },
    ],
  },
  {
    title: 'Data',
    formats: [
      { id: 'json', name: 'JSON', description: `The diagram itself, to open again in ${NAME.display}`, kind: 'data' },
    ],
  },
]

const MARKDOWN = 'Markdown'

/** The formats of each entry of the switch, in the groups of 13's picture. */
const GROUPS: Record<WindowEntry, FormatGroup[]> = {
  diagram: FORMAT_GROUPS,
  story: [
    {
      title: 'Video',
      formats: [
        { id: 'mp4', name: 'MP4', description: 'The story told, from its title to its end', kind: 'video' },
        { id: 'webm', name: 'WebM', description: 'The same clip in a smaller file', kind: 'video' },
        { id: 'gif', name: 'GIF', description: 'A short story that loops by itself', kind: 'video' },
      ],
    },
    {
      title: 'Document',
      formats: [
        { id: 'pptx', name: 'PowerPoint', description: 'A slide for each step, with words to edit', kind: 'pages' },
        { id: 'pdf', name: 'PDF', description: 'The same slides as pages, with real text', kind: 'pages' },
      ],
    },
    {
      title: 'Text',
      formats: [{ id: 'md', name: MARKDOWN, description: 'The steps as a numbered list', kind: 'text' }],
    },
  ],
  movie: [
    {
      title: 'Video',
      formats: [
        { id: 'mp4', name: 'MP4', description: 'The movie as Play shows it, for slides', kind: 'video' },
        { id: 'webm', name: 'WebM', description: 'The same movie in a smaller file', kind: 'video' },
        { id: 'gif', name: 'GIF', description: 'A short movie that loops by itself', kind: 'video' },
      ],
    },
  ],
  results: [
    {
      title: 'Image',
      formats: [{ id: 'png', name: 'PNG', description: 'The stage, with the headline as its caption', kind: 'picture' }],
    },
    {
      title: 'Video',
      formats: [{ id: 'mp4', name: 'MP4', description: 'The run played in time', kind: 'video' }],
    },
    {
      title: 'Text',
      formats: [{ id: 'md', name: MARKDOWN, description: 'The verdict, the numbers and the findings', kind: 'text' }],
    },
  ],
  trace: [
    {
      title: 'Text',
      formats: [{ id: 'md', name: MARKDOWN, description: 'What happened to the work, a line a row', kind: 'text' }],
    },
  ],
  factory: [
    {
      title: 'Text',
      formats: [{ id: 'md', name: MARKDOWN, description: 'The drawing read back in sentences', kind: 'text' }],
    },
  ],
  bottleneck: [
    {
      title: 'Text',
      formats: [{ id: 'md', name: MARKDOWN, description: 'What holds the factory back, and what to try', kind: 'text' }],
    },
  ],
  // The kinds of `TAKE_KINDS` (../recording.ts), in its order.
  [RECORDING]: [
    {
      title: 'Video',
      formats: [
        { id: 'mp4', name: 'MP4', description: 'A video for slides, it plays everywhere', kind: 'video' },
        { id: 'gif', name: 'GIF', description: 'A looping animation, a minute at most', kind: 'video' },
        { id: 'webm', name: 'WebM', description: 'A smaller video for the web', kind: 'video' },
      ],
    },
  ],
}

/** The groups the list shows for an entry; the diagram's when nothing is said. */
export function formatGroups(what: WindowEntry = 'diagram'): FormatGroup[] {
  return GROUPS[what] ?? FORMAT_GROUPS
}

/** Every listed format of an entry, top to bottom: the order the arrow keys walk. */
export function formatList(what: WindowEntry = 'diagram'): FormatEntry[] {
  return formatGroups(what).flatMap((group) => group.formats)
}

/** Every listed format of the diagram, top to bottom. */
export const FORMAT_LIST: FormatEntry[] = formatList('diagram')

export const DEFAULT_FORMAT: ExportFormat = 'png'

/** The format an entry opens on until one was chosen for it: its first. */
export function firstFormat(what: ExportWhat = 'diagram'): ExportFormat {
  return formatList(what)[0].id
}

/** The name of an entry, as the switch says it. */
export function whatName(what: WindowEntry): string {
  return what === RECORDING ? 'The recording' : EXPORT_WHAT[what].name
}

export function formatEntry(format: ExportFormat, what: WindowEntry = 'diagram'): FormatEntry {
  const list = formatList(what)
  return list.find((entry) => entry.id === format) ?? list[0]
}

/** The format `steps` rows away from `format` in the list, stopping at either end. */
export function neighbourFormat(format: ExportFormat, steps: number, what: WindowEntry = 'diagram'): ExportFormat {
  const list = formatList(what)
  const index = Math.max(0, list.findIndex((entry) => entry.id === format))
  return list[Math.max(0, Math.min(list.length - 1, index + steps))].id
}
