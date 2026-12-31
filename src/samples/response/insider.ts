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
 * Data leaves through a staff account: an incident response playbook as an ordinary drawing, made with the shapes of the pack
 * Incident response, to lay out, to walk in an exercise and to make one's own.
 *
 * Three layers, three bands from north to south:
 *
 *   Who               the roles that hold the steps and that decide, never a name
 *   The response      the alarm, the Incident with its mark and the note, then four Response phases in a row,
 *                     the steps of each one under the other
 *   What is involved  the things the steps touch and the Evidence; the only layer that says the words of a cloud
 *
 * A step that changes the system is a Response action, a step that looks, copies or learns is a Human step.
 * Each says who holds it by the fact `owner`, a role of the layer above, and its explanation opens with that
 * role. A fork is a Decision whose ways out are named by the answers to its question, and each way leads on.
 *
 * What this drawing is for: evidence is kept before anything is paused or switched off, and that has a bound.
 * While data is leaving, and whenever nobody can tell, the first fork leads to a copy of a quarter of an hour
 * and then to the pause; only data that has clearly stopped leaving gives two hours to keep all of it first,
 * and then the pause waits for a yes. The pause is narrow: one staff account loses its access to the data that
 * is leaving, or its ways out, and keeps the rest of its work. The yes for it is asked in the call of triage,
 * so that one quarter of an hour holds the copy and the wait. Legal counsel owns the pause and names the day
 * when it is asked again; the HR lead is told at its minute and says what the person hears. Whether all access
 * ends is decided by legal counsel and HR, and doubt there keeps the pause and nothing more.
 *
 * Every word speaks of a staff account and of what it did, never of a person: no word says who is at fault,
 * nobody is told to read what is private, and the response hands over what happened, never why. The drawing is
 * named for what happens to data; the trade's name for the case is said once, as the name of a kind of case.
 *
 * Two acts have two names in every word: to pause takes away the access to one set of data, to end all access
 * switches the sign-in off. The word account alone always means the staff account.
 *
 * The Incident says what went wrong. The STRIDE mark at its north edge is in its group and says its kinds, I
 * and R: its explanation is the sentences of the one table of the six kinds.
 *
 * The one scenario is the story of one response, told along the way that the first answer of each fork takes.
 * Every step works at all hours, so that the walk never waits for a morning. Each step has a length of its own
 * (`TAKES`): guesses, so that the clock of the story says hours; the note on the drawing says that they are
 * guesses to change, and the step of the story that closes the ways out says that a real response takes days.
 * An alarm is rare: a working day brings so few that no response waits for another.
 *
 * The drawing follows a public playbook in words of its own; the note on it names that source and its commit,
 * and says where the drawing goes further than it: it looks at the alarm and may pause before a yes.
 * Nothing of the playbook is copied and nothing of it is run.
 */

/** Column centres from west to east: the alarm, the Incident and the note, then the four phases. */
const X = { west: -660, detect: -360, contain: -40, decide: 280, close: 600 } as const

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
const MARK = { size: { width: 80, depth: 40 }, letters: 'I R' } as const

export const SOURCE = {
  address: 'github.com/aws-samples/aws-incident-response-playbooks',
  playbook: 'IRP-InsiderThreat',
  commit: '6e2341d',
} as const

const NOTE = `Follows the playbook ${SOURCE.playbook} at ${SOURCE.address} (commit ${SOURCE.commit}) in our own words, except here: the drawing looks at the alarm and may pause before a yes, where its source touches no access and looks at nothing before its lawyers say yes. Choose your way beforehand, in writing. That this is information disclosure and repudiation is our own reading. The app runs no step. The step times are guesses: change them. What happens to a person is for the lawyers of the organisation, not for this drawing. A sample, not official advice: make it yours.`

export const ROLES = { lead: 'Response lead', legal: 'Legal counsel', hr: 'HR lead', data: 'Data owner' } as const
type Role = (typeof ROLES)[keyof typeof ROLES]

