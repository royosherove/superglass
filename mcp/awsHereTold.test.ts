import { expect, it } from 'vitest'
import type { CatalogueTexts } from './testing/catalogueTexts'
import { catalogueTexts } from './testing/catalogueTexts'

// What the texts for agents say of AWS's set, letter for letter, in a copy of the app that holds the pack of AWS.
// What they say in a copy without it is held by ./awsAwayTold.test.ts.
const SAID: ReadonlyArray<readonly [text: keyof CatalogueTexts, says: string]> = [
  ['tool', 'AWS\'s services and their parts (AWS Bedrock and the models it serves, AgentCore, Nova, Lambda, S3…) are concepts too, each drawn with AWS\'s own icon; the overview names them in one line and lists none: ask with group "AWS" for their ids by category, with a category for what each is, or with "search". The parts of a service (a bucket, a role, a table\'s item) have AWS\'s icons too and stand in no group: "search" finds them ("s3 bucket").'],
  ['group', 'Flow, Architecture. Or "AWS": the ids of AWS\'s services, by category. Or one of AWS\'s categories, such as "Artificial Intelligence", "Compute", "Storage" or "Security & Identity": what each of its concepts is. A beginning is enough.'],
  ['prompt', 'where you need a specific concept, or with group "AWS" or one of its categories where the system runs on AWS) and pick a concept for every part.'],
  ['help', 'Needs no server. AWS\'s services and their parts (AWS Bedrock and the models it serves, AgentCore, Nova, Lambda, S3…) are concepts too, each drawn with AWS\'s own icon. They are not listed unless asked for: one line says how many there are. Their ids begin "aws-" (AWS Bedrock is "bedrock"). The resource types of AWS CloudFormation are concepts as well, each by AWS\'s own name of it ("AWS::S3::Bucket"). Options'],
  ['help', 'Architecture. Or AWS: the ids of AWS\'s services, one line a category. Or one of AWS\'s categories ("Artificial Intelligence", Compute, Storage…): what each of its concepts is. A beginning is enough ("arch", "artificial"). --search'],
  ['help', '("tmux"). AWS\'s services are looked through as well: "lambda" finds aws-lambda and then function. After them come AWS\'s resource icons that every word names (a bucket, a role, a table: "s3 bucket"), forty at the most. Written as AWS writes a resource type ("AWS::S3"), it also lists that service\'s types of AWS CloudFormation, forty at the most. A search has 200 letters at the most. Exits with 3 when nothing matches. Given more than once'],
  ['help', 'catalogue: also AWS\'s services under "aws", the named colours, the values of enumerated fields and the operation names); with --packs { packs, sets } (and "yours"'],
  ['help', 'superglass catalogue --group AWS superglass catalogue --group "Artificial Intelligence" superglass catalogue --search "agentcore runtime" superglass catalogue --search "AWS::S3" superglass catalogue --search queue'],
  ['style', 'For AWS\'s services use AWS\'s own shapes and icons, as they are built in, unless asked otherwise.'],
]

it('the texts that tell an agent of the catalogue name the set of AWS and how to ask for it', async () => {
  const texts = await catalogueTexts()
  expect(SAID.filter(([text, says]) => texts[text].split(says).length !== 2)).toEqual([])
})
