import { expect, it } from 'vitest'
import { loadSample, SAMPLES } from '../samples'
import { applyOps } from './ops'

/*
 * What "removeSteps" answers over the stories of the shipped examples: of every scenario that has steps, its
 * first step removed, its last, and its first six at once (all of them where it has fewer). Each answer is held
 * by its count of letters, and all of them together by one mark.
 */

/** A mark of eight letters over the letters of these answers in their order. */
function markOf(answers: readonly string[]): string {
  let mark = 0x811c9dc5
  for (const answer of answers) {
    for (let at = 0; at < answer.length; at += 1) mark = Math.imul(mark ^ answer.charCodeAt(at), 0x01000193)
    mark = Math.imul(mark ^ 0xffff, 0x01000193)
  }
  return (mark >>> 0).toString(16).padStart(8, '0')
}

it('answers the removal of the first step, of the last and of the first six of every shipped story as it did', () => {
  const answers: string[] = []
  const walked = SAMPLES.flatMap(({ id }) => {
    const doc = loadSample(id)
    return (doc?.factory?.scenarios ?? []).flatMap((scenario) => {
      const ids = (scenario.steps ?? []).map((step) => step.id)
      if (!doc || ids.length === 0) return []
      const said = [[ids[0]], [ids[ids.length - 1]], ids.slice(0, 6)].map((removeSteps) => applyOps(doc, [{ op: 'setScenario', scenario: scenario.id, removeSteps }]).results[0].say ?? '')
      answers.push(...said)
      return [`${id} ${scenario.id} ${ids.length}: ${said.map((answer) => answer.length).join(' ')}`]
    })
  })
  expect(walked.length).toBeGreaterThan(0)
  expect(walked).toEqual([
    'agent-platform-2027 s_month_end 12: 352 347 925',
    'agent-platform-2027 s_parts 8: 227 223 705',
    'agent-platform-2027 s_seen 9: 413 415 871',
    'agent-platform-2027 s_approval 9: 283 254 809',
    'agent-platform-2027 s_mail 11: 425 458 880',
    'agent-platform-2027 s_swarm 3: 143 174 402',
    'ticket-to-pull-request s_ticket 11: 474 487 900',
    'ticket-to-pull-request s_told 14: 521 534 917',
    'review-bottleneck s_week 7: 208 193 667',
    'review-bottleneck s_routine 9: 259 225 767',
    'emails-filtered s_mail 10: 233 248 754',
    'emails-filtered s_weekend 10: 263 278 784',
    'alarm-at-night s_alarm 11: 266 268 842',
    'agentcore-on-aws s_request 4: 184 203 545',
    'ticket-in-three-phases s_ticket 4: 172 166 501',
    'ticket-in-three-phases s_ticket_pilot 5: 216 210 654',
    'ticket-in-three-phases s_ticket_scale 5: 216 212 681',
    'built-the-old-way s_night 11: 276 268 793',
    'built-the-old-way s_gate 9: 231 232 687',
    'built-the-fast-lane s_note 13: 293 289 807',
    'built-the-fast-lane s_loss 8: 217 223 697',
    'built-the-fast-lane s_reader_no 11: 525 553 1121',
    'built-the-fast-lane s_mistake 10: 441 465 779',
    'ai-software-factory s_release 16: 578 576 1106',
    'ai-software-factory s_routine 3: 171 180 411',
    'stolen-access-key s_found 13: 331 352 978',
    'ransomware-in-a-cloud-account s_evening 13: 357 378 1005',
    'data-leaves-through-a-staff-account s_download 14: 388 409 1022',
    'six-threats-and-responses s_threat_to_response 8: 328 328 840',
  ])
  expect(markOf(answers)).toBe('aa4f9049')
})
