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
import type { Random } from "./random.ts";
import { NONE, SampleGrid, type Cells } from "./sampleGrid.ts";

export interface Color {
	name: string;
	r: number;
	g: number;
	b: number;
}

/** The colours of the dots, one for each class of samples */
export interface ColorBasis {
	/** true for lights over a black background, false for inks over white paper */
	additiveBlending: boolean;
	colors: Color[];
}

export interface StipplingSettings {
	/**
	 * Factor of enlargement of the output image. Stippling points will be further apart than the source pixels, so you
	 * may need a larger output canvas to represent the same perceived color density.
	 */
	imageResizingFactor: number;
	/** Number of stippling samples to place. There will be fewer if the image fills up before. */
	totalSamples: number;
	/** Distance between samples, in pixels of the image, where it has the most of their color */
	spacing: number;
	/** Number of attempts for random placing of each new sample before we give up and force it by removing existing samples */
	retries: number;
}

/**
 * A dot. Coordinates go from 0 to 1 across the image, and from 0 to 1 down it.
 * Distances are measured in image widths in both directions, see distance().
 */
export interface Sample {
	x: number;
	y: number;
	/** class: the position of the dot's color in the basis */
	c: number;
}

export function toSamples(numbers: Float64Array): Sample[] {
	const samples: Sample[] = [];
	for (let i = 0; i < numbers.length; i += 3) samples.push({ x: numbers[i], y: numbers[i + 1], c: numbers[i + 2] });
	return samples;
}

/** Part of the image, in the same coordinates as the samples */
export interface Region {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** Positions are picked, and the samples nearby looked for, by the cells of a grid of HASH_CELLS x HASH_CELLS */
const HASH_CELLS = 100;
/** The samples are kept in smaller cells, which these many times fit across a cell. It has to be a power of two. */
const SUBDIVISIONS = 4;

/**
 * The image is full when trying this many samples more... The number has to be large because it doesn't grow steadily:
 * the hard disk method sometimes removes many samples at once, to make room for one in a lighter area.
 */
const FULL_TRIES = 100000;
/** ...increases the number of samples by less than this part of it... */
const FULL_INCREASE = 0.1;
/** ...and by less than this part of the tries. Otherwise, with over a million samples it would always look full. */
const FULL_ACCEPTANCE = 0.6;

/**
 * Base class from which the stippling methods derive.
 * It wraps common functionality.
 */
export abstract class Stippling {
	/** Place samples only in this part of the image */
	cropRegion: Region | null = null;
	/** Called as samples are placed */
	onProgress: () => void = () => {};

	readonly settings: StipplingSettings;
	readonly basis: ColorBasis;
	readonly imageWidth: number;
	readonly imageHeight: number;
	/** Height of the image in widths, the unit of the distances */
	readonly aspect: number;
	protected readonly random: Random;

	protected readonly grid = new SampleGrid(HASH_CELLS * SUBDIVISIONS);
	/**
	 * The sample that was last in the way of a new one, for each cell and class. It's likely to be in the way of the next
	 * one too, above all in light areas, where a single dot rules out a large space.
	 */
	private lastInTheWay: Int32Array;
	/** For isFull(): the samples tried since the last time it counted them, and how many there were then */
	private numTries = 0;
	private numSamplesBefore = 0;

	/** @param source The image to stipple, already enlarged by settings.imageResizingFactor */
	constructor(source: Bitmap, basis: ColorBasis, settings: StipplingSettings, random: Random) {
		this.imageWidth = source.width;
		this.imageHeight = source.height;
		this.aspect = source.height / source.width;
		this.basis = basis;
		this.settings = settings;
		this.random = random;
		this.lastInTheWay = new Int32Array(HASH_CELLS * HASH_CELLS * basis.colors.length).fill(NONE);
	}

	/** Place the samples */
	abstract startStippling(): void;
	/**
	 * Distance to keep between samples of two classes, at the given pixel. It is never larger between different classes
	 * than within each one of them.
	 */
	abstract minDistance(x: number, y: number, classi: number, classj: number): number;

	get samples(): Sample[] {
		return toSamples(this.samplesAsNumbers());
	}

	/** x, y and class of each sample, one after the other. With many samples it's much faster than a list of objects. */
	samplesAsNumbers(): Float64Array<ArrayBuffer> {
		return this.grid.toNumbers();
	}

	get numClasses(): number {
		return this.basis.colors.length;
	}

	/** Distance to a sample of the grid, in image widths */
	private distance(s: Sample, i: number): number {
		const dx = s.x - this.grid.x[i];
		const dy = (s.y - this.grid.y[i]) * this.aspect;
		return Math.sqrt(dx * dx + dy * dy);
	}

	protected pixelX(s: Sample): number {
		return Math.trunc(s.x * this.imageWidth);
	}
	protected pixelY(s: Sample): number {
		return Math.trunc(s.y * this.imageHeight);
	}

