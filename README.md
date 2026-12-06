<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/mark-dark.svg">
  <img alt="Crafter Research" src="brand/mark-light.svg" width="56">
</picture>

# Crafter Research

Autonomous research you can check.

[![site](https://img.shields.io/badge/crafter.ing-live-cfe7d2?style=flat-square&labelColor=07100d)](https://crafter.ing)
[![frontier](https://img.shields.io/badge/frontier-81_problems-cfe7d2?style=flat-square&labelColor=07100d)](https://crafter.ing/frontier)
[![dengue](https://img.shields.io/badge/dengue-X2_live-cfe7d2?style=flat-square&labelColor=07100d)](https://crafter.ing/dengue)

</div>

The website of Crafter Research, an autonomous research lab from Lima. Agent fleets work on open problems in math, computing, security, and the natural and social sciences. A problem gets in only if it has an oracle the agents cannot argue with.

- **Frontier**: the classified problem catalogue, with oracle grade, tier, compute, edge, and crowding.
- **Focus**: five bets, each a falsifiable belief, its oracle, and what would kill it.
- **Research log**: notes that point to a dataset, eval, corpus, or run.
- **Dengue X2** ([/dengue/mapa](https://crafter.ing/dengue/mapa), [/dengue/dashboard](https://crafter.ing/dengue/dashboard), and [/dengue](https://crafter.ing/dengue)): fullscreen satellite map (573 INEI districts + 666 H3 bubbles), territorial observatory, and interactive research note backed by [`crafter-research/dengue-ledger`](https://github.com/crafter-research/dengue-ledger).

## Run

```sh
bun install
bun run dev     # portless crafter-research.localhost
bun run build   # validates data and links, then builds
```

## Layout

- `src/data/`: `frontier.ts` (problems, focus bets), `people.ts`, `projects.ts`
- `src/components/`: pages, `HeroKnot.astro` (vgpu)
- `src/shaders/`: WGSL for the hero knot
- `src/content/research/`: research log in en, es, pt, zh
- `src/pages/dengue/`, `src/components/dengue/`, `src/lib/dengue/`, `public/dengue/`: Dengue X2 essay, MapLibre observatory, and immutable Dec 3 datasets
- `scripts/validate-projects.ts`: data and link checks run before every build
- `scripts/generate-dengue-og.ts`: custom 1200x630 OG images for `/dengue` and `/dengue/dashboard`

## Domain

`crafter.ing` is canonical. `research.crafter.ing` redirects to it with a 308 configured on the Vercel domain, because the Astro adapter's build output replaces `vercel.json` routes. `dengue.crafter.ing` redirects to `/dengue/dashboard`, `/mapa` to `/dengue/mapa`, and `/ensayo` to `/dengue`. Canonical and OG URLs derive from `site` in `astro.config.mjs`.
