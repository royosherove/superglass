import { group } from '../../model/group'
import type { ArchDocument, NodeFactory } from '../../model/types'
import { INCIDENT, STRIDE, STRIDE_MARK } from '../../threats/stride'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import type { ShapeSpec } from '../builder'
import { explain } from '../explain'
import type { Explained } from '../explain'
import { DAY, MINUTE, handOff, on } from '../factory/kit'
import { background, layerTint } from '../palette'

/**
 * A stolen access key: an incident response playbook as an ordinary drawing, to lay out, to walk in an exercise
 * and to make one's own.
 *
 * Three layers, three bands from north to south:
 *
 *   Who               the roles that hold the steps, never a name
 *   The response      four parts in a row, the steps of each one under the other; west of the first part
 *                     the signal, under it the incident with its mark, and the note
 *   What is involved  the things the steps touch; the only layer that says the words of a cloud
 *
 * The drawing wears the pack Incident response. A part of the response is a Response phase, which frames its
 * steps. A step that changes the system is a Response action, and every other step a Human step: both say who
 * holds them by the fact `owner`, a role of the layer above, and their explanations open with that role. The
 * Incident says what went wrong, and the STRIDE mark in its group says its kinds of threat: the mark stands
 * south of it, where the 3D view does not hide it. The Evidence is what is kept. A fork is a Decision
 * whose ways out are named by the answers to its question. A key that lay in the open goes on to containing
 * whatever the audit trail shows: only a use that nobody can explain leads to the call for help. A second way
 * leads there from the watch, once the way back to containing has been taken three times. The call for help is
 * no end: from it a stolen key goes on to containing, by a line that joins the first fork's own. Two things below
 * are still planned: they are what a team prepares before the day.
 *
 * Free on purpose: the third row of "Afterwards".
 *
 * The one scenario is the story of one key, told along the way that a response usually takes: nothing is
 * checked, and every step works at all hours, so that the walk never waits for a morning. One step has a length
 * of its own, the watch, whose name says it; the others keep the usual one of a step, which says nothing of a
 * real response. An alarm is rare: a working day brings so few that no response waits for another.
 *
 * The drawing follows a public playbook in words of its own; the note on it names that source and its commit.
 * Nothing of the playbook is copied and nothing of it is run.
 */

/** Column centres from west to east: the signal with the note under it, then the four parts. */
const X = { west: -660, detect: -360, contain: -40, recover: 280, after: 600 } as const

/** Row centres from north to south: the roles, the three rows of steps, the things. */
const Z = { who: -480, first: -200, second: 0, third: 200, involved: 460 } as const

/** A part reaches this far from the middle of its column, and from its first row north and its last row south. */
const PART = { half: 120, north: 140, south: 100 } as const

/**
 * The ways that lines take, each clear of the widest artwork and of the name under it. Between two parts run
 * three: the east way of the part to the west, where its steps hand on to the one below; the middle way, on to
 * the next part; the west way of the part to the east, for a way back. A lane runs under a row, and one over
 * the first row.
 */
const EAST = 140
const MIDDLE = 160
const WEST = -140
const LANE = 120
const OVER = Z.first - 80

export const SOURCE = {
  address: 'github.com/aws-samples/aws-incident-response-playbooks',
  playbook: 'IRP-CredCompromise',
  commit: '6e2341d',
} as const

/** The kinds of threat that the incident is a case of, by their letters in the order of the word. */
const KINDS = STRIDE.filter((kind) => kind.letter === 'S' || kind.letter === 'E')
const KINDS_NAMED = KINDS.map((kind) => kind.name.toLowerCase()).join(' and ')

const NOTE = `Follows the playbook ${SOURCE.playbook} at ${SOURCE.address} (commit ${SOURCE.commit}) in our own words. That it is the playbook for a stolen key, a case of ${KINDS_NAMED}, is our own reading. A sample, not official advice. Save a copy and make it yours.`

/** A mark as this drawing lays it: the pack's chip made larger evenly, with a bold letter, so that it is read while the whole sheet is in the window. */
const MARK = { size: { width: 80, depth: 40 }, style: { bold: true } } as const

