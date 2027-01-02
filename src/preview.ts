/*
	================================================================================
	Copyright (c) 2013, Jose Esteve. http://www.joesfer.com
	This software is released under the MIT license: https://opensource.org/license/mit
	================================================================================
*/

import type { Bitmap } from "./bitmap.ts";
import { encodeLight, LINEAR_LIGHT } from "./linearLight.ts";
import type { ColorBasis, Region, Sample, Stippling } from "./stippling.ts";

export interface PreviewOptions {
	/** Radius of the dots, in pixels when the whole image is shown */
	dotSizeMultiplier: number;
	/** Part of the image to draw */
	previewWindow: Region;
	/** Draw only the samples of this class, or null to draw them all */
	previewClass: number | null;
}

export const WHOLE_IMAGE: Region = { x: 0, y: 0, width: 1, height: 1 };

/** Draw the samples as dots */
export function drawSamples(
	samples: Iterable<Sample>,
	basis: ColorBasis,
	bmp: Bitmap,
	{ dotSizeMultiplier, previewWindow, previewClass }: PreviewOptions,
): void {
	const { width, height, data } = bmp;
	const { additiveBlending, colors } = basis;
	const radius = dotSizeMultiplier / previewWindow.width;

	data.fill(additiveBlending ? 0 : 255);
	for (let i = 3; i < data.length; i += 4) data[i] = 255;

	/** Lights add up, and inks filter the light that the ones below let through */
	function blend(foreground: number, background: number): number {
		if (foreground === 0) return additiveBlending ? background : 0;
		if (foreground === 255) return additiveBlending ? 255 : background;
		const [a, b] = [LINEAR_LIGHT[foreground], LINEAR_LIGHT[background]];
		return Math.round(encodeLight(additiveBlending ? Math.min(1, a + b) : a * b));
	}

	for (const smp of samples) {
		if (previewClass !== null && smp.c !== previewClass) continue;
		const { r, g, b } = colors[smp.c];
		const centerX = ((smp.x - previewWindow.x) / previewWindow.width) * width;
		const centerY = ((smp.y - previewWindow.y) / previewWindow.height) * height;
		// the pixels with their center in the dot. On average they have the area of the dot, and with it its tone
		const bottom = Math.min(height - 1, Math.floor(centerY + radius - 0.5));
		for (let y = Math.max(0, Math.ceil(centerY - radius - 0.5)); y <= bottom; ++y) {
			const halfWidth = Math.sqrt(radius * radius - (y + 0.5 - centerY) ** 2);
			const right = Math.min(width - 1, Math.floor(centerX + halfWidth - 0.5));
			for (let x = Math.max(0, Math.ceil(centerX - halfWidth - 0.5)); x <= right; ++x) {
				const i = (y * width + x) * 4;
				data[i] = blend(r, data[i]);
				data[i + 1] = blend(g, data[i + 1]);
				data[i + 2] = blend(b, data[i + 2]);
			}
		}
	}
}

/**
 * An image some whole number of times smaller. Each pixel has the average light of the ones it replaces. Browsers average
 * the values of the pixels instead, which makes dots on white look darker than they are.
 */
export function scaleDown({ width, height, data }: Bitmap, factor: number): Bitmap {
	const small = { width: Math.trunc(width / factor), height: Math.trunc(height / factor) };
	const light = new Float32Array(small.width * small.height * 3);
	for (let y = 0; y < small.height * factor; ++y) {
		for (let x = 0; x < small.width * factor; ++x) {
			const from = (y * width + x) * 4;
			const to = (Math.trunc(y / factor) * small.width + Math.trunc(x / factor)) * 3;
			for (let band = 0; band < 3; ++band) light[to + band] += LINEAR_LIGHT[data[from + band]];
		}
	}
	const pixels = new Uint8ClampedArray(small.width * small.height * 4).fill(255);
	light.forEach((sum, i) => (pixels[Math.trunc(i / 3) * 4 + (i % 3)] = encodeLight(sum / (factor * factor))));
	return { ...small, data: pixels };
}

const THUMBNAIL_SIZE = 64;

/** The input image converted to the color basis: how much of each color there is in it */
export function createColorBasisThumbnails(stippling: Stippling): Bitmap[] {
	const { imageWidth, imageHeight, basis, settings } = stippling;
	const scaleFactor = Math.max(4, Math.ceil(Math.min(imageWidth, imageHeight) / THUMBNAIL_SIZE));
	const width = Math.max(1, Math.trunc(imageWidth / scaleFactor));
	const height = Math.max(1, Math.trunc(imageHeight / scaleFactor));

	return basis.colors.map((color, c) => {
		const hdrBitmap = new Float64Array(width * height);
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				const distance = stippling.minDistance(x * scaleFactor, y * scaleFactor, c, c);
				hdrBitmap[y * width + x] = Math.log10(distance / settings.spacing + 1);
			}
		}

		// spread the brightness between the 10th and 90th percentiles, leaving out the pixels
		// without any of the color, where the distance is infinite
		const histogram = hdrBitmap.filter(Number.isFinite).sort();
		const min = histogram[Math.trunc(histogram.length * 0.1)] ?? 0;
		const max = Math.max(histogram[Math.trunc(histogram.length * 0.9)] ?? 0, min + 1e-4);

		const data = new Uint8ClampedArray(width * height * 4);
		hdrBitmap.forEach((value, i) => {
			const b = 1.0 - Math.max(0.0, Math.min(1.0, (value - min) / (max - min)));
			const blend = (value: number) => Math.trunc(basis.additiveBlending ? value * b : 255 - (255 - value) * b);
			data.set([blend(color.r), blend(color.g), blend(color.b)], i * 4);
			data[i * 4 + 3] = 255;
		});
		return { width, height, data };
	});
}
