# PDF++ Region Editor

Already embedded a figure in a note and missed part of the caption? Drag the border in Obsidian’s PDF viewer. The existing link updates when you release the mouse, and the original PDF stays untouched.

[Install the plugin](https://community.obsidian.md/plugins/pdf-rect-editor) · [Read in Simplified Chinese](README.zh-CN.md)

This independent companion to [PDF++](https://github.com/RyotaUshio/obsidian-pdf-plus) edits existing rectangular selections. It requires **Obsidian desktop 1.15.0 or later**. The controls are in Chinese, so the instructions below identify them by icon or position.

## Adjust a region in the PDF viewer

### 1. Choose the region

Right-click inside the region and choose the item with the **four-corner icon** highlighted below. If several notes or drawings reference this PDF, first choose the source from the document submenu, then right-click the region again.

![A right-click menu over a figure with the four-corner edit icon highlighted in purple.](docs/images/01-edit-region-menu.png)

### 2. Move or resize

Drag inside the box to move it. Drag any of the eight handles to resize it. In this example, the upper-left handle moves left to include more margin. Press **Esc** before releasing to cancel.

![The yellow selection extends to the left of the original dotted border.](docs/images/02-resize-region.png)

### 3. Release to save

Release the mouse to save and return to reading. To undo the last adjustment in this viewer session, right-click the region and choose the curved arrow.

![The handles disappear and the saved border includes the wider left margin.](docs/images/03-region-saved.png)

## What changes when you save?

The **source** determines which copies change, even when you start in the PDF viewer.

| Source | What gets updated |
| --- | --- |
| Markdown note | The selected link, matching Canvas cards and matching native Excalidraw crops, including those in closed files. Other note links stay as they were. |
| Excalidraw drawing | Only the selected image’s crop, PDF link and display size, plus its frame if it has one. |

A match means the **same PDF file, page and original rectangle**. Another figure on the same page stays unchanged. Canvas cards keep their positions, sizes and connections. Note links keep their colors, aliases, embed markers and other parameters.

## Edit from a note or drawing

Use the dialog to make several adjustments before saving. The four-corner icon on the left ribbon opens it in either view.

### From a note

1. In Source mode or Live Preview, place the cursor inside an existing region link like this one.

   ```text
   ![[paper.pdf#page=1&rect=100,200,300,400&color=yellow|Figure 1]]
   ```

2. Click the four-corner icon on the ribbon or in the editor’s context menu. You can also open the command palette and search for **PDF++ Region Editor**.
3. Move or resize the box. The **90°** button rotates the preview. Click the highlighted save button at the top or bottom, or press **Esc** to cancel.

Undo and redo in the note editor also update the matching cards and crops.

### From an Excalidraw drawing

1. Select one native PDF crop or a frame containing only that image. If several images use the same region, select the intended image before opening the PDF viewer.
2. Click the four-corner ribbon icon, adjust the crop and save.
3. To undo the last dialog edit, open the command palette and run the plugin’s drawing undo command. Reloading the plugin clears this undo record.

Direct editing requires an unrotated image with native crop data and a valid region link. If the image has a frame, the frame must also be unrotated and contain no other elements.

## Installation

Enable [PDF++](https://github.com/RyotaUshio/obsidian-pdf-plus) for region display and the viewer menu. Enable [Excalidraw](https://github.com/zsviczian/obsidian-excalidraw-plugin) if you use drawing crops.

Open the [community listing](https://community.obsidian.md/plugins/pdf-rect-editor) and choose **Add to Obsidian**, or search for **PDF++ Region Editor** under **Settings → Community plugins → Browse**. Install and enable the plugin.

### Manual installation

1. Download `main.js`, `manifest.json` and `styles.css` from the same [release](https://github.com/Tang-Jay/obsidain-pdf-rect-editor/releases).
2. Place all three files directly in `<vault>/.obsidian/plugins/pdf-rect-editor/`.
3. Restart Obsidian and enable **PDF++ Region Editor** under **Settings → Community plugins**.

## Troubleshooting

- **No edit action?** Check that in-place editing is on in the plugin settings. It is enabled by default. Create the first region with PDF++ and save its link in a note.
- **Link rejected?** Use a wikilink or embed with a positive integer `page` and exactly one valid `rect=x1,y1,x2,y2`. Links with `annotation` are excluded. Saved coordinates use up to two decimal places.
- **Preview unavailable?** The dialog needs an actual PDF in the vault. Remote files and PDF++ dummy PDFs cannot load in the dialog.
- **Save or undo refused?** Reopen the source and check for changes to the note, card, image or frame. The plugin checks for conflicting edits before overwriting data.

## File access and compatibility

To find references in closed files when saving a note edit, the plugin lists vault files and checks Canvas files and, when enabled, Excalidraw drawings. It reads local PDFs and source notes, writes the selected link and matching drawing or card data, and stores the in-place editing preference in `data.json`. It sends no network requests, collects no telemetry and accesses no files outside the vault.

Version 0.6.0 passed 29 automated tests. Desktop checks covered saving, undoing and redoing edits with open and closed drawings on macOS 15.7.9, Obsidian 1.15.1, PDF++ 0.40.31 and Excalidraw 2.29.3. See the [compatibility record](docs/compatibility.md) for test limits. The viewer integration relies on internal Obsidian interfaces, so updates to Obsidian or the companion plugins can affect compatibility.

## Build from source

Use Node.js 22 or later. Run these commands at the repository root.

```sh
npm ci --offline
npm test
npm run build
node --check main.js
```

Edit `src/`. The [build command](package.json) generates `main.js` without third-party packages. For a release, use the same version in `manifest.json`, `package.json` and the release tag, without a `v` prefix. Update `versions.json` if the minimum Obsidian version changes. Attach the three installation files separately.

## License and credits

[MIT License](LICENSE) · Maintained by [Tang-Jay](https://github.com/Tang-Jay).

[Obsidian](https://obsidian.md) provides the viewer. [PDF++](https://github.com/RyotaUshio/obsidian-pdf-plus) by Ryota Ushio provides region links, and [Excalidraw](https://github.com/zsviczian/obsidian-excalidraw-plugin) provides drawing support. Both plugins are installed separately and retain their own licenses.
