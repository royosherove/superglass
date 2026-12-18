# Live events from AWS: what a shape stands for, and the one rule that routes

A drawing in Superglass can say, shape by shape, what each shape stands for in an AWS account. One rule then sends
each thing the account says to the shape that stands for it, and a call between two such shapes to the
connector between them.

**Nothing here calls AWS.** The binding and the rule are plain functions of the drawing (`src/aws/`). The app
never reads or shows what was said in a request: only which thing, when, how long, and whether it failed.

**Not tried against a real AWS account.** Some names of fields are not confirmed:
[What is not confirmed](#what-is-not-confirmed).

## The binding

A shape gets ONE FACT, **Stands for**: one line of text. It is a fact like any other (the Design tab, About; an
agent sets it with `updateShape`), kept beside the fact "Trace names". Compared without regard to capital
letters; several are separated by a comma and a space; 200 characters in all.

| Form | Example | For |
|---|---|---|
| an ARN, `*` allowed at its end | `arn:aws:bedrock-agentcore:eu-west-1:111122223333:runtime/support_agent-AbC123` | what you paste, and what discovery of a live account writes |
| a stack's logical id | `stack:superglass-demo-agent/AgentRuntime` | the templates and the examples: no account, no region, no id |
| a tag | `tag:team=support` | a resource you tagged |
| a service's name | `service:support-agent` | a program that writes OpenTelemetry and is no AWS resource |
| a host | `host:orders.internal.example` | a private API behind a name of your own, or called by its endpoint's name |
| a log group | `logs:/aws/lambda/orders` | a thing that only logs |
| a tool of a gateway | `tool:orders` | a target of an AgentCore gateway (it has no ARN and cannot be tagged) |
| the caller | `client` | whoever calls the bound shape this one is joined to |

- **An older build keeps it.** A fact is a key of a map every build keeps, so a drawing with bindings opens in an
  older build, which shows "Stands for" under About as a plain fact and routes nothing. A save there keeps it.
- **A copy keeps it.** A copy or a duplicate of a bound shape stands for the same thing, and two shapes that
  stand for one thing get nothing: the rule never guesses between two ("2 shapes stand for it").
- **What a shared drawing shows of the account.** A pasted ARN holds the account's twelve digits and its region,
  and travels with the drawing; `stack:`, `tag:`, `tool:` and `client` hold neither. The app shows only the last
  four digits ("…3333"). No credential, key or state of a connection is ever in a binding or in the drawing. The
  examples that ship hold no account.
- **The row "Stands for"** (AI factory, the Design tab, "About it", its first row; one shape at a time). Paste an
  ARN or type one of the forms and press Enter. The row says in words what it read ("AgentCore Runtime
  support_agent-AbC123, account …3333, eu-west-1"; "AgentRuntime of the stack superglass-demo-agent") and refuses
  what is none: "This is not an ARN or one of: stack:, tag:, service:, host:, logs:, tool:, client". By keys:
  "Enter keeps it. Escape gives it back. Backspace in the empty field takes it off." With several shapes
  selected it is greyed: "One shape at a time". The field shows an account by its last four digits; the fact
  keeps the ARN as it was pasted, and a kept ARN is corrected in place (a `*` at its end, a letter of its name)
  with its account. A binding said twice is kept once. The way to the row from anywhere, for a shape that is not
  bound yet too: select the shape and run "Say what this shape stands for in AWS…" from the list of commands.
- **The sign.** Every shape that stands for something wears a small grey cloud beside its south-east corner,
  flat and in 3D, in AI factory and in Basic (no other mark begins at that corner; the sign stands clear of the
  handle a selected shape has there). Pointed at, it says the row's words; pressed, it selects the shape and, in
  AI factory, goes to the row with the keyboard in it. The sign of a SELECTED shape lets the pointer through:
  the shape's handles and a drag of it work as on a shape with no sign, and the sign speaks again once the
  selection is let go. On each of
  two shapes with one binding the row and the sign say: "2 shapes stand for it, so what AWS says of it goes to
  none of them." The sign is not drawn into an exported picture.
- **A shape with 24 facts cannot be bound**: "This shape has 24 facts already: take one off to say what it
  stands for."
- **For an agent: `updateShape` with `facts` replaces the whole map of facts.** Send the shape's other facts
  again with the binding:
  `{"op":"updateShape","shape":"Orders tool","factory":{"facts":{"Stands for":"tool:refunds"}}}`.

## The rule

`route(seen, boundMap(doc))` (`src/aws/route.ts`) takes one thing an account said and answers a **shape**, a
**hop** between two shapes (the caller first), or **off** the drawing. It answers shapes of the document and
nothing of a view or of a connector.

**What is read of a span, and nothing else** (`src/aws/fields.ts`): `traceId`, `spanId`, `parentSpanId`, `name`,
`kind`, the two times, `status.code` and `status.message` (the failure's own words), and of the attributes
`service.name`, `aws.local.service`, `aws.remote.service`, `aws.remote.resource.type`,
`aws.remote.resource.identifier`, `aws.xray.origin`, `gateway.id`, `http.response.status_code`, `url.path`,
`gen_ai.tool.name`, `tool.name` (documented in AWS's toolkit), and `cloud.resource_id`, `server.address` and the HOST
of `url.full` (not confirmed). **Never read**: `input.value`, `output.value`, any `gen_ai.*.messages`, any header,
the path and the query of a URL.

**The keys.** A binding gives every name a source uses for the thing (`keysOf`): an ARN and its last part; a
host, its first label, and the part of that label before `-vpce-` (a private API called through an endpoint tied
to it has the host `<api id>-<endpoint id>.execute-api…`: not confirmed); a log group's name. A span gives its own
keys, and a match is one common key. What a connection resolved (a stack's logical ids, tags) is added to a
span's keys, so the rule itself knows no account.

The ten cases, each a test of `src/aws/route.test.ts`:

1. A key a shape is bound to: that shape.
2. Two shapes match: the binding with more written out wins. Two equal ones: off, "2 shapes stand for it".
3. A call between two bound shapes: a hop, the caller first.
4. and 5. Which connector carries a hop is reckoned in one place, `hopOn` (`src/aws/hop.ts`), by the same reader
   that places a live event: the connector between the two, ridden backwards where it is drawn the other way,
   or none, with why (no connector joins them; or one does that is hidden or carries no data).
6. The caller is bound, what it calls is on no shape: off, under the called thing's key, with the kind of shape
   that would stand for it; the caller's shape is still lit.
7. The first span of a request at a bound shape, and exactly one shape bound `client` joined to it by a
   connector: a hop from the client. None, or two: the shape alone.
8. A gateway's call of a tool whose name begins with a bound `tool:` name: a hop, gateway to tool. No such
   shape: the gateway, as a part of it.
9. No key matches: off. A name is never guessed here.
10. A log line or a metric: a shape only, never a hop.

What a tab shows is not the rule's: `wornBy` (`src/aws/shown.ts`) says which shown shape wears a bound shape
that is inside a shape that is not open, and that a shape on a hidden layer is worn by none.

**A recorded run.** A recorded stream is OpenTelemetry's JSON, as the trace reader reads it (`docs/traces.md`).
Before that reader reads it, the text goes through the bindings (`stampedOtlp`, `src/aws/spans.ts`): each span
the rule routes gets the trace's own word for its shape, `superglass.shape`. No span is renamed. A span that is a
CALL stands on the shape it calls, so the caller's wait is the time on that connector.

- **The order.** The trace reader's first rules go before the stamp: a choice you made in the table of names,
  then a name the drawing keeps in the fact "Trace names". The binding comes third. A span that already says its
  own shape keeps it.
- **A text with no bound span is not touched**: it is read byte for byte as it came.
- **Three things are said in words**, in a second attribute `superglass.why`: "a part of Tools gateway"; the
  client's call ([What AWS does not trace](#what-aws-does-not-trace)); "2 shapes stand for it". The table of
  names says them in the row. A span that two shapes claim alike stands on NEITHER (its word is `superglass:none`):
  its row has no shape, says why, and no later rule guesses; you choose in the table, or take one of the two
  bindings off.
- **Every door stamps**: Observe's "Open a recorded run…", a file let go on the app (whether or not its first
  lines tell its kind), and the automation's (`superglass run <diagram> --import <file>`, `run_scenario { import }`).
- **The flat lines of CloudWatch's `aws/spans`** (one span a line) are turned into that JSON by `otlpOfFlat`.
  Only the names of the list above come over. That a line of that log group has this form is not confirmed.

## Routing

What an account says, live, lights the drawing hop by hop.

- **The form.** A live message (`docs/live-feed.md`) may hold `{ "aws": … }`, one thing an account said in the form
  of [the rule](#the-rule) (`at`, `calls`, `tool`, `type`, `name`, `trace`, `span`, `parent`, `start` and `seconds` in
  seconds, `failed`, `why`, with `"v": 1` and a `source`: `span`, `log`, `metric` or `event`), and
  `{ "awsSource": … }`, where the connection stands (`state`: `connected` or `recorded`; `account`, `region`,
  `reads`, `behind` in seconds). The sender names no shape: the page routes each event by the rule, against the
  drawing ITS tab has, so two people with two drawings of one account watch one stream.
- **A request is played when it is whole.** AWS writes a span down when it ENDS, so a request arrives inside out:
  the tool's call first, the call to the agent last. The page holds the spans of one trace until its first span
  has come, or five seconds pass with no new span of it, twenty at the most; then its hops play in the order they
  BEGAN, 0.3 seconds apart, and the next request two seconds after. A request whose first span has not come plays
  what there is, and the connector from the client says "the call is still open"; spans of it that come later
  play as a further batch; its first span, come last, replays nothing and puts the call's whole time on that
  connector.
- **A hop on a connector** is the plain live event `{ "from", "to" }` with the two shapes' ids, so Basic sends a
  packet that stops where the hop ends and AI factory glows as for every live event; the live feed counts it shown
  once, when it is played. In AI factory a plate at the middle of that connector (on a connector of a bundle,
  where its text stands) says how long the hop really
  took ("0.4 s"), red with "failed · 0.6 s" where it failed and, under that, the failure's own words in one line
  ("the tool refused order 0"; where the drawing is at 40 per cent or more); the shape it failed at wears a red
  ring, open to the south, where the shape's name stands; plate and ring stay six seconds. THE PLATE IS SIZED FOR A
  ROOM: its digits are about 16 px high in a window 720 px high, 18 px from 1080 px on, and 1.3 times that while
  presenting; on a drawing that is small on the stage it grows smaller with it, to digits of 12 px at the least,
  and the status bar then says "Zoom in to read the times". A plate gives way to the other plates and to the two
  shapes of its own connector, and the cloud of a shape rests while a mark of a play stands at it. The failure's
  own words also stand in the menu of the button **AWS**, with what the play in hand lit.
- **A hop that no connector carries** is drawn as a dashed lit line between the two shapes for six seconds, and
  nothing is written to the drawing. **A thing at a shape alone** (a tool of a gateway that is not drawn, a log
  line) stirs the shape in AI factory and draws nothing in Basic. **A thing on no shape** is counted. While the
  marks of a play stand, the status bar says once which hops had no shape of their own ("1 hop has no shape on
  this drawing: the tool refunds___list_refunds": the name is the stream's).
- **The chip** in the status bar says where the connection stands: "AWS: a recorded request (no account)";
  "AWS …1234, eu-west-1, 3 sources · about 14 s behind"; "The connection to AWS stopped at 20:41." once its latest
  frame is fifteen seconds old; "AWS: not connected" on a drawing with a bound shape. The account is shown as its
  last four digits, everywhere.
- **Nothing is kept.** All of it is the tab's memory: nothing is saved, nothing is in the document, nothing goes
  back to the server; a reload starts empty. A person who stopped live events stops these too, what was held
  included.

## What AWS does not trace

Said, never drawn as if seen:

- A WebSocket's messages are not traced by AWS: this is the call, not each message.
- Seen only from the caller: tracing is off on this API's stage.
- This gateway's own tracing is off: its tools are not seen.
- Transaction Search is off in this region: spans are taken in and cannot be read.
- The agent writes no spans of its own: its container does not start under opentelemetry-instrument.
- The call names the endpoint, not the API: set host:<that host> on the shape.

**A client writes no span.** AWS records nothing for whoever calls an agent. In a recorded run the client's
call is therefore ADDED: one span above the request's first span, of the same trace, the same two times and the
same end (a request that failed answered its caller so: the piece of work says that it failed),
named "the client's call (read from the agent's first span)" and marked `superglass.added`. It is the only span that
is ever added, and only where exactly one shape bound `client` is joined to the agent's shape.

## What AWS documents

From AWS's toolkit, https://github.com/aws/agent-toolkit-for-aws (Apache 2.0). Nothing of it is copied into
Superglass and nothing of it is run. Paths are under that repository; `…/query/` is
`skills/core-skills/aws-observability/references/cloudwatch-omni/query/`.

- Spans can be read only once CloudWatch Transaction Search is on, for each account and region; they land in the
  log group `aws/spans` (`skills/specialized-skills/operations-skills/setting-up-cloudwatch-observability/SKILL.md:75`).
- A span can be read about ten seconds after it ENDS, so the inner hops of a request arrive before the call
  that holds them (`plugins/aws-agents/skills/agents-debug/SKILL.md:103`; `…/query/trace-exploration.md:24`).
- The names of a span's fields as CloudWatch keeps them (`…/query/trace-exploration.md:17-26`).
- "Classify by these attributes, never by span name": the attributes that name an AgentCore resource
  (`…/query/agentcore-resources.md:26-34`); `aws.local.service` and `gateway.id` (`:153-154`).
- A gateway's call of a tool is its own span, `url.path` `tools/call`, with the tool in `gen_ai.tool.name`, else
  `tool.name`; `kind` comes as `CLIENT`, `SPAN_KIND_CLIENT` or `3` (`…/query/agentcore-resources.md:39-42`, `:150`).
- A failed span has the status `2`, `ERROR` or `STATUS_CODE_ERROR`; a throttle is
  `http.response.status_code` 429 (`…/query/agentcore-resources.md:129-131`).
- A gateway reached over MCP may leave no usable call span: the agent's call then says `UnknownRemoteService`
  and only the gateway's own spans name it (`…/query/agentcore-resources.md:49-51`); the agent's side is one span
  for all its MCP requests, "for example as `POST /mcp`" (`:73-75`).
- An agent's top span is named `AgentCore.Runtime.Invoke` (`plugins/aws-agents/skills/agents-debug/SKILL.md:608`).
- An agent's container must start under `opentelemetry-instrument`, or it writes no spans of its own
  (`plugins/aws-agents/skills/agents-debug/SKILL.md:429-437`).
- A WebSocket call of an agent is the operation `InvokeAgentRuntimeWithWebSocketStream`
  (`plugins/aws-agents/skills/agents-harden/references/limits.md:32`): nothing in the toolkit says its messages
  are traced.
- An agent's log group is `/aws/bedrock-agentcore/runtimes/<agent id>-DEFAULT`
  (`plugins/aws-agents/skills/agents-optimize/references/cost.md:86`).

### What is not confirmed

Not confirmed against a real account: that a span's resource says its ARN in
`cloud.resource_id`; `server.address` and `url.full` on an agent's call of an API; the host of an API
(`<api id>.execute-api.<region>.amazonaws.com`) and its `-vpce-` form; that an agent's call span says
`aws.local.service`; that a tool's name begins with its target's name; that a line of `aws/spans` is the same
JSON; `status.message` as the failure's words.

## The demo with no account

1. Examples, **AgentCore agent with a gateway (AWS)**: five shapes on three layers: Client; Agent runtime;
   Orders API; Tools gateway; Orders tool. Each wears a small cloud: point at it to read what the shape stands
   for, press it to go to the row "Stands for" of the Design tab.
2. Observe, **Open a recorded run…**, the file `docs/live-aws/recorded-request.json` (in a checkout). No table
   of names asks anything: every span is placed by its binding. Two pieces of work play, each named by the request's own span. The toast
   and Observe's panel say "11 of 11 spans are placed on 5 shapes. 2 added by Superglass, not read from the file.":
   the nine of the file and the two client's calls, one a request.
3. The first: Client to Agent runtime, Agent runtime to Orders API (0.4 s), Agent runtime to Tools gateway,
   Tools gateway to Orders tool, each a call along its own connector with its answer back, 3.1 s in all.
4. The second fails at Orders tool, with the trace's own words: "the tool refused order 0". The runtime's own
   span of that request fails with it, so the list of work and the run's head say "1 failed" before a piece is
   opened. "Worth a look" says it once, where it began ("Orders tool failed at 21.2 s: the tool refused order
   0"), and the card of the failed call says it under "The trace says".
5. The request also calls a second tool, `refunds`, that the drawing leaves out on purpose: it is shown on Tools
   gateway. Set Orders tool's "Stands for" to `tool:refunds` and open the file again: the other tool's calls
   now travel that connector (Orders tool: done, 0.6 s), and the request that failed now fails at Tools gateway,
   the whole that the tool with no shape is a part of. Ctrl+Z (Cmd+Z on a Mac) in Build gives the first binding back.
6. LIVE, with no account: Observe, the button **AWS** at the end of the playback bar, **Play the recorded
   request**. By the keys, from anywhere: Ctrl+K (Cmd+K on a Mac), type "recorded request", Enter on **Play the recorded request
   (AWS)**; with the focus on the button: Enter, Enter; Tab comes to the bar at its speed, "1×", and End goes from
   there to the button, the bar's last. WHILE IT PLAYS the same row reads **Stop**, and the command run again stops
   it too: the play ends at once and its marks leave the drawing. On a drawing none of whose shapes stands for what the
   recording calls, the row rests and says so, with this example's name. The same two requests come in as live events
   (`docs/live-aws/recorded-events.json`: a frame that says no account is behind them, then the nine spans in the
   order AWS writes them down, the tools' calls first) and play in the order they happened: Client to Agent
   runtime (3.1 s on its plate), Agent runtime to Orders API (0.4 s), Agent runtime to Tools gateway, Tools
   gateway to Orders tool; two seconds later the second request, whose plate on Tools gateway to Orders tool is
   red, "failed · 0.6 s", with a red ring round Orders tool. The status bar says "AWS: a recorded request (no
   account)". **Open the recorded request**, in the same menu, opens the recording of step 2 with no file.
7. Delete the connector Agent runtime to Tools gateway and play again: a dashed lit line joins the two shapes for
   six seconds, and nothing is written to the drawing.

The same from a terminal, as an agent would do it:

```
superglass new "On AWS" --from-ops docs/live-aws/agentcore-on-aws.ops.json
superglass outline on-aws
superglass run on-aws --import docs/live-aws/recorded-request.json --trace 1
echo '[{"op":"updateShape","shape":"Orders tool","factory":{"facts":{"Stands for":"tool:refunds"}}}]' | superglass apply on-aws -
superglass run on-aws --import docs/live-aws/recorded-request.json --trace 1
```

**The recorded request is made up**: no real AWS account wrote it. [recorded-request.md](live-aws/recorded-request.md)
says which of its statements AWS documents.
