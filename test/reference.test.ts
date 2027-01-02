// Compares the results with the recorded ones, and checks what the methods promise. See reference/README.md
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import type { Bitmap } from "../src/bitmap.ts";
import { COLOR_BASES } from "../src/colorBases.ts";
import { toXml } from "../src/dataFile.ts";
import { HardDiskSampling } from "../src/hardDiskSampling.ts";
import { createColorBasisThumbnails, drawSamples, scaleDown, WHOLE_IMAGE } from "../src/preview.ts";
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

/** With RECORD=1 in the environment, it records them instead */
function compareWithRecorded(samples: Sample[], name: string): void {
	if (process.env.RECORD) {
		const lines = samples.map(({ x, y, c }) => `${x} ${y} ${c}\n`);
		writeFileSync(new URL(`fixtures/${name}`, import.meta.url), lines.join(""));
	}
	assert.deepEqual(samples, readSamples(name));
}

function stipple(Method: typeof HardDiskSampling | typeof Uniform, image: string, basis: string,
	totalSamples: number, spacing: number, cropRegion: Region | null = null) {
	const settings = { imageResizingFactor: 1, totalSamples, spacing, retries: 30 };
	const stippling = new Method(readPpm(image), COLOR_BASES[basis], settings, new Random(1234));
	stippling.cropRegion = cropRegion;
	stippling.startStippling();
	return stippling;
}

const CROP: Region = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 };

test("Hard disk sampling places the recorded samples: CMYK, portrait image", () => {
	const { samples } = stipple(HardDiskSampling, "portrait.ppm", "cmyk", 2000, 2.4);
	compareWithRecorded(samples, "run_harddisk_cmyk.txt");
});

test("Hard disk sampling places the recorded samples: RGB, landscape image", () => {
	const { samples } = stipple(HardDiskSampling, "landscape.ppm", "rgb", 900, 2.2);
	compareWithRecorded(samples, "run_harddisk_rgb.txt");
});

test("Hard disk sampling places the recorded samples: crop region", () => {
	const { samples } = stipple(HardDiskSampling, "portrait.ppm", "cmyk", 700, 2, CROP);
	compareWithRecorded(samples, "run_harddisk_crop.txt");
});

test("Uniform sampling places the recorded samples: CMYK, portrait image", () => {
	const { samples } = stipple(Uniform, "portrait.ppm", "cmyk", 2500, 1.5);
	compareWithRecorded(samples, "run_uniform_cmyk.txt");
});

test("Uniform sampling places the recorded samples: RGB, landscape image, crop region", () => {
	const { samples } = stipple(Uniform, "landscape.ppm", "rgb", 600, 1.5, CROP);
	compareWithRecorded(samples, "run_uniform_rgb_crop.txt");
});

/** An image with a color in each half: on the left and right */
function twoColors(width: number, height: number, left: number[], right: number[]): Bitmap {
	const image = emptyBitmap(width, height);
	for (let i = 0; i < width * height; i++) image.data.set([...(i % width < width / 2 ? left : right), 255], i * 4);
	return image;
}
const flat = (width: number, height: number, color: number[]) => twoColors(width, height, color, color);

for (const Method of [HardDiskSampling, Uniform]) {
	for (const [image, basis] of [["portrait.ppm", "cmyk"], ["landscape.ppm", "rgb"]]) {
		test(`${Method.name} keeps the distances in all directions: ${image}`, () => {
			const stippling = stipple(Method, image, basis, 1e6, 3);
			const { samples, imageWidth, imageHeight } = stippling;
			const minDistance = (a: Sample, b: Sample) =>
				stippling.minDistance(Math.trunc(a.x * imageWidth), Math.trunc(a.y * imageHeight), a.c, b.c);
			samples.forEach((a, i) => {
				for (const b of samples.slice(i + 1)) {
					const d = Math.hypot(a.x - b.x, ((a.y - b.y) * imageHeight) / imageWidth);
					// the last one to be placed looks at the distance at its own pixel, or at the average of both
					assert.ok(d > Math.min(minDistance(a, b), minDistance(b, a)));
				}
			});
		});
	}

	test(`${Method.name} places as many samples in a tall image as in a wide one`, () => {
		const settings = { imageResizingFactor: 1, totalSamples: 1e6, spacing: 1, retries: 30 };
		const [tall, wide] = [flat(20, 60, [90, 90, 90]), flat(60, 20, [90, 90, 90])].map((image) => {
			const stippling = new Method(image, COLOR_BASES.cmyk, settings, new Random(1234));
			stippling.startStippling();
			return stippling.samples.length;
		});
		assert.ok(Math.abs(tall / wide - 1) < 0.05, `${tall} and ${wide}`);
	});
}

