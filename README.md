# rank-and-rate

Turn any list into a ranking by picking between two options at a time.

Give it a list of anything (logo concepts, photos, names, ideas, job candidates) and it builds one HTML file that works offline. Open it, pick the one you prefer from each pair, and a ranking forms as you go. It picks the matchups that teach it the most, so you get a dependable order without comparing every pair.

It's built to work with AI agents. An agent writes the items file, builds the page and hands it to you. You pick, then copy your results back, and the agent reads the ranking from plain JSON.

**Try the live demo:** [100 largest tech company logos](https://hh36000.github.io/rank-and-rate/) (images + blind mode) · [Ice cream flavors](https://hh36000.github.io/rank-and-rate/ice-cream.html) (text-only)

> **Status:** version 0.2. Pairwise mode only. Thumbs up or down and score-out-of-10 modes are planned.

## Install as an agent skill

Requires Node 18 or later. No dependencies to install.

```sh
npx skills add hh36000/rank-and-rate
```

Works with Claude Code, Codex, Cursor, and other [Agent Skills](https://agentskills.io) tools. See [Agent skill](#agent-skill) below for manual installs, `claude.ai`, and the Claude API.

## Quick start

Requires Node 18 or later. There are no dependencies to install.

```sh
node bin/build.mjs examples/tech-logos/items.json -o dist/tech-logos.html
open dist/tech-logos.html
```

Build both examples with `npm run examples`. Run the tests with `npm test`.

To work on the page, run `npm run dev`. It serves the 100 tech company logos example at http://127.0.0.1:5173 and reloads the browser whenever you save a change. Pass another items file to serve that instead, and `--port` to run more than one at a time:

```sh
npm run dev -- examples/ice-cream.json --port 5174
```

## The items file

The simplest file is a JSON list of text:

```json
["Red", "Blue", "Green", "Yellow"]
```

For more control, use an object with settings and an `items` list:

```json
{
  "id": "northwind-logos",
  "title": "Northwind logo concepts",
  "question": "Which logo fits Northwind better?",
  "items": [
    {
      "title": "Sunrise",
      "image": "sunrise.svg",
      "description": "A warm, simple circle mark.",
      "tags": ["warm"],
      "details": { "Designer": "Concept A" },
      "url": "https://example.com/sunrise"
    }
  ]
}
```

**Settings** (all optional)

| Field | What it does |
| --- | --- |
| `title` | The list's name, shown on the ranking screen and the browser tab. Defaults to "Rank and rate". |
| `question` | The heading above each pair. Defaults to "Which do you prefer?" |
| `instructions` | One short line under the question. |
| `id` | Keeps saved progress separate between lists. Defaults to the title. Keep it the same across rebuilds to keep picks. |
| `blind` | `true` starts with titles and descriptions hidden while picking, so only the pictures count. The page has a **Hide labels** button (`H`) to switch at any time. Titles still show on the ranking. Only applies to items with an image or video. |
| `useStartingOrder` | `true` gives earlier items a slight head start. Use it when the list is already roughly sorted. |
| `mode` | `"pairwise"` (the only mode for now). |

**Item fields.** Each item needs a `title`, or an `image` or `video` to name it after.

| Field | What it does |
| --- | --- |
| `title` | The item's name. |
| `id` | A stable identifier. Defaults to a slug of the title. Set it if titles may change. |
| `description` | A short line shown with the item. |
| `image` | A local file path (relative to the items file) or an `https://` URL. Local files are embedded in the page. |
| `video` | Same as `image`. Plays silently on a loop in the matchup, with controls in the details view. |
| `tags` | A list of short labels, shown in the details view. |
| `details` | An object of label-to-value pairs shown in the details view. |
| `url` | A link shown in the details view. Must start with `http://` or `https://`. |

Items with no image or video show their title large in the matchup.

## Picking

| Key | Action |
| --- | --- |
| `←` or `1` | Pick the left item |
| `→` or `2` | Pick the right item |
| `↓` | Tie |
| `Space` | Skip this pair |
| `Z` | Undo |
| `H` | Hide or show titles and descriptions |
| `R` | Show or hide each item's current rank |

The keys show under the pair on screens with a keyboard. Picks save in the browser automatically. **Show ranks** (`R`) puts each item's current rank in the corner of its picture; it starts off so the numbers don't sway your picks. A count and a thin bar show progress toward a solid ranking, about n·log₂(n)/2 picks for n items. The **Ranking** button turns blue when you get there.

## Results

On the Ranking screen, **Copy results** puts this JSON on the clipboard. The ⋯ menu has **Download JSON**, which saves the same JSON as a file, and **Load results**, which restores picks from it.

```json
{
  "format": "rank-and-rate/results",
  "version": 1,
  "id": "northwind-logos",
  "title": "Northwind logo concepts",
  "question": "Which logo fits Northwind better?",
  "mode": "pairwise",
  "exportedAt": "2026-11-08T17:00:00.000Z",
  "picks": 15,
  "suggestedPicks": 8,
  "ranking": [
    { "rank": 1, "id": "block", "title": "Block", "score": 1.462, "uncertainty": 1.023,
      "comparisons": 5, "wins": 4, "losses": 0, "ties": 1 }
  ],
  "events": [
    { "kind": "pair", "a": "block", "b": "arc", "result": 1, "at": "2026-11-08T16:58:12.000Z" }
  ]
}
```

- `ranking` is ordered best first. `score` is relative, so only compare scores within one ranking. A lower `uncertainty` means the model is more sure of that item's place.
- In `events`, `result` is `1` when `a` was picked, `0` when `b` was picked, `0.5` for a tie, and `"skip"` for a skip.
- **Download CSV**, also in the ⋯ menu, saves just the ranking as a spreadsheet.

If you rebuild with items added or removed, saved picks for the remaining items carry over. Picks that involve removed items are set aside.

## How the ranking works

Every item has a score and an uncertainty. Each pick moves the two scores toward the result and makes both more certain. This is a Bayesian approximation of the Bradley-Terry model. The next matchup favors close calls, uncertain items and items seen least, with some randomness so every item gets seen. The model lives in `src/ranker.js`, which also runs in Node.

## Agent skill

`skills/rank-and-rate/` is an [Agent Skills](https://agentskills.io) package. It teaches an agent when to offer a ranking page, how to write the items file and build the page, and how to read the results. It carries its own copy of the builder, so it needs only Node 18 or later.

**Install**

```sh
npx skills add hh36000/rank-and-rate
```

Or install manually:

| Where | How |
| --- | --- |
| Claude Code | Copy or symlink the folder into `~/.claude/skills/`, or into a project's `.claude/skills/`. |
| Codex | Copy or symlink the folder into `~/.agents/skills/`, or into a project's `.agents/skills/`. |
| claude.ai | Zip the folder (`cd skills && zip -r rank-and-rate.zip rank-and-rate`) and upload the zip as a custom skill. Needs code execution turned on. |
| Claude API | Upload the folder with the Skills API (`POST /v1/skills`), then list its `skill_id` in the `container` with the code execution tool. |

Skills don't sync between these, so install it on each one you use. In a sandbox with no browser, the skill hands the page back as a file for you to open.

**What it runs.** The skill runs one script, `scripts/build.mjs`, with Node. The script reads the items file and the local images and videos it names, and writes one HTML file. It makes no network calls, starts no other programs and has no dependencies. The page itself loads nothing from the internet unless the items file uses an `https://` image or video.

**Evals.** `evals/rank-and-rate.json` holds six test prompts: three where the skill should be used, two where it shouldn't, and one borderline case. Each lists the behavior to expect. Run them by hand with each model you use, with the skill installed.

```
skills/rank-and-rate/
  SKILL.md                    when to use it and the steps
  references/items-file.md    every items-file field
  references/results.md       the results format
  scripts/build.mjs           the builder (copied from bin/)
  assets/                     the page sources (copied from src/)
  agents/openai.yaml          how Codex shows the skill
  LICENSE                     MIT (copied from the repo root)
```

After changing `bin/build.mjs`, `src/` or `LICENSE`, run `npm run skill` to refresh the copies. `npm test` fails if they're out of date.

## Project layout

```
bin/build.mjs      builds a page from an items file
bin/dev.mjs        serves a page locally and reloads it on change
bin/sync-skill.mjs copies the builder and page sources into the skill
src/ranker.js      the ranking model (browser and Node)
src/app.js         the page's behavior
src/template.html  the page's layout and styles
examples/          a text-only list and an image list
skills/            the agent skill
evals/             test prompts for the agent skill
test/              model, build and skill tests (node --test)
```

## Roadmap

- Thumbs up or down mode, one item at a time
- Score mode (rate each item out of 10)

## License

MIT. See [LICENSE](LICENSE). Company logos in `examples/tech-logos/` are trademarks of their respective owners and are included for demonstration only.
