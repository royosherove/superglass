import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fileOf, importsOf, loadedWith } from '../testing/imports'

/** What the reader of a draw.io file may import from outside its folder. */
const READS = /^src\/(model\/|look\/palette\.ts$|solid\/model\/xml\.ts$|files\/limits\.ts$|drop\/words\.ts$|import\/labelSigns\.ts$|import\/mermaid\/sankey\.ts$|geometry\/sankeySettle\.ts$|name\.mjs$)/

describe('the sources of the reader of a draw.io file', () => {
  it('load no store, nothing of the scene, of the interface or of the commands, and no package: a command line and a server can load it', () => {
    const { files, packages } = loadedWith('src/drawio/index.ts')
    expect(files.filter((one) => /^src\/(store|scene|ui|commands|persistence|remote|export|app)\//.test(one))).toEqual([])
    expect([...packages.keys()]).toEqual([])
  })

  it('import the model, the app\'s least contrasts, the walk of XML, the bounds of a file, the marks of a name, the signs of a label of another format, the maker of the Sankey of a Mermaid file, the step that settles a Sankey and the name of the product, and nothing else outside their folder', () => {
    const sources = readdirSync(new URL('.', import.meta.url)).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    const outside = sources.flatMap((name) => importsOf(`src/drawio/${name}`).map(({ from }) => fileOf(from, `src/drawio/${name}`) ?? from)).filter((file) => !file.startsWith('src/drawio/'))
    expect(outside.filter((file) => !READS.test(file))).toEqual([])
  })

  it('declare the words of the first element in a file that imports nothing', () => {
    expect(importsOf('src/drawio/firstElement.ts')).toEqual([])
  })

  it('declare the first words of the bar in a file that loads nothing more of the reader: a door says them while the reader is still being loaded', () => {
    expect(loadedWith('src/drawio/firstWords.ts').files.filter((one) => one.startsWith('src/drawio/'))).toEqual(['src/drawio/firstElement.ts', 'src/drawio/firstWords.ts'])
  })
})
