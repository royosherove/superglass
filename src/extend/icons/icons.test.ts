import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { checkIconSet } from '../../art/check'
import { isOutsideSet, packArtIds, packArtwork, shapeThemes, shapeThemesVersion } from '../../art/registry'
import { filesOfSet } from '../../art/testing/setFiles'
import { hasDrawnClaudePlatform } from '../../testing/namedServices'
import { applyShapeTheme } from '../../model/themes'
import { parseDocument, serializeDocument } from '../../model/validate'
import { loadSample } from '../../samples'
import { checkExtension, forgetExtensions } from '../client'
import { isExtensionId } from '../format'
import type { Extension } from '../format'
import { registerKind } from '../kinds'
import { forgetTaking, registerTaker } from '../taking'
import { holdKind, isOneSentence } from '../testkit'
import { BUILT_IN_SETS, iconsKind, iconsWork } from './kind'
import { take } from './take'
import { saysOfSet } from './work'
import type { IconsContent } from './work'

/**
 * The kind "icons": its row, its check at the
 * door, its taker, the shipped examples and the hostile ones, and the mechanism's own test kit over all of it.
 * The kind is registered HERE, for the test: no line of the app registers it before the seat's cut.
 */

const here = (relative: string) => fileURLToPath(new URL(relative, import.meta.url))
const file = (relative: string): unknown => JSON.parse(readFileSync(here(relative), 'utf8'))
const EXAMPLES = ['blueprint', 'blueprint-grammar', 'blueprint-pictures'].map((name) => ({ name, extension: file(`./examples/${name}.superglass-ext.json`) }))
const HOSTILE = readdirSync(here('./examples/hostile'))
  .filter((name) => name.endsWith('.superglass-ext.json'))
  .sort()
  .map((name) => ({ name: name.replace('.superglass-ext.json', ''), extension: file(`./examples/hostile/${name}`) }))
