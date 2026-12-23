import { describe, expect, it } from 'vitest'
import { HANDED_MOST } from './bounds'
import { held } from './held'
import type { Held } from './held'

const ENDINGS = ['.fbx', '.dae', '.usd', '.usda', '.usdc', '.usdz', '.blend']

// Made up for these rows: a few lines as a text of a 3D program might begin, and a value that is nobody's.
const PLAIN = '#usda 1.0\ndef Xform "Crate"\n{\n}\n'
const WITH_A_PASSWORD = `${PLAIN}  POSTGRES_PASSWORD: made-up-not-real\n`

const ask = (name: string, text: string): Held => {
  const bytes = new TextEncoder().encode(text)
  return held(name, { head: bytes.subarray(0, HANDED_MOST + 1), size: bytes.length })
}

describe('a text under the ending of another 3D program, handed to an agent', () => {
  it('is handed as text, as the same text is under a name that tells nothing', () => {
    for (const ending of ENDINGS) {
      const answer = ask(`crate${ending}`, PLAIN)
      expect([ending, answer.can, answer.handed?.text, answer.seems]).toEqual([ending, 'offer', PLAIN, null])
      expect(answer).toEqual(ask('crate.text', PLAIN))
    }
  })

  it('is still screened for a secret: a line that looks like one is found on its line', () => {
    for (const ending of ENDINGS) {
      const answer = ask(`crate${ending}`, WITH_A_PASSWORD)
      expect([ending, answer.can, answer.seems?.line]).toEqual([ending, 'offer', 5])
      expect(answer).toEqual(ask('crate.text', WITH_A_PASSWORD))
    }
  })
})
