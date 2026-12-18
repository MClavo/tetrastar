# Tetrastar UI

Keep the graph at the center of the desktop workspace. Use [Dify](https://dify.ai/) for node composition and contextual editing, and [Linear](https://linear.app/) for restrained surfaces, typography and compact controls. Show only actions that work. Give each piece of information one clear home.

## Foundations

[Theme tokens](../frontend/src/index.css) define light defaults and a dark-first palette. Set the theme on the document root so menus and dialogs in portals inherit it. Use semantic utilities in features and define color values in the theme.

| Role       | Tokens and usage                                                                                                                                 |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Workspace  | `background` for the canvas, `panel` for docked chrome, `card` for nodes                                                                         |
| Layers     | `muted` for inset summaries, `field` for editing, `popover` for floating controls and overlays                                                   |
| Boundaries | `border` between regions, `strong-border` on raised surfaces, `input` around fields. Use `shadow-floating` sparingly on raised surfaces          |
| Text       | Use each surface's foreground or `foreground` on the shell. Reserve `muted-foreground` for supporting text                                       |
| Actions    | Use `primary` for the main action, `secondary` for quieter actions and pressed toggles, `accent` for hover and menu highlights, `ring` for focus |
| Feedback   | Pair success, warning, info and destructive colors with text or an accessible label. Keep deletion quiet until interaction                       |

Use Geist Variable. Default to 13px/20px (`text-sm`), 12px for metadata and 14px for node titles. Use medium weight for labels and semibold for headings. Use tabular numerals for zoom and monospace for code. Start with 4px spacing increments, 8px gaps, 16px panel insets, 28–32px controls and 16px Lucide icons. Prefer 6–8px control corners and 11px node corners.

## Editor

- Keep the mark and editable blueprint name together. Panel toggles stay visible even when both sides are closed. Expose draft limitations on hover and focus, and keep backend status in the library footer.
- Use one compact button per library entry. Support click, keyboard activation and drag to place. Let panels scroll independently. Keep zoom and fit in the lower left of the canvas.
- The inspector follows selection. Give the node identity and deletion control a shared row, then show labeled fields and any available next node or connection choices. Show both endpoints for a selected edge. Full values stay editable even when canvas summaries are clipped.
- Show the immutable reference key below the inspector’s node heading. Keep Input declarations compact, with one inline form for adding or editing a variable. Use the same plain textarea and source-grouped insertion menu for Codex prompts and Output templates. Restore the caret after insertion and show reference warnings alongside the field without blocking other edits.
- Use the shared [node presentation](../frontend/src/features/blueprints/Nodes.tsx) across the library, graph and inspector. Pair distinct icon shapes with mint Input, violet Codex and amber Output tokens. Show the type under custom names. Clamp prompts to two lines. Keep handles aligned with the header as content grows.
- Keep the dot grid quieter than edges. Use a stronger outline for selection, an offset outline for keyboard focus, and a dashed preview and highlighted ports while connecting. Keep the inspector's keyboard connection menu available alongside dragging.
- Import React Flow CSS once in its own `xyflow` layer before components and utilities. Map public `--xy-*` variables to theme tokens. Keep graph styling and geometry out of the domain.

## Blueprint documents

Keep New blueprint, Blueprints and Save beside the header status. A new draft lives in memory until its first save. Use the editable title for renaming. Show pending operations and distinguish saved documents from unsaved edits. Ctrl+S or ⌘S saves from the editor, including text fields. Let users keep editing during a normal save.

Open the saved library in a compact dialog. Show names, local update times, revisions and the current document. Opening fits the restored graph and clears selection. Confirm deletion by name and warn about any local edits to the active document. Deleting the active blueprint starts a blank draft. Deleting another keeps the editor intact.

Before replacing a modified draft, offer Save, Discard and Cancel. Keep the draft until its replacement loads successfully. Warn on browser exit with pending edits. Explain conflicts and failures in a dismissible dialog and leave the draft available for review.

## Local workspaces

Keep the optional workspace selector in the header before document status. Truncate long names and collapse to a labeled folder and chevron on narrow desktops. The app supplies [WorkspaceControls](../frontend/src/features/workspaces/) to the editor. Its selection belongs to the current tab and stays separate from the graph and document revision.

Open a menu below the header control. Show folder icons, workspace names and canonical paths on two lines, with a checkmark and highlight on the current workspace. Show directory issues on the affected row. Place Add workspace and Manage workspaces below a separator. Use the management dialog for editing, deleting, refreshing directory status and clearing the selection. Open the system folder chooser from the registration and edit forms. Show the selected directory path as read-only text, preserve it if the chooser is canceled and require a selection for registration. Keep edit and delete available when a directory is missing. Retain the form on failure and confirm that deletion leaves files intact.

## Extending and checking

Reuse [Base Nova controls](../frontend/src/shared/components/ui/) and keep variants with their component. Use `IconButton` inside a `TooltipProvider` for labeled icon actions. Associate fields with labels, preserve visible focus and disabled states, and return focus to a useful target when controls disappear. Aim for 4.5:1 text contrast and 3:1 for focus indicators.

Run `npm run dev` and open [the playground](http://127.0.0.1:5173/?ui) on the configured Vite port. Its theme switch affects only this development preview. Update the [examples](../frontend/src/app/Playground.tsx) with shared changes. Check the real editor with keyboard and pointer, long values, connected nodes and a narrow desktop viewport at multiple zoom levels.

## Blueprint execution

Place Run beside the document controls and reuse the header workspace selector. For a new or edited blueprint, show a save confirmation before opening the input form. Show the pinned blueprint revision and chosen workspace in the form. Display validation near the corresponding field or node.

Keep progress and results in a dismissible dialog with an ordered list of node states. Use text labels and semantic badge colors. Show the same node states on the canvas while it matches the run's saved revision. Keep View run available when the dialog is closed. Display final output as selectable plain text with preserved whitespace and an explicit empty state.
