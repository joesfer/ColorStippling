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
 * sample generated is given by a random probability following how much
 * of each color the underlying pixel has.
 *
 * It places as many samples of each class as HardDiskSampling with the same spacing.
 */
export class Uniform extends Stippling {
	/** Distance between samples at each pixel */
	private r: Float64Array;

	constructor(source: Bitmap, basis: ColorBasis, settings: StipplingSettings, random: Random) {
		super(source, basis, settings, random);

		const { amounts, numClasses, imageWidth, imageHeight } = this;
		this.r = new Float64Array(imageWidth * imageHeight);
		for (let i = 0; i < this.r.length; ++i) {
			let total = 0;
			for (let c = 0; c < numClasses; ++c) total += amounts[i * numClasses + c];
			this.r[i] = settings.spacing / (imageWidth * Math.sqrt(total));
		}
	}

	override minDistance(x: number, y: number, _classi: number, _classj: number): number {
		return this.r[y * this.imageWidth + x];
	}

	/** Random class, more likely the more there is of its color in the pixel */
	private pickSampleColor(x: number, y: number): number {
		const p = (y * this.imageWidth + x) * this.numClasses;
		let total = 0;
		const cumulative = Array.from(this.amounts.subarray(p, p + this.numClasses), (amount) => (total += amount));
		const rnd = this.random.nextDouble() * total;
		return Math.max(0, cumulative.findIndex((amount) => rnd < amount));
	}

	override startStippling(): void {
		const { settings } = this;
		const total = this.targetSamples(settings.totalSamples).reduce((sum, n) => sum + n, 0);
		while (this.grid.numSamples < total && !this.isFull()) {
			const s: Sample = { ...this.randomPosition(), c: 0 };
			if (!this.isTooClose(s)) { // the distance is the same whatever its class
				s.c = this.pickSampleColor(this.pixelX(s), this.pixelY(s));
				this.addSample(s);
			}
			this.onProgress();
		}
	}
}
