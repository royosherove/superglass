import type { Tone } from '../../model/factory'
import type { ID } from '../../model/types'

/**
 * The one list of frames for slides and text (docs/design/ai-factory-spec.md, 9.9): what an exporter and the
 * story as text read. Pure.
 *
 * A frame is the words of a page. Its picture is the stage itself, which Story dresses while a capture runs
 * (13: "the scene is the picture"), so a frame holds no camera, no plate and no light. `storyboard.ts` beside
 * this file makes a board (`buildStoryboard`) and exports these two types again, under the file name 9.9
 * gives them; there is no other frame and no other board.
 */

export interface StoryFrame {
  kind: 'title' | 'step' | 'end'
  /** The beat it shows; -1 for the title. */
  beat: number
  number: number | null
  title: string
  say: string
  notes: string
  /** The hops in words: "Reviewer approves to Inbox". */
  moves: string
  tone: Tone
  /** "Tue 09:31, takes 20 min, by a person". */
  facts: string
}
export interface Storyboard { scenarioId: ID; name: string; about: string; lead: string; frames: StoryFrame[]; endLine: string; seconds: number }
