import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { findConcepts } from '../../api/catalogue'
import { CLASSIC_THEME } from '../../art'
import { leadsOnlyTypedOut } from '../../model/arrivals'
import { AWS_NAMED_BEFORE } from '../../model/aws'
import { AWS_CATEGORIES, AWS_CONCEPTS, CONCEPT_GROUPS, CONCEPTS, conceptById } from '../../model/defaults'
import { useUI } from '../../store/uiStore'
import { itByTheClock, quickestOf, steadyMs } from '../../testing/time'
import {
  AWS_FIRST_CATEGORY,
  AWS_SECTION,
  awsAbout,
  awsCategory,
  awsCategoryOf,
  awsEntries,
  awsForLibrary,
  awsIndex,
  awsListed,
  awsPick,
  awsStartCategory,
  isAwsEntry,
  isAwsOnly,
  saysMore,
  searchAws,
  searchWithAws,
  typedWhole,
  withTypes,
} from './aws'
import type { AwsEntry } from './aws'
import { armConcept } from './arm'
import { armAws } from './awsArm'
import { familyOfConcept } from './families'
import { forgetLastUsed, lastUsed } from './lastUsed'
import { groupsOf, hasArtwork, isPassedOver, libraryEntries, searchLibrary, sections } from './library'
import type { LibraryEntry } from './library'
import { forgetRecentConcepts, recentConcepts } from './recent'

const TILES = 'tiles'
const all = awsEntries(TILES)
const catalogue = libraryEntries(CONCEPTS, CONCEPT_GROUPS, TILES)
const forLibrary = awsForLibrary(TILES)

const lead = (result: { entries: LibraryEntry[]; best: number }) => result.entries[result.best]?.id
const inDoor = (query: string) => lead(searchAws(all, query))
const inLibrary = (query: string) => lead(searchWithAws(catalogue, forLibrary, query))
const today = (query: string) => lead(searchLibrary(catalogue, query))

describe('the AWS part of the library', () => {
  it('lists every AWS concept and the three of today once, in AWS’s categories', () => {
    expect(awsListed()).toHaveLength(AWS_CONCEPTS.length + 3)
    expect(all).toHaveLength(awsListed().length)
    expect(new Set(all.map((entry) => entry.id)).size).toBe(all.length)
    expect(groupsOf(all)).toEqual(AWS_CATEGORIES.map((category) => category.name))
    for (const id of ['bedrock', 'codepipeline', 'sagemaker-endpoint']) expect(all.some((entry) => entry.id === id), id).toBe(true)
  })

  it('has an index of 24 categories whose counts are the whole set', () => {
    const index = awsIndex(all)
    expect(index).toHaveLength(24)
    expect(index[0]).toEqual({ group: 'Artificial Intelligence', count: 79 })
    expect(index.reduce((sum, entry) => sum + entry.count, 0)).toBe(all.length)
    expect(index.find((entry) => entry.group === 'Storage')?.count).toBe(16)
    for (const entry of index) expect(entry.count, entry.group).toBeGreaterThan(0)
    // While searching it counts the matches, and a category with none stays.
    const searched = awsIndex(searchAws(all, 's3').entries)
    expect(searched).toHaveLength(24)
    expect(searched.find((entry) => entry.group === 'Storage')?.count).toBeGreaterThan(0)
    expect(searched.find((entry) => entry.group === 'Satellite')?.count).toBe(0)
  })

  it('shows one category at a time, 90 tiles at the most', () => {
    for (const { name } of AWS_CATEGORIES) {
      const shown = awsCategory(all, name)
      expect(shown.length, name).toBeGreaterThan(0)
      expect(shown.length, name).toBeLessThanOrEqual(90)
      for (const entry of shown) expect(entry.category, entry.id).toBe(name)
    }
  })

  it('cuts Artificial Intelligence by its services, AWS Bedrock first', () => {
    const shown = sections(awsCategory(all, AWS_FIRST_CATEGORY))
    expect(shown.map((section) => section.group)).toEqual([
      'AWS Bedrock',
      'Models in AWS Bedrock',
      'AWS Bedrock AgentCore',
      'AWS Nova',
      'AWS Q',
      'AWS SageMaker AI',
      'More AI services',
    ])
    const ids = (heading: string) => shown.find((section) => section.group === heading)?.rows.map((row) => row.entry.id) ?? []
    expect(ids('AWS Bedrock')[0]).toBe('bedrock')
    expect(ids('AWS Bedrock')).toContain('aws-bedrock-knowledge-bases')
    expect(ids('Models in AWS Bedrock')).toEqual([
      'aws-bedrock-anthropic-claude',
      'aws-bedrock-meta-llama',
      'aws-bedrock-mistral-ai',
      'aws-bedrock-cohere',
      'aws-bedrock-ai21-labs',
      'aws-bedrock-deepseek',
      'aws-bedrock-openai',
      'aws-bedrock-stability-ai',
      'aws-bedrock-titan-text-embeddings',
    ])
    expect(ids('AWS Bedrock AgentCore')[0]).toBe('aws-bedrock-agentcore')
    expect(ids('AWS Bedrock AgentCore')).toEqual(expect.arrayContaining(['aws-bedrock-agentcore-runtime', 'aws-bedrock-agentcore-memory', 'aws-bedrock-agentcore-gateway']))
    expect(ids('AWS Nova')[0]).toBe('aws-nova')
    expect(ids('AWS SageMaker AI').slice(0, 2)).toEqual(['aws-sagemaker-ai', 'sagemaker-endpoint'])
    // A model family carries Bedrock's picture and is told apart by its short word.
    const llama = all.find((entry) => entry.id === 'aws-bedrock-meta-llama')
    expect(llama).toMatchObject({ name: 'Llama', full: 'Meta Llama in AWS Bedrock', heading: 'Models in AWS Bedrock', art: 'tiles/aws-bedrock-meta-llama' })
  })

  it('leads every other category with its everyday services', () => {
    expect(awsCategory(all, 'Storage')[0].id).toBe('aws-simple-storage-service')
    expect(awsCategory(all, 'Compute').slice(0, 2).map((entry) => entry.id)).toEqual(['aws-lambda', 'aws-ec2'])
    expect(sections(awsCategory(all, 'Storage')).map((section) => section.group)).toEqual(['Storage'])
  })

  it('shows the short word on a tile, with the name and what it is for to be read', () => {
    const s3 = all.find((entry) => entry.id === 'aws-simple-storage-service') as AwsEntry
    expect(s3).toMatchObject({ name: 'S3', full: 'AWS Simple Storage Service', category: 'Storage', kind: 'art', art: 'tiles/aws-simple-storage-service' })
    expect(awsPick(s3)).toMatchObject({ id: 'aws-simple-storage-service', name: 'S3', hint: 'AWS Simple Storage Service. Object storage: buckets of files of any size' })
    // Where nobody has written what it is for, the category is said.
    const bare = all.find((entry) => entry.hint === '') as AwsEntry
    expect(awsAbout(bare)).toBe(bare.category)
    expect(awsPick(bare).hint).toBe(`${bare.full}. ${bare.category}`)
    expect(isAwsEntry(s3)).toBe(true)
    expect(isAwsEntry(catalogue[0])).toBe(false)
  })

  it('is tiles in a theme with pictures and lines in Classic', () => {
    expect(hasArtwork(all)).toBe(true)
    expect(hasArtwork(awsEntries(CLASSIC_THEME))).toBe(false)
    expect(awsEntries(CLASSIC_THEME).find((entry) => entry.id === 'aws-simple-storage-service')).toMatchObject({ kind: 'box', fill: '#7aa116' })
    // Made once for a theme.
    expect(awsEntries(TILES)).toBe(all)
  })
})

