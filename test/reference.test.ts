// Compares the results with the recorded ones. See reference/README.md
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Bitmap } from "../src/bitmap.ts";
import { COLOR_BASES } from "../src/colorBases.ts";
import { toXml } from "../src/dataFile.ts";
import { HardDiskSampling } from "../src/hardDiskSampling.ts";
import { createColorBasisThumbnails, drawSamples, WHOLE_IMAGE } from "../src/preview.ts";
import { Random } from "../src/random.ts";
import type { Region, Sample } from "../src/stippling.ts";
import { Uniform } from "../src/uniform.ts";

const fixture = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url));

function readPpm(name: string): Bitmap {
	const file = fixture(name);
	const [, width, height] = file.toString("latin1").match(/^P6\s(\d+)\s(\d+)\s255\s/)!.map(Number);
	const bmp = emptyBitmap(width, height);
	const pixels = file.subarray(file.length - width * height * 3);
	for (let i = 0; i < width * height; i++) {
		bmp.data.set(pixels.subarray(i * 3, i * 3 + 3), i * 4);
		bmp.data[i * 4 + 3] = 255;
	}
	return bmp;
}

const emptyBitmap = (width: number, height: number): Bitmap =>
	({ width, height, data: new Uint8ClampedArray(width * height * 4) });

function readSamples(name: string): Sample[] {
	return fixture(name).toString().trim().split(/\r?\n/).map((line) => {
		const [x, y, c] = line.split(" ").map(Number);
		return { x, y, c };
	});
}

/**
 * The samples in fixed_*.txt were recorded when runs ended sooner: the hard disk method after 1000 samples in a row that
 * didn't increase the total, and the uniform one after trying as many samples as asked for. This ends them there again.
 */
function endingAsRecorded(Method: typeof HardDiskSampling | typeof Uniform) {
	return class extends (Method as typeof HardDiskSampling) {
		mostSamples = 0;
		failures = 1;
		tries = 0;
		override isFull(): boolean {
			if (Method === Uniform) return ++this.tries >= this.settings.totalSamples;
			if (this.failures >= 1000) return true;
			if (this.grid.numSamples > this.mostSamples) {
				this.mostSamples = this.grid.numSamples;
				this.failures = 0;
			} else {
				this.failures++;
			}
			return false;
		}
	};
}

function stipple(Method: typeof HardDiskSampling | typeof Uniform, image: string, basis: string,
	totalSamples: number, spacing: number, cropRegion: Region | null = null) {
	const settings = { imageResizingFactor: 1, totalSamples, spacing, retries: 30 };
	const stippling = new (endingAsRecorded(Method))(readPpm(image), COLOR_BASES[basis], settings, new Random(1234));
	stippling.cropRegion = cropRegion;
	stippling.startStippling();
	return stippling;
}

const CROP: Region = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 };

test("Hard disk sampling places the recorded samples: CMYK, portrait image", () => {
	const { samples } = stipple(HardDiskSampling, "portrait.ppm", "cmyk", 2000, 2.4);
	assert.deepEqual(samples, readSamples("fixed_harddisk_cmyk.txt"));
});

test("Hard disk sampling places the recorded samples: RGB, landscape image", () => {
	const { samples } = stipple(HardDiskSampling, "landscape.ppm", "rgb", 900, 2.2);
	assert.deepEqual(samples, readSamples("fixed_harddisk_rgb.txt"));
});

test("Hard disk sampling places the recorded samples: crop region", () => {
	const { samples } = stipple(HardDiskSampling, "portrait.ppm", "cmyk", 700, 2, CROP);
	assert.deepEqual(samples, readSamples("fixed_harddisk_crop.txt"));
});

test("Uniform sampling places the recorded samples: CMYK, portrait image", () => {
	const { samples } = stipple(Uniform, "portrait.ppm", "cmyk", 2500, 1.5);
	assert.deepEqual(samples, readSamples("fixed_uniform_cmyk.txt"));
});

test("Uniform sampling places the recorded samples: RGB, landscape image, crop region", () => {
	const { samples } = stipple(Uniform, "landscape.ppm", "rgb", 600, 1.5, CROP);
	assert.deepEqual(samples, readSamples("fixed_uniform_rgb_crop.txt"));
});

for (const Method of [HardDiskSampling, Uniform]) {
	test(`${Method.name} stops when the image is full, even if a color doesn't fit anywhere`, () => {
		const halfWhite = readPpm("portrait.ppm");
		halfWhite.data.fill(255, halfWhite.data.length / 2);
		const white = emptyBitmap(20, 30);
		white.data.fill(255);
		const settings = { imageResizingFactor: 1, totalSamples: 1e6, spacing: 4, retries: 30 };
		for (const [image, cropRegion] of [[halfWhite, null], [halfWhite, CROP], [white, null]] as const) {
			const stippling = new Method(image, COLOR_BASES.cmyk, settings, new Random(1234));
			stippling.cropRegion = cropRegion;
			stippling.startStippling();
			assert.ok(stippling.samples.length < settings.totalSamples);
		}
	});
}

for (const basis of ["cmyk", "rgb"]) {
	test(`Samples are drawn as recorded: ${basis}`, () => {
		const samples = readSamples(`harddisk_${basis}.txt`);
		const { width, height } = readPpm(basis === "cmyk" ? "portrait.ppm" : "landscape.ppm");
		const all = emptyBitmap(width, height);
		drawSamples(samples, COLOR_BASES[basis], all, { dotSizeMultiplier: 1.5, previewWindow: WHOLE_IMAGE, previewClass: null });
		assert.deepEqual(all, readPpm(`harddisk_${basis}.ppm`));

		const expected = readPpm(`harddisk_${basis}_zoom.ppm`);
		const zoomed = emptyBitmap(expected.width, expected.height);
		const previewWindow = { x: 0.25, y: 0.3, width: 0.4, height: 0.4 };
		drawSamples(samples, COLOR_BASES[basis], zoomed, { dotSizeMultiplier: 1.5, previewWindow, previewClass: 1 });
		assert.deepEqual(zoomed, expected);
	});
}

test("The input image is converted to the color basis as recorded", () => {
	const thumbnails = createColorBasisThumbnails(stipple(HardDiskSampling, "landscape.ppm", "rgb", 3, 2.2));
	thumbnails.forEach((thumbnail, i) => assert.deepEqual(thumbnail, readPpm(`harddisk_rgb_input${i}.ppm`)));
});

test("The XML file has the recorded structure and values", () => {
	const samples = readSamples("harddisk_cmyk.txt").slice(0, 3);
	const settings = {
		sourceFile: "portrait.ppm", imageResizingFactor: 1, totalSamples: 2000, spacing: 2.4, retries: 30, dotSizeMultiplier: 1.5,
	};
	const expected = fixture("harddisk_cmyk.xml").toString()
		.replace(/\r/g, "")
		.replace(/ *<(OutputImageFile|OutputDataFile|UpdateFrequency).*\n/g, "") // settings that the page doesn't have
		.replace(/\d+\.\d+(?=<)/g, (number) => String(Number(number))); // it wrote more decimals than needed
	assert.equal(toXml(samples, COLOR_BASES.cmyk, settings).trim(), expected.trim());
});
