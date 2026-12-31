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
import { Stippling } from "./stippling.js";
/** Stop after this many samples in a row that couldn't be added without removing as many others */
const MAX_FAILURES = 1000;
/**
 * Multi-class sampling with hard disks: samples keep their distance from those of
 * their own class, and also, to a lesser extent, from those of the other classes.
 *
 * "Multi-Class Blue Noise Sampling", Li-Yi Wei, SIGGRAPH 2010
 */
export class HardDiskSampling extends Stippling {
    /** Distance between classes i and j at pixel x, y. See minDistance() for the order of the elements. */
    r;
    constructor(source, basis, settings, random) {
        super(source, basis, settings, random);
        const { imageWidth, imageHeight, numClasses } = this;
        this.r = new Float64Array(imageWidth * imageHeight * numClasses * numClasses);
        const rDiag = new Array(numClasses).fill(0);
        const pixelSize = 1.0 / imageWidth;
        for (let y = 0; y < imageHeight; ++y) {
            for (let x = 0; x < imageWidth; ++x) {
                const p = (y * imageWidth + x) * 4;
                const colR = source.data[p] / 255;
                const colG = source.data[p + 1] / 255;
                const colB = source.data[p + 2] / 255;
                for (let c = 0; c < numClasses; ++c) {
                    const color = basis.colors[c];
                    let component;
                    if (basis.additiveBlending) {
                        const dR = (color.r / 255) * colR;
                        const dG = (color.g / 255) * colG;
                        const dB = (color.b / 255) * colB;
                        component = 1.0 / Math.max(Number.MIN_VALUE, Math.sqrt(dR * dR + dG * dG + dB * dB));
                    }
                    else {
                        const dR = (1.0 - color.r / 255) * colR;
                        const dG = (1.0 - color.g / 255) * colG;
                        const dB = (1.0 - color.b / 255) * colB;
                        const dist = Math.sqrt(dR * dR + dG * dG + dB * dB);
                        component = 1.0 / Math.max(Number.MIN_VALUE, 1.0 - dist);
                    }
                    rDiag[c] = component * pixelSize * settings.spacing;
                }
                this.buildRMatrix(rDiag, x, y);
            }
        }
    }
    /** Work out the distances between all classes at a pixel from rDiag, the distances within each class */
    buildRMatrix(rDiag, x, y) {
        const n = this.numClasses;
        const start = (y * this.imageWidth + x) * n * n;
        for (let i = 0; i < n; ++i)
            this.r[start + i * n + i] = rDiag[i];
        // Sort the classes into priority groups with decreasing r. A group is the classes with the same r.
        const sorted = rDiag.map((_, i) => i).sort((i, j) => (rDiag[i] === rDiag[j] ? i - j : rDiag[j] - rDiag[i]));
        let D = 0;
        for (let groupStart = 0, groupEnd = 0; groupStart < n; groupStart = groupEnd) {
            while (groupEnd < n && rDiag[sorted[groupEnd]] === rDiag[sorted[groupStart]]) {
                const c_i = sorted[groupEnd++];
                D += 1.0 / (rDiag[c_i] * rDiag[c_i]);
            }
            // the distance from this group to itself and to the groups before it
            for (let k = groupStart; k < groupEnd; ++k) {
                for (let l = 0; l < k; ++l) {
                    const c_i = sorted[k];
                    const c_j = sorted[l];
                    this.r[start + c_i * n + c_j] = this.r[start + c_j * n + c_i] = 1.0 / Math.sqrt(D);
                }
            }
        }
    }
    minDistance(x, y, classi, classj) {
        return this.r[((y * this.imageWidth + x) * this.numClasses + classi) * this.numClasses + classj];
    }
    /** Share out the samples between the classes, in proportion to how many of each the image calls for */
    targetSamples(totalSamples) {
        const { imageWidth, imageHeight, numClasses } = this;
        const crop = this.cropRegion ?? { x: 0, y: 0, width: 1, height: 1 };
        const density = new Array(numClasses).fill(0);
        for (let y = Math.trunc(crop.y * imageHeight); y < (crop.y + crop.height) * imageHeight; ++y) {
            for (let x = Math.trunc(crop.x * imageWidth); x < (crop.x + crop.width) * imageWidth; ++x) {
                for (let c = 0; c < numClasses; ++c)
                    density[c] += 1.0 / this.minDistance(x, y, c, c) ** 2;
            }
        }
        const total = density.reduce((sum, d) => sum + d, 0);
        return density.map((d) => Math.round((totalSamples * d) / total));
    }
    startStippling() {
        const { numClasses, settings } = this;
        const Ni = this.targetSamples(settings.totalSamples);
        const ni = new Array(numClasses).fill(0);
        const fillRate = new Array(numClasses).fill(0);
        let mostSamples = 0;
        let failures = 0;
        do {
            if (this.samples.length > mostSamples) {
                mostSamples = this.samples.length;
                failures = 0;
            }
            else {
                failures++;
            }
            // pick next sample class
            for (let i = 0; i < numClasses; ++i)
                fillRate[i] = Ni[i] > 0 ? ni[i] / Ni[i] : Infinity;
            const c = fillRate.indexOf(Math.min(...fillRate));
            let numAttempts = 0;
            let accepted;
            let s;
            do {
                s = { ...this.randomPosition(), c };
                numAttempts++;
                accepted = this.acceptSample(s);
            } while (!accepted && numAttempts < settings.retries);
            if (accepted) {
                this.addSample(s);
                ni[s.c]++;
            }
            else {
                if (this.minDistance(this.pixelX(s), this.pixelY(s), s.c, s.c) > 0.1)
                    continue; // the conflicting radius affects too many samples
                const conflict = this.getConflictSamples(s);
                if (this.removable(conflict, s, fillRate)) {
                    for (const s_ of conflict) {
                        this.removeSample(s_);
                        ni[s_.c]--;
                    }
                    this.addSample(s);
                    ni[s.c]++;
                }
            }
            this.onProgress();
        } while (this.samples.length < settings.totalSamples && failures < MAX_FAILURES);
    }
    acceptSample(s) {
        const sx = this.pixelX(s);
        const sy = this.pixelY(s);
        let radius = 0;
        for (let c = 0; c < this.numClasses; ++c)
            radius = Math.max(radius, this.minDistance(sx, sy, s.c, c));
        for (const s_ of this.nearbySamples(s.x, s.y, radius)) {
            if (this.distance(s, s_) <= this.minDistance(sx, sy, s.c, s_.c))
                return false;
        }
        return true;
    }
    /** Whether the samples in conflict with a new one can be removed to make room for it */
    removable(conflict, s, fillRate) {
        const r = this.minDistance(this.pixelX(s), this.pixelY(s), s.c, s.c);
        return conflict.every((s_) => this.minDistance(this.pixelX(s_), this.pixelY(s_), s_.c, s_.c) < r && fillRate[s_.c] >= fillRate[s.c]);
    }
}