describe('the door’s search', () => {
  it('leads to the service that was typed', () => {
    expect(inDoor('bedrock')).toBe('bedrock')
    expect(inDoor('agentcore')).toBe('aws-bedrock-agentcore')
    expect(inDoor('s3')).toBe('aws-simple-storage-service')
    expect(inDoor('sqs')).toBe('aws-simple-queue-service')
    expect(inDoor('queue')).toBe('aws-simple-queue-service')
    expect(inDoor('lambda')).toBe('aws-lambda')
    expect(inDoor('nova')).toBe('aws-nova')
    expect(inDoor('claude')).toBe('aws-bedrock-anthropic-claude')
    expect(inDoor('agentcore runtime')).toBe('aws-bedrock-agentcore-runtime')
    expect(inDoor('amazon s3')).toBe('aws-simple-storage-service')
    expect(inDoor('simple storage')).toBe('aws-simple-storage-service')
    expect(inDoor('ec2')).toBe('aws-ec2')
    expect(inDoor('dynamo')).toBe('aws-dynamodb')
  })

  it('lists a service’s parts after it, under their categories', () => {
    const bedrock = searchAws(all, 'bedrock').entries.map((entry) => entry.id)
    expect(bedrock).toEqual(expect.arrayContaining(['bedrock', 'aws-bedrock-agents', 'aws-bedrock-agentcore', 'aws-bedrock-agentcore-runtime']))
    const agentcore = searchAws(all, 'agentcore').entries.map((entry) => entry.id)
    expect(agentcore[0]).toBe('aws-bedrock-agentcore')
    expect(agentcore).toHaveLength(8)
    const nova = searchAws(all, 'nova').entries.map((entry) => entry.id)
    expect(nova[0]).toBe('aws-nova')
    expect(nova).toEqual(expect.arrayContaining(['aws-nova-pro', 'aws-nova-lite', 'aws-nova-act']))
    expect(sections(searchAws(all, 'gateway').entries).map((section) => section.group)).toEqual(
      AWS_CATEGORIES.map((category) => category.name).filter((name) => searchAws(all, 'gateway').entries.some((entry) => entry.category === name)),
    )
  })

  it('finds no entry by the words Amazon and AWS, so one letter lists far fewer than everything', () => {
    // Not even the two whose own short word carries one: "Oracle Database at AWS" and "AWS Q".
    for (const vendor of ['aws', 'amazon', 'AWS', ' Amazon ', 'amazon aws', 'Amazon’s']) {
      expect(searchAws(all, vendor), vendor).toEqual({ entries: [], best: -1 })
      expect(saysMore(vendor), vendor).toBe(false)
    }
    // With more typed the word is passed over, and the two are found by the rest of their short word.
    expect(inDoor('amazon q')).toBe('aws-q')
    expect(inDoor('oracle database at aws')).toBe('aws-oracle-database-at-aws')
    for (const more of ['amazon q', 'aws l', 'a', 'aw', 'amazo', 's3']) expect(saysMore(more), more).toBe(true)
    expect(saysMore('')).toBe(false)
    // A section that is called so is another matter: in the Library "aws" lists its last section, as "tests" lists Tests.
    expect(searchAws(forLibrary, 'aws').entries).toHaveLength(all.length)
    expect(searchAws(forLibrary, 'amazon').entries).toEqual([])
    for (const letter of ['a', 's', 'c', 'm']) expect(searchAws(all, letter).entries.length, letter).toBeLessThan(all.length / 3)
    expect(searchAws(all, 'a').entries.length).toBeGreaterThan(0)
    expect(searchAws(all, '').entries).toHaveLength(all.length)
  })

  it('leads to every service whose short word, label or name is typed whole, wherever the vendor’s word stands in it', () => {
    // The vendor's word in the middle or at the end is passed over as the one at the head is.
    expect(inDoor('Anthropic Claude in AWS Bedrock')).toBe('aws-bedrock-anthropic-claude')
    expect(inDoor('claude in amazon bedrock')).toBe('aws-bedrock-anthropic-claude')
    expect(inDoor('OpenAI in AWS Bedrock')).toBe('aws-bedrock-openai')
    expect(inDoor('PyTorch on AWS')).toBe('aws-pytorch-on-aws')
    expect(inDoor('Red Hat OpenShift Service on AWS')).toBe('aws-red-hat-openshift-service-on-aws')
    expect(searchAws(all, 'Meta Llama in Amazon Bedrock').entries.map((entry) => entry.id)).toEqual(['aws-bedrock-meta-llama'])
    // Every one of the set: as it is written, and without a vendor's word at its head.
    const lost: string[] = []
    let asked = 0
    for (const concept of awsListed()) {
      const texts = [concept.aws?.short ?? '', concept.label, concept.name].flatMap((text) => [text, text.replace(/^(Amazon|AWS) /, '')])
      for (const text of new Set(texts)) {
        if (text === '') continue
        asked++
        if (inDoor(text) !== concept.id) lost.push(`the door, “${text}”: ${inDoor(text)}`)
        // In the Library a concept of the catalogue that the words name keeps its lead (rule 1), unless it is passed over for what was typed.
        const terms = text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
        const named = searchLibrary(catalogue, text).entries.some((entry) => {
          if (isPassedOver(entry, text.trim().toLowerCase())) return false
          const name = entry.name.toLowerCase().split(/[^a-z0-9]+/)
          return terms.every((term) => name.some((word) => word.startsWith(term)))
        })
        const led = inLibrary(text)
        if (led !== (named ? today(text) : concept.id)) lost.push(`the Library, “${text}”: ${led}`)
      }
    }
    expect(asked).toBeGreaterThan(700)
    expect(lost).toEqual([])
  })

  it('knows what was typed whole, without a leading Amazon or AWS', () => {
    const at = (query: string) => all[typedWhole(all, query)]?.id
    expect(at('S3')).toBe('aws-simple-storage-service')
    expect(at('amazon s3')).toBe('aws-simple-storage-service')
    expect(at('AWS Simple Storage Service')).toBe('aws-simple-storage-service')
    expect(at('aws lambda')).toBe('aws-lambda')
    expect(at('lambd')).toBeUndefined()
    expect(at('')).toBeUndefined()
    expect(at('amazon')).toBeUndefined()
  })
})

