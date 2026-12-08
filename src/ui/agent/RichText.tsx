import { Fragment, memo, useMemo } from 'react'
import { parseRichText } from './textBlocks'
import type { Span } from './textBlocks'

function Spans({ spans }: { spans: Span[] }) {
  return (
    <>
      {spans.map((span, i) =>
        span.code ? (
          <code key={i} className="agent__code">
            {span.text}
          </code>
        ) : span.strong ? (
          <strong key={i}>{span.text}</strong>
        ) : (
          <Fragment key={i}>{span.text}</Fragment>
        ),
      )}
    </>
  )
}

/**
 * What the agent wrote, as paragraphs, simple lists and code in monospace. Every character is a React text
 * node: nothing the agent sends is ever inserted as markup.
 */
export const RichText = memo(function RichText({ text }: { text: string }) {
  const blocks = useMemo(() => parseRichText(text), [text])
  return (
    <div className="agent__text">
      {blocks.map((block, i) => {
        if (block.type === 'code') {
          return (
            // A kit control: Esc leaves it for the stage, and a click to select its text does not keep the keyboard.
            <pre key={i} className="agent__pre" tabIndex={0} aria-label="Code" data-k-control="">
              <code>{block.text}</code>
            </pre>
          )
        }
        if (block.type === 'list') {
          const items = block.items.map((spans, n) => (
            <li key={n}>
              <Spans spans={spans} />
            </li>
          ))
          return block.ordered ? (
            <ol key={i} start={block.start}>
              {items}
            </ol>
          ) : (
            <ul key={i}>{items}</ul>
          )
        }
        return (
          <p key={i} className={block.type === 'heading' ? 'agent__heading' : undefined}>
            <Spans spans={block.spans} />
          </p>
        )
      })}
    </div>
  )
})
