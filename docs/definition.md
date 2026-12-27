# Factory definitions: what a factory needs, as a drawing and as a file

A factory definition says what a software factory needs before any product is chosen: the steps of its
work (stations), the checks between them (gates) and the places for products (slots), each with what it
needs. You draw it in Superglass and save it as a small text file whose name ends in `.definition.yaml`.
The file opens again as a drawing.

## Draw one

Two examples come with the app: "One station, filled two ways" (`abstract-one-station`) and "Abstract
factories with phases" (`abstract-factory`). Choose "Browse examples" in the File menu and open one. From
a terminal, copy one into your workspace. The command prints the id of the copy, here
`one-station-filled-two-ways`:

```sh
superglass example copy abstract-one-station
```

To draw your own, press / on the drawing and type `abstract`. The list shows the shapes of the pack
"Abstract bindings". [Its page](../builtin/abstract/README.md) says what each one is.

- "Factory definition" is the card. It names the factory.
- A station is a step of the work, a gate a check between steps. Join them by connectors in that order.
- "Slot" is a place for a product that you choose later. Beside the card, pick what it is under "It is".

Select a station, a gate or a slot. The part "What it needs" lists its needs, and "Add a need" adds one.

## Save it as a file

Press Ctrl+K (Cmd+K on a Mac), type `save definition` and run "Save the definition as a file". From a
terminal:

```sh
superglass export one-station-filled-two-ways --what definition --out one-station.definition.yaml
```

The command says what the file holds and, under `Not in the file:`, which shapes or needs are not in it.
The server on your computer (`superglass serve`) answers the same file:

```sh
curl -X POST http://127.0.0.1:4317/api/diagrams/one-station-filled-two-ways/export \
  -H 'Content-Type: application/json' -d '{"format":"yaml","options":{"what":"definition"}}' \
  -o one-station.definition.yaml
```

The header `X-Superglass-Said` of the answer carries the same lines, percent-encoded. Every flag of the
command is in [cli.md](cli.md#output), and every option of the route is in [api.md](api.md#exports).
An agent calls `export_diagram` with `format` set to `yaml` and `what` to `definition`.

## Open the file again

In the app, choose "Open diagram" in the File menu, or press Ctrl+O (Cmd+O on a Mac), and pick the file.
You can also drop the file on the drawing by itself. An agent calls `create_diagram` with `fromFile`.
From a terminal:

```sh
superglass new --from one-station.definition.yaml
```

The file opens as a new drawing. Saving that drawing writes the same file again, without what the save says
it left out. [import.md](import.md#factory-definition) says how large a file may be and what opens with it.

## What the file leaves out

The file keeps the card, the stations, the gates and the slots with what they need. It does not keep:

- Where a shape stands, its size and its colours.
- Shapes that are no slots and the connectors that join them.
- Layers of your own.
- Decisions and scenarios.
