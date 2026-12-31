/**
 * All the samples, in a square grid that finds the ones near a point.
 *
 * There can be hundreds of thousands, and placing each one looks at those around it many times. So the samples are kept
 * in arrays of numbers, which are much faster than objects. Each sample is known by its position in those arrays, its
 * number, which never changes.
 */
export class SampleGrid {
    /** Cells along each side of the grid */
    size;
    /** How many samples there are */
    numSamples = 0;
    /** By number of sample */
    x = new Float64Array(1024);
    y = new Float64Array(1024);
    /** Class, or REMOVED */
    c = new Int8Array(1024);
    /** Distance to keep from other samples of the same class */
    radius = new Float64Array(1024);
    /** Another sample in the same cell, or NONE */
    next = new Int32Array(1024);
    /** By cell: one of its samples, or NONE. The rest follow through `next`. */
    first;
    /** How many samples have ever been added */
    count = 0;
    constructor(size) {
        this.size = size;
        this.first = new Int32Array(size * size).fill(NONE);
    }
    add(s, radius) {
        if (this.count === this.x.length)
            this.makeRoom();
        const i = this.count++;
        this.x[i] = s.x;
        this.y[i] = s.y;
        this.c[i] = s.c;
        this.radius[i] = radius;
        const cell = this.cellAt(s.x, s.y);
        this.next[i] = this.first[cell];
        this.first[cell] = i;
        this.numSamples++;
    }
    remove(i) {
        const cell = this.cellAt(this.x[i], this.y[i]);
        if (this.first[cell] === i) {
            this.first[cell] = this.next[i];
        }
        else {
            let previous = this.first[cell];
            while (this.next[previous] !== i)
                previous = this.next[previous];
            this.next[previous] = this.next[i];
        }
        this.c[i] = REMOVED;
        this.numSamples--;
    }
    isRemoved(i) {
        return this.c[i] === REMOVED;
    }
    /** The samples in the order in which they were added, as numbers: x, y and class of each, one after the other */
    toNumbers() {
        const numbers = new Float64Array(this.numSamples * 3);
        let n = 0;
        for (let i = 0; i < this.count; ++i) {
            if (this.isRemoved(i))
                continue;
            numbers[n++] = this.x[i];
            numbers[n++] = this.y[i];
            numbers[n++] = this.c[i];
        }
        return numbers;
    }
    /**
     * Finds a sample that meets a condition, in an area of the grid around a point. It goes from the point outwards, in
     * square rings, as the condition is usually met by one of the closest samples.
     * @returns the number of the sample, or NONE
     */
    find(x, y, { left, right, top, bottom }, condition) {
        const centerX = Math.trunc(x * this.size);
        const centerY = Math.trunc(y * this.size);
        const numRings = Math.max(centerX - left, right - centerX, centerY - top, bottom - centerY);
        for (let ring = 0; ring <= numRings; ++ring) {
            const ringTop = centerY - ring;
            const ringBottom = centerY + ring;
            for (let row = Math.max(top, ringTop); row <= Math.min(bottom, ringBottom); ++row) {
                // the whole row at the top and bottom of the ring, and only the two ends of the ones between them
                const step = row === ringTop || row === ringBottom ? 1 : 2 * ring;
                for (let column = centerX - ring; column <= centerX + ring; column += step) {
                    if (column < left || column > right)
                        continue;
                    for (let i = this.first[row * this.size + column]; i !== NONE; i = this.next[i]) {
                        if (condition(i))
                            return i;
                    }
                }
            }
        }
        return NONE;
    }
    cellAt(x, y) {
        return Math.trunc(y * this.size) * this.size + Math.trunc(x * this.size);
    }
    makeRoom() {
        const length = this.count * 2;
        const { x, y, c, radius, next } = this;
        (this.x = new Float64Array(length)).set(x);
        (this.y = new Float64Array(length)).set(y);
        (this.c = new Int8Array(length)).set(c);
        (this.radius = new Float64Array(length)).set(radius);
        (this.next = new Int32Array(length)).set(next);
    }
}
export const NONE = -1;
const REMOVED = -1;
