# Items file

The items file is JSON. The simplest form is a list of text:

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

## Settings

All settings are optional.

| Field | What it does |
| --- | --- |
| `title` | The list's name, shown on the ranking screen and the browser tab. Defaults to "Rank and rate". |
| `question` | The heading above each pair. Defaults to "Which do you prefer?" |
| `instructions` | One short line under the question. Leave it out unless the user needs context to judge. |
| `id` | Keeps saved picks separate between lists. Defaults to a slug of the title. Keep it the same across rebuilds so picks carry over. |
| `blind` | `true` starts with titles and descriptions hidden while picking, so only the pictures count. Use it when the user wants a purely visual comparison, or when names or captions would bias the pick. The page has a **Hide labels** button (`H`) to switch at any time. Titles still show on the ranking. Only applies to items with an image or video. |
| `useStartingOrder` | `true` gives earlier items a slight head start. Use it only when the list is already roughly sorted best first. |
| `mode` | `"pairwise"`, the only mode for now. |

## Item fields

Each item can be a string or an object. An object needs a `title`, or an `image` or `video` to name it after.

| Field | What it does |
| --- | --- |
| `title` | The item's name. |
| `id` | A stable identifier. Defaults to a slug of the title. Set it if titles may change between rebuilds. |
| `description` | A short line shown with the item. |
| `image` | A local file path (relative to the items file, or absolute) or an `https://` URL. Local files are embedded in the page. An `https://` image loads from the internet each time the page opens, so the page then needs a connection. Supported types: png, jpg, jpeg, gif, webp, avif, svg. |
| `video` | Same as `image`. Supported types: mp4, webm, mov. Plays silently on a loop in the pair, with controls in the details view. |
| `tags` | A list of short labels, shown in the details view. |
| `details` | An object of label-to-value pairs, shown in the details view. |
| `url` | A link shown in the details view. Must start with `http://` or `https://`. |

Items with no image or video show their title large in the pair.

## Build errors

The builder stops with a message that names the item and the field. Common ones:

- `Add at least two items to compare.`
- `Item 3: id "x" is used more than once.`
- `Item 2: can't read /path/to/file.png`
- `Item 4: "url" must start with http:// or https://.`
- `Mode "thumbs" isn't available yet.`

The builder warns when the page is over 50 MB. Shrink the images and build again.
