import { isTour, scenariosOf } from '../../model/factory'
import type { Tone } from '../../model/factory'
import type { ArchDocument, FactoryRun, NodeRef, RunItem, RunTotals, Scenario } from '../../model/types'
import type { Beat, FactoryGraph, RunReader, Station } from '../engine/types'
import { doerWords, formatClock, formatSpan, formatTokens, readingSeconds } from '../words'
import { capital, captionFor, firstWords, leadOf, nameWorn, readStep, shapeName, startCaption } from './captions'
import type { StepReading } from './captions'
import { endLine, factsOf, journeyOf, tellsWait, waitInWords } from './facts'
import type { StepFacts } from './facts'
import { namesWornAt } from './namesWorn'
import type { NamesWorn } from './namesWorn'
import { stepsOf, workName } from './path'
import type { Storyboard, StoryFrame } from './types'

/**
 * The storyboard (docs/design/ai-factory-spec.md, 9.9): the one list of frames the slides and the text of a
 * story are made from. The title, one frame for each stop, how it went. A frame is the words of a page: its
 * number and title, the caption, the presenter's notes, the hops in words and one line of facts. Its picture is
 * the stage itself, which Story dresses while a capture runs (13: "the scene is the picture"), so a frame holds
 * no camera, no plate and no light. Pure: no React, no store; the server builds a board too.
 */

export type { Storyboard, StoryFrame } from './types'

/** The picture an exporter took of the stage for one frame: `frame` is its place in `board.frames`. */
export interface StoryPicture {
  frame: number
  dataUrl: string
  width: number
  height: number
}

/**
 * How the playback keeps time while it tells a story in steps, in seconds of watching at speed 1 (5.3). The
 * numbers are the runtime's `BEAT_SECONDS` and `BEAT_REST`; this folder imports no store, so they are written
 * here and storyboard.test.ts holds the two to each other.
 */
export const STORY_PACE = {
  /** The glide of a step. */
  glide: 0.9,
  /** The rest on a step that has no words on the stage, and the least any step rests. */
  rest: 1.2,
} as const

/** The title of the last frame, on a slide and on a page. */
const HOW_IT_WENT = 'How it went'

const WEEKDAYS: Record<string, string> = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' }

/** How an ending is said before the line of its totals, with a time to follow and without one. */
const ENDED: Record<RunItem['fate'], readonly [string, string]> = {
  done: ['done in ', 'done, '],
  failed: ['failed after ', 'failed, '],
  dropped: ['dropped after ', 'dropped, '],
  merged: ['gathered with other work after ', 'gathered with other work, '],
  open: ['still open, ', 'still open, '],
}

const ENDED_TONE: Record<RunItem['fate'], Tone> = { done: 'good', failed: 'bad', dropped: 'plain', merged: 'plain', open: 'plain' }

/** "A", "A and B", "A, B and C". */
function listed(names: readonly string[]): string {
  const unique = [...new Set(names)]
  return unique.length <= 1 ? (unique[0] ?? '') : `${unique.slice(0, -1).join(', ')} and ${unique[unique.length - 1]}`
}

/** With a full stop, unless it ends a sentence already. */
function sentence(text: string): string {
  return text === '' || /[.!?…:]$/.test(text) ? text : `${text}.`
}

/** The hop of a beat in words, each shape as it is worn at the beat: "Bedrock to Pull request"; a split as "Planning to Coding agent and Test agent"; '' when nothing moves. */
function movesOf(reading: StepReading, worn: NamesWorn): string {
  const hops = reading.hops.map((hop) => ({ from: nameWorn(hop.from, worn), to: nameWorn(hop.to, worn) }))
  if (hops.length === 0) return ''
  const from = new Set(hops.map((hop) => hop.from))
  const to = new Set(hops.map((hop) => hop.to))
  if (from.size === 1 || to.size === 1) return `${listed([...from])} to ${listed([...to])}`
  return hops.map((hop) => `${hop.from} to ${hop.to}`).join('; ')
}

