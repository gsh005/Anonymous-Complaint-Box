# Front-end design

## Design system: UI UX Pro Max

The persisted system lives in `design-system/campus-complaint-box/` (MASTER.md, `pages/committee.md`, tokens, preview).
The audit of the app against the skill's rules, and every fix, is in `docs/ui-audit.md`.

Generated with the UI UX Pro Max skill (`nextlevelbuilder/ui-ux-pro-max-skill`):

```
python3 scripts/search.py "anonymous complaint reporting trust privacy student campus civic" --design-system -p "Campus Complaint Box"
```

Full output: `docs/design-system-ui-ux-pro-max.txt`. What was used:

- **Style**: Dark Mode (OLED): deep navy background, low emission, high contrast, visible focus.
- **Palette**: protective grey + subtle teal. Tokens in `frontend/src/index.css` (`--color-background #0b1222`,
  `--color-card #192134`, `--color-accent #0891b2`, `--color-accent-bright #22d3ee`, …) plus status colours.
- **Type**: Lexend (headings) / Source Sans 3 (body) / JetBrains Mono (hashes), **self-hosted** via
  `@fontsource-variable/*` (the skill suggested Google Fonts; that would break spec rule 5).
- **Checklist applied**: SVG icons only (lucide), 44 px touch targets, visible focus rings, 150–300 ms
  transitions, `prefers-reduced-motion` honoured, labelled inputs, step indicator on multi-step flows,
  loading → success/error feedback on every submit, responsive from 375 px.
- **Rejected**: the recommended “Hero + Testimonials” pattern. Testimonials need names and photos, which
  contradicts anonymity; the home page uses hero → live stats → guarantees → steps → help instead.

## Components: 21st.dev

21st.dev could not be reached from the build environment (network policy), so the shadcn CLI
(`npx shadcn add https://21st.dev/r/...`) could not be used. The animated components come from
**Magic UI** (MIT), whose components are also published on 21st.dev, copied from its GitHub registry into
`frontend/src/components/magicui/`:

| Component | Used for |
|---|---|
| `animated-beam` | Data-flow diagram on *Under the hood* (browser ↔ desk ↔ server ↔ board ↔ committee) |
| `border-beam` | Live stats card on Home, playground card |
| `number-ticker` | Ring size / complaints / chain length |
| `blur-fade` | Section entrances |
| `dot-pattern` | Hero background |

Base primitives (`Button`, `Card`, `Badge`, `Input`, `Switch`, `Mono`, `Notice`) are shadcn-style, in
`frontend/src/components/ui/index.tsx`. To pull more from 21st.dev on a machine that can reach it:
`cd frontend && npx shadcn@latest add "https://21st.dev/r/<author>/<component>"` (the `@/` alias and
`cn()` helper are already set up).
