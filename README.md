# Color Stippling

Turns images into dots of a few pure colours, which mix in the eye to give the colours of the image. The dots are spread as blue noise: evenly, without visible patterns, and closer together where the image has more of their colour. It runs in the browser: **[live demo](https://joesfer.github.io/ColorStippling/)**.

The branch [`original-2013-behaviour`](https://github.com/joesfer/ColorStippling/tree/original-2013-behaviour) places the same dots as the first version of this program, with less accurate colours.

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
| `stippling.ts` | What both methods share: finding the samples near a new one, and telling when the image is full |
| `sampleGrid.ts` | The samples, in a grid that finds the ones in an area quickly |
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
- It ends when the image is full, or when it has placed the number of dots in "Samples". You can stop it and save the result at any time.

The dots don't appear evenly: light areas fill up first and dark ones last, or the other way around with lights. A run that ends before the image is full has grey shadows and pale colours. The last dots take the longest, because they are placed at random and there is hardly any space left. So the image counts as full when 100,000 tries increase the number of dots by less than 10%, and fewer than 60% of them find room. The hard disk method then stops removing dots, and goes on until the image is full again, to fill the holes they left.

"Spacing" and "Dot size" are measured in pixels of the image, once scaled so that its longest side has the pixels in "Image size". The size of the result in the page, or in the PNG file, doesn't change how it looks. For finer detail, lower "Spacing" and "Dot size" together, which takes more dots and more time.

The hard disk method stores the distances between every pair of colours for each pixel. To keep them within 512 MB, the page makes the image smaller if it has to, for instance with an "Image size" above 960 and 12 colours.

## Limitations

- The result has more contrast than the picture: the darkest areas become solid black with inks, and the brightest ones solid colours with lights.
- Black ink on its own leaves the areas lighter than a middle grey empty, because the hard disk method only places black dots where the image is dark. The coloured inks reach almost up to white.
- With 12 colours or with white lights, the result is too bright at the initial settings, as the lights add up. A larger "Spacing", such as 1.4, or a smaller "Dot size" keeps more of the colours.
- The uniform method gives greyer colours, as it picks some dots of every colour everywhere.

## Embedding the page

These URL parameters choose what the page opens with:

- `?method=harddisk` or `?method=uniform`
- `?basis=cmyk` or `black` for inks, and `rgb`, `rgbw`, `multi` (12 colours) or `white` for lights
- `?spacing=0.6`, the distance between dots

"Save PNG" and "Save XML" download files, which a sandboxed iframe blocks unless its `sandbox` attribute includes `allow-downloads`:

```html
<iframe src="https://joesfer.github.io/ColorStippling/?method=harddisk&basis=cmyk" width="100%" height="700"
	sandbox="allow-scripts allow-same-origin allow-forms allow-downloads"></iframe>
```

## License

[LGPL-3.0](LICENSE.txt). Copyright (c) 2013, Jose Esteve. Some files in `src/` carry a BSD license notice of their own.

The example picture, `docs/madonna.jpg`, is cropped and adjusted from [The Small Cowper Madonna](https://www.nga.gov/artworks/1196-small-cowper-madonna) by Raphael (c. 1505), from the National Gallery of Art, Washington (Widener Collection). It is in the public domain (CC0).
