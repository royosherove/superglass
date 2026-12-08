import { useEffect, useState } from 'react'
import { CASE_PAGE, caseInks, caseLayout } from '../../export/case/layout'
import { loadCanvasFonts } from '../../export/flat/raster'
import { LABEL_FONT_FAMILY, LABEL_WEIGHT_BOLD, LABEL_WEIGHT_REGULAR, measureText } from '../../export/text'
import { caseText } from '../../factory/case'
import type { CasePage } from '../../factory/case'
import type { Color } from '../../model/types'

/**
 * The page as it will be saved, drawn from the SAME layout the PDF page is drawn from (src/export/case/layout.ts),
 * in the export's own font. A reader of the screen is read the page's plain lines.
 */
export function CasePicture({ page, background }: { page: CasePage; background: Color }) {
  // The layout measures in the export's font: the page is laid again once the browser has that font.
  const [, laidAgain] = useState(false)
  useEffect(() => {
    let live = true
    void loadCanvasFonts().then(() => live && laidAgain(true))
    return () => {
      live = false
    }
  }, [])
  const layout = caseLayout(page, caseInks(background), measureText)
  return (
    <svg className="case__picture" data-case="picture" viewBox={`0 0 ${CASE_PAGE.width} ${CASE_PAGE.height}`} role="img" aria-label={caseText(page).join('\n')}>
      <rect width={CASE_PAGE.width} height={CASE_PAGE.height} fill={layout.background} />
      {layout.rules.map((rule) => (
        <line key={rule.y} x1={rule.x1} x2={rule.x2} y1={rule.y} y2={rule.y} stroke={rule.color} strokeWidth={0.5} />
      ))}
      {layout.lines.map((line, i) => (
        <text
          key={i}
          data-case-part={line.part}
          x={line.x}
          y={line.baseline}
          fontFamily={LABEL_FONT_FAMILY}
          fontSize={line.size}
          fontWeight={line.bold ? LABEL_WEIGHT_BOLD : LABEL_WEIGHT_REGULAR}
          fill={line.color}
          textAnchor={line.right ? 'end' : 'start'}
        >
          {line.text}
        </text>
      ))}
    </svg>
  )
}
