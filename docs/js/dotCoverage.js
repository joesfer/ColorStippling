/**
 * How close dots have to be for them to cover a part of the area.
 *
 * Samples at a distance D from each other are like disks of diameter D that don't overlap. Dart throwing until no more
 * fit packs them so that the disks cover PACKING of the area, whatever D is. So there are 4 PACKING / (pi D^2) samples
 * per unit of area, and the dots drawn on them, of radius a, cover 4 PACKING (a / D)^2 of it as long as they don't
 * overlap either, which is up to a / D = 1/2. At a / D = 1 they cover everything, because no point is at D or more from
 * a sample. In between it depends on how the samples are spread, and the curve is a fit to simulated patterns. It is
 * within 0.01 of them.
 */
export const PACKING = 0.5435;
const FIT_EXPONENT = 2.7;
/** Less than this isn't worth placing any dots for */
const MIN_COVERAGE = 0.0005;
/** Distance between samples for dots to cover a part of the area, from 0 to 1, in radii of the dots */
export function distanceForCoverage(coverage) {
    if (coverage < MIN_COVERAGE)
        return Infinity;
    if (coverage <= PACKING)
        return 1 / Math.sqrt(coverage / (4 * PACKING));
    return 1 / (1 - 0.5 * (Math.max(0, 1 - coverage) / (1 - PACKING)) ** (1 / FIT_EXPONENT));
}
