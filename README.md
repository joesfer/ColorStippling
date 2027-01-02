# Color Stippling

Turns images into dots of a few pure colours, which mix in the eye to give the colours of the image. The dots are spread as blue noise: evenly, without visible patterns, and closer together where the image has more of their colour. It runs in the browser: **[live demo](https://joesfer.github.io/ColorStippling/)**.

The branch [`original-2013-behaviour`](https://github.com/joesfer/ColorStippling/tree/original-2013-behaviour) places the same dots as the first version of this program, with different colours.

There are three methods to compare:

- **Uniform** keeps every dot the same distance from the others, whatever their colour, and picks the colour of each at random, by how much of it the image has. It is the simplest and fastest, but dots of the same colour clump together.
- **Hard disk** keeps the dots evenly spread both within each colour and across all of them. To make room for a new dot, it can remove others. It is the method in ["Multi-Class Blue Noise Sampling"](https://www.liyiwei.org/papers/noise-sig10/), by Li-Yi Wei (SIGGRAPH 2010).
- **Overlap-aware** is based on Wei's method, and tuned for stippling, where dots have to overlap to give dark colours. It gives the most accurate colours.

## How the overlap-aware method builds on Wei's

Wei's method places points, and the number of each colour follows the image. In stippling those points are dots: they have a size, and once they overlap, twice as many don't cover twice the area. So this method:

- works out the distance between dots of a colour from the area they have to cover, including how much they overlap
- keeps the same distance between any two different colours, which Wei's own code has as an option for patterns of constant density. The original goes through the colours in order of density, which looks after the rare ones. But where two are almost equal, as in greys, their order changes how much room they get
- fades that distance out where dots overlap, between 0.75 and 0.25 times their diameter
- places dots until no more fit, and never removes any

Keeping colours apart has a price: it leaves each colour less evenly spread than it would be on its own. That is worth it in pale colours, where each dot can be seen, and not in dark ones, where they merge. The fading is that trade-off. The range was chosen by comparing results, and isn't derived from anything.

The average colour error, seen from afar (CIEDE2000 after a blur of 1.7 dot widths, lower is better), with cyan, magenta, yellow and black inks at the initial settings:

| | 13 test images | 5 larger pictures |
|---|---|---|
| Uniform | 18.9 | 18.9 |
| Hard disk | 12.1 | 13.3 |
| Overlap-aware | 4.1 | 3.9 |

These figures are about large dots that overlap, which isn't what Wei's method was designed for.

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
| `stippling.ts` | What all methods share: how much there is of each colour: finding the samples near a new one, and telling when the image is full |
| `sampleGrid.ts` | The samples, in a grid that finds the ones in an area quickly |
| `uniform.ts` | Uniform method |
| `hardDiskSampling.ts` | Hard disk method |
| `overlapAwareSampling.ts` | Overlap-aware method |
| `dotCoverage.ts` | The distance between dots that covers a given area |
| `colorSeparation.ts`, `linearLight.ts` | How much of each colour gives the light of a pixel |
| `colorBases.ts` | The sets of colours to choose from |
| `preview.ts` | Drawing the dots, and the small images of how much there is of each colour |
| `dataFile.ts` | Saving the dots as XML |
| `random.ts`, `bitmap.ts` | Random numbers with a seed, and the pixels of an image |
| `app.ts`, `worker.ts`, `messages.ts` | User interface, background thread, and the messages between them |

## Using the page

- Drag over the result to move it, drag with the right button to zoom, and double click to see the whole image again.
- "Compare with original" shows the original picture to the left of the mouse, and the dots to its right. On a touch screen, drag to move the line between them.
- "Crop region", in "More settings", places dots only in the part of the image that you drag over.
- It ends when the image is full, or when it has placed the number of dots in "Samples". You can stop it and save the result at any time.

The overlap-aware method takes a few seconds. The hard disk one takes about a minute at the initial settings, and several with an "Image size" of 900: the last dots take the longest, because they are placed at random and there is hardly any space left. It stops when it has placed as many dots as the method asks for, or when as many tries as there are dots, and at least 100,000, add less than 0.3% more. A run that is stopped before has grey shadows and pale colours.

"Spacing" and "Dot size" are measured in pixels of the image, once scaled so that its longest side has the pixels in "Image size". The size of the result in the page, or in the PNG file, doesn't change how it looks. For finer detail, raise "Image size", which takes more dots and more time.

"Spacing" is for the uniform and hard disk methods. Pale colours are accurate when it is 1.28 times the "Dot size", as it is at first. The overlap-aware method works out the distances from the "Dot size" alone, so changing it places the dots again.

The hard disk method stores the distances between every pair of colours for each pixel. To keep them within 512 MB, the page makes the image smaller if it has to, for instance with an "Image size" above 960 and 12 colours.

## Limitations

- Colours are worked out for ideal inks and lights: cyan ink, for instance, stops all of the red light and nothing else. Printing with real ones would need their measured colours.
- The uniform and hard disk methods don't make up for the overlap of the dots, so their dark colours are too light and lose their hue.
- Detail smaller than the distance between dots is lost, above all in pale areas.
- With 12 colours the result is slightly too bright.

## Embedding the page

These URL parameters choose what the page opens with:

- `?method=overlapaware`, `harddisk` or `uniform`
- `?basis=cmyk`, `cmy` or `black` for inks, and `rgb`, `rgbw`, `multi` (12 colours) or `white` for lights
- `?spacing=1.15`, the distance between dots, for `harddisk` and `uniform`

"Save PNG" and "Save XML" download files, which a sandboxed iframe blocks unless its `sandbox` attribute includes `allow-downloads`:

```html
<iframe src="https://joesfer.github.io/ColorStippling/?method=overlapaware&basis=cmyk" width="100%" height="700"
	sandbox="allow-scripts allow-same-origin allow-forms allow-downloads"></iframe>
```

## License

[MIT](LICENSE.txt). Copyright (c) 2013, Jose Esteve.

The example picture, `docs/madonna.jpg`, is cropped and adjusted from [The Small Cowper Madonna](https://www.nga.gov/artworks/1196-small-cowper-madonna) by Raphael (c. 1505), from the National Gallery of Art, Washington (Widener Collection). It is in the public domain (CC0).
