import type { ScenarioSpec } from '../builder'
import { HOUR, MINUTE } from './kit'

/**
 * The stories of the two drawings of how Superglass is built.
 *
 * Each drawing opens on a told story of one true request that builds the drawing up stop by stop: a step names
 * the shapes that come onto the stage with it. A caption has twenty words at the most. A time in a caption is
 * the record's; the stage's own clock is made to agree with it by the changes a story lists, each with the
 * sentence that says why. Notes for the presenter stand in the storyboard and never on the stage.
 */

/** A story of a drawing: its key, and what it tells. */
export type Story = readonly [key: string, spec: ScenarioSpec]

export const OLD_WAY_STORIES: readonly Story[] = [
  [
    'night',
    {
      name: 'Seventeen notes, one night, one landing',
      about: 'The old way\'s last night: seventeen notes at 01:28, one landing at 09:57. The checks began four hours in. A working day of eight hours was not enough for one piece.',
      clock: { day: 5, hour: 1 },
      starts: [{ at: 'owner', when: 28 * MINUTE, label: 'Seventeen notes' }],
      changes: [
        { shape: 'lead', set: { takes: 14 * MINUTE }, say: 'This night the lead takes 14 minutes: seventeen notes become twelve orders.' },
        { shape: 'long_check', set: { hours: 'closed' }, from: 6 * HOUR + 3 * MINUTE, until: 6 * HOUR + 55 * MINUTE, say: 'The checks of two late commits come first.' },
      ],
      steps: [
        { hop: 'owner_to_lead', title: 'The notes', say: 'At 01:28 on 5 December the owner has tried main and typed seventeen notes. The lead records and reads them.', shows: ['owner', 'lead'] },
        { hop: 'lead_to_scouts', title: 'Readers first', say: 'Ten reader agents read the notes, and the lead rules: 53 minutes.', shows: ['scouts'], notes: 'For a new feature the run is three readers, a writer, two critics and a settling. A larger request on 3 December took 3 h 44 min here.' },
        { hop: 'scouts_to_builders', title: 'Twelve builders', say: 'At 02:35 twelve builders go out, each with a signed brief. A piece takes 78 minutes at the median.', shows: ['builders'], notes: 'At first the builders were a wave of seats, each with a pipeline. Open Builders to show it.' },
        { hop: 'builders_to_look', title: 'The look', say: 'Two reader agents walk the built app for every piece: 45 minutes. Four of thirteen first looks say NOT THROUGH.', shows: ['look'], notes: 'Each NO starts the clock again: 15 fix builders and 10 more looks for 8 pieces that night.' },
        { hop: 'look_to_batch', title: 'The batch', say: 'At 05:29 the line is cut: eight pieces, 23 commits, in one batch. One failing test would hold all.', shows: ['batch'] },
        { hop: 'batch_to_pre_check', title: 'The pre-check', say: 'At 05:31 the pre-check runs every suite on the line\'s tip: 107 minutes. One check at a time.', shows: ['pre_check'], notes: 'A check was running 78 per cent of 4 December, on 5 test workers of 64 cores.' },
        { hop: 'pre_check_to_long_check', title: 'The long check', say: 'At 07:55 the long check runs the same suites again on a clean checkout: 107 more minutes.', shows: ['long_check'], notes: 'Open Long check to show its passes. With the software pass it took 143 to 169 minutes.' },
        { hop: 'long_check_to_landing', title: 'By hand', say: 'At 09:43 all is passing. The lead lands by hand: about thirty steps, thirteen typed values.', shows: ['landing'] },
        { hop: 'landing_to_main', title: 'On main', say: 'At 09:57 it is on main: 8 hours 29 minutes after the notes. The checks began four hours in.', shows: ['main'], notes: 'From finished to main: 5.9 hours at the median that night.' },
        { hop: 'main_to_notes', title: 'The owner is told', say: 'The lead tells the owner at once, in a note of several hundred words.', shows: ['notes'] },
        { at: 'at_rest', title: 'At rest', say: 'Meanwhile 41 of 139 requests have nothing on main. A request took 9.0 hours at the median.', shows: ['at_rest'] },
      ],
    },
  ],
  [
    'gate',
    {
      name: 'How the gate grew, 26 November to 5 December',
      about: 'A tour of nine days, with 33 rules in six of them. Each fault added a step before main, and none was taken away: one check of 34 minutes became two that took 214.',
      steps: [
        { at: 'long_check', title: '26 November', say: 'On 26 November: one look at the built app, one long check of 34 minutes, then the landing.' },
        { at: 'look', title: '29 November', say: 'On 29 November the look becomes a workflow script. Its second reader had come on 27 November.' },
        { at: 'pre_check', title: 'A pre-check', say: 'The same day: a pre-check before the long check. The suites now run twice.', shows: ['pre_check'] },
        { at: 'long_check', title: '30 November', say: 'On 30 November: the built app at every landing, and the new work\'s own tests four times in software.' },
        { at: 'look', title: '1 December', say: 'On 1 December: everything a look finds is fixed before the landing.' },
        { at: 'look', title: 'A safety read', say: 'On 2 December: a safety read. From 4 December it reads every change to the server: about 70 minutes.' },
        { at: 'notes', title: '3 December', say: 'On 3 December: a reader agent checks each page for the owner against its sources.' },
        { at: 'batch', title: 'Batches grow back', say: 'Small landings were decided on 26 November. The last three batches were 35, 34 and 25 commits.' },
        { at: 'main', title: 'The sum', say: 'In six days, 33 rules: one made lighter, none taken away. On 1 December main stood still for 18.0 hours.' },
      ],
    },
  ],
]

