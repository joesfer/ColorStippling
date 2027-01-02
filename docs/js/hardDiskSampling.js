/*
    ================================================================================
    Copyright (c) 2013, Jose Esteve. http://www.joesfer.com
    This software is released under the MIT license: https://opensource.org/license/mit
    ================================================================================
*/
import { Stippling } from "./stippling.js";
/**
 * Multi-class sampling with hard disks: samples keep their distance from those of
 * their own class, and also, to a lesser extent, from those of the other classes.
 *
 * "Multi-Class Blue Noise Sampling", Li-Yi Wei, SIGGRAPH 2010
 * https://www.liyiwei.org/papers/noise-sig10/, with its source code at https://github.com/1iyiwei/noise
 *
 * As there, the number of samples of each class is proportional to how much of it the image has. That makes the area
 * covered by the dots proportional too, as long as they don't overlap. In two things it's simpler than his program: a
 * new sample only takes into account the distances at its own position, instead of the average with those at the other
 * one, and it makes room for a sample after a few attempts, instead of thousands.
 */
export class HardDiskSampling extends Stippling {
    /** Distance between classes i and j at pixel x, y. See minDistance() for the order of the elements. */
    r;
    constructor(source, basis, settings, random) {
        super(source, basis, settings, random);
        const { amounts, imageWidth, imageHeight, numClasses } = this;
        this.r = new Float32Array(imageWidth * imageHeight * numClasses * numClasses);
        const rDiag = new Array(numClasses).fill(0);
        const spacing = settings.spacing / imageWidth;
        for (let y = 0; y < imageHeight; ++y) {
            for (let x = 0; x < imageWidth; ++x) {
                const p = (y * imageWidth + x) * numClasses;
                for (let c = 0; c < numClasses; ++c)
                    rDiag[c] = spacing / Math.sqrt(amounts[p + c]);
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
    startStippling() {
        const { numClasses, settings } = this;
        const Ni = this.targetSamples(settings.totalSamples);
        const total = Ni.reduce((sum, n) => sum + n, 0);
        /** The average distance within each class. One that is further apart than another can make room among it. */
        const averageDistance = Ni.map((n) => 1 / Math.sqrt(n));
        const ni = new Array(numClasses).fill(0);
        const fillRate = new Array(numClasses).fill(0);
        while (this.grid.numSamples < total && !this.isFull()) {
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
                accepted = !this.isTooClose(s);
            } while (!accepted && numAttempts < settings.retries);
            if (!accepted && this.minDistance(this.pixelX(s), this.pixelY(s), c, c) <= 0.1) { // a larger radius affects too many samples
                // make room for the sample, if the ones in conflict are easier to place
                const conflict = this.getConflictSamples(s, (i) => {
                    const other = this.grid.c[i];
                    return averageDistance[other] < averageDistance[c] && fillRate[other] >= fillRate[c];
                });
                for (const i of conflict ?? []) {
                    ni[this.grid.c[i]]--;
                    this.grid.remove(i);
                }
                accepted = conflict !== null;
            }
            if (accepted) {
                this.addSample(s);
                ni[c]++;
            }
            this.onProgress();
        }
    }
}
