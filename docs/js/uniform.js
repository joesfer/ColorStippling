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
/**
 * Uniform sampling implementation.
 * This is a naive approach similar to single-class Dart Throwing where
 * only the distance between samples is considered. The class for each
 * sample generated is given by a random probability following the underlying
 * pixel's color density.
 */
export class Uniform extends Stippling {
    source;
    /** Distance between samples at each pixel */
    r;
    constructor(source, basis, settings, random) {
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
    minDistance(x, y, _classi, _classj) {
        return this.r[y * this.imageWidth + x];
    }
    /** Random class, more likely the closer its color is to that of the pixel */
    pickSampleColor(x, y) {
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
    startStippling() {
        const { settings } = this;
        let numSamples = 0;
        do {
            let numAttempts = 0;
            let accepted;
            let s;
            do {
                s = { ...this.randomPosition(), c: 0 };
                s.c = this.pickSampleColor(this.pixelX(s), this.pixelY(s));
                numAttempts++;
                accepted = this.acceptSample(s);
            } while (!accepted && numAttempts < settings.retries);
            if (accepted)
                this.addSample(s); // otherwise the sample is considered lost
            this.onProgress();
        } while (++numSamples < settings.totalSamples);
    }
    acceptSample(s) {
        const radius = this.minDistance(this.pixelX(s), this.pixelY(s), s.c, s.c);
        return !this.someNearbySample(s.x, s.y, radius, () => true);
    }
}
