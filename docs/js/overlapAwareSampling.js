import { distanceForCoverage } from "./dotCoverage.js";
import { Stippling } from "./stippling.js";
/**
 * Dots of different colours keep their distance from each other when it is over FADE_END diameters of a dot, and ignore
 * each other when it is under FADE_START. They overlap by then, so nobody can see whether they are evenly spread.
 */
const FADE_START = 0.25;
const FADE_END = 0.75;
/**
 * Colours that keep their distance from each other can't be packed as tightly as a single one. This is the part of the
 * samples that don't fit when they do so completely, and how fast it grows until then. It also depends on how mixed they
 * are: there is no loss with a single colour, and all of it from when two samples picked at random are as likely to have
 * different colours as the same one. It was measured for 16 mixes of up to three colours, and is within 0.025 of them.
 */
const SHARED_PACKING_LOSS = 0.195;
const SHARED_PACKING_EXPONENT = 3.5;
/** Darts to throw all over the image, as a multiple of the samples expected, before looking for the gaps left */
const DARTS_PER_SAMPLE = 1;
/** The gaps are looked for in pixels, and then in quarters of them as many times as this */
const MAX_SUBDIVISIONS = 4;
const PASSES_PER_SUBDIVISION = 2;
/**
 * Multi-class sampling for dots that are large enough to overlap, which is what it takes to print dark colours.
 *
 * It is based on "Multi-Class Blue Noise Sampling", by Li-Yi Wei (SIGGRAPH 2010): see HardDiskSampling. From there come
 * the idea of keeping a distance between samples of different classes, and how to work it out from their added density.
 * It differs in four things:
 *
 * - The distance within each colour comes from the area that its dots have to cover, taking into account that they
 *   overlap. See dotCoverage.ts
 * - The distance between colours is the same for every pair, that of all the samples together. Wei ranks the classes by
 *   density, and where two of them have almost the same, which one comes first changes how much room they get.
 * - That distance fades out where the dots overlap.
 * - It places samples until no more fit, without removing any. As all the colours get the same room, there is no need
 *   for a target number of each.
 *
 * The price is that, in dark colours, the dots of all the colours together aren't as evenly spread as in Wei's method,
 * although those of each colour are more so.
 */
