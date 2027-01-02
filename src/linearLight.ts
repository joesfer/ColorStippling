/**
 * Pixels store light in the sRGB encoding, which isn't proportional to it. The eye adds up the light of the dots and of
 * the gaps between them, so any sum or average has to be done on linear values.
 */

/** Light, from 0 to 1, of each of the 256 values of a pixel */
export const LINEAR_LIGHT = Float32Array.from({ length: 256 }, (_, value) => {
	const v = value / 255;
	return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});

/** The value of a pixel, from 0 to 255, that gives an amount of light from 0 to 1 */
export function encodeLight(light: number): number {
	return 255 * (light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055);
}