export const ROLES = { lead: 'Response lead', account: 'Account owner', application: 'Application owner' } as const

/** Who holds each step and each fork: the fact `owner` of the shape and the first words of its explanation read it here. */
const HELD_BY = {
  triage: ROLES.lead,
  used: ROLES.lead,
  help: ROLES.lead,
  switch_off: ROLES.account,
  watch: ROLES.lead,
  remove: ROLES.account,
  gone: ROLES.lead,
  new_key: ROLES.application,
  timeline: ROLES.lead,
  review: ROLES.lead,
} as const
type Held = keyof typeof HELD_BY

/** A step that a person does at any hour, held by a role, and what else it does in a run. */
const step = (key: Held, label: string, at: readonly [number, number], run: Partial<NodeFactory> = {}, concept = 'human-step'): ShapeSpec => ({ concept, label, at, factory: { hours: 'always', ...run, facts: { owner: HELD_BY[key] } } })

/** A step that changes the system: it runs as any other step does. */
const action = (key: Held, label: string, at: readonly [number, number]): ShapeSpec => step(key, label, at, {}, 'incident-action')

/** A role above and a thing below take no part in a run: no work comes to them, and no finding asks for a line to them. */
const OUTSIDE_RUNS = { factory: { role: 'none' } } as const

/** A way back is taken this often at the most: then the step that it passes sends the work on to the call for help. */
const ROUNDS = 3

/** A fork that a role decides, with the answers to its question: the story takes the first. */
const fork = (key: Held, label: string, at: readonly [number, number], answers: readonly [string, string]): ShapeSpec => ({
  concept: 'decision',
  label,
  at,
  factory: { outcomes: { [answers[0]]: 1, [answers[1]]: 0 }, facts: { owner: HELD_BY[key] } },
})

/** What a step or a fork says: who is in charge of it first, where a person reads the step. */
const held = (key: Held, words: string): Explained => ({ shapes: [key], says: [`In charge: the ${HELD_BY[key].toLowerCase()}. ${words}`] })

const SAID: readonly Explained[] = [
  { shapes: ['lead'], says: ['Leads the response from the alarm to the review, and decides at both forks.'] },
  { shapes: ['account_owner'], says: ['Looks after the cloud account that the key belongs to. Switches keys off and removes things in it.'] },
  { shapes: ['application_owner'], says: ['Looks after the program that used the key, here the report job. Gives it a new key.'] },
  { shapes: ['contain'], says: ['Stop the harm: the key can do nothing more.'] },
  { shapes: ['recover'], says: ['Take out all that the stranger left, then get the work going again.'] },
  { shapes: ['incident'], says: ['What went wrong, as the team names it: a stranger holds an access key of the account. The whole response is for this one thing, and the mark beside it says its kinds of threat.'] },
  { shapes: ['kinds'], says: [`${KINDS.map((kind) => `${kind.name}: ${kind.means}`).join(' ')} Here a stranger signs in as the report job, and may use the key to get more rights.`] },
  { shapes: ['evidence'], says: ['Kept as proof of what happened: the old key stays in place, switched off, until the timeline is written. Then it can be deleted.'] },
  { shapes: ['alarm'], says: ['A scanning tool, your cloud provider or a colleague reports an access key where anyone can read it, or a key that does things nobody expects. Either alarm starts the same response.'] },
  held('triage', 'Find out fast how bad it is. First see whether the key still works, then what it is allowed to do, in which accounts, and who has used it. Note each finding at once: the later steps need your notes.'),
  held('used', 'Yes, if the key lay where anyone can read it, used or not: you cannot tell who has copied it. Yes, if a stranger used it. Either way it is switched off now. Only a key that was never in the open, with a use nobody can explain, takes the other way: do not guess, call for help.'),
  held('help', 'Ask the people who know more, your security team or the support of your cloud provider, and decide with them. A stolen key goes on to Contain. For a key that is still at work after three rounds, keep containing as they advise. Only a key that was never in the open, whose use proves to be your own, is written down, and the response ends here.'),
  held('switch_off', 'Switch the key off and end every sign-in that was started with it. Write down the time. Leave the key in place for now: switched off it does no harm, and it stays evidence. Switch it on again only if the alarm proves false.'),
  held('watch', 'Read the audit trail for half an hour: what the key did, and whether it or anything made with it is still at work. Switch off what is, and watch again: that is one round. Call for help early, after three rounds at the latest. If the key read data about people, tell your legal or privacy people today.'),
  held('remove', 'Find how the key got out, and everything that was made or changed with it: other keys, new users, other ways in, more rights, small programs. Write each one down, then take it away or set it back.'),
  held('gone', 'Yes, when the audit trail shows nothing new for half an hour after the last removal, and every password and secret that the key could read has been changed. If not, the response goes back to Contain.'),
  held('new_key', 'Close the leak first, or the new key gets out the same way. Then give the job a new key and check that it works.'),
  held('timeline', 'Do it within two days, before memories fade. List each event with its hour and where you read it. Then the old key can be deleted.'),
  held('review', 'Ask how the next one is caught earlier and made harmless, never who is to blame. Then change this drawing to what you learned.'),
  { shapes: ['trail'], says: ['The record of what is done in the account, such as AWS CloudTrail. It answers who used the key, from where and for what. Reads of stored data show only where that was turned on before the day.'] },
  { shapes: ['key'], says: ['A secret that lets a program sign in to the cloud account as one user. It works until someone switches it off. It is what was stolen.'] },
  { shapes: ['job'], says: ['The program that signed in with the key. It stops when the key is switched off: tell its owner as you do it, and do not wait for a yes.'] },
  { shapes: ['evidence_store'], says: ['Planned: a place in a second account for what is kept as evidence. Only the people of the response may put things there.'] },
  { shapes: ['short_lived'], says: ['Planned: the job gets access that ends by itself after a short time, so that there is no lasting key to steal.'] },
]

