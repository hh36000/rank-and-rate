# Results

On the Ranking screen, Copy results puts this JSON on the clipboard. Download JSON in the ⋯ menu saves the same JSON as `<id>-results.json`. Load results in the same menu restores picks from that file.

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

| Field | Meaning |
| --- | --- |
| `format`, `version` | Always `rank-and-rate/results` and `1` for this format. |
| `id`, `title`, `question` | Copied from the items file. |
| `picks` | Decisions made, counting ties and not counting skips. |
| `suggestedPicks` | About n·log₂(n)/2 for n items. At or past this, the order is usually solid. |
| `ranking` | Every item, best first. |
| `score` | Relative strength. Compare scores only within one ranking. |
| `uncertainty` | Lower means the model is more sure of the item's place. |
| `comparisons`, `wins`, `losses`, `ties` | The item's record. |
| `events` | Every pick in order. `result` is `1` when `a` was picked, `0` when `b` was picked, `0.5` for a tie and `"skip"` for a skip. |

Download CSV in the ⋯ menu saves just the ranking as a spreadsheet, with the columns Rank, ID, Title, Score, Uncertainty, Matchups, Wins, Losses and Ties.
