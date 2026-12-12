# Cloudflare services

Cloudflare's services as shapes drawn by Superglass: code, the stores it uses and what stands in front of an origin.

**When to use it.** When a system runs on Cloudflare or stands behind it. For the frames round it, see Cloud; for the general shapes, see Architecture.

**How the shapes go together.** A request comes by DNS, through the CDN and the WAF, to a Worker, or through a Tunnel to an origin. A Worker reads and writes
R2, D1, KV and Queues.

- Pack `cloudflare`: 12 shapes, in the categories Access and safety (`superglass catalogue --group "Access and safety"`) and Architecture
  (`--group Architecture`).
- In the app: the Library, under Cloudflare services.
- From a terminal: `superglass catalogue --pack cloudflare` prints this page.
- By id: `superglass add-shape <diagram> --concept cloudflare-workers`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "cloudflare-workers" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- Packs with shapes of the same categories: [Abstract bindings](../abstract/README.md), [Access and safety](../access-and-safety/README.md),
  [Architecture](../architecture/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md), [Open Factory Spec](../open-factory/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but Cloudflare WAF is in the category Architecture.

- **Cloudflare Workers** (`cloudflare-workers`): Code that runs on Cloudflare when a request comes in.
  - Outline: rounded box. Label: Workers.
- **Cloudflare Pages** (`cloudflare-pages`): A website built from a repository and served by Cloudflare.
  - Outline: rounded box. Label: Pages.
- **Cloudflare R2** (`cloudflare-r2`): Object storage on Cloudflare: buckets of files of any size.
  - Outline: box. Label: R2.
- **Cloudflare D1** (`cloudflare-d1`): A SQL database on Cloudflare that Workers read and write.
  - Outline: cylinder. Label: D1.
- **Cloudflare KV** (`cloudflare-kv`): A key-value store on Cloudflare.
  - Outline: cylinder. Label: KV.
- **Cloudflare Durable Objects** (`cloudflare-durable-objects`): Objects on Cloudflare that each keep their own state.
  - Outline: rounded box. Label: Durable Objects.
- **Cloudflare Queues** (`cloudflare-queues`): A queue of messages between Workers.
  - Outline: pipe. Label: Queues.
- **Cloudflare DNS** (`cloudflare-dns`): The DNS records of a domain, answered by Cloudflare.
  - Outline: hexagon. Label: DNS.
- **Cloudflare CDN** (`cloudflare-cdn`): Keeps copies of a site near the people who ask for it.
  - Outline: hexagon. Label: CDN.
- **Cloudflare Load Balancing** (`cloudflare-load-balancing`): Spreads incoming requests across several servers.
  - Outline: hexagon. Label: Load Balancing.
- **Cloudflare WAF** (`cloudflare-waf`): A web application firewall: checks requests by rules before they reach an app.
  - Outline: hexagon. Category: Access and safety. Label: WAF. Ends as allowed or denied when a diagram runs.
- **Cloudflare Tunnel** (`cloudflare-tunnel`): Lets Cloudflare reach a server in your own network without opening it to the internet.
  - Outline: rounded box. Label: Tunnel.

Cloudflare®, Cloudflare Workers®, Cloudflare Pages™, Durable Objects™ and Cloudflare Tunnel™ are trademarks and/or registered trademarks of Cloudflare, Inc. in
the United States and other jurisdictions. The shapes in this pack are Superglass's own drawings, not Cloudflare's icons. Superglass is not affiliated with
Cloudflare or endorsed by it.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