describe('who leads the library’s search with the set in', () => {
  it('keeps the catalogue’s lead where the words name a concept of the catalogue', () => {
    expect(inLibrary('bedrock')).toBe('bedrock')
    expect(inLibrary('batch')).toBe('batch')
    expect(inLibrary('sagemaker')).toBe('sagemaker-endpoint')
    expect(inLibrary('claude')).toBe('claude-code')
    expect(inLibrary('queue')).toBe('queue')
  })

  it('lets an AWS concept lead when its short word, label or name was typed whole', () => {
    expect(inLibrary('lambda')).toBe('aws-lambda')
    expect(inLibrary('s3')).toBe('aws-simple-storage-service')
    expect(inLibrary('sqs')).toBe('aws-simple-queue-service')
    expect(inLibrary('agentcore runtime')).toBe('aws-bedrock-agentcore-runtime')
    expect(inLibrary('agentcore')).toBe('aws-bedrock-agentcore')
    expect(inLibrary('amazon s3')).toBe('aws-simple-storage-service')
    // What it is found by in the catalogue is still listed.
    expect(searchWithAws(catalogue, forLibrary, 'lambda').entries.map((entry) => entry.id)).toContain('function')
  })

  it('else leaves the lead where it was, with the AWS matches in one last section', () => {
    expect(inLibrary('knowledge')).toBe(today('knowledge'))
    const found = searchWithAws(catalogue, forLibrary, 'knowledge')
    const shown = sections(found.entries)
    expect(shown[shown.length - 1].group).toBe(AWS_SECTION)
    expect(shown[shown.length - 1].rows.map((row) => row.entry.id)).toContain('aws-bedrock-knowledge-bases')
    expect(shown.filter((section) => section.group === AWS_SECTION)).toHaveLength(1)
  })

  it('lets the best AWS match lead where nothing of the catalogue fits, also for a word still being typed', () => {
    // Nothing but names whose words are typed as one: Agent console.
    expect(searchLibrary(catalogue, 'agentc').bestBy).toBe('begun as one')
    expect(inLibrary('agentc')).toBe('aws-bedrock-agentcore')
    expect(inLibrary('textr')).toBe('aws-textract')
    expect(sections(searchWithAws(catalogue, forLibrary, 'agentcore').entries).map((section) => section.group)).toEqual([AWS_SECTION])
  })

  it('keeps the lead of what is found without that before a name whose words are typed as one', () => {
    // “agentc” begins Agent console typed as one, and a word of the AWS service's name as it stands.
    const found = searchWithAws(catalogue, forLibrary, 'agentc')
    expect(found.entries.length).toBeGreaterThan(1)
    expect(found.entries.slice(0, -1).some((entry) => !isAwsEntry(entry))).toBe(true)
    expect(found.entries[found.best].id).toBe('aws-bedrock-agentcore')
    // A shape of the catalogue that is found by one of its everyday words keeps the lead while AWS Auto Scaling is only begun, and gives it to the whole.
    expect(inLibrary('autoscalin')).toBe(today('autoscaling'))
    expect(searchWithAws(catalogue, forLibrary, 'autoscalin').entries.map((entry) => entry.id)).toContain('aws-auto-scaling')
    expect(inLibrary('autoscaling')).toBe('aws-auto-scaling')
    // A resource type found by its words leads before such a name too.
    const own = { entries: catalogue.slice(0, 1), best: 0 }
    const type = { entries: forLibrary.slice(0, 1), more: 0, named: false }
    expect(withTypes(own, type).best).toBe(0)
    expect(withTypes({ ...own, bestBy: 'begun as one' }, type).best).toBe(1)
    expect(withTypes({ ...own, bestBy: 'ended as one' }, type).best).toBe(0)
  })

  it('is the catalogue alone until something is typed', () => {
    const empty = searchWithAws(catalogue, forLibrary, '')
    expect(empty.entries).toHaveLength(CONCEPTS.length)
    expect(empty.entries.some(isAwsEntry)).toBe(false)
    expect(searchWithAws(catalogue, forLibrary, '   ').entries).toHaveLength(CONCEPTS.length)
  })

  it('gives every word the library’s own tests pin the answer it has today', () => {
    // The words are read from the library's test file, so a pin added there is held here too.
    const text = readFileSync(new URL('./library.test.ts', import.meta.url), 'utf8')
    const pinned = new Set<string>()
    for (const match of text.matchAll(/\b(?:best|found)\('([^']+)'\)/g)) pinned.add(match[1])
    const led = /const led: Record<string, string> = \{([^}]*)\}/.exec(text)?.[1] ?? ''
    for (const match of led.matchAll(/^\s*([a-z]+):/gm)) pinned.add(match[1])
    for (const word of ['ag', 'age', 'agen', 'agent', 'runtime', 'store', 'workspace', 'firewall', 'batch', 'vm', 'dashboard', 'permissions']) pinned.add(word)
    expect(pinned.size).toBeGreaterThanOrEqual(42)
    const moved = [...pinned].filter((word) => inLibrary(word) !== today(word))
    expect(moved.map((word) => `"${word}": ${today(word)} -> ${inLibrary(word)}`)).toEqual([])
    // And every concept of the catalogue is still what its own name leads to.
    const lost = catalogue.filter((entry) => inLibrary(entry.name) !== today(entry.name))
    expect(lost.map((entry) => entry.id)).toEqual([])
  })

  itByTheClock('takes no longer than the library’s own search by much', () => {
    const words = ['lambda', 'knowledge', 'a', 'agentcore runtime', 'queue']
    // Both searches are timed in this run on the processor's clock, where a busy machine slows neither: what is
    // held is how many times the library's own search this one costs. It looks through AWS's part as well, so it
    // may cost as many times more as there are entries to look through, and for each entry five times what the
    // library's own search takes, where it takes under twice. Each word is timed by itself, sixty times: a search
    // of one word is over before the machine hands its core to other work, and the first dozens of runs are
    // slower than the code can be (src/testing/time.ts).
    const quickest = (search: (word: string) => unknown): number => words.reduce((ms, word) => ms + quickestOf(60, () => search(word), steadyMs), 0)
    const own = quickest((word) => searchLibrary(catalogue, word))
    const withAws = quickest((word) => searchWithAws(catalogue, forLibrary, word))
    const timesTheEntries = (catalogue.length + forLibrary.length) / catalogue.length
    expect(withAws / own, `${withAws.toFixed(2)} ms with AWS’s part, ${own.toFixed(2)} ms without`).toBeLessThan(5 * timesTheEntries)
  })
})

