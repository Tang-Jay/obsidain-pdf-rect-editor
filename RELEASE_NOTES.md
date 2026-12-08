# PDF++ Region Editor 0.6.1

Edit a region from its Markdown source to update the source link, matching Canvas cards and native Excalidraw PDF crops in one save. The copies match by PDF, page and the original rectangle. Undoing the adjustment restores all three.

This patch adds an npm lockfile for reproducible builds. The source entry is now `src/plugin.js`, so the directory can remove generated `main.js` files and rebuild the installable plugin from the tagged source.

# PDF++ Region Editor 0.6.0

Drag a PDF region from a Markdown source and save once to update the note, matching Obsidian Canvas cards and native Excalidraw PDF crops. The plugin matches the PDF file, page and original selection, including in closed canvases and drawings.

- Canvas cards keep their positions, dimensions, colors and connections.
- Excalidraw images retain their display scale. Their visible crop and jump link update together, including decimal coordinates.
- Undo the adjustment from the PDF viewer, or undo and redo the edit in the source note to update the same copies.

Verified with 29 automated tests and desktop Obsidian 1.15.1, PDF++ 0.40.31 and Excalidraw 2.29.3 on macOS. Minimum Obsidian version: 1.15.0.
