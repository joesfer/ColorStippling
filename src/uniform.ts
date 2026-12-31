/*
	================================================================================
	Copyright (c) 2013, Jose Esteve. http://www.joesfer.com
	This software is released under the MIT license: https://opensource.org/license/mit
	================================================================================
*/

import type { Bitmap } from "./bitmap.ts";
import type { Random } from "./random.ts";
import { Stippling, type ColorBasis, type Sample, type StipplingSettings } from "./stippling.ts";

/**
 * Uniform sampling implementation.
 * This is a naive approach similar to single-class Dart Throwing where
 * only the distance between samples is considered. The class for each
 * sample generated is given by a random probability following the underlying
 * pixel's color density.
 */
export class Uniform extends Stippling {
	private source: Bitmap;
	/** Distance between samples at each pixel */
	private r: Float64Array;

	constructor(source: Bitmap, basis: ColorBasis, settings: StipplingSettings, random: Random) {
		super(source, basis, settings, random);
		this.source = source;

		const { imageWidth, imageHeight } = this;
		this.r = new Float64Array(imageWidth * imageHeight);
		const pixelSize = 1.0 / imageWidth;

		for (let i = 0; i < imageWidth * imageHeight; ++i) {
			const dR = source.data[i * 4] / 255;
			const dG = source.data[i * 4 + 1] / 255;
			const dB = source.data[i * 4 + 2] / 255;
			const dist = Math.sqrt(dR * dR + dG * dG + dB * dB);
			const component = 1.0 / Math.max(0.0001, basis.additiveBlending ? dist : Math.sqrt(3) - dist);
			this.r[i] = component * pixelSize * settings.spacing;
		}
	}

	override minDistance(x: number, y: number, _classi: number, _classj: number): number {
		return this.r[y * this.imageWidth + x];
	}

	/** Random class, more likely the closer its color is to that of the pixel */
	private pickSampleColor(x: number, y: number): number {
		const p = (y * this.imageWidth + x) * 4;
		const [colR, colG, colB] = this.source.data.subarray(p, p + 3);
		const distance = this.basis.colors.map((color) => {
			const dR = color.r / 255 - colR / 255;
			const dG = color.g / 255 - colG / 255;
			const dB = color.b / 255 - colB / 255;
			return Math.max(0.0001, Math.sqrt(dR * dR + dG * dG + dB * dB));
		});
		const M = distance.reduce((sum, d) => sum + d, 0);
		let total = 0;
		const cumulative = distance.map((d) => (total += M / d));
		const rnd = this.random.nextDouble() * total;
		return cumulative.findIndex((d) => rnd <= d);
	}

	override startStippling(): void {
		const { settings } = this;
		do {
			let numAttempts = 0;
			let s: Sample;
			do {
				s = { ...this.randomPosition(), c: 0 };
				s.c = this.pickSampleColor(this.pixelX(s), this.pixelY(s));
				numAttempts++;
			} while (numAttempts < settings.retries && this.isTooClose(s));

			if (numAttempts < settings.retries) this.addSample(s); // otherwise the sample is considered lost

			this.onProgress();
		} while (this.grid.numSamples <= settings.totalSamples && !this.isFull()); // one more than asked for, like the original code
	}
}
