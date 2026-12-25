import { AWS_RESOURCE_ROWS, awsResourceName } from './awsResources'
import { AWS_SERVICE_ROWS } from './awsRowsRead'

export { AWS_CATEGORY_TABLE } from './awsCategoryTable'

/**
 * AWS's services as concepts: the one table the catalogue's AWS part is made from (`AWS_CONCEPTS` in
 * defaults.ts), in the order the AWS part of the library lists it. Its rows are the list "services" of
 * builtin/aws/service-rows.json: a new service is a row there. The names are AWS's own, as its icon package
 * of 31 July 2026 writes them; a part of a service (Amazon Bedrock AgentCore Runtime, Amazon Nova Pro) has no
 * icon of its own and carries its service's. The app says each in its own wording, "AWS" for the vendor's word
 * (`awsWording` below turns them where a concept is made): the examples below are the table's. A service that AWS
 * renamed keeps its id and is still found by the name it had (`AWS_NAMED_BEFORE`).
 *
 * A row is [id, name, label, short, category, like, hint]:
 * - name: AWS's whole name ("Amazon Simple Storage Service"): the tooltip, the palette and every sentence say it.
 * - label: what stands under a new shape: AWS's usual short form with its vendor word ("Amazon S3"). Written ''
 *   where it is the name.
 * - short: what people say and type ("S3", "Lambda"): what a tile of the library shows and a word every search
 *   finds the concept by. Never what a new shape is labelled.
 * - category: where AWS shelves it. like: the concept of the catalogue it runs as in a factory. hint: what it is
 *   for in one line; '' where nobody has written one yet. A row that runs like a zone is a zone: a region that holds other shapes,
 *   with no icon.
 *
 * This file imports nothing of defaults.ts, which imports it.
 */
export type AwsRow = readonly [id: string, name: string, label: string, short: string, category: string, like: string, hint: string]

/**
 * The concepts of the catalogue that ARE AWS's: [id, AWS's name, short, category, before]. They keep their own
 * rows in `CONCEPTS`; `before` is the row of the table below they stand in front of in the AWS part ('' for
 * the end of their category).
 */
export const AWS_TODAY: ReadonlyArray<readonly [id: string, name: string, short: string, category: string, before: string]> = [
  ['bedrock', 'Amazon Bedrock', 'Bedrock', 'Artificial Intelligence', 'aws-bedrock-agents'],
  ['sagemaker-endpoint', 'SageMaker endpoint', 'SageMaker endpoint', 'Artificial Intelligence', 'aws-sagemaker-ai-training-job'],
  ['codepipeline', 'AWS CodePipeline', 'CodePipeline', 'Developer Tools', 'aws-corretto'],
]

/** The headings Artificial Intelligence is cut by, the app's own words in its wording: [heading, the id of the first concept under it]. */
export const AWS_HEADINGS: ReadonlyArray<readonly [heading: string, first: string]> = [
  ['AWS Bedrock', 'bedrock'],
  ['Models in AWS Bedrock', 'aws-bedrock-anthropic-claude'],
  ['AWS Bedrock AgentCore', 'aws-bedrock-agentcore'],
  ['AWS Nova', 'aws-nova'],
  ['AWS Q', 'aws-q'],
  ['AWS SageMaker AI', 'aws-sagemaker-ai'],
  ['More AI services', 'aws-kendra'],
]

/**
 * The app's wording for a name of AWS's: the vendor's word reads "AWS" where AWS
 * itself writes "Amazon" before a name: "AWS S3", "AWS SageMaker AI", "Anthropic Claude in AWS Bedrock". AWS has
 * announced no such rename; it is how people say the names. The table below keeps AWS's own, and this is the
 * one place that turns them: a concept is made through it (`AWS_CONCEPTS` in defaults.ts), so the library, the
 * list of commands, an exported file, the API and MCP all read one wording.
 * A name begins with a capital or a digit: "Amazon’s", the company, and "Amazon and AWS" in a sentence stay.
 */
export function awsWording(text: string): string {
  return text.replace(/\bAmazon (?=[A-Z0-9])/g, 'AWS ')
}

/** AWS's own name and label of a concept, each only where the app words it otherwise. */
export interface AwsOwnWords {
  name?: string
  label?: string
}

/** By concept id, made at the first question. */
let ownWords: Map<string, AwsOwnWords> | undefined

function otherwiseWorded(name: string, label: string): AwsOwnWords {
  const own: AwsOwnWords = {}
  if (awsWording(name) !== name) own.name = name
  if (awsWording(label) !== label) own.label = label
  return own
}

/**
 * What AWS itself calls a concept that the app words otherwise ("Amazon Simple Storage Service", "Amazon S3"):
 * the words a person who learned them still types, so whoever finds a concept by what was written knows them.
 * Empty for a concept whose words are AWS's already and for one that is not AWS's.
 */
export function awsOwnWords(id: string): AwsOwnWords {
  ownWords ??= new Map([
    ...AWS_ROWS.map(([row, name, label]) => [row, otherwiseWorded(name, label)] as const),
    ...AWS_TODAY.map(([row, name]) => [row, otherwiseWorded(name, '')] as const),
    // A resource icon's label is its part, which is its whole name where AWS names no service ('', as in the table).
    ...AWS_RESOURCE_ROWS.map((row) => [row[0], otherwiseWorded(awsResourceName(row), row[1] === '' ? '' : row[2])] as const),
  ])
  return ownWords.get(id) ?? {}
}

/**
 * The name a service had before AWS renamed it, by the service's id, which never changes: whoever finds a concept by a written or a typed name asks
 * `awsNameBefore` too, so a script, a drawing's reader and a person who learned the old name still get the service. The next service that AWS renames is one
 * row here and one pair in the test of src/commands/oldTitles.ts.
 */
export const AWS_NAMED_BEFORE: ReadonlyArray<readonly [id: string, name: string]> = [['aws-security-agent', 'AWS Security Agent']]

/** The name a service of AWS had before it was renamed; undefined for one that was never renamed. */
export function awsNameBefore(id: string): string | undefined {
  return AWS_NAMED_BEFORE.find(([service]) => service === id)?.[1]
}

/** The services, a row each: the rows of the table of builtin/aws, as the app read it when it loaded (./awsRowsRead.ts). */
export const AWS_ROWS: readonly AwsRow[] = AWS_SERVICE_ROWS