export function stolenAccessKey(theme?: string): ArchDocument {
  const d = startDiagram('A stolen access key', { background: background('blueprint'), shapeTheme: theme })

  d.layer('involved', { name: 'What is involved', color: layerTint('violet') })
  d.layer('response', { name: 'The response', color: layerTint('green'), ground: true })
  d.layer('who', { name: 'Who', color: layerTint('orange') })

  /* ------------------------------------------------------------- shapes */

  d.shape('who', 'lead', { concept: 'on-call', label: ROLES.lead, at: [X.detect, Z.who], ...OUTSIDE_RUNS })
  d.shape('who', 'account_owner', { concept: 'person', label: ROLES.account, at: [X.contain, Z.who], ...OUTSIDE_RUNS })
  d.shape('who', 'application_owner', { concept: 'person', label: ROLES.application, at: [X.recover, Z.who], ...OUTSIDE_RUNS })

  // A part is drawn before the steps it frames.
  const part = (key: string, label: string, x: number): void =>
    d.shape('response', key, {
      concept: 'incident-phase',
      label,
      at: [x, (Z.first - PART.north + Z.third + PART.south) / 2],
      size: { width: 2 * PART.half, depth: Z.third + PART.south - (Z.first - PART.north) },
    })
  part('detect', 'Detect and analyse', X.detect)
  part('contain', 'Contain', X.contain)
  part('recover', 'Eradicate and recover', X.recover)
  part('after', 'Afterwards', X.after)

  d.shape('response', 'alarm', { concept: 'alarm', label: 'Key seen in public', at: [X.west, Z.first], factory: { every: DAY } })
  d.shape('response', 'incident', { concept: INCIDENT, label: 'Stolen access key', at: [X.west, Z.second] })
  d.shape('response', 'kinds', { concept: STRIDE_MARK, label: KINDS.map((kind) => kind.letter).join(' '), at: [X.west, Z.second + 120], ...MARK })
  d.shape('response', 'note', { kind: 'note', label: NOTE, at: [X.west, Z.third + 40], size: { width: 240, depth: 180 } })

  d.shape('response', 'triage', step('triage', 'Triage the alarm', [X.detect, Z.first]))
  d.shape('response', 'used', fork('used', 'Is the key stolen?', [X.detect, Z.second], ['yes', 'cannot tell']))
  d.shape('response', 'help', step('help', 'Call for help', [X.detect, Z.third]))

  d.shape('response', 'switch_off', action('switch_off', 'Switch the key off', [X.contain, Z.first]))
  d.shape('response', 'watch', step('watch', 'Watch for 30 minutes', [X.contain, Z.second], { laps: ROUNDS, takes: 30 * MINUTE }))
  d.shape('response', 'evidence', { concept: 'incident-evidence', label: 'Switched-off key', at: [X.contain, Z.third] })

  d.shape('response', 'remove', action('remove', 'Remove what was added', [X.recover, Z.first]))
  d.shape('response', 'gone', fork('gone', 'Is the stranger gone?', [X.recover, Z.second], ['yes', 'not yet']))
  d.shape('response', 'new_key', action('new_key', 'Issue a new key', [X.recover, Z.third]))

  d.shape('response', 'timeline', step('timeline', 'Write the timeline', [X.after, Z.first]))
  d.shape('response', 'review', step('review', 'Review without blame', [X.after, Z.second]))

  d.shape('involved', 'evidence_store', { concept: 'storage', label: 'Evidence store', at: [X.west, Z.involved], state: 'planned', ...OUTSIDE_RUNS })
  d.shape('involved', 'trail', { concept: 'audit-log', label: 'Audit trail', at: [X.detect, Z.involved], ...OUTSIDE_RUNS })
  d.shape('involved', 'key', { concept: 'secret', label: 'Access key', at: [X.contain, Z.involved], ...OUTSIDE_RUNS })
  d.shape('involved', 'job', { concept: 'service', label: 'Report job', at: [X.recover, Z.involved], ...OUTSIDE_RUNS })
  d.shape('involved', 'short_lived', { concept: 'identity', label: 'Short-lived access', at: [X.after, Z.involved], state: 'planned' })

  /* --------------------------------------------------------- connectors */

  // No line meets the south side of a shape, where its name may hang. A step hands on to the one below it by
  // its east side: down the east way of its part, along the lane, and in from the north.
  const below = (x: number, z: number): Array<[number, number]> => [[x + EAST, z], [x + EAST, z + LANE], [x, z + LANE]]
  // The last step of a part hands on to the next part: up the middle way, into the west side of its first step.
  const onward = (x: number, z: number): Array<[number, number]> => [[x + MIDDLE, z], [x + MIDDLE, Z.first]]

  d.link('alarm', 'triage', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('triage', 'used', linkSpec(handOff, { from: 'e', to: 'n', via: below(X.detect, Z.first) }))
  d.link('used', 'switch_off', linkSpec(on('yes'), { from: 'e', to: 'w', via: onward(X.detect, Z.second) }))
  // Nobody can tell: down the west way of its part, into the west side of the call for help.
  d.link('used', 'help', linkSpec(on('cannot tell', 'warn'), { from: 'w', to: 'w', via: [[X.detect + WEST, Z.second], [X.detect + WEST, Z.third]] }))
  // The call for help is no end: a stolen key goes on to containing. Its line joins the fork's own way there.
  d.link('help', 'switch_off', linkSpec(handOff, { label: 'stolen', from: 'n', to: 'w', via: [[X.detect, Z.second + LANE], [X.detect + MIDDLE, Z.second + LANE], [X.detect + MIDDLE, Z.first]] }))

  d.link('switch_off', 'watch', linkSpec(handOff, { from: 'e', to: 'n', via: below(X.contain, Z.first) }))
  d.link('watch', 'remove', linkSpec(handOff, { from: 'e', to: 'w', via: onward(X.contain, Z.second) }))
  // Three rounds and the key is still at work: down the west way of its part, to the call for help.
  d.link('watch', 'help', linkSpec(on('gaveUp', 'bad', 'still at work'), { from: 'w', to: 'e', via: [[X.contain + WEST, Z.second], [X.contain + WEST, Z.third]] }))

  d.link('remove', 'gone', linkSpec(handOff, { from: 'e', to: 'n', via: below(X.recover, Z.first) }))
  d.link('gone', 'new_key', linkSpec(on('yes'), { from: 'e', to: 'n', via: below(X.recover, Z.second) }))
  // The way back: up the west way of its part, along the lane over the first row, down into the step that contains.
  d.link('gone', 'switch_off', linkSpec(on('not yet', 'bad'), { from: 'w', to: 'n', via: [[X.recover + WEST, Z.second], [X.recover + WEST, OVER], [X.contain, OVER]] }))

  d.link('new_key', 'timeline', linkSpec(handOff, { from: 'e', to: 'w', via: onward(X.recover, Z.third) }))
  d.link('timeline', 'review', linkSpec(handOff, { from: 'e', to: 'n', via: below(X.after, Z.first) }))

  /* ---------------------------------------------------------- scenarios */

  d.scenario('found', {
    name: 'A key leaks into a public code repository',
    about: 'One access key lies in the open. The team finds out what it reached, switches it off, removes what was made with it, gives the job a new key and learns from it.',
    starts: [{ at: 'alarm', label: 'An access key in a public repository' }],
    steps: [
      { hop: 'alarm_to_triage', title: 'A key leaks', say: 'An access key is seen in a public code repository. The alarm starts the response.', notes: 'Ask the room: who here would see this first, and at what hour?' },
      { hop: 'triage_to_used', title: 'Triage', say: 'The response lead finds out what the key may do and who has used it. The audit trail shows calls from an address nobody knows.', notes: 'Let them name where they would look before you point at the audit trail.' },
      { hop: 'used_to_switch_off', title: 'Stolen', say: 'The key lay in the open, so it counts as stolen, used or not. The response goes on to Contain at once.', notes: 'The other way out: a key that was never in the open, with a use nobody can explain. What would they check before they call for help?' },
      { hop: 'switch_off_to_watch', title: 'Switch it off', say: 'The account owner has the key switched off. It is not deleted yet: it is still evidence.', notes: 'Ask the application owner what stops working now, and who must be told.' },
      { hop: 'watch_to_remove', title: 'Watch', say: 'For half an hour the response lead reads the audit trail. Nothing comes from the key.', notes: 'What if something did? Let them name what else to switch off.' },
      { hop: 'remove_to_gone', title: 'Remove what was added', say: 'The account owner finds how the key got out and removes what was made with it, after writing it down: other keys, new users and other ways in.', notes: 'Have them list what a stranger could have made or changed.' },
      { hop: 'gone_to_new_key', title: 'Gone, or not yet', say: 'Nothing that the stranger made is left. If something were, the response would go back to Contain.', notes: 'Trace the red line back to Contain, so that the room has seen it.' },
      { hop: 'new_key_to_timeline', title: 'A new key', say: 'The leak is closed first. Only then does the application owner give the job a new key.', notes: 'Who checks that the job works again?' },
      { hop: 'timeline_to_review', title: 'The timeline', say: 'The timeline is written within two days, before memories fade.', notes: 'Who writes it, and where is it kept?' },
      { at: 'review', title: 'Review without blame', say: 'The review asks how to be faster next time, never who is to blame.', notes: 'Close with one change that each role takes away.' },
      { at: 'help', title: 'When to call for help', say: 'Two ways lead to a call for help: nobody can tell who used the key, or it is still at work after three rounds of containing. A stolen key goes on to Contain from there.', notes: 'Ask whom they would call, and whether the number is written down today.' },
      { at: 'evidence_store', title: 'What is still planned', say: 'Two things below are planned and not built: a place for evidence, and access that ends by itself.', notes: 'Set the state of each to what is true for this team.' },
      { at: 'note', title: 'Make it yours', say: 'This is a sample. Save a copy, and change the roles, the systems and the steps to your own.' },
    ],
  })

  /* -------------------------------------------------------------- views */

  d.view('overview', 'Overview', orbitPose([0, 100, 0], 24, 36, 2700))

  const drawing = d.build()
  if (group(drawing, ['n_incident', 'n_kinds'], 'kinds_of_incident').length === 0) throw new Error('The mark could not join the group of the incident')
  return explain(drawing, SAID)
}
