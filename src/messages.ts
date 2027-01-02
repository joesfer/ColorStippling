import type { Bitmap } from "./bitmap.ts";
import type { Region, StipplingSettings } from "./stippling.ts";

/** Messages between the page (app.ts) and the worker that does the heavy lifting (worker.ts) */

/** Sampling methods, by the id that the page's URL uses */
export type Method = "overlapaware" | "harddisk" | "uniform";

export interface Request {
	method: Method;
	/** The image, already enlarged */
	source: Bitmap;
	/** One of COLOR_BASES */
	basis: string;
	settings: StipplingSettings;
	cropRegion: Region | null;
}

export type Response =
	/** The input image converted to the color basis, one image for each color */
	| { type: "thumbnails"; thumbnails: Bitmap[] }
	/** All the samples placed so far: x, y and class of each, one after the other */
	| { type: "samples"; samples: Float64Array<ArrayBuffer>; finished: boolean }
	| { type: "error"; message: string };
