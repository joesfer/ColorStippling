import type { Color, ColorBasis } from "./stippling.ts";

const color = (name: string, r: number, g: number, b: number): Color => ({ name, r, g, b });

const RED = color("Red", 255, 0, 0);
const LIME = color("Lime", 0, 255, 0);
const BLUE = color("Blue", 0, 0, 255);
const CYAN = color("Cyan", 0, 255, 255);
const MAGENTA = color("Magenta", 255, 0, 255);
const YELLOW = color("Yellow", 255, 255, 0);
const WHITE = color("White", 255, 255, 255);
const BLACK = color("Black", 0, 0, 0);
const LIGHT_PINK = color("LightPink", 255, 182, 193);
const LIGHT_CYAN = color("LightCyan", 224, 255, 255);
const LIGHT_YELLOW = color("LightYellow", 255, 255, 224);
const ORANGE = color("Orange", 255, 165, 0);
const LIGHT_GREEN = color("LightGreen", 144, 238, 144);
const VIOLET = color("Violet", 238, 130, 238);

/** The colour bases to choose from, by the id that the page's URL uses */
export const COLOR_BASES: Record<string, ColorBasis> = {
	rgb: { additiveBlending: true, colors: [RED, LIME, BLUE] },
	rgbw: { additiveBlending: true, colors: [RED, LIME, BLUE, WHITE] },
	cmy: { additiveBlending: false, colors: [CYAN, MAGENTA, YELLOW] },
	cmyk: { additiveBlending: false, colors: [CYAN, MAGENTA, YELLOW, BLACK] },
	multi: {
		additiveBlending: true,
		colors: [
			RED, LIME, BLUE, CYAN, MAGENTA, YELLOW,
			LIGHT_PINK, LIGHT_CYAN, LIGHT_YELLOW, ORANGE, LIGHT_GREEN, VIOLET,
		],
	},
	white: { additiveBlending: true, colors: [WHITE] },
	black: { additiveBlending: false, colors: [BLACK] },
};
