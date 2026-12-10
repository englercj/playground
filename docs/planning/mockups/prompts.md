# Design review assets

Open [review.html](review.html) locally for the gallery. Follow a card to the desktop editor or open the image links in the [design document](../design.md). The HTML is a layout prototype. Text, consoles, FPS and account usage are example data.

## Reusable artwork

- The [pixel bunny](../brand/pixel-bunny.png) is the master. The image brief called for a square, opaque raspberry tile with an edge-to-edge background, a white front-facing pixel bunny, two upright ears and two square eyes. Every screen uses this file directly.
- The [gallery art sheet](gallery-art.png) contains six edge-to-edge 16:9 stills in a three-column grid. The brief paired a hot-pink and apricot orbital line drawing on plum with moonlit blue water, green bouncing squares, a voxel city, purple point-cloud terrain and particle ribbons. The gallery uses all six cells. Every editor uses the first cell.

The review bundles a subset of Lucide SVG paths from `lucide-static` 1.88.0. Preserve the [upstream notices](lucide-license.txt) with the [icon paths](lucide-icons.js). Follow a creator’s byline from Discover or the shared editor to open their public gallery.

## Review states

[review.js](review.js) selects a state using the `view` query parameter. [review.css](review.css) supplies the shared layout. Use a 1440 × 900 viewport for desktop and 390 × 844 for the phone views. Each PNG has the name of its view, with the following shortcuts for related states.

| Surface | View values |
| --- | --- |
| Site | `discover`, `creator`, `library`, `missing` |
| Desktop editor | `new`, `editor`, `signin`, `owner`, `console` |
| Mobile editor | `mobile`, `mobile-code`, `mobile-files`, `mobile-console` |
| Desktop tree | `desktop-add-menu`, `desktop-add`, then activate the target row’s ellipsis |
| Mobile tree | `mobile-add`, `mobile-name`, then activate the target row’s ellipsis |

The claim PNG captures activating the Unclaimed byline on an editor opened with `project=2`. For the title edit select the title in `owner`. Open Uploads from Files in `new` to see the sign-in prompt, or in `owner` and `mobile-files&owner=1` to see the owner manager. The upload confirmation previews an owner-selected image. Runtime & packages is available in all three views. [Editor controls](editor-controls.js) drives these in-memory review states.

The folder-creation PNGs show the naming state with `type=folder`. The removal PNGs select Delete in the target’s anchored dropdown. Rename captures inline editing. The project menu is opened from the header. The npm and external URL screenshots use Add dependency in the runtime panel. Render the full frame after the bunny, artwork and fonts load. Use the shared drawing function for both FPS graphs.

Open Project details in a new draft to reproduce `visibility.png`. The preview shows Public as the default. The runtime mockups use an illustrative version number for the single pinned modern runtime; select the exact release during implementation.