export const FAST_LANE_STORIES: readonly Story[] = [
  [
    'note',
    {
      name: 'One note of the owner: a first part on main in 56 minutes',
      about: 'The owner\'s word on what landed, 5 December: read at 18:49, a builder at 18:50, its first part on main at 19:45. That morning the old way took 8 hours 29 minutes.',
      clock: { day: 5, hour: 18 },
      starts: [{ at: 'owner', when: 49 * MINUTE, label: 'One note on what landed' }],
      changes: [
        { shape: 'lead', set: { takes: 1 * MINUTE }, say: 'Read at 18:49; its builder starts at 18:50.' },
      ],
      steps: [
        { hop: 'owner_to_lead', title: 'One note', say: 'At 18:49 the owner has tried main and writes one note. The lead records it to the letter.', shows: ['owner', 'lead'] },
        { hop: 'lead_to_builders', title: 'An order', say: 'At 18:50 an order of fourteen parts goes to one builder, before all new work.', shows: ['builders'], notes: 'The budget is 15 minutes from the message to the first builder at work.' },
        { at: 'builders', title: 'First note', say: 'Eleven minutes in: a first note with a fork. No answer within ten minutes means: go on.' },
        { hop: 'builders_to_line', title: 'A commit, told', say: 'Tests first, seen to fail. Each commit is told the minute it stands, rebased onto main\'s newest head.', shows: ['line'] },
        { hop: 'line_to_check', title: 'The line', say: 'The lead picks the told commit onto main\'s head. Its tip goes to the one short check.', shows: ['check'], notes: 'Every check has a line of its own: 140 in the first day.' },
        { hop: 'check_to_landing', title: 'Green', say: 'Green in about five minutes: 307 seconds at the median. The old checks took 214 minutes.', shows: ['landing'], notes: 'Open Short check to show five things side by side. Three of 139 checks went over the budget of 600 seconds.' },
        { hop: 'landing_to_main', title: 'On main', say: 'At 19:45 one command lands its first part, 56 minutes after the owner\'s note. Main only moves forward.', shows: ['main'], notes: 'The whole of this note was on main at 20:56.' },
        { hop: 'main_to_whats_new', title: 'The owner is told', say: 'The same command tells the owner: what to try, what was checked, what was not, what is known.', shows: ['whats_new'] },
        { at: 'sweep', title: 'After, not before', say: 'After the landing, never before: the whole browser suite sweeps main. What fails becomes a small piece.', shows: ['sweep'] },
        { at: 'readers', title: 'Read after', say: 'A safety reader reads it: before the landing where work could be lost, else the minute it is on main.', shows: ['readers'] },
        { at: 'scouts', title: 'Large requests', say: 'A large request goes to scouts first: thirty minutes, and it comes back as a row of small landings.', shows: ['scouts'] },
        { at: 'main', title: 'The figure', say: 'A finished commit now waits 17 minutes for main at the median. It was 5.9 hours.' },
        { at: 'whats_new', title: 'The price', say: 'The price by 09:13 on 6 December: 28 readers\' pages said no; 17 corrections were written; no landing was undone.', notes: 'Also: no sweep has ended green, and 11 landings went out on a red record.' },
      ],
    },
  ],
]
