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
5. **Press condition** — dot gain/ink spread, uneven roller pressure, paper
   tooth resisting ink on high fibers, pulp flecks, and finishing scuff.

## Structure

- `src/gl/shader.ts` — the whole riso model, one fragment shader
- `src/gl/renderer.ts` — WebGL2 plumbing + uniform packing
- `src/inks.ts` — Riso ink library (standard + fluoro drums), paper stocks, house recipes
- `src/App.tsx` — studio UI (drums, recipes, paper, press, export)
- `src/demoImage.ts` — procedural sample image so the press is never empty

State persists to localStorage. Export renders at source resolution (or 2×)
with `preserveDrawingBuffer` + `canvas.toBlob`.

## License

MIT © Jackson Fall — see [LICENSE](LICENSE).