/** A role as a sentence names it. */
const NAMED: Record<Role, string> = {
  [ROLES.lead]: 'the response lead',
  [ROLES.legal]: 'legal counsel',
  [ROLES.hr]: 'the HR lead',
  [ROLES.data]: 'the data owner',
}

/** Who holds each step and each fork: the fact `owner` of the shape and the first words of its explanation read it here. */
const HELD_BY = {
  triage: ROLES.lead,
  leaving: ROLES.lead,
  keep_all: ROLES.lead,
  first_copy: ROLES.lead,
  pause: ROLES.lead,
  seal: ROLES.lead,
  end_all: ROLES.legal,
  switch_off: ROLES.hr,
  close: ROLES.lead,
  review: ROLES.lead,
} as const
type Held = keyof typeof HELD_BY

/**
 * How long a step takes where that is not the usual length of its shape, in seconds: guesses for a team to
 * change. The first copy and the pause fall inside the first hour; what follows takes hours. The way of the
 * story stays under the eight hours of a working day, so that a day of alarms finishes a response.
 */
const TAKES: Partial<Record<Held, number>> = {
  triage: 15 * MINUTE,
  keep_all: 2 * HOUR,
  first_copy: 15 * MINUTE,
  pause: 5 * MINUTE,
  seal: 1.5 * HOUR,
  end_all: HOUR,
  switch_off: 30 * MINUTE,
  close: 2 * HOUR,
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

/** A role above and a thing below take no part in a run: no work comes to them, and no finding asks for a line to them. The staff account is of a kind that takes none by itself. */
const OUTSIDE_RUNS = { factory: { role: 'none' } } as const

/** What a step or a fork says: who is in charge of it first, where a person reads the step. */
const held = (key: Held, words: string): Explained => ({ shapes: [key], says: [`In charge: ${NAMED[HELD_BY[key]]}. ${words}`] })

const SAID: readonly Explained[] = [
  { shapes: ['lead'], says: ['Leads the response from the alarm to the review and does its technical steps. If legal counsel and the HR lead agreed to it in writing beforehand, in a rule that all staff can read, may pause, without waiting for a yes, the access of a staff account to data that is leaving or may be, never to data that has clearly stopped and never against a no or a wait of legal counsel; without that, as the step Pause data access says. Tells legal counsel and the HR lead in writing at the minute of a pause. Has a stand-in, named in writing beforehand, who leads instead when the account is that of the response lead. Hands over what happened and decides nothing about a person.'] },
  { shapes: ['legal'], says: ['The lawyer who advises the organisation. Is phoned as soon as triage finds no ordinary reason, and brings in the HR lead. Decides what may be looked at, the work laptop included, whether all access of the staff account ends, and who is told. Confirms a pause or has it lifted, and names the day when that is asked again. Names in writing beforehand who stands in when legal counsel cannot be reached or is the one whose account it is. Is asked before anything is done that was not agreed beforehand.'] },
  { shapes: ['hr'], says: ['Leads HR, the people who look after staff. Knows what the response team cannot see: a new task, a change of job, a handover. Is told at the minute of a pause and says what the person whose account it is hears. Decides together with legal counsel, sets the hour when all access ends, and is the only one who speaks about this with the person whose account it is.'] },
  { shapes: ['data_owner'], says: ['Looks after the data that is leaving and knows which use of it is ordinary. Answers that question at triage, and says after the seal which data left and whose it is. Is told no more than the question needs, and tells nobody of it.'] },
  { shapes: ['detect'], says: ['Find out what is happening, and whether ordinary work explains it.'] },
  { shapes: ['contain'], says: ['Keep the evidence, then stop the data from leaving.'] },
  { shapes: ['decide'], says: ['Those who may decide say whether the pause is enough.'] },
  { shapes: ['after'], says: ['Close the ways by which this data left. Then learn from it, and change what let it happen.'] },
  { shapes: ['alarm'], says: ['A monitoring tool, or someone who noticed it, reports that a staff account copies far more data than it usually does, or sends data out of the organisation. A staff account is a sign-in that the organisation gave to someone who works for it. The alarm is a reason to look, and proof of nothing.'] },
  { shapes: ['incident'], says: ['What went wrong, as the team names it. Data taken out: a staff account, with the access that the organisation itself gave it, takes data to where it does not belong. The mark at its edge says the kinds of threat: information disclosure, because data reaches the wrong hands, and repudiation, because without evidence nobody can show what the account did. The trade calls such a case an insider threat: that is the name of a kind of case, never of a person.'] },
  { shapes: ['kinds'], says: [kindsOfLabel(MARK.letters).map((kind) => `${kind.name}: ${kind.means}`).join(' ')] },
  held('triage', 'Find out fast how bad it is, in minutes and not in hours. Which staff account, which data, how much of it, where does it go, and is it leaving right now? If the account is that of the data owner or of the HR lead, go to legal counsel first: legal counsel names someone else for that role. If it is that of legal counsel, go to whoever stands in for legal counsel, named in writing beforehand, and legal counsel is not told. If it is your own, hand the response to whoever stands in for you and take no part in it. Whoever is named or stands in holds that role in every step of this drawing: where a step says legal counsel, the HR lead or the response lead, it means them. The one whose account it is hears nothing from the response team. Does it come from a place or a device that the account never used? Then a stranger may hold the sign-in, or the person is travelling or has a new device: the trail cannot tell which. Copy the open sessions of the account, with where they come from, into the evidence store first: they are what can show that it was not the person. From there it is another response with a playbook of its own: this drawing orders no act on the sign-in, and what is done to it goes by that playbook and by the ordinary rule of your organisation for a sign-in that a stranger may hold. This drawing goes on beside it: go on with triage here. What it takes away is access to data, never the sign-in. Tell legal counsel and the HR lead at that minute. The HR lead sees that the person is told within the hour, as anyone is told whose sign-in is in doubt: that a sign-in from an unknown place was seen, and how to sign in again if that is needed. If the HR lead is not reached, that notice goes out in the ordinary way of your organisation for a sign-in in doubt, and the HR lead is told in writing. Nothing more is said and nothing is asked. Look only at the trail of what the account did in the systems of the organisation: which data, when, where to. Nobody opens its messages or files to read them, the work mailbox and the work chat included, and nobody asks the person: both are for legal counsel and the HR lead to decide. Ask the data owner whether ordinary work explains it: a report that is due, a backup that someone ordered, a handover. Ask about the data and do not name the account. If ordinary work explains it, and a written task shows that, the alarm was false: note who said so and stop here. If it does not, phone legal counsel now, write down the time of the call, and ask in the same call for the yes to pause. Tell nobody else, but for the HR lead at the minute of a pause, as the step Pause data access says: from here on only those who must know are told.'),
  held('leaving', 'Yes, if data left in the last quarter of an hour, and yes if you cannot tell: the audit trail runs minutes late and may not show single files. Then take the short way: a first copy of the evidence, then the pause. It is the safe way, because data that has left cannot be called back, while a pause can be lifted. Lifting it takes the word of legal counsel, so for the person it lasts hours or days: keep it narrow and short. Only if it has clearly stopped is there time to keep all evidence before anything is paused. The quarter of an hour and the two hours are the figures of this sample: set your own.'),
  held('keep_all', 'Take two hours, no more. Copy first what the pause will change: the access that the account has and its open sessions, with where they come from. Then all else that is listed under Evidence set aside, below. Leave everything else as you find it while you do, and keep the audit trail in view. Then pause the access to the data on the yes of legal counsel, and wait for that yes: what has stopped can start again. If data starts to leave again, drop this: see that the access and the open sessions are in the store, phone legal counsel again, and go by the step Pause data access. If neither legal counsel nor whoever stands in answers that call, pause all the same a quarter of an hour after it.'),
  held('first_copy', 'Take as little time as you can, a quarter of an hour at most. Copy first what the pause itself changes: the access that the account has and its open sessions, with where they come from. Then the links by which data is shared, then the audit trail of the last day for this staff account. Put it into the evidence store and write down the time. Then go to the step Pause data access, whether the copy is complete or not: it says on whose word. It is the same quarter of an hour in which legal counsel is awaited: it began with the call at triage.'),
  held('pause', 'First, on whose word: do nothing here before this is met. If legal counsel, or whoever stands in for them, has said no or wait, that is a no, whatever was agreed: write it down with its time, pause nothing, go on to Seal the evidence, and legal counsel says what else is done. If data then leaves again, phone again and say so. If the data has clearly stopped, wait for the yes of legal counsel, whatever was agreed. If data is leaving or may be and nobody has said no, pause without a yes where legal counsel and the HR lead agreed to that in writing beforehand, in a rule that all staff can read. If nothing was agreed, pause on the spoken yes of legal counsel, or of whoever stands in for them, and write down who said it and when. Only if neither of them could be reached a quarter of an hour after your first call, pause all the same. Then, in this order: take away the access of the staff account to the data that is leaving, and nothing else: the rest of its work goes on. End the sessions in which that data is open. Stop the links, the rules and the sign-in keys by which that data leaves, and delete none of them. If you cannot tell which data is leaving, take away the ways out of the account instead, sharing with outsiders and downloading in bulk, and not all its work. Check in the audit trail that it has stopped, and write down the time and what you took away. Once you have paused, tell legal counsel and the HR lead in writing at that minute: which access is paused and since when, and nothing more. Keep calling until legal counsel or whoever stands in for them has answered, and write down each call with its time. Look again a quarter of an hour later, for the trail runs late: if data still leaves, take away the ways out of the account as well, sharing with outsiders and downloading in bulk, and phone legal counsel: more than that waits for those who decide whether all access ends. Legal counsel confirms the pause or has it lifted, and names the day when it is asked again. A pause that nobody has confirmed by the start of the next working day is put in writing, that morning, to legal counsel and to whoever stands in for them, and one of them confirms it or has it lifted: it does not stand longer on your word alone. If neither answers that morning, the HR lead is asked, and the pause stands on the written word of the HR lead until legal counsel answers. A pause can be lifted, data that has left cannot be called back. The person will see that access is refused, and the HR lead says what they are told: the HR lead tells the person as soon as the HR lead has read it, the same working day at the latest. If the person asks you why, explain nothing and ask them nothing: say only that the access is being checked, and pass it to the HR lead. Here the drawing goes further than its source, which touches no access before its lawyers say yes: choose your way beforehand, in writing.'),
  held('seal', 'Copy into the store what is listed under Evidence set aside and is not in it yet, and how things stand after the pause. Then write down for each file in the store who of the response team put it there, at what hour and with which tool, and its check number: a number worked out from the file that no longer fits once the file is changed. From now on nothing that is in the store is changed: what is found later is added beside it, with a check number of its own. See that no log of that time is deleted by a timer. Give legal counsel the list of what is kept and, in plain words, what the account did, which data left and whose it is, as soon as you know it and not at the end: whether and when that must be reported is for legal counsel to say, and a careful organisation has had that checked before an alarm comes. Say what happened, never why.'),
  held('end_all', 'Legal counsel decides this together with the HR lead, on what the evidence shows the account did and on what the HR lead knows of the work. If the HR lead knows an ordinary reason, it was a false alarm after all: legal counsel has the pause lifted and says so in writing, the HR lead tells the person, and nothing more of this drawing is done but the review. Yes, if the pause does not keep the data in: data left by a way that the pause cannot close, logs or the audit trail were deleted or changed through the account, the settings that say who outside the organisation may be given data were changed, or the account gave itself access or can give itself back what the pause took away. Ordinary work, which changes and deletes files all day, is no reason. No, and also when not sure: a pause that stands stays, the account keeps the rest of its work, and legal counsel names the day, a few days on at most, when the question is asked again. Doubt goes that way because the pause already keeps the data in. Legal counsel owns the pause until it is lifted. The response team gives facts here and no opinion.'),
  held('switch_off', 'The HR lead sets the hour. At that hour, and not before, the response lead adds a list of the open sessions beside the sealed evidence, then switches off the sign-in of the staff account and ends every session that was opened with it. If, before that hour, other data starts to leave, or logs, the audit trail or the settings that say who outside the organisation may be given data are changed through the account, or it gives itself access, phone legal counsel, add a list of the open sessions beside the sealed evidence first, and take that access away as well, as the step Pause data access says. Ordinary work, which changes and deletes files all day, is no reason. The account is not deleted: switched off it can do nothing, and what it holds stays as it is for the evidence. The person whose account it is hears of it from the HR lead, not from a screen that refuses the sign-in.'),
  held('close', 'The data owner says which data it is and whose. Find every way by which data left through this staff account, or still could: links that share data with outsiders, rules that send data on, sign-in keys that the account made. Write each one down, add it beside the sealed evidence with a check number of its own, and give the list to legal counsel. Where legal counsel said no to a pause, close nothing without the yes of legal counsel. Otherwise close those by which this data left and that lie in the systems of the organisation. A way by which data only could leave is left open until the sign-in is switched off or legal counsel says yes. Where only the pause stands, the account keeps the rest of its work. A copy outside, such as a private mailbox, drive or device, is not yours to open or delete: write down where it is, and legal counsel decides how it is asked back. New values go the same way: a password or secret that the account could read, and by which this data left, gets a new value now; every other that it could read only once the sign-in is switched off or on the word of legal counsel. The password of the staff account itself is not changed here: that is the sign-in, which ends only by the decision of legal counsel and the HR lead. Tell legal counsel what more you found. The response lead lifts the pause only when legal counsel says so in writing, and the HR lead tells the person that day.'),
  held('review', 'Hold it in the same week. Legal counsel names who takes part, and the room stays small. Write down what happened hour by hour. Ask why one account could reach so much and how it is seen earlier next time, never who is to blame. Give every staff account only the access that its work needs. Then change this drawing to what you learned. The response is not over while a pause stands: the day that legal counsel named is kept.'),
  { shapes: ['evidence'], says: ['What is kept to show what happened, in a store of its own that the staff account cannot reach: a copy of the audit trail for that account, from well before the first odd use, the list of the data it reached, the access it had, its open sessions with where they came from, the links, the rules and the sign-in keys by which data was shared or sent on, and a list that says for each file who of the response team put it there, at what hour and with which tool. Only whoever leads the response and whoever acts as legal counsel can reach it; if the account is that of one of them, the stand-in sees first that it can no longer reach the store. Nothing in it is changed once it is sealed, only added to: the check numbers show that. Legal counsel says how long it is kept and when it is destroyed.'] },
  { shapes: ['trail'], says: ['The log of what is done in the systems, such as AWS CloudTrail. It answers which sign-in reached what, from where and when. It shows the reading of single files only if that was turned on beforehand.'] },
  { shapes: ['data'], says: ['What leaves: customer data, plans, source code. Once a copy is outside the organisation, nobody can call it back.'] },
  { shapes: ['account'], says: ['A sign-in that the organisation gave to someone who works for it, with the access that the work needs. Every word of this drawing speaks of the account and of what it did. That says nothing about a person: someone else may have used the account, and an odd use can have an ordinary reason.'] },
]

export function dataLeavesThroughAStaffAccount(theme?: string): ArchDocument {
  const d = startDiagram('Data leaves through a staff account', { background: background('blueprint'), shapeTheme: theme })

  d.layer('involved', { name: 'What is involved', color: layerTint('violet') })
  d.layer('response', { name: 'The response', color: layerTint('green'), ground: true })
  d.layer('who', { name: 'Who', color: layerTint('orange') })

  /* ------------------------------------------------------------- shapes */

  // A role stands over a phase in which it acts: legal counsel is told at the pause and gets the list when the
  // evidence is sealed, the HR lead sets the hour of the switch-off, the data owner says which data left while the ways out are closed.
  d.shape('who', 'lead', { concept: 'on-call', label: ROLES.lead, at: [X.detect, Z.who], ...OUTSIDE_RUNS })
  d.shape('who', 'legal', { concept: 'person', label: ROLES.legal, at: [X.contain, Z.who], ...OUTSIDE_RUNS })
  d.shape('who', 'hr', { concept: 'person', label: ROLES.hr, at: [X.decide, Z.who], ...OUTSIDE_RUNS })
  d.shape('who', 'data_owner', { concept: 'person', label: ROLES.data, at: [X.close, Z.who], ...OUTSIDE_RUNS })

  // A phase is drawn before the steps it frames.
  const phase = (key: string, label: string, x: number): void =>
    d.shape('response', key, {
      concept: 'incident-phase',
      label,
      at: [x, (Z.first - PHASE.north + Z.third + PHASE.south) / 2],
      size: { width: 2 * PHASE.half, depth: Z.third + PHASE.south - (Z.first - PHASE.north) },
    })
  phase('detect', 'Detect and analyse', X.detect)
  phase('contain', 'Keep evidence and pause', X.contain)
  phase('decide', 'Decide', X.decide)
  phase('after', 'Close and learn', X.close)

  // West of the first phase: the alarm, under it the Incident with its mark at its north edge, then the note.
  d.shape('response', 'alarm', { concept: 'alarm', label: 'Bulk download seen', at: [X.west, Z.first], factory: { every: DAY } })
  d.shape('response', 'incident', { concept: INCIDENT, label: 'Data taken out', at: [X.west, Z.second] })
  d.shape('response', 'kinds', { concept: STRIDE_MARK, label: MARK.letters, at: [X.west + 40, Z.second - 80], size: MARK.size, style: { bold: true } })
  // The note holds more than its row has room for: it reaches further south and west, clear of the words on the line beside it.
  d.shape('response', 'note', { kind: 'note', label: NOTE, at: [X.west - 60, Z.third + 40], size: { width: 360, depth: 240 } })

  d.shape('response', 'triage', step('human-step', 'triage', 'Triage the alarm', [X.detect, Z.first]))
  d.shape('response', 'leaving', fork('leaving', 'Is data still leaving?', [X.detect, Z.second], ['yes or not sure', 'it has clearly stopped']))
  d.shape('response', 'keep_all', step('human-step', 'keep_all', 'Keep all evidence', [X.detect, Z.third]))

  d.shape('response', 'first_copy', step('human-step', 'first_copy', 'Copy evidence fast', [X.contain, Z.first]))
  d.shape('response', 'pause', step('incident-action', 'pause', 'Pause data access', [X.contain, Z.second]))
  d.shape('response', 'seal', step('human-step', 'seal', 'Seal the evidence', [X.contain, Z.third]))

  d.shape('response', 'end_all', fork('end_all', 'End all access?', [X.decide, Z.first], ['yes', 'no or not sure']))
  d.shape('response', 'switch_off', step('incident-action', 'switch_off', 'Switch off the sign-in', [X.decide, Z.second]))

  d.shape('response', 'close', step('incident-action', 'close', 'Close the ways out', [X.close, Z.first]))
  d.shape('response', 'review', step('human-step', 'review', 'Review without blame', [X.close, Z.second]))

  d.shape('involved', 'evidence', { concept: 'incident-evidence', label: 'Evidence set aside', at: [X.west, Z.involved] })
  d.shape('involved', 'trail', { concept: 'audit-log', label: 'Audit trail', at: [X.detect, Z.involved], ...OUTSIDE_RUNS })
  d.shape('involved', 'data', { concept: 'database', label: 'Sensitive data', at: [X.contain, Z.involved], ...OUTSIDE_RUNS })
  d.shape('involved', 'account', { concept: 'identity', label: 'Staff account', at: [X.decide, Z.involved] })

  /* --------------------------------------------------------- connectors */

  // No line meets the south side of a shape, where its name may hang. A step hands on to the one below it by
  // its east side: down the east way of its phase, along the lane, and in from the north.
  const below = (x: number, z: number): Array<[number, number]> => [[x + EAST, z], [x + EAST, z + LANE], [x, z + LANE]]
  // The last step of a phase hands on to the next phase: up the middle way, into the west side of its first step.
  const onward = (x: number, z: number): Array<[number, number]> => [[x + MIDDLE, z], [x + MIDDLE, Z.first]]

  d.link('alarm', 'triage', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('triage', 'leaving', linkSpec(handOff, { from: 'e', to: 'n', via: below(X.detect, Z.first) }))
  d.link('leaving', 'first_copy', linkSpec(on('yes or not sure'), { from: 'e', to: 'w', via: onward(X.detect, Z.second) }))
  // Data has clearly stopped leaving: down the west way of its phase, into the west side of the step that keeps all of it.
  d.link('leaving', 'keep_all', linkSpec(on('it has clearly stopped', 'warn'), { from: 'w', to: 'w', via: [[X.detect + WEST, Z.second], [X.detect + WEST, Z.third]] }))
  // Keeping all of it is no end and has a bound: the access is paused all the same. East along its row, up the west way of the next phase.
  d.link('keep_all', 'pause', linkSpec(handOff, { from: 'e', to: 'w', via: [[X.contain + WEST, Z.third], [X.contain + WEST, Z.second]] }))

  d.link('first_copy', 'pause', linkSpec(handOff, { from: 'e', to: 'n', via: below(X.contain, Z.first) }))
  d.link('pause', 'seal', linkSpec(handOff, { from: 'e', to: 'n', via: below(X.contain, Z.second) }))
  // In above the middle of that side, where the way to the sign-in leaves.
  d.link('seal', 'end_all', linkSpec(handOff, { from: 'e', to: 'w', toOffset: -0.4, via: [[X.contain + MIDDLE, Z.third], [X.contain + MIDDLE, Z.second]] }))

  // All access ends: down the west way of its phase, into the west side of the step that switches off.
  d.link('end_all', 'switch_off', linkSpec(on('yes'), { from: 'w', to: 'w', via: [[X.decide + WEST, Z.first], [X.decide + WEST, Z.second]] }))
  // The pause is enough, or nobody is sure: straight on to the next phase, past the switch-off.
  d.link('end_all', 'close', linkSpec(on('no or not sure', 'warn'), { from: 'e', to: 'w' }))
  // The switch-off hands on to the next phase: its line comes in below the fork's own.
  d.link('switch_off', 'close', linkSpec(handOff, { from: 'e', to: 'w', toOffset: 0.5, via: [[X.decide + MIDDLE, Z.second], [X.decide + MIDDLE, (Z.first + Z.second) / 2]] }))
  d.link('close', 'review', linkSpec(handOff, { from: 'e', to: 'n', via: below(X.close, Z.first) }))

  /* ---------------------------------------------------------- scenarios */

  d.scenario('download', {
    name: 'A staff account copies customer data',
    about: 'A staff account copies far more customer data than it usually does. The team keeps evidence first, pauses the access, and hands the facts to those who decide.',
    starts: [{ at: 'alarm', label: 'Bulk download reported' }],
    steps: [
      { hop: 'alarm_to_triage', title: 'A large download', say: 'A monitoring tool reports that one staff account copied thousands of customer files over the weekend. The alarm starts the response.', notes: 'Ask the room: who here would see this first, and whom would they tell?' },
      { hop: 'triage_to_leaving', title: 'Triage', say: 'Within minutes the response lead knows which account and which data. The data owner knows of no task that explains it. Legal counsel is phoned, and nobody else.', notes: 'Ask what an ordinary reason could be, and who could confirm it.' },
      { hop: 'leaving_to_first_copy', title: 'Not sure counts as yes', say: 'Nobody can say whether data is still leaving. So the response takes the short way: a first copy of the evidence, then the pause.', notes: 'Ask what is lost if they wait an hour to be sure.' },
      { hop: 'first_copy_to_pause', title: 'Evidence first, with a bound', say: 'In a quarter of an hour the access of the account, its open sessions, the shared links and the audit trail of the last day are in the evidence store. Nothing is paused yet.', notes: 'What would look different an hour later, and where would they copy it to today?' },
      { hop: 'pause_to_seal', title: 'Pause data access', say: 'Agreed in writing beforehand, in a rule that all staff can read: no yes is needed. The account can no longer reach that data. Legal counsel and the HR lead are told at that minute.', notes: 'Who in this team may do that without a yes? Where is that written, who signed it, and what does it say the person is told?' },
      { hop: 'seal_to_end_all', title: 'Seal the evidence', say: 'Each file gets a check number, and nothing in the store is changed from now on. Legal counsel gets the list, what the account did and whose data left, never why.', notes: 'Ask who can reach their evidence today, and how they would show that nothing was changed.' },
      { hop: 'end_all_to_switch_off', title: 'Who decides', say: 'A way out is found that the pause cannot close. Legal counsel and the HR lead decide to end all access. An hour on this clock is a day or more in a real response; the rest takes days.', notes: 'Ask who holds these two roles here, and how they are reached at night.' },
      { hop: 'switch_off_to_close', title: 'Switch off the sign-in', say: 'At the hour that the HR lead sets, the response lead switches off the sign-in and ends its sessions. The account is kept as it is.', notes: 'Ask why the hour is not set by the response team (the person hears it from the HR lead first).' },
      { hop: 'close_to_review', title: 'Close the ways out', say: 'The response lead finds a rule that sent files on and a sign-in key, adds them beside the sealed evidence and closes them. In a real response this takes days.', notes: 'Have them list the ways by which data can leave their own systems.' },
      { at: 'review', title: 'Review without blame', say: 'The review asks why one account could reach so much, never who is to blame.', notes: 'Ask each role for one thing it will change.' },
      { at: 'keep_all', title: 'When it has clearly stopped', say: 'If it is clear that no data is leaving any more, there are two hours to keep all evidence before anything is paused. Then the team waits for the yes of legal counsel.', notes: 'Ask why they would still pause, and why only on a yes.' },
      { at: 'end_all', title: 'When nobody is sure', say: 'Not sure: the pause stays, and legal counsel names the day when it is asked again. If an ordinary reason is found, the pause is lifted and the HR lead tells the person.', notes: 'Ask what a day of pause costs the work, and what a wrong switch-off costs.' },
      { at: 'incident', title: 'Which kinds of threat', say: 'The mark says I and R: information disclosure, because data reaches the wrong hands, and repudiation, because without evidence nobody can show what the account did.', notes: 'Ask which kind it would also be if the data had been changed (tampering).' },
      { at: 'note', title: 'Make it yours', say: 'A sample. What happens to a person is for the lawyers of the organisation, not for this drawing. Save a copy and make the roles and the steps your own.' },
    ],
  })

  /* -------------------------------------------------------------- views */

  d.view('overview', 'Overview', orbitPose([0, 100, 0], 24, 36, 2700))

  const drawing = d.build()
  // The mark speaks of the Incident: both are one group.
  if (group(drawing, ['n_incident', 'n_kinds'], 'kinds_of_the_incident').length === 0) throw new Error('The mark could not join the group of the Incident')
  return explain(drawing, SAID)
}
