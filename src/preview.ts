/*
	================================================================================
	Copyright (c) 2013, Jose Esteve. http://www.joesfer.com
	All rights reserved.

	Redistribution and use in source and binary forms, with or without modification,
	are permitted provided that the following conditions are met:

	* Redistributions of source code must retain the above copyright notice, this
	  list of conditions and the following disclaimer.

	* Redistributions in binary form must reproduce the above copyright notice,
	  this list of conditions and the following disclaimer in the documentation
	  and/or other materials provided with the distribution.

	* Neither the name of the organization nor the names of its contributors may
	  be used to endorse or promote products derived from this software without
	  specific prior written permission.

	THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
	ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
	WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
	DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR
	ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
	(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
	LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
	ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
	(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
	SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
	================================================================================
*/

import type { Bitmap } from "./bitmap.ts";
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
	const radius = (1.0 / previewWindow.width) * dotSizeMultiplier;
	const brushSize = Math.trunc(2 * radius);
	const center = Math.trunc(brushSize / 2);

	data.fill(additiveBlending ? 0 : 255);
	for (let i = 3; i < data.length; i += 4) data[i] = 255;

	/** Lights add up, and inks filter the light that the ones below let through */
	const blend = (foreground: number, background: number) =>
		additiveBlending ? Math.min(255, foreground + background) : Math.trunc((foreground * background) / 255);

	function drawPixel(x: number, y: number, c: number): void {
		if (x < 0 || x >= width || y < 0 || y >= height) return;
		const i = (y * width + x) * 4;
		data[i] = blend(colors[c].r, data[i]);
		data[i + 1] = blend(colors[c].g, data[i + 1]);
		data[i + 2] = blend(colors[c].b, data[i + 2]);
	}

	for (const smp of samples) {
		if (previewClass !== null && smp.c !== previewClass) continue;
		if (smp.x < previewWindow.x || smp.x >= previewWindow.x + previewWindow.width) continue;
		if (smp.y < previewWindow.y || smp.y >= previewWindow.y + previewWindow.height) continue;

		const x = Math.trunc(((smp.x - previewWindow.x) / previewWindow.width) * width);
		const y = Math.trunc(((smp.y - previewWindow.y) / previewWindow.height) * height);
		if (brushSize <= 1) {
			drawPixel(x, y, smp.c);
			continue;
		}
		for (let dy = -center; dy < brushSize - center; ++dy) {
			for (let dx = -center; dx < brushSize - center; ++dx) {
				if (dx * dx + dy * dy <= radius * radius) drawPixel(x + dx, y + dy, smp.c);
			}
		}
	}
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
