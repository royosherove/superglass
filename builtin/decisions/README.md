# Decisions

Where work is judged and sent one way or another: by a model, a rule, an evaluator, a guardrail or an approval.

**When to use it.** When work can go more than one way and you want to show what decides: a model, a rule, a score or a person's yes. If a simple decision will
do, see Flow.

**How the shapes go together.** A guardrail checks what goes in and what comes out. An evaluator judges the result. A risk router lets routine changes pass and
sends risky ones to an approval gate. There the work waits for a yes: the person who gives it is in People.

- Pack `decisions`: 6 shapes, all in the category Decisions (`superglass catalogue --group Decisions`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Decisions.
- In the advanced UI: the Library, under Decisions.
- From a terminal: `superglass catalogue --pack decisions` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept decision-model`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>`
  makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"decision-model"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "decisions"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)). No shape of this pack starts work: add one that does, such as Trigger (`trigger`) of
  the pack [Triggers](../triggers/README.md), and connect it to the shape that works first.
- A Guardrail here usually goes with: a trigger (`trigger`).
- Packs with shapes of the same category: [Strands](../strands/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but Guardrail has the same outline: diamond.

- **Decision model** (`decision-model`): Decides what happens next, such as JEV or a Strands decider.
  - Also found by: router classifier.
- **Evaluator** (`evaluator`): Judges the output: tests, evals or a model acting as judge.
  - Ends as passed or failed when a diagram runs. Also found by: grader check.
- **Guardrail** (`guardrail`): Stops unsafe or off-policy input and output.
  - Outline: hexagon. Ends as allowed or denied when a diagram runs. Also found by: safety policy filter moderation.
- **Approval gate** (`approval-gate`): Work waits here until someone or something approves it.
  - Label: Approval. Ends as approved or rejected when a diagram runs. Also found by: manual signoff hold.
- **Filter** (`filter`): A rule in code that keeps or drops an item.
  - Ends as kept or dropped when a diagram runs. Also found by: predicate.
- **Risk router** (`risk-router`): Classes each change by risk and sends it to merge by itself or to the right gate.
  - Ends as routine or risky when a diagram runs. Also found by: tier classify auto.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