describe('what an armed AWS concept lights, and what is remembered', () => {
  afterEach(() => {
    useUI.getState().setTool('select')
    forgetLastUsed()
    forgetRecentConcepts()
  })

  it('answers for a service of AWS at the door, and leaves the three of today to their families', () => {
    expect(isAwsOnly('aws-nova-pro')).toBe(true)
    expect(familyOfConcept('aws-nova-pro')).toBeNull()
    for (const id of ['bedrock', 'codepipeline', 'sagemaker-endpoint']) {
      expect(isAwsOnly(id), id).toBe(false)
      expect(familyOfConcept(id), id).not.toBeNull()
    }
    expect(isAwsOnly('queue')).toBe(false)
    expect(isAwsOnly(null)).toBe(false)
    // A resource type of CloudFormation is the door's too, by AWS's own name of it; a name the list of types does not hold is nobody's.
    expect(isAwsOnly('AWS::Lambda::Function')).toBe(true)
    expect(familyOfConcept('AWS::Lambda::Function')).toBeNull()
    expect(awsCategoryOf('AWS::Lambda::Function')).toBe('Compute')
    expect(isAwsOnly('AWS::Lambda::Functoin')).toBe(false)
    expect(awsCategoryOf('aws-nova-pro')).toBe('Artificial Intelligence')
    expect(awsCategoryOf('bedrock')).toBe('Artificial Intelligence')
    expect(awsCategoryOf('queue')).toBeNull()
  })

  it('remembers an AWS concept under the slot AWS and never under a family, nor among the recent ones', () => {
    forgetLastUsed()
    forgetRecentConcepts()
    useUI.getState().startPlacing({ concept: 'aws-nova-pro' })
    expect(lastUsed()).toEqual({ [AWS_SECTION]: 'aws-nova-pro' })
    expect(recentConcepts()).toEqual([])
    useUI.getState().startPlacing({ concept: 'aws-simple-storage-service' })
    expect(lastUsed()[AWS_SECTION]).toBe('aws-simple-storage-service')
    expect(lastUsed().Models).toBeUndefined()
    // One of today's is its family's, as before.
    useUI.getState().startPlacing({ concept: 'bedrock' })
    expect(lastUsed().Models).toBe('bedrock')
    expect(lastUsed()[AWS_SECTION]).toBe('aws-simple-storage-service')
    expect(recentConcepts()).toEqual(['bedrock'])
  })

  it('keeps every pick made in the door out of the recent ones, also one of the three of today', () => {
    forgetLastUsed()
    forgetRecentConcepts()
    for (const id of ['bedrock', 'codepipeline', 'sagemaker-endpoint', 'aws-nova-pro']) {
      armAws(id)
      expect(useUI.getState().placing?.concept, id).toBe(id)
      expect(recentConcepts(), id).toEqual([])
      expect(lastUsed()[AWS_SECTION], id).toBe(id)
      // The three of today are remembered by their family as before, and under "AWS" as well.
      const family = familyOfConcept(id)
      if (family) expect(lastUsed()[family], id).toBe(id)
    }
    expect(Object.keys(lastUsed()).length).toBeGreaterThan(2)
    // Armed to stay (Shift), the shape in hand is still the door's pick, drop after drop.
    armAws('bedrock', true)
    expect(useUI.getState().placing).toMatchObject({ concept: 'bedrock', keep: true })
    useUI.getState().startPlacing({ concept: 'bedrock', keep: true })
    expect(recentConcepts()).toEqual([])
    // Put down and picked anywhere else (the library, a family's button, the palette), it is one of the recent ones.
    useUI.getState().setTool('select')
    armConcept('bedrock')
    expect(recentConcepts()).toEqual(['bedrock'])
    // And a pick in the door does not take it out again, nor move it.
    armConcept('queue')
    armAws('bedrock')
    expect(recentConcepts()).toEqual(['queue', 'bedrock'])
    // The door holds on to nothing once another concept is armed: the next pick elsewhere counts.
    armConcept('codepipeline')
    expect(recentConcepts()).toEqual(['codepipeline', 'queue', 'bedrock'])
    // Put down by a hand that leaves what was being placed as it is, the door's pick is put down all the same.
    forgetRecentConcepts()
    armAws('sagemaker-endpoint')
    useUI.setState({ tool: 'select' })
    armConcept('sagemaker-endpoint')
    expect(recentConcepts()).toEqual(['sagemaker-endpoint'])
  })

  it('opens the door at the category of what was used last, else at Artificial Intelligence', () => {
    expect(awsStartCategory(undefined)).toBe('Artificial Intelligence')
    expect(awsStartCategory('aws-simple-storage-service')).toBe('Storage')
    expect(awsStartCategory('codepipeline')).toBe('Developer Tools')
    expect(awsStartCategory('gone-since')).toBe('Artificial Intelligence')
    expect(conceptById('aws-simple-storage-service')?.aws?.category).toBe('Storage')
  })
})

describe('a service that AWS renamed', () => {
  it('is found by the name it had, in AWS services and in the Library, and is shown under its name of today', () => {
    for (const [id, name] of AWS_NAMED_BEFORE) {
      expect(inDoor(name), name).toBe(id)
      expect(inLibrary(name), name).toBe(id)
      const entry = all.find((service) => service.id === id)
      expect(entry?.full).toBe(conceptById(id)?.name)
      expect(entry?.name).not.toBe(name.replace(/^AWS /, ''))
    }
  })
})

