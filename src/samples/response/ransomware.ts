import { group } from '../../model/group'
import type { ArchDocument } from '../../model/types'
import { INCIDENT, STRIDE_MARK, kindsOfLabel } from '../../threats/stride'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import type { ShapeSpec } from '../builder'
import { explain } from '../explain'
import type { Explained } from '../explain'
import { DAY, HOUR, MINUTE, handOff, on } from '../factory/kit'
import { background, layerTint } from '../palette'

/**
 * Ransomware in a cloud account: an incident response playbook as an ordinary drawing, made with the shapes of
 * the pack Incident response, to lay out, to walk in an exercise and to make one's own.
 *
 * Three layers, three bands from north to south:
 *
 *   Who               the roles that hold the steps, never a name
 *   The response      the alarm, the Incident with its mark and the note, then four Response phases in a row,
 *                     the steps of each one under the other
 *   What is involved  the things the steps touch and the Evidence; the only layer that says the words of a cloud
 *
 * A step that changes the system is a Response action, a step that looks, searches or learns is a Human step.
 * Each says who holds it by the fact `owner`, a role of the layer above, and its explanation opens with that
 * role. A fork is a Decision whose ways out are named by the answers to its question, and each way leads on.
 *
 * What this drawing is for: the damage is stopped before the evidence is complete. While data is being deleted,
 * and whenever nobody can tell, the first fork leads straight to the step that cuts the intruder off, and the
 * response lead does so with no yes from anyone; only damage that has clearly stopped leaves time to record
 * first. The second fork asks whether the backups hold: if nobody can say so, every other copy is searched for
 * before anything is restored.
 *
 * Two kinds of key have two names in every word of the drawing: a sign-in key is taken away with the rest of
 * what the intruder made, a data key is kept, because data that it made unreadable is read again with it alone.
 *
 * The Incident says what went wrong. The STRIDE mark at its north edge is in its group and says its kinds, T
 * and D: its explanation is the sentences of the one table of the six kinds.
 *
 * The one scenario is the story of one response, told along the way that the first answer of each fork takes.
 * Every step works at all hours, so that the walk never waits for a morning. Each step has a length of its own
 * (`TAKES`): guesses, so that the clock of the story says hours and not one hour; the note on the drawing says
 * that they are guesses to change, and the step of the story that restores says that a real restore takes days.
 * An alarm is rare: a working day brings so few that no response waits for another.
 *
 * The drawing follows a public playbook in words of its own; the note on it names that source and its commit.
 * Nothing of the playbook is copied and nothing of it is run.
 */

/** Column centres from west to east: the alarm, the Incident and the note, then the four phases. */
const X = { west: -660, detect: -360, contain: -40, recover: 280, after: 600 } as const

/** Row centres from north to south: the roles, the three rows of steps, the things. */
const Z = { who: -480, first: -200, second: 0, third: 200, involved: 460 } as const

/** A phase reaches this far from the middle of its column, and from its first row north and its last row south. */
const PHASE = { half: 120, north: 140, south: 100 } as const

/**
 * The ways that lines take, each clear of the widest artwork and of the name under it. Between two phases run
 * three: the east way of the phase to the west, where its steps hand on to the one below; the middle way, on to
 * the next phase; the west way of the phase to the east, for a way past a step. A lane runs under a row.
 */
const EAST = 140
const MIDDLE = 160
const WEST = -140
const LANE = 120

/** The mark as this drawing lays it: the pack's plate made larger evenly, so that its letters are read while the whole sheet is in the window. */
const MARK = { size: { width: 80, depth: 40 }, letters: 'T D' } as const

export const SOURCE = {
  address: 'github.com/aws-samples/aws-incident-response-playbooks',
  playbook: 'IRP-Ransomware',
  commit: '6e2341d',
} as const

const NOTE = `Follows the playbook ${SOURCE.playbook} at ${SOURCE.address} (commit ${SOURCE.commit}) in our own words. Tampering and denial of service is our own reading. The app runs no step of it. The step times are guesses: change them. A sample, not official advice: make it yours.`

export const ROLES = { lead: 'Response lead', account: 'Account owner', backups: 'Backup owner' } as const

/** Who holds each step and each fork: the fact `owner` of the shape and the first words of its explanation read it here. */
const HELD_BY = {
  triage: ROLES.lead,
  going_on: ROLES.lead,
  record: ROLES.lead,
  cut_off: ROLES.lead,
  block: ROLES.lead,
  remove: ROLES.account,
  hold: ROLES.backups,
  search: ROLES.backups,
  restore: ROLES.backups,
  review: ROLES.lead,
} as const
type Held = keyof typeof HELD_BY

