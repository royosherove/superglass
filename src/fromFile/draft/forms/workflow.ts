import { JUDGED } from '../facts'
import { WORKFLOW_STARTS } from '../workflowWords'

const starts = Object.entries(WORKFLOW_STARTS)
  .map(([word, concept]) => `${word} is ${concept}`)
  .join(', ')

/**
 * The guide's paragraph for a CI workflow: the one form of a company's files that IS a factory's line. What
 * starts it and what a job needs are sure; a job's concept is judged and said so; steps are counted, not drawn.
 */
export const WORKFLOW: readonly string[] = [
  'If it is a CI workflow (GitHub Actions; the same for GitLab CI, Azure Pipelines, a buildspec, a Jenkinsfile):',
  '- Three layers: "Environments" the lowest, "Pipeline" above it, "Starts" on top.',
  `- On "Starts" one shape for each thing that starts it, by these fixed words: ${starts}.`,
  `- On "Pipeline" one shape for each job, labelled with the job's name. Its concept is your judgement from its name and commands, so its "Made from" ends "${JUDGED}".`,
  '- A connector for each "needs:", from the job that is needed to the job that needs it, and from each start to every job that needs none.',
  `- An "environment:" is a shape on "Environments", labelled with its name, with a connector from its job. Its concept is your judgement from its name too, so its "Made from" ends "${JUDGED}" as a job's does.`,
  '- Steps are not drawn: count them in "Left out" ("6 steps inside the jobs"). Name there too, where the file has them: the runner, the matrix, "concurrency", and "timeout-minutes" (a bound, not a time taken).',
  '- Who approves an environment is not in the file: name it in "Could not tell".',
]