describe('the zone AWS account in the library', () => {
  const ZONE = 'aws-account'

  it('is led to by “aws account” in the Library and by “account” in AWS services, and is a region with no picture in Management Tools', () => {
    expect(inLibrary('aws account')).toBe(ZONE)
    expect(inDoor('account')).toBe(ZONE)
    for (const theme of [TILES, CLASSIC_THEME]) {
      const zone = awsEntries(theme).find((entry) => entry.id === ZONE)
      const like = libraryEntries(CONCEPTS, CONCEPT_GROUPS, theme).find((entry) => entry.id === 'cloud-account')
      expect(zone, theme).toMatchObject({ name: 'Account', full: conceptById(ZONE)?.name, group: 'Management Tools', kind: 'zone', fill: like?.fill })
      expect(zone?.art, theme).toBeUndefined()
    }
  })

  it('leaves “account” and “cloud account” in the Library with the zone Cloud account', () => {
    expect([inLibrary('account'), inLibrary('cloud account')]).toEqual(['cloud-account', 'cloud-account'])
  })
})

/**
 * Typings on the way to the label and to the name of Google Cloud Secret Manager, and typings that say a word of it, each with the shape that the
 * Library lit before that shape came.
 */
const LIT_BEFORE_SECRET_MANAGER: readonly (readonly [typed: string, lit: string])[] = [
  ['sec', 'security-scan'],
  ['secret', 'secret'],
  ['secret m', 'azure-managed-identities'],
  ['secret man', 'azure-managed-identities'],
  ['secret manage', 'azure-managed-identities'],
  ['secrets', 'secret'],
  ['secrets m', 'aws-secrets-manager'],
  ['secrets ma', 'aws-secrets-manager'],
  ['secrets manage', 'aws-secrets-manager'],
  ['secrets manager', 'aws-secrets-manager'],
  ['manager', 'chief-of-staff'],
  ['password', 'secret'],
  ['certificate manager', 'aws-certificate-manager'],
  ['google cloud s', 'gcp-cloud-scheduler'],
  ['google cloud se', 'gcp-cloud-scheduler'],
]

describe('Google Cloud Secret Manager in the Library, beside the services of AWS', () => {
  it('is lit where its whole label or its whole name is typed, in small letters and in capitals', () => {
    const typed = ['secret manager', 'SECRET MANAGER', 'Secret Manager', 'google cloud secret manager', 'GOOGLE CLOUD SECRET MANAGER']
    expect(typed.map(inLibrary)).toEqual(Array(5).fill('gcp-secret-manager'))
  })

  it('leaves every shorter typing with the shape that was lit before it came', () => {
    expect(LIT_BEFORE_SECRET_MANAGER.map(([typed]) => [typed, inLibrary(typed)])).toEqual(LIT_BEFORE_SECRET_MANAGER)
  })

  it('is lit for a typing that finds no other shape but one that leads only for its whole name or label and came after it', () => {
    expect(['google cloud sec', 'google cloud secret', 'keeps passwords'].map(inLibrary)).toEqual(Array(3).fill('gcp-secret-manager'))
  })
})

/**
 * Typings on the way to the label and to the name of Google Cloud KMS, and typings that say a word of it or of its hint, each with the shape that the
 * Library lit before that shape came.
 */
const LIT_BEFORE_CLOUD_KMS: readonly (readonly [typed: string, lit: string])[] = [
  ['kms', 'aws-key-management-service'],
  ['KMS', 'aws-key-management-service'],
  ['km', 'credential-vault'],
  ['aws kms', 'aws-key-management-service'],
  ['kms key', 'aws-key-management-service'],
  ['key management', 'azure-api-management'],
  ['key management service', 'aws-key-management-service'],
  ['cloud', 'cloud-session'],
  ['cloud k', 'kiro-mobile'],
  ['google', 'gemini-cli'],
  ['google k', 'gcp-kubernetes-engine'],
  ['google cloud k', 'gcp-kubernetes-engine'],
  ['key', 'data-parts-key'],
  ['keys', 'llm-gateway'],
  ['enc', 'cloudflare-stream'],
  ['encrypt', 'azure-vpn-gateway'],
  ['vault', 'credential-vault'],
  ['key vault', 'azure-key-vault'],
  ['makes', 'aws-nova-canvas'],
  ['and', 'threat-and'],
  ['keeps', 'chief-of-staff'],
  ['encrypt data', 'aws-res-identity-access-management-data-encryption-key'],
  ['the', 'human-in-the-loop'],
  ['that', 'chief-of-staff'],
  ['data', 'database'],
  ['on', 'on-call'],
]

describe('Google Cloud KMS in the Library, beside the services of AWS', () => {
  it('is lit where its whole label or its whole name is typed, in small letters and in capitals', () => {
    const typed = ['cloud kms', 'CLOUD KMS', 'Cloud KMS', 'google cloud kms', 'GOOGLE CLOUD KMS']
    expect(typed.map(inLibrary)).toEqual(Array(5).fill('gcp-cloud-kms'))
  })

  it('leaves every shorter typing with the shape that was lit before it came: the short word of the service of AWS typed alone lights that service', () => {
    expect(LIT_BEFORE_CLOUD_KMS.map(([typed]) => [typed, inLibrary(typed)])).toEqual(LIT_BEFORE_CLOUD_KMS)
  })

  it('is lit for a typing that found no shape before it came', () => {
    expect(['cloud km', 'google cloud km', 'gcp kms'].map(inLibrary)).toEqual(Array(3).fill('gcp-cloud-kms'))
  })
})

/**
 * Typings on the way to the label and to the name of Google Cloud Security Command Center, and typings that say a word of it or of its hint, each with
 * the shape that the Library lit before that shape came.
 */