/**
 * How long a step takes where that is not the usual length of its shape, in seconds: guesses for a team to
 * change. The intruder is cut off and deleting is blocked inside the first hour; what follows takes hours. The
 * way of the story stays under the eight hours of a working day, so that a day of alarms finishes a response.
 */
const TAKES: Partial<Record<Held, number>> = {
  triage: 15 * MINUTE,
  record: 15 * MINUTE,
  block: 30 * MINUTE,
  remove: 2 * HOUR,
  hold: 1.5 * HOUR,
  search: 4 * HOUR,
  restore: 2 * HOUR,
  review: HOUR,
}

/** The length of a step as a fact of its shape, where the table gives one. */
const lasting = (key: Held): { takes?: number } => (TAKES[key] === undefined ? {} : { takes: TAKES[key] })

/** A step of the response, done at any hour and held by a role: a Response action where it changes the system, else a Human step. */
const step = (concept: 'human-step' | 'incident-action', key: Held, label: string, at: readonly [number, number]): ShapeSpec => ({ concept, label, at, factory: { hours: 'always', ...lasting(key), facts: { owner: HELD_BY[key] } } })

/** A fork that a role decides, with the answers to its question: the story takes the first. */
const fork = (key: Held, label: string, at: readonly [number, number], answers: readonly [string, string]): ShapeSpec => ({
  concept: 'decision',
  label,
  at,
  factory: { outcomes: { [answers[0]]: 1, [answers[1]]: 0 }, ...lasting(key), facts: { owner: HELD_BY[key] } },
})

/** A role above and a thing below take no part in a run: no work comes to them, and no finding asks for a line to them. */
const OUTSIDE_RUNS = { factory: { role: 'none' } } as const

/** What a step or a fork says: who is in charge of it first, where a person reads the step. */
const held = (key: Held, words: string): Explained => ({ shapes: [key], says: [`In charge: the ${HELD_BY[key].toLowerCase()}. ${words}`] })