/** When and where a piece of work enters, as the record has it: "Monday 09:00 at Chat message". The shape by its name as drawn: it stands before the first step. */
function startsOf(run: FactoryRun, graph: FactoryGraph, reader: RunReader, work: RunItem): string {
  const [day, hour] = formatClock(run, work.born).split(' ')
  const when = `${WEEKDAYS[day] ?? day} ${hour}`
  const first = reader.caseOf(work.case).spans.find((span) => span.item === work.id)
  let station: Station | undefined
  if (first && first.kind === 'move') {
    const link = graph.links.get(first.at)
    station = link ? graph.stations.get(first.back ? link.to : link.from) : undefined
  } else if (first) {
    station = graph.stations.get(first.at)
  }
  return station ? `${when} at ${shapeName(station)}` : when
}

/**
 * One line of what the run says of a step: "Tue 09:31, waits 2.6 days for an answer, takes 20 min, by a
 * person, lap 2". The clock always; the wait when it is worth telling (`tellsWait`); how long the visit took
 * unless it took no time; who did it; the lap above the first.
 *
 * The wait is said by the one writer of a wait (`waitInWords`, facts.ts), which the plate on the stage says it
 * from too (9.5), so that the line under a slide's picture and the plate in it agree: how long and what the
 * work waits for, and only how long where it stands in line at a waiting place or is held by that place's
 * timer: the place is its own reason ("waits 1 day"). `arrives`: the shape the step ends at; null when nothing
 * moves.
 */
function factsLine(facts: StepFacts, arrives: Station | null): string {
  const parts = [facts.clock]
  if (tellsWait(facts)) parts.push(`waits ${waitInWords(facts, arrives)}`)
  if (facts.took > 0) parts.push(`takes ${formatSpan(facts.took)}`)
  if (facts.by) parts.push(`by ${doerWords(facts.by)}`)
  if (facts.lap > 1) parts.push(`lap ${facts.lap}`)
  return parts.join(', ')
}

/**
 * What a piece of work came to, in one line: the time, the money, the tokens, how often people were needed.
 * "2.1 days, $0.72, 107,000 tokens, one person, once". `endLine` writes all of it but the tokens, which go in
 * before the people.
 */
function totalsLine(totals: RunTotals, fate: RunItem['fate'], people: number): string {
  const line = endLine(totals, fate, people)
  if (!(totals.tokens >= 0.5)) return line
  const tokens = formatTokens(totals.tokens)
  const touched = endLine({ ...totals, leadTime: null, cost: 0 }, fate, people)
  return line.endsWith(touched) ? `${line.slice(0, line.length - touched.length)}${tokens}, ${touched}` : `${line}, ${tokens}`
}

/** The name of the shape a caption points at, as it is worn at the beat; '' when it points at none, or at one that is gone. */
function pointedAt(graph: FactoryGraph, at: NodeRef | undefined, worn: NamesWorn): string {
  if (!at) return ''
  for (const station of graph.stations.values()) {
    if (station.nodeId === at.node && (station.diagram ?? null) === (at.diagram ?? null)) return nameWorn(station, worn)
  }
  return ''
}

/** How long the playback rests on words: as long as they take to read, and never less than on a step with none. */
export function restOn(text: string): number {
  return text.trim() === '' ? STORY_PACE.rest : Math.max(STORY_PACE.rest, readingSeconds(text))
}

