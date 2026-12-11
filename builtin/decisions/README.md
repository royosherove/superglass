# Decisions

Where work is judged and sent one way or another: by a model, a rule, an evaluator, a guardrail or an approval.

**When to use it.** When work can go more than one way and you want to show what decides: a model, a rule, a score or a person's yes. If a simple decision will
do, see Flow.

**How the shapes go together.** A guardrail checks what goes in and what comes out. An evaluator judges the result. A risk router lets routine changes pass and
sends risky ones to an approval gate. There the work waits for a yes: the person who gives it is in People.

- Pack `decisions`: 6 shapes, all in the category Decisions (`superglass catalogue --group Decisions`).
- In the app: the Library, under Decisions.
- From a terminal: `superglass catalogue --pack decisions` prints this page.
- By id: `superglass add-shape <diagram> --concept decision-model`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "decision-model" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- Packs with shapes of the same category: [Strands](../strands/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but Guardrail has the same outline: diamond.

- **Decision model** (`decision-model`): Decides what happens next, such as JEV or a Strands decider.
  - Also found in the app by: router classifier.
- **Evaluator** (`evaluator`): Judges the output: tests, evals or a model acting as judge.
  - Ends as passed or failed when a diagram runs. Also found in the app by: grader check.
- **Guardrail** (`guardrail`): Stops unsafe or off-policy input and output.
  - Outline: hexagon. Ends as allowed or denied when a diagram runs. Also found in the app by: safety policy filter moderation.
- **Approval gate** (`approval-gate`): Work waits here until someone or something approves it.
  - Label: Approval. Ends as approved or rejected when a diagram runs. Also found in the app by: manual signoff hold.
- **Filter** (`filter`): A rule in code that keeps or drops an item.
  - Ends as kept or dropped when a diagram runs. Also found in the app by: predicate.
- **Risk router** (`risk-router`): Classes each change by risk and sends it to merge by itself or to the right gate.
  - Ends as routine or risky when a diagram runs. Also found in the app by: tier classify auto.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