const SAID: readonly Explained[] = [
  { shapes: ['lead'], says: ['Leads the response from the alarm to the review. May stop the damage without asking anyone first, if the organisation agreed to that in writing before any attack.'] },
  { shapes: ['account_owner'], says: ['Looks after the cloud account that was struck and knows what runs in it. Is told at once, and removes or sets back what the intruder made or changed.'] },
  { shapes: ['backup_owner'], says: ['Looks after the backups. Knows where every copy is kept and how to restore from it. Starts the trial restore as soon as the damage is stopped.'] },
  { shapes: ['detect'], says: ['Find out what is happening and how bad it is.'] },
  { shapes: ['contain'], says: ['Stop the harm, then undo what the intruder made or changed.'] },
  { shapes: ['recover'], says: ['Bring the data back, then the systems that need it.'] },
  { shapes: ['after'], says: ['Learn from it, and change what let it happen.'] },
  { shapes: ['alarm'], says: ['A monitoring tool or a colleague reports that data or backups are being deleted in bulk, or made unreadable with a data key that is not yours. A message from a stranger who claims to hold your data is a reason to look, and no proof yet.'] },
  { shapes: ['incident'], says: ['What went wrong, as the team names it. Ransomware: someone with a stolen sign-in deletes data and backups or makes them unreadable, so that the people who need them cannot use them. The mark at its edge says the kinds of threat: tampering and denial of service.'] },
  { shapes: ['kinds'], says: [kindsOfLabel(MARK.letters).map((kind) => `${kind.name}: ${kind.means}`).join(' ')] },
  held('triage', 'Find out fast how bad it is, in minutes and not in hours. Are the backups still there? Where is data being deleted or made unreadable, with which sign-in, and is that happening right now? Note each answer with its time. If nothing was deleted or changed and no sign-in was misused, it is a false alarm: write that down, show any message to your legal people, and stop here.'),
  held('going_on', 'Yes, if data was deleted or made unreadable in the last quarter of an hour, and yes if you cannot tell: the audit trail runs minutes late and may not show single files. Then stop the damage first and gather evidence after: what is deleted while you look may be gone for good. Only if it has clearly stopped is there time to record what you see first.'),
  held('record', 'Take a quarter of an hour, no more. Write down what is gone, what is unreadable, which backups are still listed, and any message that was left. Keep a copy of the audit trail. Then cut the intruder off all the same: one who has stopped can start again. If the deleting starts again, leave this and cut the intruder off at once.'),
  held('cut_off', 'Switch off the sign-in that the intruder uses, and end the sessions that were opened with it. Do it at once. It needs no yes from anyone: tell the account owner while you do it. Write down the time. If you cannot tell which sign-in it is, go straight on to Block all deleting.'),
  held('block', 'In every account that was struck, forbid deleting for everyone but the people of the response: data, backups, the audit trail, and the data keys, which keep data readable. Write down the time. A second account that the intruder cannot reach gets a copy of every backup that is left. This needs no yes either, though normal work stops with it. Tell the account owner and your legal or privacy people today: the law may ask you to report lost data within days.'),
  held('remove', 'If the state was not recorded yet, record it now: what is gone, and a copy of the audit trail. Look first for deleting that the intruder set for later: a data key due to be destroyed, a rule that lets data run out, backups kept for no time. Cancel it. Then find how the intruder got in and close that way. Find everything that was made or changed: loosened rules, small programs, new sign-in keys, new users, other ways in. Write each one down, then take it away or set it back. Keep every data key, also one that the intruder made, and guard it where the intruder cannot reach it: it may be the only way to read that data again. Change every password and secret that the stolen sign-in could read.'),
  held('hold', 'Yes, only if a trial restore into an empty place gives back data that works, from a backup made before the intruder got in. Try first the backups that were protected against deletion before the attack. A list of backups proves nothing: they may be empty or changed. Show the result to the response lead. If no trial works, or you are not sure, restore nothing yet and search for other copies.'),
  held('search', 'Look everywhere a copy may lie: older versions that the storage kept, copies in other regions and accounts, files that a team saved on its own machines. Ask your security team and the support of your cloud provider: they may know places that you do not. Try each copy in an empty place before you rely on it.'),
  held('restore', 'Restore the most important systems first, in the order that the account owner sets, into a clean place, and check with their owners that they work before anyone uses them. Data that is in no copy is built again or written down as lost, and the people it concerns are told. When the data is back and the audit trail has shown nothing of the intruder for a day, the response lead lifts the block on deleting. See that backups run again.'),
  held('review', 'Within a few days, write down what happened hour by hour. Then ask how the next one is stopped earlier, never who is to blame. Protect the backups against deletion where they were not, and practise a restore. Then change this drawing to what you learned.'),
  { shapes: ['evidence'], says: ['What is kept as proof, in a second account: the audit trail of those days, the list of what was deleted or changed, and any message that was left. Only the people of the response can reach it, and nothing in it can be changed.'] },
  { shapes: ['trail'], says: ['The record of what is done in the account, such as AWS CloudTrail. It answers who deleted or changed what, from where and when. It shows changes to single files only if that was turned on before the attack.'] },
  { shapes: ['data'], says: ['What the intruder goes for: files in storage, the disks of machines, databases. Deleted or made unreadable, it is of no use to the people who need it.'] },
  { shapes: ['backups'], says: ['Copies of the data, made before the attack. An intruder deletes them first where that is possible. A backup that no sign-in can delete for a set time, however powerful, is the one most likely to hold.'] },
]