	/** Random position for a new sample */
	protected randomPosition(): { x: number; y: number } {
		const { random, cropRegion } = this;
		if (cropRegion) {
			const x = random.nextDouble() * cropRegion.width + cropRegion.x;
			const y = random.nextDouble() * cropRegion.height + cropRegion.y;
			return { x, y };
		}
		const cellX = random.next(HASH_CELLS) / HASH_CELLS;
		const cellY = random.next(HASH_CELLS) / HASH_CELLS;
		const x = cellX + random.nextDouble() / HASH_CELLS;
		const y = cellY + random.nextDouble() / HASH_CELLS;
		return { x, y };
	}

	protected addSample(s: Sample): void {
		this.grid.add(s, this.minDistance(this.pixelX(s), this.pixelY(s), s.c, s.c));
	}

	/** Whether to stop because hardly any more samples fit. To be called once for each new sample, placed or not. */
	protected isFull(): boolean {
		if (++this.numTries < FULL_TRIES) return false;
		const increase = this.grid.numSamples - this.numSamplesBefore;
		this.numTries = 0;
		this.numSamplesBefore = this.grid.numSamples;
		return increase <= this.grid.numSamples * FULL_INCREASE && increase < FULL_TRIES * FULL_ACCEPTANCE;
	}

	/** The part of the grid within a distance from a point, in image widths */
	private cellsWithin({ x, y }: Sample, radius: number): Cells {
		const { size } = this.grid;
		const radiusY = radius / this.aspect; // as a part of the height, like y
		return {
			left: Math.trunc(Math.max(0, x - radius) * size),
			right: Math.min(Math.trunc((x + radius) * size), size - 1),
			top: Math.trunc(Math.max(0, y - radiusY) * size),
			bottom: Math.min(Math.trunc((y + radiusY) * size), size - 1),
		};
	}

	/** Whether there is a sample too close to a new one, which only takes into account the distances at the new one */
	protected isTooClose(s: Sample): boolean {
		const { grid } = this;
		const sx = this.pixelX(s);
		const sy = this.pixelY(s);
		const isInTheWay = (i: number) => this.distance(s, i) <= this.minDistance(sx, sy, s.c, grid.c[i]);

		const slot = (Math.trunc(s.y * HASH_CELLS) * HASH_CELLS + Math.trunc(s.x * HASH_CELLS)) * this.numClasses + s.c;
		const last = this.lastInTheWay[slot];
		if (last !== NONE && !grid.isRemoved(last) && isInTheWay(last)) return true;

		const found = grid.find(s.x, s.y, this.cellsWithin(s, this.minDistance(sx, sy, s.c, s.c)), isInTheWay);
		if (found !== NONE) this.lastInTheWay[slot] = found;
		return found !== NONE;
	}

	/**
	 * The samples that conflict with a new one, taking into account the distances at both.
	 * @returns null as soon as it finds one that can't be removed
	 */
	protected getConflictSamples(s: Sample, isRemovable: (i: number) => boolean): number[] | null {
		const { grid } = this;
		const sx = this.pixelX(s);
		const sy = this.pixelY(s);
		const radius = this.minDistance(sx, sy, s.c, s.c);
		const cellSpanX = Math.ceil(radius * HASH_CELLS);
		const cellSpanY = Math.ceil(radius * HASH_CELLS / this.aspect);
		const hashX = Math.trunc(s.x * HASH_CELLS);
		const hashY = Math.trunc(s.y * HASH_CELLS);
		const area: Cells = {
			left: Math.max(0, hashX - cellSpanX) * SUBDIVISIONS,
			right: Math.min(HASH_CELLS, hashX + cellSpanX + 1) * SUBDIVISIONS - 1,
			top: Math.max(0, hashY - cellSpanY) * SUBDIVISIONS,
			bottom: Math.min(HASH_CELLS, hashY + cellSpanY + 1) * SUBDIVISIONS - 1,
		};

		const conflict: number[] = [];
		const conflicts = (i: number) => {
			const d = this.distance(s, i);
			const radiusS = this.minDistance(sx, sy, s.c, grid.c[i]);
			// minDistance() from the other sample can't be larger than this, which is quicker to get
			if (d > (radiusS + grid.radius[i]) * 0.5) return false;
			const pixelX = Math.trunc(grid.x[i] * this.imageWidth);
			const pixelY = Math.trunc(grid.y[i] * this.imageHeight);
			return d <= (radiusS + this.minDistance(pixelX, pixelY, grid.c[i], s.c)) * 0.5;
		};
		const blocking = grid.find(s.x, s.y, area, (i) => {
			if (!conflicts(i)) return false;
			conflict.push(i);
			return !isRemovable(i);
		});
		return blocking === NONE ? conflict : null;
	}
}
