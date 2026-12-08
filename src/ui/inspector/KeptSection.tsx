import { useLayoutEffect, useRef } from 'react'
import { Section } from '../kit'
import type { SectionProps } from '../kit'
import { foldLeft, noteFold } from './folds'

/**
 * A section of the properties panel that only one of the two interfaces has: "Data flow" in Basic; "In a run",
 * "Factory" and "Look" in AI factory. Such a section leaves the panel when the interface is switched, and the
 * kit's section keeps its fold to itself, so the fold would be forgotten on every visit to the other interface,
 * while the sections both interfaces have ("Layer", say) keep theirs. This one notes how it was left (folds.ts)
 * and starts that way when it is back.
 */

interface KeptSectionProps extends Omit<SectionProps, 'collapsible'> {
  /** What its fold is remembered under: one name for each section, whatever its title says at the moment. */
  fold: string
}

export function KeptSection({ fold, defaultOpen, children, ...rest }: KeptSectionProps) {
  const mark = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    // The kit hides the body of a folded section and tells nobody, so it is read as the section goes. (It goes
    // before its elements do: this runs while they are still as the person left them.)
    const body = mark.current?.parentElement
    return () => {
      if (body) noteFold(fold, !body.hidden)
    }
  }, [fold])
  return (
    <Section {...rest} collapsible defaultOpen={foldLeft(fold) ?? defaultOpen}>
      {/* Only a way to the section's own element: it is never displayed and takes no room. */}
      <span ref={mark} hidden />
      {children}
    </Section>
  )
}
