# Half-Light

A field guide to the hours between day and night.

Half-Light is a single static page about twilight. Its palette is not a style choice: the six themes are design tokens, and the one you are looking at is selected by the real elevation of the sun at the page’s reference coordinates.

Open the page at noon and it is chalk and terracotta. Open it at nautical twilight and it is indigo and amber. Drag the sun across the day and every colour on the page moves with it.

<img src="docs/preview.png" alt="The Half-Light hero at golden hour: a warm gradient sky behind a large serif headline reading “The light is never the same twice.”" width="100%">

**Live:** <https://fetachino.github.io/half-light/>

## What is in here

```
index.html              the page — semantic, no framework
js/main.js              solar altitude, phase, palette, readout, scrubber
scss/                   design tokens, six palettes, layout, components
css/main.css            compiled and committed, so Pages needs no build
assets/                 favicon (SVG + ICO), touch icon, web manifest
tools/make-icons.mjs    dependency-free icon builder (raster + PNG + ICO)
```

## Run it

```sh
npm install
npm run build        # icons, then SCSS -> css/main.css
npm start            # http://localhost:4173
```

`npm run watch:css` keeps the stylesheet expanding while you work. There is no bundler and no runtime dependency — the page is HTML, one stylesheet, and one script.

## The idea

Twilight is not a single thing. Astronomers cut it into bands by how far the sun has sunk below the horizon, and the sky changes character at every six degrees:

| Phase | Sun altitude |
| --- | --- |
| Day | above +6° |
| Golden hour | +6° to 0° |
| Civil twilight | 0° to −6° |
| Nautical twilight | −6° to −12° |
| Astronomical twilight | −12° to −18° |
| Night | below −18° |

Each band is a set of CSS custom properties scoped to `[data-phase]`. The script computes the sun’s altitude with the standard low-precision solar position equations — the same series published in NOAA’s solar calculator — maps the result to a band, and sets one attribute on `<html>`. Registered with `@property`, the colour tokens interpolate, so a phase change is a dissolve rather than a jump.

Nothing is fetched, stored, or sent. Geolocation is opt-in and never prompts on load: the page opens on a reference sky (London) and recalculates only if you ask it to. The tab does not chase the sun — reload at a different hour and you get a different page.

## Craft notes

- **SCSS as a system, not a dumping ground.** A `$themes` map generates the six palettes; spacing, type and breakpoints are maps with lookup functions; `@for` builds the ruled horizon scale. The compiled output is 7 KB gzipped.
- **Gradients only.** The six sky studies are stacks of CSS gradients — no photographs, no image files.
- **Accessible by construction.** Skip link, visible `:focus-visible` rings, one `h1`, labelled sections, a range input with a real `aria-valuetext`, and a palette set chosen against WCAG 2.2 AA contrast for every theme. Reveals are hidden only when JavaScript is running, so a broken script never hides the content.
- **Motion is optional.** Scroll reveals, the colour dissolve, and the marker all collapse under `prefers-reduced-motion: reduce`.

## Browser support

Current Chrome, Safari, Firefox and Edge. `@property` and `color-mix()` do the heavy lifting; browsers without them still get a complete page with a hard palette switch instead of a dissolve.

## Credits

Type is Palatino-adjacent display serif, system UI sans and system mono — no webfonts. Solar position from the low-precision almanac series. Words and design by Ahmed Balde.
