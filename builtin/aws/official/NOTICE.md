# AWS Architecture Icons

AWS Architecture Icons. © Amazon Web Services, Inc. or its affiliates. All rights reserved.

The pictures in `first/` and `rest/` are AWS's own icons for its services, those in `resources/` AWS's own icons
for the parts of its services (its "resource icons": a bucket, a Lambda function), and the names of those services
and parts are AWS's. Superglass is not AWS's and is not endorsed by AWS: it draws an AWS service with AWS's icon so
that an architecture diagram shows the service as AWS shows it.

## Where they come from

Both files were fetched on 23 November 2026 from the links on https://aws.amazon.com/architecture/icons/.

| What | File | Release | sha256 |
|---|---|---|---|
| The asset package (the icons) | `Icon-package_07312026.zip` | 31 July 2026 | `d2d166c453526471749d520e0db022c459abef759d2946cf2dd1d1c992dc6526` |
| The deck with AWS's guidelines, in the PowerPoint toolkits | `Microsoft-PPTx-toolkits_07312026.zip` | 31 July 2026 | `49b19b5cc99e813453be67fc2389a8abce115d7a3261c75698e62cefe4918221` |

AWS's links write the two names with 40 hex digits in the middle:
`Icon-package_07312026.5846e92413caa21490223536cc97f1269e44fa92.zip` (the digits are that file's SHA-1) and
`Microsoft-PPTx-toolkits_07312026.1c286c4a809a3cf2902c88ff63bf7dd1fa3cd55d.zip`.

One picture did not come with the asset package: AWS's architecture icon of AWS Context, in AWS's folder
`AWS-Context_Architecture-Icon` (the icon at 16, 32, 48 and 64, as SVG and PNG), which this project's owner
supplied on 5 December 2026.

Neither file is in this repository, and neither is that folder. Only the converted pictures the app draws are
here, with their index and this notice.

## What AWS says

On that page:

> We allow customers and partners to use these toolkits and assets to create architecture diagrams.

And, on the same page:

> You can build diagrams with preexisting libraries on third-party tools.

AWS's Site Terms (https://aws.amazon.com/terms/) and AWS's Trademark Guidelines
(https://aws.amazon.com/trademark-guidelines/) are terms that stand beside those sentences: the icons and the
names of AWS's services are AWS's marks.

In the deck (slide 5, "About AWS Architecture Icons"):

> Customers and partners can use AWS icons to create architecture diagrams. The icons are basic in design so that
> you can incorporate them directly into your whitepapers, presentations, datasheets, posters, or any technical
> material that you want.

Of the icons (slide 15):

> DO: Use icons at their predefined size, color and format in diagrams.
>
> DON'T: Crop service icons. Flip or rotate icons. Change icon shapes.

## What the app does about it

- **Colour.** An AWS icon is drawn in AWS's colours (the square in the colour of its category, the sign white)
  in the flat view, in 3D and in every export, until a person chooses colours of their own for that shape. A
  fill colour alone repaints nothing, so a drawing saved before is as it was. Where a shape asks, its icon is
  drawn in one colour or as outlines: the square in the shape's fill and the sign in its mark colour. That is
  this project's own decision; AWS's sentence above stands as AWS wrote it. "As drawn" gives an icon AWS's
  colours back.
- **Size and format.** A picture is scaled evenly, as a whole, and is never stretched: a shape that is wider or
  deeper than its icon has room to spare beside it.
- **Crop, flip, rotate, change.** The app has nothing that crops or flips a shape, and it does not turn an AWS
  icon: no rotate knob, no Rotation field, and the commands that turn a selection pass over it. A shape that was
  turned while it was a plain shape (in the shape theme Classic) is upright when it becomes an AWS icon.
- **In 3D** an icon is a low tile: the square as tall as the shape, the sign one step above its square. From
  above it is the icon itself.
- **A resource icon** is AWS's sign alone, in the colour AWS gives it, on no square, as AWS draws it. It stands
  beside a service icon in AWS's own sizes, 48 to 64: 60 of the app's units where a service icon has 100. It is
  found by AWS's name of it ("AWS Lambda: Lambda Function", "Lambda Function" alone, or "s3 bucket") in the list
  of commands and in the search of the Library. It has no square to take a shape's fill: a fill of a person's own paints the
  sign.
- **The sign of an account zone.** In an SVG, a PDF and a PowerPoint deck the zone "AWS account" wears AWS's
  resource icon of an account (AWS Organizations: Account, `resources/aws-res-organizations-account.svg`) at its
  top left, before its title. It is that file's picture, in AWS's colour: scaled evenly, as a whole, to a line
  and a half of the title, which is smaller than AWS's own sizes; never cropped or flipped; level with the page
  on a zone that is turned; and no colour of the zone paints it. The size is this project's own decision; AWS's
  sentence above stands as AWS wrote it. An SVG and a PDF hold the picture once and every such zone points at
  it; a deck holds one PNG of it for each slide. AWS's group icon of an account is not in this repository (see
  "Which files"), so the resource icon stands for the account. The stage does not draw the sign.
- **The name.** A new shape of an AWS service is labelled with the service's usual short form after the word
  "AWS" ("AWS S3", "AWS Lambda"), and the concept's name is the service's whole name, worded the same way ("AWS
  Simple Storage Service"). AWS itself writes "Amazon" before many of these names ("Amazon S3", "Amazon Simple
  Storage Service") and has announced no rename: "AWS" for the vendor's word is this app's wording, and a search
  still finds a service by AWS's own name. A resource icon is named after its service in the same wording ("AWS
  Simple Storage Service: Bucket") and is found by AWS's own name of it too.
  The two services the catalogue had before are labelled in the same wording, "AWS Bedrock" and "AWS
  CodePipeline"; the SageMaker endpoint, a part of a service, keeps the label it had, "SageMaker endpoint". A
  shape that was saved with an earlier label keeps it.

## Unmodified

The files were converted to the app's artwork format with form and colours unchanged. Every point of each drawing
is AWS's: the offsets of the groups in AWS's file are added to the numbers, every number is scaled evenly from
AWS's 80 units to the app's 100 (times 1.25) and then rounded to three decimals, and every colour is AWS's,
written as lower-case hex. Nothing was redrawn, recoloured, cropped, flipped, turned or simplified. Only the
wrapping of the file went: the title, the groups, the ids, and a clip that is the whole picture and cuts nothing.

A resource icon is converted by the same rules, from AWS's 48 units to 60 (times the same 1.25): every path of
its sign, in AWS's one colour for it, and nothing else.

Four files are not one square and one sign, and `scripts/aws-icons.table.json` names each:

- **AWS Parallel Computing Service** has a white square under the orange one, which is never seen: it is left out.
- **AWS App Studio**'s sign is two paths: both are kept.
- **AWS Context**'s sign is three paths: all three are kept.
- **Amazon EMR**: AWS's own file moves the square's group by `translate(0.504212, 0)`, which leaves a strip of the
  ground bare at the left edge; here the square is written as the whole picture, `0 0 100 100`, like every other.

## Which files

303 pictures. The 302 service icons of the set at 64 (`Architecture-Service-Icons_07312026/Arch_<category>/64/Arch_<name>_64.svg`):
every service icon of the package but the second file of three services that have two (AWS Compute Optimizer in
Compute, Amazon Kinesis Video Streams in Media Services, AWS Marketplace "Dark"). 76 are in `first/` (what the app
loads at once) and 227 in `rest/` (loaded the first time one of them is asked for). `index.json` lists each with
the colour of its square, and every concept that is drawn with the icon of its service because AWS has no icon
for the part itself (Amazon Bedrock AgentCore Runtime carries Amazon Bedrock AgentCore's). Five parts of AWS
Continuum have no icon in this package: they are drawn with AWS's icon of AWS Security Agent, the part that AWS
now names Continuum for penetration testing.

And one icon that is not in the package: AWS's architecture icon of AWS Context
(`AWS-Context_Architecture-Icon/64/Arch_AWS-Context_64.svg`: a white sign on AWS's purple square), which the
catalogue's shape "AWS context" wears. AWS draws it as it draws a service icon, at 64 on a square of 80 units, and
it is converted by the same rules. The converter reads it from the folder named with `--given`. It is in `first/`.

417 of the 513 resource icons of the set (`Resource-Icons_07312026/Res_<category>/Res_<name>_48.svg`) are in
`resources/`, loaded the first time one of them is asked for and never with the app: those of the eighteen
categories of services. `index.json` lists each with the colour of its sign, and `scripts/aws-icons.table.json`
each with AWS's file. Not here, each named in the table under `unused` with why: the 47 general icons (a user, a
server), which AWS draws twice, `_Light` with a dark sign and `_Dark` with a white one: a dark sign cannot be
seen on the dark ground of the app, so they wait for the rule that picks the sign by the ground; and two signs
the converter does not read yet and stops at rather than draw another way (AWS Direct Connect "Gateway", drawn as
a polygon; Amazon Simple Storage Service "S3 Express One Zone", clipped by a rect that is not the whole
picture). Those two parts are shapes all the same, found by name as the other 417 are: until its sign is read,
each is drawn with the icon of its service (`index.json` and the table list both under `carries`).

The category icons and the group icons of the package are not here.

## How a later release is taken in

AWS releases the icons at the end of January, April and July.

1. Fetch the asset package from the link on https://aws.amazon.com/architecture/icons/ and check its sha256.
2. Unpack it into a new, empty folder outside this repository. Run nothing from inside it.
3. `node scripts/aws-icons.mjs <that folder> --compare` lists what the release adds, drops or redraws.
4. Add the new rows to `scripts/aws-icons.table.json` (and their concepts to "services" of
   `builtin/aws/service-rows.json`; a resource icon's row goes under `resources`, and its concept to "parts" of
   that table). An id is never changed.
5. `node scripts/aws-icons.mjs <that folder>` writes the pictures and the index; it stops, and writes nothing, at
   anything in a file that it does not know. `--check` compares what is here with the package, and `--cost`
   prints what the first paint waits for. Each of these commands also takes `--given <folder>`: the folder that
   holds `AWS-Context_Architecture-Icon/`, which no release of the package carries. Without it the converter
   stops at that picture.
6. Change this notice: the release, the file's name, its sha256, the day it was fetched, the numbers.
