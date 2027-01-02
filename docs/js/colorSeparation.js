import { LINEAR_LIGHT } from "./linearLight.js";
/**
 * Black ink is only used where the brightest of red, green and blue has less light than this, and white light where the
 * darkest has more than one minus this. Elsewhere they would stand out as dots much darker or lighter than the rest.
 */
const NEUTRAL_RANGE = 0.25;
/**
 * How much of each colour there has to be at each pixel: the part of the area, from 0 to 1, that its dots should cover.
 *
 * Each of cyan, magenta and yellow inks absorbs one of red, green and blue light, so they cover what is missing of it:
 * the area without cyan dots is the one that reflects red light. Lights are the same problem upside down, as the area
 * without red dots is the one that gives no red light. That is why both share the code, which calls "effect" to the light
 * that inks take away and that lights give.
 *
 * Any other colour in the basis takes its share first, and those three make up for the rest. The effect of dots that
 * are placed independently combines as probabilities do: what is left is the product of what each colour leaves.
 *
 * @returns the amounts of all the colours at the first pixel, then at the second one...
 */
export function separateColors({ width, height, data }, { additiveBlending, colors }) {
    const numColors = colors.length;
    const amounts = new Float32Array(width * height * numColors);
    /** The effect on red, green and blue of an area covered by each colour */
    const effects = colors.map(({ r, g, b }) => [r, g, b].map((value) => (additiveBlending ? LINEAR_LIGHT[value] : 1 - LINEAR_LIGHT[value])));
    /** The colour that only has an effect on each of red, green and blue, or -1 */
    const primaries = [0, 1, 2].map((band) => effects.findIndex((effect) => effect.every((e, i) => e === (i === band ? 1 : 0))));
    const isNeutral = (c) => effects[c].every((e) => e === 1);
    if (numColors === 1) {
        for (let i = 0; i < amounts.length; ++i) {
            const light = 0.2126 * LINEAR_LIGHT[data[i * 4]] + 0.7152 * LINEAR_LIGHT[data[i * 4 + 1]] + 0.0722 * LINEAR_LIGHT[data[i * 4 + 2]];
            amounts[i] = additiveBlending ? light : 1 - light;
        }
        return amounts;
    }
    const others = colors.map((_, c) => c).filter((c) => !primaries.includes(c));
    const numTints = others.filter((c) => !isNeutral(c)).length;
    const wanted = [0, 0, 0];
    const left = [0, 0, 0];
    for (let p = 0; p < width * height; ++p) {
        for (let band = 0; band < 3; ++band) {
            const light = LINEAR_LIGHT[data[p * 4 + band]];
            wanted[band] = additiveBlending ? light : 1 - light;
            left[band] = 1;
        }
        for (const c of others) {
            let amount = 1;
            if (isNeutral(c)) {
                amount = Math.max(0, 1 - (1 - Math.min(...wanted)) / NEUTRAL_RANGE);
            }
            else {
                // the most of this colour that isn't too much for any of red, green and blue, shared with the other tints
                for (let band = 0; band < 3; ++band) {
                    if (effects[c][band] > 0)
                        amount = Math.min(amount, wanted[band] / effects[c][band]);
                }
                amount /= numTints + 1;
            }
            amounts[p * numColors + c] = amount;
            for (let band = 0; band < 3; ++band)
                left[band] *= 1 - amount * effects[c][band];
        }
        for (let band = 0; band < 3; ++band) {
            if (primaries[band] < 0)
                continue;
            const amount = left[band] > 0 ? 1 - (1 - wanted[band]) / left[band] : 1;
            amounts[p * numColors + primaries[band]] = Math.max(0, Math.min(1, amount));
        }
    }
    return amounts;
}