/**
 * The frames of a story: the title, one for each beat, how it went.
 *
 * The scenario is the document's own, found by the id the run was made with, so that words typed since the run
 * was made are in the board (words make no run old, 4.8); the run's copy when the document no longer has it.
 * `beats`: the stops to tell, as the reader gives them (a beat that tells several steps is one frame, 4.6).
 * With no beats the board is its title alone. A tour (2.3) has no lead, nothing to sum and no last frame.
 * `seconds`: how long the story plays at speed 1, from its title to the end of the rest on its last stop, as a
 * clip records it: the title held for as long as the words the stage shows there in a capture take to read
 * (`startCaption`: what the story shows, and where it says nothing of that, how many steps there are: "12
 * steps."), then for each stop its glide and the rest the playback takes for its caption. The clip holds its
 * title for the same words and the export dialog says its length from them, so the three are one number, with
 * an `about` and without. With `numbers` false the frames say what the drawing says: no time of the run, no wait, no
 * cost, and no last frame of how it went (../runNumbers.ts). (Play pressed on the title in the app lets the first step leave at once: it plays for
 * `seconds` less the hold on the title.)
 */
export function buildStoryboard(doc: ArchDocument, graph: FactoryGraph, run: FactoryRun, reader: RunReader, beats: readonly Beat[], numbers = true): Storyboard {
  const scenario: Scenario = scenariosOf(doc).find((own) => own.id === run.scenario.id) ?? run.scenario
  const tour = isTour(scenario)
  const name = (scenario.name ?? '').trim()
  const about = (scenario.about ?? '').trim()

  // The lead (the piece of work the reader marks, 2.3), and what it came to: the line the end plate on the stage says, too.
  const lead = tour ? -1 : leadOf(run, reader)
  const work = lead < 0 ? undefined : run.items.find((item) => item.id === lead)
  const journey = work && numbers ? journeyOf(run, reader, lead) : null
  const ended = journey ? ENDED[journey.fate][journey.totals.leadTime ? 0 : 1] + endLine(journey.totals, journey.fate, journey.people) : ''

  const frames: StoryFrame[] = [
    {
      kind: 'title',
      beat: -1,
      number: null,
      title: name,
      say: about,
      notes: '',
      moves: '',
      tone: 'plain',
      // Where and when the lead starts; nothing where no work entered, as in a tour.
      facts: work && numbers ? sentence(`Starts ${startsOf(run, graph, reader, work)}`) : '',
    },
  ]
  // The title is held for as long as the words the stage shows there take to read: the `about`, and with none
  // the stage's own line of how many steps there are, as it stands while a capture is made ("12 steps.", with
  // no key to press). A clip holds its title for exactly those words.
  let seconds = restOn(startCaption(scenario, beats.length, true).text)

  for (const beat of beats) {
    const words = captionFor(doc, graph, run, scenario, beat, { reader, beats })
    const told = stepsOf(scenario, beat)
    // What the beat is in the record: its hops, and the hop it ends on. A tour's beats move nothing.
    const reading = tour ? null : readStep(run, graph, beat, reader)
    const worn = namesWornAt(scenario, beats, beat.index)
    frames.push({
      kind: 'step',
      beat: beat.index,
      number: beat.index + 1,
      title: words.title?.trim() || firstWords(words.text),
      say: words.text,
      notes: told
        .map((step) => (typeof step.notes === 'string' ? step.notes.trim() : ''))
        .filter((notes) => notes !== '')
        .join('\n'),
      moves: reading ? movesOf(reading, worn) : '',
      tone: words.tone,
      facts: reading ? (numbers ? factsLine(factsOf(run, reader, graph, beat), reading.last?.to ?? null) : '') : pointedAt(graph, told.find((step) => step.at !== undefined)?.at, worn),
    })
    seconds += STORY_PACE.glide + restOn(words.text)
  }

  if (journey && beats.length > 0) {
    frames.push({
      kind: 'end',
      beat: beats[beats.length - 1].index,
      number: null,
      title: HOW_IT_WENT,
      say: sentence(capital(ended)),
      notes: '',
      moves: '',
      tone: ENDED_TONE[journey.fate],
      facts: totalsLine(journey.totals, journey.fate, journey.people),
    })
  }

  return { scenarioId: scenario.id, name, about, lead: tour ? '' : workName(scenario).trim(), frames, endLine: ended, seconds }
}
