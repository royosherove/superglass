import { handOff, on } from '../samples/factory/kit'
import { TOLD } from './words'
import type { Answers, Part } from './types'

/**
 * The parts a software factory is made of, each of concepts of the catalogue as the examples use them. A part
 * lays its shapes on the street and says how it joins; it writes no place and no bend (street.ts), no sentence
 * (words.ts), and no run number that its concept already says.
 */

/** A day of office hours, nine to five, in seconds: what "a working day" of work arrives in. */
const OFFICE_DAY = 28_800

/**
 * How often the tickets come for so many a day: evenly through the office hours, the first at nine. A
 * millisecond more than the day divided by the count: the gaps are added up one by one, and a sum that ends a
 * hair before five would send one ticket too many (seen at 125, 250 and 375 a day).
 */
export const everyFor = (aDay: number): number => (Math.ceil((OFFICE_DAY * 1000) / aDay) + 1) / 1000

/** How many coding agents work at once, until the pattern asks. */
const CODING_AGENTS = 6
/** How often a coding agent takes the same change back before a person must. */
const LAPS = 3
/** What the engine calls the outcome of work that came back once too often. */
const GAVE_UP = 'gaveUp'

const people = (answers: Answers): number => answers.reviewers as number

const tickets: Part = {
  id: 'tickets',
  name: 'Tickets',
  about: 'Tickets are written during office hours: the work the factory is for.',
  words: ['tickets', 'work arrives', 'backlog', 'issues'],
  questions: ['work'],
  startsWork: true,
  lay(street, answers) {
    // Tickets are written by people, so none arrives at night; and evenly, so that a day brings exactly its count.
    street.stop('agents', 'tickets', { concept: 'new-ticket', label: 'Tickets', factory: { hours: 'office', varies: 0, every: everyFor(answers.work as number) } })
    return { outs: [{ from: 'tickets' }], backs: [], steps: [{ ...TOLD.ticket, at: 'tickets' }] }
  },
}

const codingAgents: Part = {
  id: 'coding-agents',
  name: 'Coding agents',
  about: 'Coding agents write each ticket into a change and open a pull request; a developer takes what they give up on.',
  words: ['coding agents', 'agents', 'pull request', 'write the change', 'developer'],
  questions: [],
  lay(street) {
    street.stop('agents', 'coding_agents', { concept: 'ephemeral-agent', label: 'Coding agents', factory: { workers: CODING_AGENTS, laps: LAPS } })
    // A change that came back for the third time goes to a person, who opens the pull request by hand.
    street.stop('people', 'developer', { concept: 'developer' })
    street.stop('delivery', 'pull_request', { concept: 'pull-request' })
    street.join('coding_agents', 'pull_request', handOff)
    street.join('coding_agents', 'developer', on(GAVE_UP, 'bad', 'gave up'))
    street.join('developer', 'pull_request', handOff)
    return {
      in: 'coding_agents',
      outs: [{ from: 'pull_request' }],
      backs: [],
      steps: [
        { ...TOLD.agentTakesIt, at: 'coding_agents' },
        { ...TOLD.pullRequest, hop: 'coding_agents_to_pull_request' },
      ],
    }
  },
}

const checks: Part = {
  id: 'checks',
  name: 'Checks',
  about: 'A pipeline builds every change and runs its checks; what fails goes back to the coding agents.',
  words: ['checks', 'ci', 'pipeline', 'tests', 'build'],
  questions: [],
  lay(street) {
    street.stop('delivery', 'checks', { concept: 'ci-pipeline', label: 'Checks' })
    return { in: 'checks', outs: [{ from: 'checks', on: 'passed' }], backs: [{ from: 'checks', on: 'failed', to: codingAgents.id }], steps: [{ ...TOLD.checks, at: 'checks' }] }
  },
}

const review: Part = {
  id: 'review',
  name: 'Review',
  about: 'A change is reviewed: by a person, by an agent, or by an agent first and a person for the risky ones.',
  words: ['review', 'review gate', 'reviewer', 'code review', 'approve a change'],
  questions: ['review', 'reviewers'],
  lay(street, answers) {
    const byPerson = (): void => street.stop('people', 'reviewers', { concept: 'reviewer', label: people(answers) === 1 ? 'Reviewer' : 'Reviewers', factory: { workers: people(answers) } })
    const byAgent = (): void => street.stop('agents', 'reviewer_agent', { concept: 'reviewer-agent' })
    const person = { from: 'reviewers', on: 'approved' }
    const agent = { from: 'reviewer_agent', on: 'approved' }
    const sentBack = (from: string) => ({ from, on: 'changed', to: codingAgents.id })
    if (answers.review === 'person') {
      byPerson()
      return { in: 'reviewers', outs: [person], backs: [sentBack('reviewers')], steps: [{ ...TOLD.personReviews, at: 'reviewers' }] }
    }
    byAgent()
    if (answers.review === 'agent') return { in: 'reviewer_agent', outs: [agent], backs: [sentBack('reviewer_agent')], steps: [{ ...TOLD.agentReviews, at: 'reviewer_agent' }] }
    // An agent first: what it approves a router classes by risk, and a person reads the risky ones.
    street.stop('agents', 'risk_router', { concept: 'risk-router' })
    byPerson()
    street.join('reviewer_agent', 'risk_router', on(agent.on))
    street.join('risk_router', 'reviewers', on('risky'))
    return {
      in: 'reviewer_agent',
      // The story goes on by the last of these: the change a person read.
      outs: [{ from: 'risk_router', on: 'routine' }, person],
      backs: [sentBack('reviewer_agent'), sentBack('reviewers')],
      steps: [
        { ...TOLD.agentReviews, at: 'reviewer_agent' },
        { ...TOLD.byRisk, hop: 'reviewer_agent_to_risk_router' },
        { ...TOLD.risky, hop: 'risk_router_to_reviewers' },
      ],
    }
  },
}

const releaseGate: Part = {
  id: 'release-gate',
  name: 'Release gate',
  about: 'A person approves each change before it is let into production; what is rejected goes back to the coding agents.',
  words: ['release gate', 'approval', 'gate', 'sign-off', 'go-live'],
  questions: ['reviewers'],
  lay(street, answers) {
    street.stop('delivery', 'approval', { concept: 'approval-gate', factory: { workers: people(answers) } })
    return { in: 'approval', outs: [{ from: 'approval', on: 'approved' }], backs: [{ from: 'approval', on: 'rejected', to: codingAgents.id }], steps: [{ ...TOLD.gate, at: 'approval' }] }
  },
}

const deploy: Part = {
  id: 'deploy',
  name: 'Deploy',
  about: 'A deploy pipeline takes an approved change through the environments into production.',
  words: ['deploy', 'release', 'production', 'ship'],
  questions: [],
  lay(street) {
    street.stop('delivery', 'deploy_pipeline', { concept: 'cd-pipeline' })
    street.stop('delivery', 'production', { concept: 'production' })
    street.join('deploy_pipeline', 'production', handOff)
    return {
      in: 'deploy_pipeline',
      outs: [],
      backs: [],
      steps: [
        { ...TOLD.deploy, at: 'deploy_pipeline' },
        { ...TOLD.production, hop: 'deploy_pipeline_to_production' },
      ],
    }
  },
}

/** Every part, in the order a ticket meets them: each is a block when it is laid alone. */
export const PARTS: readonly Part[] = [tickets, codingAgents, checks, review, releaseGate, deploy]
