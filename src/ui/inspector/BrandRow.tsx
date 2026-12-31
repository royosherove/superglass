import { useEffect, useMemo } from 'react'
import { BRAND, BRAND_OFF_COMMAND, BRAND_SAYS, brandRows, layBrandCommand, NONE_ROW, OWN_BRAND } from '../../commands/defs/brandWords'
import { runCommand } from '../../commands/registry'
import { askBrandsOnce, useBrands } from '../../remote/brandsKept'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { Field, Select } from '../kit'

/** The brand that the drawing wears: there only where the workspace keeps a brand or the drawing wears one. */
export function BrandRow() {
  const kept = useDoc((s) => s.doc.settings.brand)
  const brands = useBrands((s) => s.brands)
  const connected = useRemote((s) => s.connected)
  useEffect(() => {
    if (connected) void askBrandsOnce()
  }, [connected])
  const brand = useMemo(() => brandRows(kept, brands), [kept, brands])
  if (!brand) return null
  const choose = (value: string): void => {
    if (value !== OWN_BRAND) runCommand(value === NONE_ROW ? BRAND_OFF_COMMAND : layBrandCommand(value))
  }
  return (
    <Field label={BRAND} hint={BRAND_SAYS}>
      <Select value={brand.value} options={brand.rows} onChange={choose} />
    </Field>
  )
}