export function ransomware(theme?: string): ArchDocument {
  const d = startDiagram('Ransomware in a cloud account', { background: background('blueprint'), shapeTheme: theme })

  d.layer('involved', { name: 'What is involved', color: layerTint('violet') })
  d.layer('response', { name: 'The response', color: layerTint('green'), ground: true })
  d.layer('who', { name: 'Who', color: layerTint('orange') })

  /* ------------------------------------------------------------- shapes */

  d.shape('who', 'lead', { concept: 'on-call', label: ROLES.lead, at: [X.detect, Z.who], ...OUTSIDE_RUNS })
  d.shape('who', 'account_owner', { concept: 'person', label: ROLES.account, at: [X.contain, Z.who], ...OUTSIDE_RUNS })
  d.shape('who', 'backup_owner', { concept: 'person', label: ROLES.backups, at: [X.recover, Z.who], ...OUTSIDE_RUNS })

  // A phase is drawn before the steps it frames.
  const phase = (key: string, label: string, x: number): void =>
    d.shape('response', key, {
      concept: 'incident-phase',
      label,
      at: [x, (Z.first - PHASE.north + Z.third + PHASE.south) / 2],
      size: { width: 2 * PHASE.half, depth: Z.third + PHASE.south - (Z.first - PHASE.north) },
    })
  phase('detect', 'Detect and analyse', X.detect)
  phase('contain', 'Contain and eradicate', X.contain)
  phase('recover', 'Recover', X.recover)
  phase('after', 'Afterwards', X.after)

  // West of the first phase: the alarm, under it the Incident with its mark at its north edge, then the note.
  d.shape('response', 'alarm', { concept: 'alarm', label: 'Mass deletion seen', at: [X.west, Z.first], factory: { every: DAY } })
  d.shape('response', 'incident', { concept: INCIDENT, label: 'Ransomware', at: [X.west, Z.second] })
  d.shape('response', 'kinds', { concept: STRIDE_MARK, label: MARK.letters, at: [X.west + 40, Z.second - 80], size: MARK.size, style: { bold: true } })
  d.shape('response', 'note', { kind: 'note', label: NOTE, at: [X.west, Z.third], size: { width: 240, depth: 180 } })

  d.shape('response', 'triage', step('human-step', 'triage', 'Triage the alarm', [X.detect, Z.first]))
  d.shape('response', 'going_on', fork('going_on', 'Is it still going on?', [X.detect, Z.second], ['yes or not sure', 'it has clearly stopped']))
  d.shape('response', 'record', step('human-step', 'record', 'Record what you see', [X.detect, Z.third]))

  d.shape('response', 'cut_off', step('incident-action', 'cut_off', 'Cut off the intruder', [X.contain, Z.first]))
  d.shape('response', 'block', step('incident-action', 'block', 'Block all deleting', [X.contain, Z.second]))
  d.shape('response', 'remove', step('incident-action', 'remove', 'Remove what was added', [X.contain, Z.third]))

  d.shape('response', 'hold', fork('hold', 'Do backups hold?', [X.recover, Z.first], ['yes', 'no or not sure']))
  d.shape('response', 'search', step('human-step', 'search', 'Search for other copies', [X.recover, Z.second]))
  d.shape('response', 'restore', step('incident-action', 'restore', 'Restore the data', [X.recover, Z.third]))

  d.shape('response', 'review', step('human-step', 'review', 'Review without blame', [X.after, Z.first]))

  d.shape('involved', 'evidence', { concept: 'incident-evidence', label: 'Evidence set aside', at: [X.west, Z.involved] })
  d.shape('involved', 'trail', { concept: 'audit-log', label: 'Audit trail', at: [X.detect, Z.involved], ...OUTSIDE_RUNS })
  d.shape('involved', 'data', { concept: 'database', label: 'Stored data', at: [X.contain, Z.involved], ...OUTSIDE_RUNS })
  d.shape('involved', 'backups', { concept: 'storage', label: 'Backups', at: [X.recover, Z.involved], ...OUTSIDE_RUNS })

  /* --------------------------------------------------------- connectors */

  // No line meets the south side of a shape, where its name may hang. A step hands on to the one below it by
  // its east side: down the east way of its phase, along the lane, and in from the north.
  const below = (x: number, z: number): Array<[number, number]> => [[x + EAST, z], [x + EAST, z + LANE], [x, z + LANE]]
  // The last step of a phase hands on to the next phase: up the middle way, into the west side of its first step.
  const onward = (x: number, z: number): Array<[number, number]> => [[x + MIDDLE, z], [x + MIDDLE, Z.first]]

  d.link('alarm', 'triage', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('triage', 'going_on', linkSpec(handOff, { from: 'e', to: 'n', via: below(X.detect, Z.first) }))
  d.link('going_on', 'cut_off', linkSpec(on('yes or not sure'), { from: 'e', to: 'w', via: onward(X.detect, Z.second) }))
  // The damage has clearly stopped: down the west way of its phase, into the west side of the step that records.
  d.link('going_on', 'record', linkSpec(on('it has clearly stopped', 'warn'), { from: 'w', to: 'w', via: [[X.detect + WEST, Z.second], [X.detect + WEST, Z.third]] }))
  // Recording is no end and has a bound: the intruder is cut off all the same. Its line joins the fork's own way there.
  d.link('record', 'cut_off', linkSpec(handOff, { from: 'n', to: 'w', via: [[X.detect, Z.second + LANE], [X.detect + MIDDLE, Z.second + LANE], [X.detect + MIDDLE, Z.first]] }))

  d.link('cut_off', 'block', linkSpec(handOff, { from: 'e', to: 'n', via: below(X.contain, Z.first) }))
  d.link('block', 'remove', linkSpec(handOff, { from: 'e', to: 'n', via: below(X.contain, Z.second) }))
  // In above the middle of that side, where the way to the restore leaves.
  d.link('remove', 'hold', linkSpec(handOff, { from: 'e', to: 'w', toOffset: -0.4, via: [[X.contain + MIDDLE, Z.third], [X.contain + MIDDLE, Z.second]] }))

  // The backups hold: down the west way of its phase, past the search, into the west side of the restore.
  d.link('hold', 'restore', linkSpec(on('yes'), { from: 'w', to: 'w', via: [[X.recover + WEST, Z.first], [X.recover + WEST, Z.third]] }))
  d.link('hold', 'search', linkSpec(on('no or not sure', 'warn'), { from: 'e', to: 'n', via: below(X.recover, Z.first) }))
  d.link('search', 'restore', linkSpec(handOff, { from: 'e', to: 'n', via: below(X.recover, Z.second) }))
  d.link('restore', 'review', linkSpec(handOff, { from: 'e', to: 'w', via: onward(X.recover, Z.third) }))

  /* ---------------------------------------------------------- scenarios */

  d.scenario('evening', {
    name: 'A stolen sign-in deletes backups and data',
    about: 'A stolen sign-in deletes backups and makes data unreadable. The team stops the damage first, removes what was added, finds backups that still hold and restores.',
    starts: [{ at: 'alarm', label: 'Backups deleted in bulk' }],
    steps: [
      { hop: 'alarm_to_triage', title: 'Backups vanish', say: 'A monitoring tool reports that backups are being deleted in bulk. The alarm starts the response.', notes: 'Ask the room: who here would see this first, and how long after it began?' },
      { hop: 'triage_to_going_on', title: 'Triage', say: 'Within minutes the response lead knows enough: one account, the sign-in of a developer, and files that have become unreadable.', notes: 'Let them say what they would look at first. Stop them soon: a quarter of an hour is all the time there is.' },
      { hop: 'going_on_to_cut_off', title: 'Stop the damage first', say: 'The deleting is still going on. The response lead stops the damage at once, before the evidence is complete.', notes: 'Ask what they do not know yet, and whether knowing it would change the next step.' },
      { hop: 'cut_off_to_block', title: 'Cut off the intruder', say: 'The response lead switches the sign-in off and asks nobody first. The account owner is told while it happens.', notes: 'Who in this team may do that today without a yes, and where is that written down?' },
      { hop: 'block_to_remove', title: 'Block all deleting', say: 'Nobody but the people of the response can delete anything in the account now. A copy of every backup that is left goes to a second account.', notes: 'Which normal work stops with this, and who must hear of it today?' },
      { hop: 'remove_to_hold', title: 'Remove what was added', say: 'The account owner closes the way in and removes what the intruder made: a new user, two sign-in keys, a small program. The data key of the intruder is kept and guarded.', notes: 'Have them list what a stranger could have made or changed.' },
      { hop: 'hold_to_restore', title: 'Some backups hold', say: 'Some backups were protected against deletion before the attack, and a trial restore from one of them works. The response goes on to restoring.', notes: 'How would they know that of their own backups, and when was a restore last tried?' },
      { hop: 'restore_to_review', title: 'Restore', say: 'The backup owner restores the most important systems first and checks that they work: days of work in a real response. Then the response lead lifts the block on deleting.', notes: 'Which systems come first, and who decides that?' },
      { at: 'review', title: 'Review without blame', say: 'The review asks how the next one is stopped earlier, never who is to blame.', notes: 'Close with one thing that each role will change.' },
      { at: 'record', title: 'When the damage has stopped', say: 'If it is clear that nothing is being deleted any more, there is a quarter of an hour to record what is there before anything is changed. The intruder is cut off all the same.', notes: 'Ask why they would still cut the intruder off.' },
      { at: 'search', title: 'When the backups are in doubt', say: 'If no trial restore works, or nobody can say, nothing is restored yet. The backup owner searches for every other copy and asks for help.', notes: 'Ask whom they would call, and whether the number is written down today.' },
      { at: 'incident', title: 'Which kinds of threat', say: 'The mark at the Incident says T and D: tampering, because data is changed that should not be, and denial of service, because people are kept from their data.', notes: 'Ask which kind it would also be if the intruder had read the data (information disclosure).' },
      { at: 'note', title: 'Make it yours', say: 'This is a sample. Save a copy, and change the roles, the systems and the steps to your own.' },
    ],
  })

  /* -------------------------------------------------------------- views */

  d.view('overview', 'Overview', orbitPose([0, 100, 0], 24, 36, 2700))

  const drawing = d.build()
  // The mark speaks of the Incident: both are one group.
  if (group(drawing, ['n_incident', 'n_kinds'], 'kinds_of_the_incident').length === 0) throw new Error('The mark could not join the group of the Incident')
  return explain(drawing, SAID)
}
