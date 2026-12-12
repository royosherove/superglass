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
  [
    'loss',
    {
      name: 'A builder finds a loss; the cure lands in 25 minutes',
      about: 'On 6 December a builder at work on something else finds that a kept run takes a drawing\'s movies away. The cure lands alone, 25 minutes after the builder said so.',
      clock: { day: 6, hour: 8 },
      starts: [{ at: 'builders', when: 7 * MINUTE, label: 'A loss, found on the way' }],
      changes: [
        { shape: 'builders', set: { takes: 14 * MINUTE }, say: 'This cure is told 14 minutes after it was found.' },
        { shape: 'line', set: { takes: 5 * MINUTE }, say: 'Picked at 08:26.' },
        { shape: 'check', set: { takes: 334 }, say: 'Green in 334 seconds.' },
        { shape: 'landing', set: { takes: 34 }, say: 'On main 34 seconds after the verdict.' },
      ],
      steps: [
        { at: 'builders', title: 'Found on the way', say: 'At 08:07 a builder at work on something else notes: found on the way, not in my order, and grave.' },
        { at: 'lead', title: 'The answer', say: 'At 08:12 the lead answers: the cure now, as a commit of its own, with a test that fails first.' },
        { hop: 'builders_to_line', title: 'The cure, told', say: 'At 08:21 the commit is told: three files, five tests. The loss stood since 27 November.' },
        { hop: 'line_to_check', title: 'Alone', say: 'At 08:26 the lead picks it alone into a line. The short check runs.' },
        { hop: 'check_to_landing', title: 'Green', say: 'Green in 334 seconds.' },
        { hop: 'landing_to_main', title: 'On main', say: 'At 08:32 it is on main, 34 seconds after the verdict: 25 minutes after the builder first said it.' },
        { hop: 'main_to_whats_new', title: 'Said plainly', say: 'The owner\'s block says what cannot be mended: a file that lost its movies before does not get them back.' },
        { at: 'readers', title: 'Everywhere else', say: 'At 09:05 the lead has a safety reader look for that loss elsewhere. It finds one more, cured by 10:42.' },
      ],
    },
  ],
  [
    'reader_no',
    {
      name: 'A reader says no after the landing; cured within the hour',
      about: 'On 6 December a piece lands while a safety reader still reads it, and the reader says no. The lead writes a correction; the cure lands 53 minutes after the landing.',
      clock: { day: 6, hour: 4 },
      starts: [{ at: 'line', when: 2 * MINUTE, label: 'A piece of the command line' }],
      changes: [
        { shape: 'check', set: { takes: 313 }, say: 'Green in 313 seconds.' },
        { shape: 'readers', set: { takes: 12 * MINUTE }, say: 'The reader\'s page comes 12 minutes after the landing.' },
        { shape: 'lead', set: { takes: 12 * MINUTE }, say: 'The correction and the order of the cure take 12 minutes.' },
        { shape: 'builders', set: { takes: 23 * MINUTE }, say: 'This cure is built in 23 minutes.' },
      ],
      steps: [
        { hop: 'line_to_check', title: 'Two at once', say: 'At 04:02 a piece of the command line enters the short check. A safety reader began a minute before.' },
        { hop: 'check_to_landing', title: 'Landed', say: 'At 04:07 it is green, in 313 seconds. It lands before the reader has ended.' },
        { hop: 'landing_to_main', say: '' },
        { hop: 'main_to_readers', title: 'No', say: 'At 04:19 the reader\'s first line is: no. No test held the rule for a server address.' },
        { hop: 'readers_to_lead', title: 'The correction', say: 'At 04:26 the lead writes the correction into the landing\'s block: what is true, what is not, nothing is worse.' },
        { hop: 'lead_to_builders', title: 'The cure, ordered', say: 'At 04:31 the lead decides the rule and gives the cure to a builder of that area.' },
        { hop: 'builders_to_line', title: 'The cure', say: 'The cure goes the same short road: the line, a check of 298 seconds, the landing.' },
        { hop: 'line_to_check', say: '' },
        { hop: 'check_to_landing', say: '' },
        { hop: 'landing_to_main', say: '' },
        { hop: 'main_to_whats_new', title: 'Cured', say: 'At 05:00 it is cured, 53 minutes after the landing. The block now names the landing that cured it.' },
      ],
    },
  ],
  [
    'mistake',
    {
      name: 'The lead\'s own mistake, and its correction',
      about: 'On 6 December the lead lands a commit before its builder\'s answer has come: do not land it alone. The lead corrects itself, and a first cure lands 25 minutes later.',
      clock: { day: 6, hour: 7 },
      starts: [{ at: 'line', when: 27 * MINUTE, label: 'An agent\'s own key' }],
      changes: [
        { shape: 'line', set: { takes: 7 * MINUTE }, say: 'It waits 7 minutes for the line\'s check.' },
        { shape: 'check', set: { takes: 330 }, say: 'Green in 330 seconds.' },
      ],
      steps: [
        { at: 'builders', title: 'A commit, told', say: 'At 07:25 a builder tells a commit: an agent\'s program is handed its own key and no other agent\'s.' },
        { at: 'lead', title: 'A question', say: 'At 07:27 the lead puts it into the next line and asks its builder what a person meets meanwhile.' },
        { hop: 'line_to_check', title: 'The check', say: 'The line\'s check is green in 330 seconds.' },
        { hop: 'check_to_landing', title: 'Too soon', say: 'At 07:40 it lands, before the answer has come.' },
        { hop: 'landing_to_main', say: '' },
        { hop: 'main_to_whats_new', say: '' },
        { at: 'builders', title: 'The answer', say: 'At 07:42 the answer comes: do not land it alone. For two set-ups the chat now says it cannot answer.' },
        { at: 'whats_new', title: 'A fault of mine', say: 'At 07:49 the lead writes into the block: a correction, and a fault of mine. The owner gets a note.' },
        { at: 'lead', title: 'A rule for itself', say: 'The third time, so now a rule: a commit a builder was asked about waits until the answer is read.' },
        { at: 'main', title: 'A first cure', say: 'At 08:05 a one-line cure is on main, 25 minutes after the faulty landing. At 08:58 another landing turns it.' },
      ],
    },
  ],
]