/** Two megabytes are made here and kept in no file. */
const TWO_MEGABYTES = {
  name: 'two-megabytes',
  extension: JSON.stringify({
    ...(file('./examples/blueprint-pictures.superglass-ext.json') as object),
    content: { pictures: { inbox: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M0 0${'L1 1'.repeat(500_000)}" fill="#0b3d91" data-role="body"/></svg>` } },
  }),
}

let takeBack: (() => void)[] = []
beforeAll(() => {
  takeBack = [registerKind(iconsKind, iconsWork), registerTaker('icons', take)]
})
afterAll(async () => {
  await forgetExtensions()
  forgetTaking()
  for (const back of takeBack) back()
})

/** An example as the door reads it. */
async function read(extension: unknown): Promise<Extension<IconsContent>> {
  const parsed = await checkExtension(extension)
  if (!parsed.ok) throw new Error(parsed.problems.join(' '))
  return parsed.extension as Extension<IconsContent>
}

describe('the row of the kind', () => {
  it('names the kind as the app\'s chrome does, and lists the seven sets and Classic shapes as built in', () => {
    expect(iconsKind).toMatchObject({ id: 'icons', name: 'Icon set', plural: 'Icon sets', about: 'An icon set: pictures for the shapes.', contract: 1, keeps: 3, ask: 'make me a set of icons like ...' })
    expect(iconsKind.builtIn()).toEqual(shapeThemes().map(({ id, name }) => ({ id, name })))
    expect(BUILT_IN_SETS.at(-1)).toEqual({ id: 'classic', name: 'Classic shapes' })
  })

  it('offers its three examples by name', async () => {
    expect((await iconsKind.examples?.())?.map((example) => example.name)).toEqual(['Blueprint grammar', 'Blueprint pictures', 'Blueprint'])
  })

  it('reads an id from outside as the registry of sets does', () => {
    for (const id of ['x-blueprint', 'x-9', `x-${'a'.repeat(30)}`, 'x-', 'x--a', 'X-a', 'tiles', `x-${'a'.repeat(31)}`, 'x-a/b']) {
      expect(isOutsideSet(id), id).toBe(isExtensionId(id))
    }
  })
})

describe('the shipped examples', () => {
  it('pass the door; Blueprint draws twelve concepts by hand and leaves 178 to its grammar', async () => {
    const blueprint = await read(EXAMPLES[0].extension)
    expect(blueprint).toMatchObject({ id: 'x-blueprint', kind: 'icons', name: 'Blueprint', about: 'White lines on blue.' })
    expect(Object.keys(blueprint.content.pictures).sort()).toEqual([
      'checkpoint', 'ci-pipeline', 'computer', 'conversation', 'ephemeral-agent', 'llm-gateway', 'mcp-server', 'new-ticket', 'pull-request', 'reviewer',
      'reviewer-agent', 'source-control',
    ])
    expect(blueprint.content.grammar).toMatchObject({ paper: '#0b3d91', ink: '#ffffff', dash: true, sign: 'glyph' })
    expect(saysOfSet(blueprint.content)).toBe(
      'It adds an icon set: 12 pictures of its own, its grammar for the rest. It changes no drawing until you choose it.',
    )
    // The twelve are the concepts "Ticket to merged pull request" uses, but Bedrock, which is drawn with AWS's own icon.
    const used = new Set(Object.values(loadSample('ticket-to-pull-request')!.nodes).map((node) => node.concept))
    used.delete('bedrock')
    expect([...used].sort()).toEqual(Object.keys(blueprint.content.pictures).sort())
  })

  it('say what draws the rest: the grammar alone, and Icon tiles for a set with no grammar', async () => {
    const grammar = await read(EXAMPLES[1].extension)
    expect(Object.keys(grammar.content.pictures)).toEqual([])
    expect(saysOfSet(grammar.content)).toBe('It adds an icon set: every picture from its grammar. It changes no drawing until you choose it.')
    expect(JSON.stringify(EXAMPLES[1].extension).length).toBeLessThan(2000)
    const pictures = await read(EXAMPLES[2].extension)
    expect(pictures.content.grammar).toBeUndefined()
    expect(saysOfSet(pictures.content)).toBe(
      'It adds an icon set: 12 pictures of its own, Icon tiles for the rest. It changes no drawing until you choose it.',
    )
    for (const example of EXAMPLES) expect(isOneSentence(saysOfSet((await read(example.extension)).content)) || saysOfSet((await read(example.extension)).content).endsWith('.')).toBe(true)
  })
})

describe('what the door keeps of a set', () => {
  it('is each picture as the app writes it out: what the parser steps over without a word is not kept', async () => {
    const example = file('./examples/blueprint-pictures.superglass-ext.json') as { content: { pictures: Record<string, string> } }
    const clean = await read(example)
    const inbox = example.content.pictures['pull-request']
    const slipped = inbox.replace('>', ' onload=alert(1)><!-- <script>alert(1)</script> -->javascript:alert(1)') + 'fetch("http://x.example")'
    const kept = await read({ ...example, content: { pictures: { ...example.content.pictures, 'pull-request': slipped } } })
    expect(kept.content).toEqual(clean.content)
    expect(JSON.stringify(kept)).not.toMatch(/alert|script|fetch|x\.example/)
  })

  it('reads back as itself: what was kept passes the door again, to the character', async () => {
    const kept = await read(EXAMPLES[0].extension)
    expect((await read(JSON.parse(JSON.stringify(kept)))).content).toEqual(kept.content)
  })
})

describe('the hostile examples', () => {
  const RULE: Record<string, string> = {
    'eighty-elements': 'The picture for "inbox" has 80 elements: 24 at most.',
    entity: 'The picture for "inbox" has a declaration (a document type, an entity): the format has none.',
    image: 'The picture for "inbox" holds an element outside the format',
    'ink-on-paper': 'The grammar\'s ink (#777777) stands 1.1 to 1 against its paper (#808080): 3 to 1 at least',
    'no-body': 'The picture for "inbox" has no body',
    'no-signs': 'with "sign": "none" nothing tells the concepts of a frame apart',
    'no-such-concept': 'There is no concept "agnt". Did you mean "agent"?',
    onclick: 'The "onclick" attribute of a <circle> element is not part of the artwork format',
    'picture-for-bedrock': 'AWS\'s own icon is drawn for "bedrock" in every set: a set has no picture for it.',
    'root-onload': 'The picture for "inbox" has "onload" on its root: a root says xmlns, viewBox, data-height and data-label, and nothing else.',
    'script-element': 'The picture for "inbox" is not clean artwork',
    'side-of-3000': 'The picture for "inbox" is 3,000 units wide: a side is 40 to 260 units.',
    'two-alike': '"inbox" and "queue" are the same picture: no two pictures of a set are alike.',
    'unknown-family': 'There is no family of concepts "stores".',
  }

  it('are each refused by the check in a sentence that names the concept and the rule', () => {
    expect(HOSTILE.map((hostile) => hostile.name)).toEqual(Object.keys(RULE).sort())
    for (const hostile of HOSTILE) {
      const problems = checkIconSet((hostile.extension as { content: unknown }).content)
      expect(problems.length, hostile.name).toBeGreaterThan(0)
      expect(problems.join('\n'), hostile.name).toContain(RULE[hostile.name])
    }
  })

  it('are each refused at the door, and so are two megabytes', async () => {
    for (const hostile of [...HOSTILE, TWO_MEGABYTES]) {
      const parsed = await checkExtension(hostile.extension)
      expect(parsed.ok, hostile.name).toBe(false)
      if (!parsed.ok) expect(parsed.problems.length, hostile.name).toBeGreaterThan(0)
    }
  })
})

describe('the taker', () => {
  it('brings the set in through the one call and gives it back whole: the registry answers as before', async () => {
    const before = { themes: shapeThemes().map((theme) => theme.id), ids: packArtIds(), version: shapeThemesVersion() }
    const blueprint = await read(EXAMPLES[0].extension)
    const taken = take(blueprint)
    expect(taken.change).toBeUndefined()
    expect(shapeThemes().map((theme) => theme.id)).toEqual([...before.themes.slice(0, -1), 'x-blueprint', 'classic'])
    expect(shapeThemes().find((theme) => theme.id === 'x-blueprint')).toEqual({ id: 'x-blueprint', name: 'Blueprint', description: 'White lines on blue.' })
    // Its own picture where it drew one, its grammar's everywhere else, AWS's own for Bedrock: the paper's blue behind all but that.
    expect(packArtwork('x-blueprint/ci-pipeline')?.width).toBe(100)
    expect(packArtwork('x-blueprint/ci-pipeline')?.bodyFill).toBe('#0b3d91')
    expect(packArtwork('x-blueprint/inbox')?.bodyFill).toBe('#0b3d91')
    expect(packArtwork('x-blueprint/inbox')).not.toBe(packArtwork('tiles/inbox'))
    expect(packArtwork('x-blueprint/bedrock')).toBe(packArtwork('tiles/bedrock'))

    // A drawing put in the set, written, and read with the set given back: every name and every size kept.
    const drawn = applyShapeTheme(loadSample('ticket-to-pull-request')!, 'x-blueprint')
    const text = serializeDocument(drawn)
    expect(text.split('"x-blueprint/').length - 1).toBe(13)
    taken.giveBack()
    expect(shapeThemes().map((theme) => theme.id)).toEqual(before.themes)
    expect(packArtIds()).toEqual(before.ids)
    const away = parseDocument(text)
    expect(away.warnings).toEqual([])
    expect(serializeDocument(away.doc)).toBe(text)
    expect(packArtwork('x-blueprint/inbox')).toBe(packArtwork('tiles/inbox'))
    expect(shapeThemesVersion()).toBe(before.version + 2)
  })

  it('the pictures-only example leaves the rest to Icon tiles', async () => {
    const pictures = await read(EXAMPLES[2].extension)
    const taken = take(pictures)
    expect(packArtwork('x-blueprint-pictures/ci-pipeline')?.bodyFill).toBe('#0b3d91')
    expect(packArtwork('x-blueprint-pictures/inbox')).toBe(packArtwork('tiles/inbox'))
    taken.giveBack()
  })
})

describe('the mechanism\'s test kit over the kind', () => {
  it('holds the built-in sets, the examples and the hostile files: taken in, changed, put back, switched and taken out with nothing left behind', async () => {
    await holdKind('icons', {
      // The app's own sets pass the very check an added set passes.
      builtIn: () => {
        for (const set of BUILT_IN_SETS.filter((member) => member.id !== 'classic')) {
          const pictures = filesOfSet(set.id)
          // Icon tiles holds a file for every shape it has drawn; a set that has drawn Claude Platform holds one more than a set that has not.
          const files = set.id === 'tiles' ? 233 : hasDrawnClaudePlatform(set.id) ? 194 : 193
          if (Object.keys(pictures).length !== files) throw new Error(`The set "${set.id}" has ${Object.keys(pictures).length} files, not ${files}.`)
          const problems = checkIconSet({ pictures }, { builtIn: true })
          if (problems.length > 0) throw new Error(`The set "${set.id}" does not pass the check: ${problems.join(' ')}`)
        }
      },
      examples: EXAMPLES,
      hostile: [...HOSTILE, TWO_MEGABYTES],
      lists: () => ({ themes: shapeThemes().map((theme) => theme.id), pictures: packArtIds().length }),
    })
    expect(shapeThemes().map((theme) => theme.id)).toEqual(BUILT_IN_SETS.map((set) => set.id))
  })
})