export class OverlapAwareSampling extends Stippling {
    /** For each pixel, the distance within each class, and then the one between classes */
    distances;
    constructor(source, basis, settings, random) {
        super(source, basis, settings, random);
        const { amounts, numClasses, imageWidth, imageHeight } = this;
        const stride = numClasses + 1;
        this.distances = new Float32Array(imageWidth * imageHeight * stride);
        const radius = settings.dotRadius / imageWidth;
        for (let p = 0; p < imageWidth * imageHeight; ++p) {
            let density = 0;
            let squaredDensities = 0;
            for (let c = 0; c < numClasses; ++c) {
                const distance = radius * distanceForCoverage(amounts[p * numClasses + c]);
                this.distances[p * stride + c] = distance;
                density += distance ** -2;
                squaredDensities += distance ** -4;
            }
            if (density === 0)
                continue;
            // making up for the lost room brings the samples closer, which changes how much is lost
            const unionDistance = 1 / Math.sqrt(density);
            const chanceOfDifferentColors = 1 - squaredDensities / density ** 2;
            const maximumLoss = SHARED_PACKING_LOSS * Math.min(1, 2 * chanceOfDifferentColors);
            let scale = 1;
            for (let i = 0; i < 12; ++i) {
                const loss = maximumLoss * fade((unionDistance * scale) / (2 * radius)) ** SHARED_PACKING_EXPONENT;
                scale = (scale + Math.sqrt(1 - loss)) / 2;
            }
            for (let c = 0; c < numClasses; ++c)
                this.distances[p * stride + c] *= scale;
            const scaled = unionDistance * scale;
            this.distances[p * stride + numClasses] = scaled * fade(scaled / (2 * radius));
        }
    }
    minDistance(x, y, classi, classj) {
        const { numClasses } = this;
        return this.distances[(y * this.imageWidth + x) * (numClasses + 1) + (classi === classj ? classi : numClasses)];
    }
    startStippling() {
        this.throwDarts();
        this.fillGaps();
    }
    /** Throw darts at random, of each class as often as there are samples of it around. Most of the samples come from here. */
    throwDarts() {
        const { numClasses, random, settings, imageWidth, imageHeight } = this;
        const density = new Float64Array(numClasses);
        const stride = numClasses + 1;
        const pixels = this.cropPixels();
        let expected = 0;
        for (let y = pixels.top; y < pixels.bottom; ++y) {
            for (let x = pixels.left; x < pixels.right; ++x) {
                for (let c = 0; c < numClasses; ++c)
                    expected += (this.distances[(y * imageWidth + x) * stride + c] * imageWidth) ** -2;
            }
        }
        expected *= 0.69; // samples in the area of a square of side D: 4 * 0.5435 / pi
        for (let dart = 0; dart < expected * DARTS_PER_SAMPLE && this.grid.numSamples < settings.totalSamples; ++dart) {
            const position = this.randomPosition();
            const p = (Math.trunc(position.y * imageHeight) * imageWidth + Math.trunc(position.x * imageWidth)) * stride;
            let total = 0;
            for (let c = 0; c < numClasses; ++c)
                density[c] = total += this.distances[p + c] ** -2;
            if (total > 0) {
                const pick = random.nextDouble() * total;
                let c = 0;
                while (c < numClasses - 1 && density[c] <= pick)
                    c++;
                const sample = { ...position, c };
                if (!this.isTooClose(sample))
                    this.addSample(sample);
            }
            this.onProgress();
        }
    }
    /**
     * Look for the room that is left for each class, pixel by pixel. Those covered by the disk of a sample can be
     * forgotten, and the rest are split to look at them closer. They don't need to be visited at random, as most of the
     * samples are already in place. It ends with hardly any room left, and much sooner than throwing darts all over the
     * image, when few would find a gap.
     *
     * After "A Simple Algorithm for Maximal Poisson-Disk Sampling in High Dimensions", by Ebeida et al. (Eurographics 2012)
     */
    fillGaps() {
        const { numClasses, random, settings, imageWidth, imageHeight } = this;
        const pixels = this.cropPixels();
        let cells = new CellList((pixels.right - pixels.left) * (pixels.bottom - pixels.top) * numClasses);
        for (let y = pixels.top; y < pixels.bottom; ++y) {
            for (let x = pixels.left; x < pixels.right; ++x) {
                for (let c = 0; c < numClasses; ++c)
                    if (Number.isFinite(this.minDistance(x, y, c, c)))
                        cells.add(x, y, c);
            }
        }
        for (let subdivision = 0; subdivision <= MAX_SUBDIVISIONS && cells.length > 0; ++subdivision) {
            const cellsPerPixel = 2 ** subdivision;
            for (let pass = 0; pass < PASSES_PER_SUBDIVISION; ++pass) {
                let numLeft = 0;
                for (let i = 0; i < cells.length; ++i) {
                    if (this.grid.numSamples >= settings.totalSamples)
                        return;
                    const cellX = cells.x[i];
                    const cellY = cells.y[i];
                    const c = cells.c[i];
                    const x = (cellX + random.nextDouble()) / (cellsPerPixel * imageWidth);
                    const y = (cellY + random.nextDouble()) / (cellsPerPixel * imageHeight);
                    const sample = { x, y, c };
                    if (!this.isTooClose(sample))
                        this.addSample(sample);
                    const centerX = (cellX + 0.5) / (cellsPerPixel * imageWidth);
                    const centerY = (cellY + 0.5) / (cellsPerPixel * imageHeight);
                    const reach = Math.SQRT1_2 / (cellsPerPixel * imageWidth); // from the center to the corners
                    if (!this.isTooClose({ x: centerX, y: centerY, c }, reach))
                        cells.move(i, numLeft++);
                    this.onProgress();
                }
                cells.length = numLeft;
            }
            if (subdivision < MAX_SUBDIVISIONS)
                cells = cells.split();
        }
    }
}
/** From 0 to 1, for a distance in diameters of a dot */
function fade(distance) {
    const t = Math.max(0, Math.min(1, (distance - FADE_START) / (FADE_END - FADE_START)));
    return t * t * (3 - 2 * t);
}
/** Squares of the image where there could be room for a sample of a class */
class CellList {
    length = 0;
    x;
    y;
    c;
    constructor(capacity) {
        this.x = new Uint16Array(capacity);
        this.y = new Uint16Array(capacity);
        this.c = new Uint8Array(capacity);
    }
    add(x, y, c) {
        const i = this.length++;
        this.x[i] = x;
        this.y[i] = y;
        this.c[i] = c;
    }
    move(from, to) {
        this.x[to] = this.x[from];
        this.y[to] = this.y[from];
        this.c[to] = this.c[from];
    }
    /** Each cell split in four */
    split() {
        const cells = new CellList(this.length * 4);
        for (let i = 0; i < this.length; ++i) {
            for (let quarter = 0; quarter < 4; ++quarter) {
                cells.add(this.x[i] * 2 + (quarter & 1), this.y[i] * 2 + (quarter >> 1), this.c[i]);
            }
        }
        return cells;
    }
}
