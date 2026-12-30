# SPACE console

## Visual language

Use the current [design proposal](docs/redesign/Propuesta.html) and [navigation prototype](docs/redesign/SPACE.html) as visual references. The application uses English throughout. The live application owns the actual routes, controls, roles and data.

The mark combines a switch with a tilted orbit. Use `Brand` in the rail and access screens and keep the same silhouette in the SVG favicon. Allow space around the mark and preserve its proportions. Use orbit lines sparingly on access screens.

## Color and typography

[main.css](frontend/src/main.css) defines the shared palette for both themes. The rail stays navy (`#0b2236`). Use `--bg` for the workspace, `--sheet` for surfaces, `--rule` for separators and `--edge` for borders. Use `--ink` and `--sub` for text. The primary action uses `--brand` (teal in light mode and mint in dark mode). Use `--plot` for current values, and a dashed line and a label for comparisons. Every status needs words. Reserve amber for attention, and red for failures and destructive actions.

DM Sans and JetBrains Mono ship locally with their licenses. Use DM Sans for headings, navigation, tables and forms. Reserve mono for identifiers, versions and code. Keep tabular numbers in tables. Use a single h1, section headings and short descriptions.

## Structure and behavior

- Use the shared authenticated layout and [navigation registry](frontend/src/lib/navigation.ts). Workspace and Organization operate on the selected organization. Administration is for platform administrators. Profile settings and the theme remain available from the shell.
- Keep primary actions visible in the page heading. The compact sidebar keeps the same targets. The mobile navigation uses a modal drawer. Cmd/Ctrl + K opens search. Preserve list filters and paging in the URL, including the return path from a detail.
- Use `.panel`, `.panel-heading`, `.filter-strip`, `.btn-primary`, `.btn-secondary`, `.icon-button`, `.status-tag` and `.text-link`. Use `.btn` with button variants. Include `cursor-pointer` for actions. Empty, loading, permission and error states must be distinct. Include a recovery action when available.
- Use semantic buttons and links. Provide persistent labels and accessible names, visible focus and readable error messages. Native dialogs contain focus, close with Escape and return focus to their trigger. Keep destructive confirmation separate and disable duplicate submissions. Let long dialogs scroll internally.
- At narrow widths stack details or use a scrollable region. Keep controls within the viewport and aim for touch targets of at least 44 px. Make every drag operation available from the version menu.
- Keep transitions short. The desktop rail and workspace move together. Page content enters with a subtle fade and translation. Respect reduced motion in CSS and MotionConfig.
- Tables and charts must retain a textual equivalent. Use a dash for missing metrics. Never turn missing coverage into zero activity. Explain the period and timezone. See [organization activity](README.md#organization-activity) for the calculation.

## Pricing and contracts

Keep file, YAML URL and SPHERE flows distinct. In SPHERE, validate access and show the resolved pricing before linking. Present contract scope separately from version selection. Show the fallback warning for all-contract policies. Show the applied target, retained versions, last check, last success and actionable failures. A running migration stays visibly in progress.

For manual services keep Add version in the page heading and keep the default version for new contracts separate from availability changes. Confirm effects on existing contracts before archiving. A disabled manual service can be reactivated with a matching pricing through Add service.

Use the contracts list for lookup. Analysis applies the same filters to all matching pages. Only display consumption percentages when the API supplies a positive limit. Keep the contract identifier, billing, subscription, usage, add-on and history details accessible from the same record.
