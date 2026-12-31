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
import { NONE, SampleGrid } from "./sampleGrid.js";
/** Positions are picked, and the samples nearby looked for, by the cells of a grid of HASH_CELLS x HASH_CELLS */
const HASH_CELLS = 100;
/** The samples are kept in smaller cells, which these many times fit across a cell. It has to be a power of two. */
const SUBDIVISIONS = 4;
/**
 * The image is full when trying this many samples more... The number has to be large because it doesn't grow steadily:
 * the hard disk method sometimes removes many samples at once, to make room for one in a lighter area.
 */
const FULL_TRIES = 100000;
/** ...increases the number of samples by less than this part of it */
const FULL_INCREASE = 0.08;
/**
 * Base class from which the stippling methods derive.
 * It wraps common functionality.
 */
export class Stippling {
    /** Place samples only in this part of the image */
    cropRegion = null;
    /** Called as samples are placed */
    onProgress = () => { };
    settings;
    basis;
    imageWidth;
    imageHeight;
    random;
    grid = new SampleGrid(HASH_CELLS * SUBDIVISIONS);
    /**
     * The sample that was last in the way of a new one, for each cell and class. It's likely to be in the way of the next
     * one too, above all in light areas, where a single dot rules out a large space.
     */
    lastInTheWay;
    /** For isFull(): the samples tried since the last time it counted them, and how many there were then */
    numTries = 0;
    numSamplesBefore = 0;
    /** @param source The image to stipple, already enlarged by settings.imageResizingFactor */
    constructor(source, basis, settings, random) {
        this.imageWidth = source.width;
        this.imageHeight = source.height;
        this.basis = basis;
        this.settings = settings;
        this.random = random;
        this.lastInTheWay = new Int32Array(HASH_CELLS * HASH_CELLS * basis.colors.length).fill(NONE);
    }
    get samples() {
        return this.grid.toArray();
    }
    get numClasses() {
        return this.basis.colors.length;
    }
    pixelX(s) {
        return Math.trunc(s.x * this.imageWidth);
    }
    pixelY(s) {
        return Math.trunc(s.y * this.imageHeight);
    }
    /** Random position for a new sample */
    randomPosition() {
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
    addSample(s) {
        this.grid.add(s, this.minDistance(this.pixelX(s), this.pixelY(s), s.c, s.c));
    }
    /** Whether to stop because hardly any more samples fit. To be called once for each new sample, placed or not. */
    isFull() {
        if (++this.numTries < FULL_TRIES)
            return false;
        const increase = this.grid.numSamples - this.numSamplesBefore;
        this.numTries = 0;
        this.numSamplesBefore = this.grid.numSamples;
        return increase <= this.grid.numSamples * FULL_INCREASE;
    }
    /**
     * Whether there is a sample too close to a new one, which only takes into account the distances at the new one.
     * It misses those in the cells to the right and below: the original code didn't look there.
     */
    isTooClose(s) {
        const { grid } = this;
        const { x, y, c } = s;
        const sx = this.pixelX(s);
        const sy = this.pixelY(s);
        const hashX = Math.trunc(x * HASH_CELLS);
        const hashY = Math.trunc(y * HASH_CELLS);
        const isInTheWay = (i) => {
            const dx = x - grid.x[i];
            const dy = y - grid.y[i];
            return Math.sqrt(dx * dx + dy * dy) <= this.minDistance(sx, sy, c, grid.c[i]);
        };
        const slot = (hashY * HASH_CELLS + hashX) * this.numClasses + c;
        const last = this.lastInTheWay[slot];
        if (last !== NONE && !grid.isRemoved(last) && isInTheWay(last) &&
            grid.x[last] * HASH_CELLS < hashX + 1 && grid.y[last] * HASH_CELLS < hashY + 1)
            return true;
        const radius = this.maxDistance(sx, sy, c);
        const area = {
            left: Math.trunc(Math.max(0, x - radius) * grid.size),
            right: Math.min(Math.trunc((x + radius) * grid.size), (hashX + 1) * SUBDIVISIONS - 1),
            top: Math.trunc(Math.max(0, y - radius) * grid.size),
            bottom: Math.min(Math.trunc((y + radius) * grid.size), (hashY + 1) * SUBDIVISIONS - 1),
        };
        const found = grid.find(x, y, area, isInTheWay);
        if (found !== NONE)
            this.lastInTheWay[slot] = found;
        return found !== NONE;
    }
    /**
     * The samples that conflict with a new one, taking into account the distances at both.
     * @returns null as soon as it finds one that can't be removed
     */
    getConflictSamples(s, isRemovable) {
        const { grid } = this;
        const { x, y, c } = s;
        const sx = this.pixelX(s);
        const sy = this.pixelY(s);
        const hashX = Math.trunc(x * HASH_CELLS);
        const hashY = Math.trunc(y * HASH_CELLS);
        const cellSpan = Math.ceil(this.maxDistance(sx, sy, c) * HASH_CELLS);
        const area = {
            left: Math.max(0, hashX - cellSpan) * SUBDIVISIONS,
            right: Math.min(HASH_CELLS, hashX + cellSpan + 1) * SUBDIVISIONS - 1,
            top: Math.max(0, hashY - cellSpan) * SUBDIVISIONS,
            bottom: Math.min(HASH_CELLS, hashY + cellSpan + 1) * SUBDIVISIONS - 1,
        };
        const conflict = [];
        const conflicts = (i) => {
            const dx = x - grid.x[i];
            const dy = y - grid.y[i];
            const d = Math.sqrt(dx * dx + dy * dy);
            const radiusS = this.minDistance(sx, sy, c, grid.c[i]);
            // the distance between classes is never larger than within each, which is quicker to get
            if (d > (radiusS + grid.radius[i]) * 0.5)
                return false;
            const pixelX = Math.trunc(grid.x[i] * this.imageWidth);
            const pixelY = Math.trunc(grid.y[i] * this.imageHeight);
            return d <= (radiusS + this.minDistance(pixelX, pixelY, grid.c[i], c)) * 0.5;
        };
        const blocking = grid.find(x, y, area, (i) => {
            if (!conflicts(i))
                return false;
            conflict.push(i);
            return !isRemovable(i);
        });
        return blocking === NONE ? conflict : null;
    }
    /** The largest of the distances to keep from the samples of each class */
    maxDistance(x, y, c) {
        let radius = 0;
        for (let c_ = 0; c_ < this.numClasses; ++c_)
            radius = Math.max(radius, this.minDistance(x, y, c, c_));
        return radius;
    }
}