test("Hard disk sampling places each color as much as the image has of it", () => {
	const count = (image: Bitmap) => {
		const settings = { imageResizingFactor: 1, totalSamples: 1000, spacing: 1, retries: 30 };
		const stippling = new HardDiskSampling(image, COLOR_BASES.rgb, settings, new Random(1234));
		stippling.startStippling();
		return [0, 1, 2].map((c) => stippling.samples.filter((s) => s.c === c).length);
	};
	assert.deepEqual(count(twoColors(60, 60, [255, 0, 0], [0, 255, 0])), [500, 500, 0]);
	assert.deepEqual(count(flat(60, 60, [255, 0, 0])), [1000, 0, 0]);
	// the number of dots grows with the square of the brightness, as the distance between them is its inverse
	assert.deepEqual(count(twoColors(60, 60, [240, 0, 0], [0, 120, 0])), [800, 200, 0]);
});

for (const Method of [HardDiskSampling, Uniform]) {
	test(`${Method.name} stops when the image is full, even if a color doesn't fit anywhere`, () => {
		const halfWhite = readPpm("portrait.ppm");
		halfWhite.data.fill(255, halfWhite.data.length / 2);
		const white = emptyBitmap(20, 30);
		white.data.fill(255);
		const settings = { imageResizingFactor: 1, totalSamples: 1e6, spacing: 4, retries: 30 };
		for (const [image, cropRegion] of [[halfWhite, CROP], [white, null]] as const) {
			const stippling = new Method(image, COLOR_BASES.cmyk, settings, new Random(1234));
			stippling.cropRegion = cropRegion;
			stippling.startStippling();
			assert.ok(stippling.samples.length < settings.totalSamples);
		}
	});
}

test("The input image is converted to the color basis as recorded", () => {
	const thumbnails = createColorBasisThumbnails(stipple(HardDiskSampling, "landscape.ppm", "rgb", 3, 2.2));
	thumbnails.forEach((thumbnail, i) => assert.deepEqual(thumbnail, readPpm(`harddisk_rgb_input${i}.ppm`)));
});

test("Dots are drawn with their area, whatever their position", () => {
	const samples = Array.from({ length: 400 }, (_, i) => ({ x: ((i % 20) + 0.5 + i / 1000) / 21, y: (Math.trunc(i / 20) + 0.5 + i / 900) / 21, c: 0 }));
	for (const radius of [0.8, 2, 3.3]) {
		const drawing = emptyBitmap(210, 210);
		drawSamples(samples, COLOR_BASES.black, drawing, { dotSizeMultiplier: radius, previewWindow: WHOLE_IMAGE, previewClass: null });
		const area = drawing.data.filter((value, i) => i % 4 === 0 && value === 0).length / samples.length;
		assert.ok(Math.abs(area / (Math.PI * radius ** 2) - 1) < 0.03, `${area} for a radius of ${radius}`);
	}
});

test("Inks filter light, lights add up, and only the chosen color and part of the image are drawn", () => {
	const at = (basis: string, samples: Sample[], options = {}) => {
		const drawing = emptyBitmap(10, 10);
		drawSamples(samples, COLOR_BASES[basis], drawing, { dotSizeMultiplier: 3, previewWindow: WHOLE_IMAGE, previewClass: null, ...options });
		return [...drawing.data.subarray(55 * 4, 55 * 4 + 3)];
	};
	const both = [{ x: 0.55, y: 0.55, c: 0 }, { x: 0.55, y: 0.55, c: 1 }];
	assert.deepEqual(at("cmyk", both), [0, 0, 255]);
	assert.deepEqual(at("rgb", both), [255, 255, 0]);
	assert.deepEqual(at("rgb", both, { previewClass: 1 }), [0, 255, 0]);
	assert.deepEqual(at("rgb", both, { previewWindow: { x: 0.7, y: 0.7, width: 0.2, height: 0.2 }, dotSizeMultiplier: 0.5 }), [0, 0, 0]);
});

test("An image is scaled down by averaging its light", () => {
	const halfWhite = twoColors(2, 2, [255, 255, 255], [0, 0, 0]);
	assert.deepEqual([...scaleDown(halfWhite, 2).data], [188, 188, 188, 255]);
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