const LIT_BEFORE_SECURITY_COMMAND_CENTER: readonly (readonly [typed: string, lit: string])[] = [
  ['security', 'security-scan'],
  ['SECURITY', 'security-scan'],
  ['sec', 'security-scan'],
  ['secu', 'security-scan'],
  ['security c', 'security-scan'],
  ['security co', 'security-scan'],
  ['security hub', 'aws-security-hub'],
  ['security scan', 'security-scan'],
  ['command', 'saved-command'],
  ['comm', 'saved-command'],
  ['command c', 'saved-command'],
  ['center', 'aws-iam-identity-center'],
  ['cent', 'cloud-availability-zone'],
  ['cloud', 'cloud-session'],
  ['cloud security', 'reviewer-agent'],
  ['google', 'gemini-cli'],
  ['google cloud s', 'gcp-cloud-scheduler'],
  ['google cloud se', 'gcp-cloud-scheduler'],
  ['google cloud sec', 'gcp-secret-manager'],
  ['findings', 'aws-detective'],
  ['security findings', 'aws-security-hub'],
  ['gathers', 'aws-security-hub'],
  ['checks', 'reviewer-agent'],
  ['check', 'checkpoint'],
  ['checks the', 'e2e-tests'],
  ['security of', 'cloud-security-group'],
  ['the', 'human-in-the-loop'],
  ['of', 'chief-of-staff'],
  ['everything', 'inbox'],
  ['that', 'chief-of-staff'],
  ['runs', 'chief-of-staff'],
  ['on', 'on-call'],
]

describe('Google Cloud Security Command Center in the Library, beside the services of AWS', () => {
  it('is lit where its whole label or its whole name is typed, in small letters and in capitals', () => {
    const typed = ['security command center', 'SECURITY COMMAND CENTER', 'Security Command Center', 'google cloud security command center', 'GOOGLE CLOUD SECURITY COMMAND CENTER']
    expect(typed.map(inLibrary)).toEqual(typed.map(() => 'gcp-security-command-center'))
  })

  it('leaves every shorter typing with the shape that was lit before it came: security, command and center typed alone light what they lit', () => {
    expect(LIT_BEFORE_SECURITY_COMMAND_CENTER.map(([typed]) => [typed, inLibrary(typed)])).toEqual(LIT_BEFORE_SECURITY_COMMAND_CENTER)
  })

  it('is lit for a typing that found no shape before it came', () => {
    const typed = ['security com', 'security command', 'security command c', 'command center', 'security center', 'cloud security command center', 'google cloud secu', 'google cloud security', 'gcp security', 'gcp security command center', 'checks the security']
    expect(typed.map(inLibrary)).toEqual(typed.map(() => 'gcp-security-command-center'))
  })
})

/**
 * Typings on the way to the label and to the name of Google Cloud Monitoring, and typings that say a word of it or of its hint, each with the shape
 * that the Library lit before that shape came.
 */
const LIT_BEFORE_CLOUD_MONITORING: readonly (readonly [typed: string, lit: string])[] = [
  ['monitoring', 'monitoring'],
  ['MONITORING', 'monitoring'],
  ['monitor', 'monitor'],
  ['mon', 'monitor'],
  ['moni', 'monitor'],
  ['monit', 'monitor'],
  ['monitori', 'monitoring'],
  ['cloud m', 'computer'],
  ['cloud mo', 'model'],
  ['google cloud m', 'gcp-memorystore'],
  ['google cloud mo', 'gcp-filestore'],
  ['gcp m', 'gcp-memorystore'],
  ['metrics', 'monitoring'],
  ['dashboards', 'monitoring'],
  ['alerts', 'monitoring'],
  ['observability', 'traces'],
  ['logs', 'traces'],
  ['cloudwatch', 'aws-cloudwatch'],
  ['azure monitor', 'azure-monitor'],
  ['metric', 'metric'],
  ['dashboard', 'dashboard'],
  ['alert', 'alarm'],
  ['and', 'threat-and'],
  ['for', 'open-factory-foreman'],
  ['everything', 'inbox'],
  ['that', 'chief-of-staff'],
  ['runs', 'chief-of-staff'],
  ['on', 'on-call'],
  ['google', 'gemini-cli'],
  ['cloud', 'cloud-session'],
]

describe('Google Cloud Monitoring in the Library, beside the services of AWS', () => {
  it('is lit where its whole label or its whole name is typed, in small letters and in capitals', () => {
    const typed = ['cloud monitoring', 'CLOUD MONITORING', 'Cloud Monitoring', 'google cloud monitoring', 'GOOGLE CLOUD MONITORING']
    expect(typed.map(inLibrary)).toEqual(typed.map(() => 'gcp-cloud-monitoring'))
  })

  it('leaves every shorter typing with the shape that was lit before it came: monitoring, monitor, metrics, dashboards and alerts typed alone light what they lit', () => {
    expect(LIT_BEFORE_CLOUD_MONITORING.map(([typed]) => [typed, inLibrary(typed)])).toEqual(LIT_BEFORE_CLOUD_MONITORING)
  })

  it('is lit for a typing that found no shape before it came', () => {
    const typed = ['cloud mon', 'cloud monitor', 'google cloud mon', 'google cloud monitor', 'gcp monitoring', 'gcp cloud monitoring']
    expect(typed.map(inLibrary)).toEqual(typed.map(() => 'gcp-cloud-monitoring'))
  })
})

/**
 * Typings on the way to the label and to the name of Google Cloud Logging, and typings that say a word of it or of its hint, each with the shape
 * that the Library lit before that shape came.
 */
const LIT_BEFORE_CLOUD_LOGGING: readonly (readonly [typed: string, lit: string])[] = [
  ['logging', 'llm-gateway'],
  ['LOGGING', 'llm-gateway'],
  ['log', 'audit-log'],
  ['logs', 'traces'],
  ['logg', 'llm-gateway'],
  ['loggi', 'llm-gateway'],
  ['loggin', 'llm-gateway'],
  ['cloud l', 'cloud-session'],
  ['cloud lo', 'shared-filesystem'],
  ['cloud log', 'aws-cloudwatch'],
  ['google cloud l', 'gcp-cloud-load-balancing'],
  ['google cloud lo', 'gcp-cloud-load-balancing'],
  ['gcp l', 'gcp-cloud-load-balancing'],
  ['gcp lo', 'gcp-cloud-load-balancing'],
  ['audit log', 'audit-log'],
  ['log file', 'programs-log-file'],
  ['log analytics', 'azure-log-analytics'],
  ['azure log', 'azure-logic-apps'],
  ['cloudwatch', 'aws-cloudwatch'],
  ['cloudwatch logs', 'aws-cloudwatch'],
  ['operations', 'aws-appfabric'],
  ['observability', 'traces'],
  ['monitoring', 'monitoring'],
  ['keeps', 'chief-of-staff'],
  ['the', 'human-in-the-loop'],
  ['of', 'chief-of-staff'],
  ['everything', 'inbox'],
  ['that', 'chief-of-staff'],
  ['runs', 'chief-of-staff'],
  ['on', 'on-call'],
  ['google', 'gemini-cli'],
  ['cloud', 'cloud-session'],
]

