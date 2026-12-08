import { BACKGROUNDS } from '../../model/defaults'
import { ColorField, Field, Select } from '../../ui/kit'
import type { ExportFormat } from '../index'
import { useDarkDiagram } from './hooks'
import { backgroundChoice, backgroundChoices, transparentNote, useExportSettings } from './settings'
import type { BackgroundChoice } from './settings'

const LABELS: Record<BackgroundChoice, string> = {
  shown: 'As shown',
  transparent: 'Transparent',
  white: 'White',
  custom: 'Custom colour',
}

/**
 * What goes behind the diagram. One choice is remembered for all formats; a format that cannot have it
 * (a transparent JPEG, say) simply shows "As shown" until something it can have is picked.
 */
export function BackgroundField({ format }: { format: ExportFormat }) {
  const settings = useExportSettings()
  const darkDiagram = useDarkDiagram()
  const choices = backgroundChoices(format)
  if (choices.length === 0) return null
  const choice = backgroundChoice(settings, format)
  return (
    <Field label="Background" hint={choice === 'transparent' ? transparentNote(format, darkDiagram) : undefined}>
      <Select
        value={choice}
        onChange={settings.setBackground}
        options={choices.map((value) => ({ value, label: LABELS[value] }))}
      />
      {choice === 'custom' && (
        <ColorField
          className="xd__chip"
          label="Background colour"
          value={settings.backgroundColor}
          onChange={settings.setBackgroundColor}
          swatches={BACKGROUNDS}
          side="top"
          align="end"
        />
      )}
    </Field>
  )
}
