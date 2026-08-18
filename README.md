# INKDRUM™ — Risograph Print Shop

A browser-based risograph studio. Upload a photo, load up to six ink drums with
real Riso ink colors, and fine-tune separations, screens, registration, paper
stock, and press condition in real time. GRAINRAD-style studio layout,
Super-Riso-style print-shop aesthetics.

## Run it

```bash
npm install
npm run dev
```

## How it works

Everything renders in a single WebGL2 fragment pass (`src/gl/shader.ts`),
simulating an actual riso workflow:

1. **Separation** — each drum pulls a coverage plate from the source image
   (darkness, CMYK plates, RGB isolation, shadows/mids/highlights, or flood).
2. **Screening** — coverage becomes ink through a screen: fine/rough/dirty
   grain, halftone dots, line screen, diffusion, or flat wash. Screens live in
   image-pixel space, so exports re-render sharp at full resolution.
3. **Registration** — per-drum offset and skew, plus a SHAKE button, because
   riso never lines up twice.
4. **Compositing** — translucent soy inks multiply over the paper, so
   overlapping pink + blue makes purple, exactly like layered riso passes.
5. **Paper stock** — each named stock is a procedural material (fiber scale,
   anisotropy, flecks, warmth, calender), not just a color. Tooth intensity
   scales how hard that character reads; flecks and finish stay resolution-
   normalized so preview and export match.
6. **Press condition** — dot gain/ink spread, uneven roller pressure, press
   wear (edge falloff, drum streaks, hickeys), and finishing scuff.

## Separations

Two plate exports, each a ZIP of one PNG per drum plus a `JOB-SHEET.txt`
recording ink, hex, separation source, density, screen and registration for
every pass.

- **PRESS MASTERS** — continuous-tone grayscale, black on white. No screen
  (the Risograph rules its own — pre-screened art plus machine screening gives
  moiré) and no simulated misregistration, so the plate is dead square and the
  real press adds its own drift. These are what you burn stencils from.
- **PROOF PASSES** — each drum alone on the paper stock in its ink colour,
  screen and press wear included. These show what a pass puts on paper; they
  each already contain the paper, so they are not layers to multiply back
  together.

Optional crop marks and registration targets sit in a trim margin outside the
image, with a plate label in the bottom margin.

## Structure

- `src/gl/shader.ts` — the whole riso model, one fragment shader
- `src/gl/renderer.ts` — WebGL2 plumbing + uniform packing
- `src/inks.ts` — Riso ink library (standard + fluoro drums), paper stocks, house recipes
- `src/App.tsx` — studio UI (drums, recipes, paper, press, export)
- `src/separations.ts` — trim marks, plate naming, job sheet
- `src/zip.ts` — dependency-free store-method ZIP writer
- `src/demoImage.ts` — procedural sample image so the press is never empty

State persists to localStorage. Export renders at source resolution (or 2×)
with `preserveDrawingBuffer` + `canvas.toBlob`.

## Recipe Loader

INKDRUM now supports loading external recipe JSON files — complete press setups (drum configurations, paper, screens, registration, and press condition) that can be shared, sold, or distributed separately from the app.

### Loading a Recipe

1. Expand the **"03 HOUSE RECIPES"** section in the left rail
2. Click **"+ LOAD RECIPE"**
3. Either:
   - Click **"📂 LOAD FROM FILE"** and select a `.json` recipe file, or
   - Paste recipe JSON into the text area and click **"APPLY"**
4. The recipe instantly updates your current job

### Recipe JSON Schema

See `src/recipeLoader.ts` for the full schema. A minimal example:

```json
{
  "name": "My Recipe",
  "desc": "Optional description",
  "layers": [
    {
      "inkId": "blue",
      "sep": 0,
      "tex": 0,
      "scale": 2.5,
      "density": 1.0
    }
  ],
  "paperId": "cream",
  "paperTex": 0.5,
  "bleed": 0.35,
  "roller": 0.2,
  "grain": 0.25,
  "wear": 0.3
}
```

### Exporting Recipes

Save your current press setup as a recipe:
1. Name your recipe in the **"CUSTOM RECIPES"** input
2. Click **"JSON"** to download a portable `.json` file

This file can be shared with other INKDRUM users or included in a recipe pack.

## Money Path

INKDRUM core is MIT-licensed and free forever. **Recipe packs** (curated collections of professional press looks) are the supported revenue model:

- App stays open source, $0, public on GitHub
- Recipe packs sold separately ($19–29) via Gumroad or similar
- Pack files live outside the public repo (see `recipe-packs/` folder, gitignored)
- See `recipe-packs/GUMROAD-PACKAGING.md` for packaging and distribution instructions

This keeps the app accessible to everyone while supporting ongoing development through optional premium content.

## License

MIT © Jackson Fall — see [LICENSE](LICENSE).
