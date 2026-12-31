# Color Stippling

Turns images into dots of a few pure colours, which mix in the eye to give the colours of the image. The dots are spread as blue noise: evenly, without visible patterns, and closer together where the image has more of their colour. It runs in the browser: **[live demo](https://joesfer.github.io/ColorStippling/)**.

There are two methods to compare:

- **Hard disk** keeps the dots evenly spread both within each colour and across all of them. To make room for a new dot, it can remove others. It is the method in "Multi-Class Blue Noise Sampling", by Li-Yi Wei (SIGGRAPH 2010).
- **Uniform** only looks at the distance to the nearest dot, and picks the colour of each at random, favouring those closest to the image. It is simpler and faster, but dots of the same colour clump together.

The dots can be inks, which darken white paper, or lights, which add up over a black background.

## Running it

The page in `docs/` is plain HTML and JavaScript modules, with no dependencies. The compiled JavaScript is committed, so it works without building anything:

```sh
npm start        # serves docs/ on http://localhost:8000 (any web server will do)
```

GitHub Pages publishes `docs/` from the `master` branch. To change the code, edit `src/`, then build and commit both. You need Node 22.18 or later. TypeScript is the only build tool.

```sh
npm install
npm test         # checks the results against the recorded ones in test/fixtures/
npm run build    # compiles src/ into docs/js/
```

## Where things are

| File in `src/` | |
|---|---|
| `stippling.ts` | What both methods share: the samples, and finding those near a point |
| `hardDiskSampling.ts` | Hard disk method |
| `uniform.ts` | Uniform method |
| `colorBases.ts` | The sets of colours to choose from |
| `preview.ts` | Drawing the dots, and the small images of how much there is of each colour |
| `dataFile.ts` | Saving the dots as XML |
| `random.ts`, `bitmap.ts` | Random numbers with a seed, and the pixels of an image |
| `app.ts`, `worker.ts`, `messages.ts` | User interface, background thread, and the messages between them |

## Using the page

- Drag over the result to move it, drag with the right button to zoom, and double click to see the whole image again.
- "Crop region", in "More settings", places dots only in the part of the image that you drag over.
- The hard disk method ends when it has placed all the samples, or when no more fit, which depends on the spacing and the colours. You can stop it and save the result at any time.

The page scales down pictures larger than 600 pixels when it opens them, then enlarges them by the "Resize" setting. The hard disk method stores the distances between every pair of colours for each pixel. To keep them within 512 MB, the page enlarges the picture less if it has to, which at the initial settings only happens with 12 colours.

## Known issues

- The hard disk method can take over 40 seconds to decide that no more dots fit, for instance with black ink only. By then they increase very slowly, so stopping it earlier makes little difference.
- With inks, the hard disk method doesn't place black dots where the image is lighter than a 58% grey, so light areas lose detail with black ink only. The other inks reach up to white.
- Dots with an even width in pixels are off centre. With a "Dot size" of 1 they are three pixels in the shape of an L.

## Embedding the page

These URL parameters choose what the page opens with:

- `?method=harddisk` or `?method=uniform`
- `?basis=cmyk` or `black` for inks, and `rgb`, `rgbw`, `multi` (12 colours) or `white` for lights
- `?spacing=1.5`, the distance between dots

"Save PNG" and "Save XML" download files, which a sandboxed iframe blocks unless its `sandbox` attribute includes `allow-downloads`:

```html
<iframe src="https://joesfer.github.io/ColorStippling/?method=harddisk&basis=cmyk" width="100%" height="700"
	sandbox="allow-scripts allow-same-origin allow-forms allow-downloads"></iframe>
```

## License

[LGPL-3.0](LICENSE.txt). Copyright (c) 2013, Jose Esteve. Some files in `src/` carry a BSD license notice of their own.

The example picture, `docs/self-portrait.jpg`, is a [self-portrait](https://www.nga.gov/artworks/106382-self-portrait) by Vincent van Gogh (1889), from the National Gallery of Art, Washington (Collection of Mr. and Mrs. John Hay Whitney). It is in the public domain (CC0).
