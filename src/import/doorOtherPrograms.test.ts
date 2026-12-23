import { describe, expect, it } from 'vitest'
import { roadOf } from './door'

const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)

/** A made text under each of the seven endings of another 3D program. */
const MADE: ReadonlyArray<readonly [name: string, text: string]> = [
  ['crate.fbx', '; FBX 7.4.0 project file\n'],
  ['crate.dae', '<?xml version="1.0"?>\n<COLLADA version="1.4.1"/>\n'],
  ['crate.usd', '#usda 1.0\n'],
  ['crate.usda', '#usda 1.0\n'],
  ['crate.usdc', 'PXR-USDC made\n'],
  ['crate.usdz', 'a text of no kind\n'],
  ['crate.blend', 'BLENDER-v293\n'],
]

describe('the road of a file of another 3D program through a door that makes a diagram', () => {
  it('leads nowhere, with no row named, as under a name that tells nothing', () => {
    for (const [name, text] of MADE) {
      const road = roadOf(bytesOf(text), text.length, name)
      expect([name, road]).toEqual([name, { to: 'nowhere', named: undefined }])
      expect(road).toEqual(roadOf(bytesOf(text), text.length, 'crate.made'))
    }
  })
})