describe('Google Cloud Logging in the Library, beside the services of AWS', () => {
  it('is lit where its whole label or its whole name is typed, in small letters and in capitals', () => {
    const typed = ['cloud logging', 'CLOUD LOGGING', 'Cloud Logging', 'google cloud logging', 'GOOGLE CLOUD LOGGING']
    expect(typed.map(inLibrary)).toEqual(typed.map(() => 'gcp-cloud-logging'))
  })

  it('leaves every shorter typing with the shape that was lit before it came: log, logs, logging, audit log, log file and monitoring typed alone light what they lit', () => {
    expect(LIT_BEFORE_CLOUD_LOGGING.map(([typed]) => [typed, inLibrary(typed)])).toEqual(LIT_BEFORE_CLOUD_LOGGING)
  })

  it('is lit for a typing that found no shape before it came', () => {
    const typed = ['cloud logg', 'google cloud log', 'google cloud logg', 'gcp log', 'gcp logging', 'gcp cloud logging']
    expect(typed.map(inLibrary)).toEqual(typed.map(() => 'gcp-cloud-logging'))
  })
})

/**
 * Typings on the way to the label and to the name of Google Cloud Gemini platform, and typings that say a word of it or of its hint, each with the
 * shape that the Library lit before that shape came.
 */
const LIT_BEFORE_GEMINI_PLATFORM: readonly (readonly [typed: string, lit: string])[] = [
  ['gemini', 'gemini-cli'],
  ['GEMINI', 'gemini-cli'],
  ['g', 'gemini-cli'],
  ['ge', 'gemini-cli'],
  ['gem', 'gemini-cli'],
  ['gemi', 'gemini-cli'],
  ['gemin', 'gemini-cli'],
  ['platform', 'claude-platform'],
  ['google ge', 'gemini-cli'],
  ['google gemini', 'gemini-cli'],
  ['google cloud g', 'gcp-cloud-scheduler'],
  ['gcp g', 'gcp-cloud-scheduler'],
  ['gcp v', 'gcp-cloud-vpn'],
  ['ai', 'agent'],
  ['ai g', 'cloudflare-ai-gateway'],
  ['ai platform', 'edelbyte'],
  ['agent platform', 'abstract-platform-context-memory'],
  ['ai agent', 'agent'],
  ['model', 'embedding-model'],
  ['models', 'deepseek-harness'],
  ['agents', 'spawn-sub-agents'],
  ['tune', 'factory-engineer'],
  ['tunes', 'factory-engineer'],
  ['bedrock', 'bedrock'],
  ['foundry', 'azure-foundry'],
  ['machine learning', 'azure-machine-learning'],
  ['gemini cli', 'gemini-cli'],
  ['claude platform', 'claude-platform'],
  ['runs', 'chief-of-staff'],
  ['and', 'threat-and'],
  ['on', 'on-call'],
  ['google', 'gemini-cli'],
  ['cloud', 'cloud-session'],
  ['before', 'planning'],
  ['as', 'ask-person'],
]

describe('Google Cloud Gemini platform in the Library, beside the services of AWS', () => {
  it('is lit where its whole label or its whole name is typed, in small letters and in capitals', () => {
    const typed = ['gemini platform', 'GEMINI PLATFORM', 'Gemini platform', 'google cloud gemini platform', 'GOOGLE CLOUD GEMINI PLATFORM']
    expect(typed.map(inLibrary)).toEqual(typed.map(() => 'gcp-vertex-ai'))
  })

  it('leaves every shorter typing with the shape that was lit before it came: gemini and every beginning of it light Gemini CLI, and platform, ai, models and agents typed alone light what they lit', () => {
    expect(LIT_BEFORE_GEMINI_PLATFORM.map(([typed]) => [typed, inLibrary(typed)])).toEqual(LIT_BEFORE_GEMINI_PLATFORM)
  })

  it('is lit for a typing that found no shape before it came: the words of its id, vertex and vertex ai, among them', () => {
    const typed = ['gemini p', 'gemini pl', 'google cloud ge', 'google cloud gemini', 'google cloud gemini p', 'gcp ge', 'gcp gemini', 'gcp gemini platform', 'vertex', 'VERTEX', 'vertex a', 'vertex ai', 'VERTEX AI', 'google vertex ai', 'google cloud vertex ai', 'gcp vertex', 'gcp vertex ai', 'known']
    expect(typed.map(inLibrary)).toEqual(typed.map(() => 'gcp-vertex-ai'))
  })
})

/** Typings that say a word of Google Cloud VPC or stand on the way to its name, each with the shape that the Library lit before that shape came. */
const LIT_BEFORE_CLOUD_VPC: readonly (readonly [typed: string, first: string])[] = [
  ['vpc', 'aws-virtual-private-cloud'],
  ['VPC', 'aws-virtual-private-cloud'],
  ['aws vpc', 'aws-virtual-private-cloud'],
  ['private', 'cloud-private-subnet'],
  ['virtual', 'cloud-virtual-network'],
  ['virtual private cloud', 'aws-virtual-private-cloud'],
  ['network', 'cloud-virtual-network'],
  ['private network', 'cloud-private-subnet'],
  ['google cloud v', 'gcp-cloud-vpn'],
  ['gcp v', 'gcp-cloud-vpn'],
]

describe('Google Cloud VPC in the Library, beside the services of AWS', () => {
  it('lights Google Cloud VPC where its whole label or its whole name is typed, in small letters and in capitals, and for google vpc and gcp vpc', () => {
    const typed = ['cloud vpc', 'CLOUD VPC', 'google cloud vpc', 'GOOGLE CLOUD VPC', 'google vpc', 'gcp vpc']
    expect(typed.map(inLibrary)).toEqual(typed.map(() => 'gcp-virtual-private-cloud'))
  })

  it('leaves every shorter typing where another shape led with that shape after Google Cloud VPC came: every one of them lights what it lit', () => {
    expect(LIT_BEFORE_CLOUD_VPC.map(([typed]) => [typed, inLibrary(typed)])).toEqual(LIT_BEFORE_CLOUD_VPC)
  })
})

