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
const HASH_CELLS = 100;
/**
 * Base class from which the stippling methods derive.
 * It wraps common functionality.
 */
export class Stippling {
    samples = [];
    /** Place samples only in this part of the image */
    cropRegion = null;
    /** Called as samples are placed */
    onProgress = () => { };
    settings;
    basis;
    imageWidth;
    imageHeight;
    random;
    /** Samples by their position in a grid of HASH_CELLS x HASH_CELLS */
    sampleHash = Array.from({ length: HASH_CELLS * HASH_CELLS }, () => []);
    /** @param source The image to stipple, already enlarged by settings.imageResizingFactor */
    constructor(source, basis, settings, random) {
        this.imageWidth = source.width;
        this.imageHeight = source.height;
        this.basis = basis;
        this.settings = settings;
        this.random = random;
    }
    get numClasses() {
        return this.basis.colors.length;
    }
    /** Distance between two points, in image widths */
    distance(a, b) {
        const dx = a.x - b.x;
        const dy = (a.y - b.y) * (this.imageHeight / this.imageWidth);
        return Math.sqrt(dx * dx + dy * dy);
    }
    pixelX(s) {
        return Math.trunc(s.x * this.imageWidth);
    }
    pixelY(s) {
        return Math.trunc(s.y * this.imageHeight);
    }
    /** The part of the grid within a distance from a point: its first and last columns and rows */
    cellsWithin(x, y, radius) {
        const cellWidth = 1.0 / HASH_CELLS;
        const cellHeight = (this.imageHeight / this.imageWidth) / HASH_CELLS;
        const cellSpanX = Math.ceil(radius / cellWidth);
        const cellSpanY = Math.ceil(radius / cellHeight);
        const hashX = Math.trunc(x * HASH_CELLS);
        const hashY = Math.trunc(y * HASH_CELLS);
        return {
            left: Math.max(0, hashX - cellSpanX),
            right: Math.min(HASH_CELLS - 1, hashX + cellSpanX),
            top: Math.max(0, hashY - cellSpanY),
            bottom: Math.min(HASH_CELLS - 1, hashY + cellSpanY),
        };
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
    hashCell(s) {
        const hashX = Math.trunc(s.x * HASH_CELLS);
        const hashY = Math.trunc(s.y * HASH_CELLS);
        return this.sampleHash[hashY * HASH_CELLS + hashX];
    }
    addSample(s) {
        this.samples.push(s);
        this.hashCell(s).push(s);
    }
    removeSample(s) {
        this.samples.splice(this.samples.indexOf(s), 1);
        const cell = this.hashCell(s);
        cell.splice(cell.indexOf(s), 1);
    }
    /**
     * Whether any of the samples within a radius meets a condition. It stops at the first one, which matters where the
     * radius is infinite because the image has none of the color: every sample is within it.
     */
    someNearbySample(x, y, radius, condition) {
        const point = { x, y };
        const { left, right, top, bottom } = this.cellsWithin(x, y, radius);
        for (let j = top; j <= bottom; ++j) {
            for (let i = left; i <= right; ++i) {
                for (const s of this.sampleHash[j * HASH_CELLS + i]) {
                    if (this.distance(point, s) <= radius && condition(s))
                        return true;
                }
            }
        }
        return false;
    }
    /** The samples that are too close to a new one */
    getConflictSamples(s) {
        const conflict = [];
        const sx = this.pixelX(s);
        const sy = this.pixelY(s);
        let radius = 0;
        for (let c = 0; c < this.numClasses; ++c)
            radius = Math.max(radius, this.minDistance(sx, sy, s.c, c));
        const { left, right, top, bottom } = this.cellsWithin(s.x, s.y, radius);
        for (let j = top; j <= bottom; ++j) {
            for (let i = left; i <= right; ++i) {
                for (const s_ of this.sampleHash[j * HASH_CELLS + i]) {
                    const radiusS = this.minDistance(sx, sy, s.c, s_.c);
                    const radiusS_ = this.minDistance(this.pixelX(s_), this.pixelY(s_), s_.c, s.c);
                    if (this.distance(s, s_) <= (radiusS + radiusS_) * 0.5)
                        conflict.push(s_);
                }
            }
        }
        return conflict;
    }
}
