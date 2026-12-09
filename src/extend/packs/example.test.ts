// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { importSvgArtwork } from '../../art/importSvg'
import crate from '../../../examples/packs/hello/icons/crate.svg?raw'
import lighthouse from '../../../examples/packs/hello/icons/lighthouse.svg?raw'
import router from '../../../examples/packs/hello/icons/router.svg?raw'
import small from '../../../examples/packs/hello/superglass-pack.json?raw'
import routerShape from '../../../examples/packs/hello/shapes/router.svg?raw'
import { readManifest, SERVED_KINDS } from './manifest'

describe('the example pack (examples/packs/hello)', () => {
  it('has a small file that is taken whole', () => {
    expect(readManifest(small, SERVED_KINDS)).toMatchObject({ ok: true, said: { name: 'Hello pack', release: '1.0.0', brings: ['icons', 'shapes'], left: [] } })
  })

  it.each([
    ['crate', crate],
    ['lighthouse', lighthouse],
    ['router', router],
    ['of the shape router', routerShape],
  ])('has a picture "%s" that the app draws whole: nothing of it is left out', async (_, svg) => {
    const drawn = await importSvgArtwork(svg)
    expect(drawn?.problems).toEqual([])
    expect(drawn?.svg).toContain('<svg')
  })
})
