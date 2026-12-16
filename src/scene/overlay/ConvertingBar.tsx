import { useConverting } from '../../persistence/converting'
import { Progress } from '../../ui/kit'

/**
 * The bar of a file that is being converted into a diagram: which file and how far, where the hint of a held
 * file stands. It is there only while a file is converted, takes no press and no focus, and a screen reader is
 * told once that the file is being converted: the words that change with every report are read by nobody.
 */
export function ConvertingBar() {
  const bar = useConverting((state) => state.bar)
  const said = useConverting((state) => state.said)
  if (!bar) return null
  return (
    <div className="so-converting" data-testid="converting">
      <Progress value={bar.value} label={bar.label} />
      <span className="so-converting__said" role="status">
        {said}
      </span>
    </div>
  )
}
