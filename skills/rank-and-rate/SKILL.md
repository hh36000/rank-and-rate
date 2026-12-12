---
name: rank-and-rate
description: Builds a one-file HTML page where the user ranks a list by picking between two items at a time, then reads their ranking back. Use when the user says "rank these," "help me pick a favorite," "which of these do I like best," "this or that," "head to head," "compare these two at a time," or hands over a set of options (logos, photos, designs, names, ideas, candidates) where their taste, not data, decides the order. Also use to read results pasted or downloaded from a rank-and-rate page. Not for choosing between just two options (ask directly), sorting by objective data, or comparing code, files or diffs.
license: MIT
compatibility: Needs Node.js 18 or later. No packages to install and no network access. Opens the page in a browser where one is available; otherwise hands the HTML file to the user.
metadata:
  version: "0.2"
---

# Rank and rate

The page shows two items at a time, the user picks one, and it turns the picks into a ranking. It chooses the most informative matchups, so a solid order takes about n·log₂(n)/2 picks for n items. The page is one HTML file with local images embedded, so it works offline.

`scripts/build.mjs` reads the items file and the local images or videos it names, then writes one HTML file. It makes no network calls and has no dependencies. Run it; you don't need to read it.

## Build the page

1. Gather at least two items. Ask only if the list itself is unclear.
2. Make a folder for this list, such as `rank-and-rate/<slug>/` in the working directory, and write `items.json` there. A JSON list of strings is enough for text. For images or settings, use the object form:

   ```json
   {
     "id": "northwind-logos",
     "title": "Northwind logo concepts",
     "question": "Which logo fits Northwind better?",
     "items": [
       { "title": "Sunrise", "image": "sunrise.png", "description": "A warm circle mark." },
       { "title": "Summit", "image": "/absolute/path/summit.png" }
     ]
   }
   ```

   - Write a `question` that fits the task.
   - Give each item a `title`. Add `description`, `tags`, `details` or `url` only when they help the user judge.
   - Use local paths for images and videos, relative to the items file or absolute. They get embedded. An `https://` image loads from the internet each time the page opens.
   - Set `useStartingOrder: true` only when the list is already roughly sorted best first.
   - Set `blind: true` when the user wants a purely visual comparison, or when titles or captions would sway the pick. Titles and descriptions stay hidden while picking and show on the ranking. The user can also toggle this on the page with **Hide labels** or `H`.
   - Shrink any photo over about 2 MB before building (on macOS, `sips -Z 1600 in.jpg --out small.jpg`). Big images make the page slow to open.
   - Every field is in [references/items-file.md](references/items-file.md).
3. Build the page:

   ```bash
   node <this skill's directory>/scripts/build.mjs <folder>/items.json
   ```

   It writes `items.html` next to the items file and prints the item count. If it prints an error instead, fix the field it names and build again. Check that the count matches the list before going on. If `node` isn't available, tell the user the page needs Node.js 18 or later.
4. Give the page to the user:
   - **On the user's own computer:** open it (`open` on macOS, `xdg-open` on Linux, `start` on Windows) and give its absolute path.
   - **In a sandbox with no browser,** such as the Claude API or claude.ai: return `items.html` as an output file for the user to download and open.
5. Tell the user, in a few lines:
   - About how many picks make a solid ranking. The Ranking button turns blue when they reach it.
   - Picks save in their browser, so they can close it and come back.
   - When they're done, open Ranking, press Copy results and paste the results back to you.

This tool has only the pairwise mode. If the user wants thumbs up or down, or scores out of 10, say this tool doesn't do that and offer pairwise.

## Read the results

Results arrive as pasted JSON or as a downloaded `<id>-results.json`, usually in the Downloads folder. If there are several, use the newest. The full format is in [references/results.md](references/results.md).

- Check that `format` is `rank-and-rate/results`.
- `ranking` is ordered best first. Lead with the top items and the order, not the scores.
- Say how settled the order is by comparing `picks` with `suggestedPicks`.
- Items with few `comparisons` or high `uncertainty` relative to the others are provisional. Name them if they sit near the top.
- Scores are relative. Compare them only within one ranking.

Example reply for 15 picks against 8 suggested, where Star and Overlap each have three comparisons:

```
Your favorite is Block, then Arc and Sunrise. That order is solid: 15 picks against the 8 suggested.
Star and Overlap were each seen only three times, so their places could still move.
```

## Change the list

Edit the same `items.json`, keep the same `id`, and build again to the same path. When the user reopens the page in the same browser, picks for the remaining items carry over. Picks that involve removed items are set aside.
