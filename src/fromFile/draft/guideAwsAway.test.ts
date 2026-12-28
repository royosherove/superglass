import { describe, expect, it, vi } from 'vitest'
import { createFromOps } from '../../api/ops'
import { FACTORY_LIMITS } from '../../model/validate'
import { JUDGED, MADE_FROM } from './facts'
import { CLOUDFORMATION, CLOUDFORMATION_PLAIN } from './forms/cloudformation'
import { TERRAFORM, TERRAFORM_PLAIN } from './forms/terraform'
import { guide, GUIDE_UNDER, PARAGRAPH_MOST } from './guide'

// The guide in a copy of the app that does not hold the pack of AWS. What it says with the pack is held by its own
// rows (./guide.test.ts and those of each form beside it).
vi.mock('../../packs/shipped', async (original) => (await import('../../packs/testing/withoutAws')).withoutAws(await original()))

const FORMS = [
  { form: 'CloudFormation', withThePack: CLOUDFORMATION, plain: CLOUDFORMATION_PLAIN },
  { form: 'Terraform', withThePack: TERRAFORM, plain: TERRAFORM_PLAIN },
]

describe('the guide where the app holds no resource type of AWS', () => {
  it.each(FORMS)('draws every resource of a $form file as a plain shape and names no type as a concept', ({ withThePack, plain }) => {
    expect(guide().join('\n')).toContain(plain.join('\n'))
    expect(guide().join('\n')).not.toContain(withThePack.join('\n'))
    expect(plain.filter((line) => /\bconcept\b/.test(line.replaceAll('no concept', '')))).toEqual([])
    expect(plain.filter((line) => line.includes('no concept'))).toHaveLength(2)
  })

  it.each(FORMS)('says the rest of the paragraph of a $form file as it is with the pack', ({ withThePack, plain }) => {
    expect(plain.filter((line) => !withThePack.includes(line))).toHaveLength(2)
    expect(plain).toHaveLength(withThePack.length - 1)
    expect(plain[0]).toBe(withThePack[0])
  })

  it.each(FORMS)('keeps the bounds of a paragraph of a $form file', ({ plain }) => {
    expect(plain.join('\n').length).toBeLessThanOrEqual(PARAGRAPH_MOST)
    expect(guide().join('\n').length).toBeLessThan(GUIDE_UNDER)
    expect(plain.join('\n')).toMatch(/^[\n\x20-\x7e]*$/)
    expect(plain.join('\n')).not.toMatch(/[{}]/)
    expect(plain.some((line) => line.includes(`${FACTORY_LIMITS.factValue} characters`) && line.includes(`without "${JUDGED}"`))).toBe(true)
  })

  it('lays the operations that it describes, a zone and a shape in it, and lays no resource type', () => {
    const facts = { [MADE_FROM]: 'shop-stack.yml, resource Orders, AWS::S3::Bucket' }
    const { doc } = createFromOps('Shop', [
      { op: 'addShape', kind: 'zone', label: 'Network' },
      { op: 'addShape', kind: 'roundedBox', label: 'Orders', in: 'Network', factory: { facts } },
    ])
    expect(Object.values(doc.nodes).map((shape) => [shape.label, shape.concept, shape.factory?.facts])).toEqual([
      ['Network', undefined, undefined],
      ['Orders', undefined, facts],
    ])
    expect(() => createFromOps('Shop', [{ op: 'addShape', concept: 'AWS::S3::Bucket', label: 'Orders' }])).toThrow(/is not in the catalogue/)
  })
})
