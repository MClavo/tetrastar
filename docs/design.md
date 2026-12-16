# Tetrastar UI

Run `npm run dev` and open [the playground](http://127.0.0.1:5173/?ui) on the Vite port. Use the configured `FRONTEND_PORT` if overridden. The normal root shows backend health. Vite excludes the playground module from production.

Use [the live examples](../frontend/src/app/Playground.tsx) and import individual Base Nova components from `@/shared/components/ui/<name>`. Keep variants in their owning components. Wrap tooltip examples in `TooltipProvider`, label icon buttons and associate supplementary tooltip text with `aria-describedby`.

## Surfaces and emphasis

Keep the desktop UI dense and quiet. Use thin separators and small corners instead of shadows. [The stylesheet](../frontend/src/index.css) defines light defaults and the initial dark theme selected on the document root.

- Use `bg-background` for the workspace, `bg-card` for panels and `bg-popover` for floating surfaces. Pair each with its foreground. Use `border-border` for divisions and `border-input` for field boundaries.
- Reserve `primary` for the main action, `secondary` for lower emphasis and `accent` for hover and selection. Use `text-muted-foreground` for supporting copy and `ring` for visible keyboard focus.
- Use the success, warning, destructive and info Badge variants with text. Reserve destructive actions for loss of data. The dark destructive and info colors are lighter than the starting palette to keep small text readable on tinted surfaces.

## Density

Use Geist Variable at `text-sm` (14px), `text-xs` for metadata and `font-mono` for code, identifiers and logs. Prefer 32px default or 28px small controls, 4–6px corners, 8px gaps and 16px Lucide icons. Preserve the focus outline and allow room for its offset.

## Future React Flow integration

React Flow 13 ships `@xyflow/react/dist/style.css` inside the `xyflow` cascade layer. When adding the editor, declare layer order before imports (`@layer theme, base, xyflow, components, utilities;`) and import that stylesheet once without nesting it in another layer. The ancestor `.dark` sets the flow color scheme. Leave `forceColorMode` unset and use an explicit `.light` ancestor for a future forced light theme.

Override public variables on `.react-flow` in the components layer. Map `--xy-background-color` to `var(--background)`, `--xy-node-background-color` to `var(--card)` and `--xy-edge-stroke-selected` to `var(--primary)`. Leave library `-default` fallbacks intact.