/** Typings that say a word of Google Cloud IAM or stand on the way to its name, each with the shape that the Library lit before that shape came. */
const LIT_BEFORE_CLOUD_IAM: readonly (readonly [typed: string, first: string])[] = [
  ['iam', 'aws-identity-and-access-management'],
  ['IAM', 'aws-identity-and-access-management'],
  ['aws iam', 'aws-identity-and-access-management'],
  ['identity', 'identity'],
  ['access', 'access-policy'],
  ['management', 'cloudflare-bot-management'],
  ['identity and access management', 'aws-identity-and-access-management'],
  ['iam role', 'aws-identity-and-access-management'],
  ['iam policy', 'access-policy'],
  ['roles', 'aws-identity-and-access-management'],
  ['google cloud i', 'gcp-cloud-interconnect'],
  ['gcp i', 'gcp-cloud-interconnect'],
  ['cloud i', 'computer'],
]

describe('Google Cloud IAM in the Library, beside the services of AWS', () => {
  it('lights Google Cloud IAM where its whole label or its whole name is typed, in small letters and in capitals, and for google iam and gcp iam', () => {
    const typed = ['cloud iam', 'CLOUD IAM', 'google cloud iam', 'GOOGLE CLOUD IAM', 'google iam', 'gcp iam']
    expect(typed.map(inLibrary)).toEqual(typed.map(() => 'gcp-identity-and-access-management'))
  })

  it('leaves every shorter typing where another shape led with that shape after Google Cloud IAM came: every one of them lights what it lit', () => {
    expect(LIT_BEFORE_CLOUD_IAM.map(([typed]) => [typed, inLibrary(typed)])).toEqual(LIT_BEFORE_CLOUD_IAM)
  })
})

/** Typings that say a word of Google Cloud NAT or stand on the way to its name, each with the shape that the Library lit before that shape came. */
const LIT_BEFORE_CLOUD_NAT: readonly (readonly [typed: string, first: string])[] = [
  ['nat', 'aws-res-vpc-nat-gateway'],
  ['NAT', 'aws-res-vpc-nat-gateway'],
  ['aws nat', 'aws-res-vpc-nat-gateway'],
  ['nat gateway', 'aws-res-vpc-nat-gateway'],
  ['internet', 'net-internet'],
  ['machines', 'cloud-security-group'],
  ['way out', 'egress-gateway'],
  ['google cloud n', 'gcp-cloud-cdn'],
  ['gcp n', 'gcp-cloud-cdn'],
  ['cloud n', 'c4-deployment-node'],
]

describe('Google Cloud NAT in the Library, beside the services of AWS', () => {
  it('lights Google Cloud NAT where its whole label or its whole name is typed, in small letters and in capitals, and for google nat and gcp nat', () => {
    const typed = ['cloud nat', 'CLOUD NAT', 'google cloud nat', 'GOOGLE CLOUD NAT', 'google nat', 'gcp nat']
    expect(typed.map(inLibrary)).toEqual(typed.map(() => 'gcp-cloud-nat'))
  })

  it('leaves every shorter typing where another shape led with that shape after Google Cloud NAT came: every one of them lights what it lit', () => {
    expect(LIT_BEFORE_CLOUD_NAT.map(([typed]) => [typed, inLibrary(typed)])).toEqual(LIT_BEFORE_CLOUD_NAT)
  })
})

/** Typings that say a word of Azure Data Factory or stand on the way to its name, each with the shape that the Library lit before that shape came. */
const LIT_BEFORE_DATA_FACTORY: readonly (readonly [typed: string, first: string])[] = [
  ['data', 'database'],
  ['factory', 'factory-engineer'],
  ['data f', 'programs-data-file'],
  ['data file', 'programs-data-file'],
  ['azure d', 'azure-devops'],
  ['azure data', 'azure-data-explorer'],
  ['azure data f', 'azure-database-for-postgresql'],
]

describe('Azure Data Factory in the Library, beside the services of AWS', () => {
  it('lights Azure Data Factory where its whole label or its whole name is typed, in small letters and in capitals, and for azure data fa', () => {
    const typed = ['data factory', 'DATA FACTORY', 'azure data factory', 'AZURE DATA FACTORY', 'azure data fa']
    expect(typed.map(inLibrary)).toEqual(typed.map(() => 'azure-data-factory'))
  })

  it('leaves every shorter typing where another shape led with that shape after Azure Data Factory came: every one of them lights what it lit', () => {
    expect(LIT_BEFORE_DATA_FACTORY.map(([typed]) => [typed, inLibrary(typed)])).toEqual(LIT_BEFORE_DATA_FACTORY)
  })
})

/** Every beginning of a text, in small letters and without a blank at its end, each once. */
const beginningsOf = (text: string): string[] => [...new Set([...text].map((_letter, at) => text.slice(0, at + 1).toLowerCase().trim()))]

describe('a shape that leads only for its whole name or label', () => {
  it('is one of the shapes of Google Cloud, of Azure and of Data platforms that are named below, and is the first neither in the Library nor in the search of the catalogue where the Library finds another shape that is not passed over for what was typed', () => {
    const held = catalogue.filter((entry) => leadsOnlyTypedOut(entry.id))
    // In the order of the Library: by family, and in a family by the order of its pack.
    expect(held.map((entry) => entry.id)).toEqual(['gcp-vertex-ai', 'gcp-cloud-monitoring', 'gcp-cloud-logging', 'gcp-secret-manager', 'gcp-cloud-kms', 'gcp-security-command-center', 'gcp-identity-and-access-management', 'snowflake', 'gcp-virtual-private-cloud', 'gcp-cloud-nat', 'azure-data-factory'])
    for (const entry of held) {
      const label = conceptById(entry.id)?.label ?? ''
      const whole = [entry.name, label].map((said) => said.toLowerCase())
      const typings = [...beginningsOf(entry.name), ...beginningsOf(label), ...entry.hint.toLowerCase().split(' ')].filter((typed) => !whole.includes(typed))
      // Another shape is one that is not passed over itself: two such shapes that alone match leave the lead to the one that came first.
      const besideAnother = typings.filter((typed) => searchWithAws(catalogue, forLibrary, typed).entries.some((other) => other.id !== entry.id && !isPassedOver(other, typed)))
      expect(besideAnother.length).toBeGreaterThan(10)
      expect(besideAnother.filter((typed) => inLibrary(typed) === entry.id || findConcepts(typed)[0]?.id === entry.id)).toEqual([])
    }
  })
})
