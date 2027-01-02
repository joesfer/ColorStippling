// Compares the results with the recorded ones, and checks what the methods promise. See reference/README.md
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import type { Bitmap } from "../src/bitmap.ts";
import { COLOR_BASES } from "../src/colorBases.ts";
import { separateColors } from "../src/colorSeparation.ts";
import { toXml } from "../src/dataFile.ts";
import { HardDiskSampling } from "../src/hardDiskSampling.ts";
import { encodeLight, LINEAR_LIGHT } from "../src/linearLight.ts";
import { OverlapAwareSampling } from "../src/overlapAwareSampling.ts";
import { drawSamples, scaleDown, WHOLE_IMAGE } from "../src/preview.ts";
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

const METHODS = [OverlapAwareSampling, HardDiskSampling, Uniform];

function stipple(Method: (typeof METHODS)[number], image: string | Bitmap, basis: string,
	{ totalSamples = 1e6, spacing = 1.15, dotRadius = 0.9 }, cropRegion: Region | null = null) {
	const settings = { imageResizingFactor: 1, totalSamples, spacing, dotRadius, retries: 30 };
	const source = typeof image === "string" ? readPpm(image) : image;
	const stippling = new Method(source, COLOR_BASES[basis], settings, new Random(1234));
	stippling.cropRegion = cropRegion;
	stippling.startStippling();
	return stippling;
}

const CROP: Region = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 };

test("Hard disk sampling places the recorded samples: CMYK, portrait image", () => {
	const { samples } = stipple(HardDiskSampling, "portrait.ppm", "cmyk", { totalSamples: 2000, spacing: 2.4 });
	compareWithRecorded(samples, "run_harddisk_cmyk.txt");
});

test("Hard disk sampling places the recorded samples: RGB, landscape image", () => {
	const { samples } = stipple(HardDiskSampling, "landscape.ppm", "rgb", { totalSamples: 900, spacing: 2.2 });
	compareWithRecorded(samples, "run_harddisk_rgb.txt");
});

test("Hard disk sampling places the recorded samples: crop region", () => {
	const { samples } = stipple(HardDiskSampling, "portrait.ppm", "cmyk", { totalSamples: 700, spacing: 2 }, CROP);
	compareWithRecorded(samples, "run_harddisk_crop.txt");
});

test("Overlap-aware sampling places the recorded samples: CMYK, portrait image", () => {
	const { samples } = stipple(OverlapAwareSampling, "portrait.ppm", "cmyk", { dotRadius: 2.5 });
	compareWithRecorded(samples, "run_overlapaware_cmyk.txt");
});

test("Overlap-aware sampling places the recorded samples: RGB, landscape image, crop region", () => {
	const { samples } = stipple(OverlapAwareSampling, "landscape.ppm", "rgb", { dotRadius: 2 }, CROP);
	compareWithRecorded(samples, "run_overlapaware_rgb_crop.txt");
});

test("Uniform sampling places the recorded samples: CMYK, portrait image", () => {
	const { samples } = stipple(Uniform, "portrait.ppm", "cmyk", { totalSamples: 2500, spacing: 1.5 });
	compareWithRecorded(samples, "run_uniform_cmyk.txt");
});

test("Uniform sampling places the recorded samples: RGB, landscape image, crop region", () => {
	const { samples } = stipple(Uniform, "landscape.ppm", "rgb", { totalSamples: 600, spacing: 1.5 }, CROP);
	compareWithRecorded(samples, "run_uniform_rgb_crop.txt");
});

/** An image with a color in each half: on the left and right */
function twoColors(width: number, height: number, left: number[], right: number[]): Bitmap {
	const image = emptyBitmap(width, height);
	for (let i = 0; i < width * height; i++) image.data.set([...(i % width < width / 2 ? left : right), 255], i * 4);
	return image;
}
const flat = (width: number, height: number, color: number[]) => twoColors(width, height, color, color);

for (const Method of METHODS) {
	for (const [image, basis] of [["portrait.ppm", "cmyk"], ["landscape.ppm", "rgb"]]) {
		test(`${Method.name} keeps the distances in all directions: ${image}`, () => {
			const stippling = stipple(Method, image, basis, { spacing: 3, dotRadius: 2.5 });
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
		const [tall, wide] = [flat(20, 60, [90, 90, 90]), flat(60, 20, [90, 90, 90])]
			.map((image) => stipple(Method, image, "cmyk", {}).samples.length);
		assert.ok(Math.abs(tall / wide - 1) < 0.05, `${tall} and ${wide}`);
	});
}

const countByColor = ({ samples, numClasses }: ReturnType<typeof stipple>) =>
	Array.from({ length: numClasses }, (_, c) => samples.filter((s) => s.c === c).length);

/** The value of a pixel that gives an amount of light */
const pixel = (light: number) => Math.round(encodeLight(light));

test("Hard disk sampling places each color as much as the image has of it", () => {
	const count = (image: Bitmap) => countByColor(stipple(HardDiskSampling, image, "rgb", { totalSamples: 1000 }));
	assert.deepEqual(count(twoColors(60, 60, [255, 0, 0], [0, 255, 0])), [500, 500, 0]);
	assert.deepEqual(count(flat(60, 60, [255, 0, 0])), [1000, 0, 0]);
	const [red, green] = count(twoColors(60, 60, [pixel(0.8), 0, 0], [0, pixel(0.2), 0]));
	assert.ok(Math.abs(red / green - 4) < 0.1, `${red} and ${green}`);
});

/** The average light of the dots of an image, leaving out its edges */
function averageLight(stippling: ReturnType<typeof stipple>, dotRadius: number): number[] {
	const scale = 8;
	const { imageWidth: width, imageHeight: height, samples, basis } = stippling;
	const drawing = emptyBitmap(width * scale, height * scale);
	drawSamples(samples, basis, drawing, { dotSizeMultiplier: dotRadius * scale, previewWindow: WHOLE_IMAGE, previewClass: null });
	const { data } = scaleDown(drawing, scale);
	const total = [0, 0, 0];
	const margin = 8;
	for (let y = margin; y < height - margin; y++) {
		for (let x = margin; x < width - margin; x++) {
			for (let band = 0; band < 3; band++) total[band] += LINEAR_LIGHT[data[(y * width + x) * 4 + band]];
		}
	}
	return total.map((sum) => sum / ((width - 2 * margin) * (height - 2 * margin)));
}

for (const basis of ["cmy", "cmyk", "rgb", "rgbw"]) {
	test(`Overlap-aware sampling gives the light of the image, in all tones: ${basis}`, () => {
		for (const light of [[0.05, 0.05, 0.05], [0.2, 0.2, 0.2], [0.5, 0.5, 0.5], [0.9, 0.9, 0.9], [0.88, 0.4, 0.12]]) {
			const color = light.map(pixel);
			const average = averageLight(stipple(OverlapAwareSampling, flat(90, 90, color), basis, {}), 0.9);
			average.forEach((value, band) => assert.ok(Math.abs(value - light[band]) < 0.035, `${light} gives ${average}`));
		}
	});
}

test("Overlap-aware sampling gives the light of the image when there is a single color, or hardly any of the others", () => {
	for (const [basis, light] of [
		["black", [0.3, 0.3, 0.3]], ["black", [0.7, 0.7, 0.7]], ["white", [0.3, 0.3, 0.3]],
		["cmy", [1, 0.7, 1]], ["cmy", [1, 0.2, 1]], ["cmy", [0.97, 0.6, 1]], ["cmy", [1, 0.6, 0.6]],
	] as const) {
		const color = light.map(pixel);
		const average = averageLight(stipple(OverlapAwareSampling, flat(90, 90, color), basis, {}), 0.9);
		average.forEach((value, band) => assert.ok(Math.abs(value - light[band]) < 0.025, `${basis}: ${light} gives ${average}`));
	}
});

test("Overlap-aware sampling gives the same room to colors with almost the same density", () => {
	// C, M and Y differ by 1% in each half, and swap places
	const image = twoColors(160, 80, [pixel(0.215), pixel(0.22), pixel(0.225)], [pixel(0.225), pixel(0.22), pixel(0.215)]);
	const { samples } = stipple(OverlapAwareSampling, image, "cmy", {});
	for (const isLeft of [true, false]) {
		const [cyan, , yellow] = [0, 1, 2].map((c) => samples.filter((s) => s.c === c && s.x < 0.5 === isLeft).length);
		assert.ok(Math.abs(cyan / yellow - 1) < 0.05, `${cyan} and ${yellow}`);
	}
});

test("Overlap-aware sampling leaves no room for any more samples", () => {
	const stippling = stipple(OverlapAwareSampling, "portrait.ppm", "cmyk", { dotRadius: 2.5 });
	const { samples, imageWidth, imageHeight, numClasses } = stippling;
	const random = new Random(5);
	let fits = 0;
	const tries = 5000;
	for (let i = 0; i < tries; i++) {
		const [x, y, c] = [random.nextDouble(), random.nextDouble(), random.next(numClasses)];
		const [px, py] = [Math.trunc(x * imageWidth), Math.trunc(y * imageHeight)];
		if (stippling.minDistance(px, py, c, c) === Infinity) continue;
		if (samples.every((s) => Math.hypot(s.x - x, ((s.y - y) * imageHeight) / imageWidth) > stippling.minDistance(px, py, c, s.c))) fits++;
	}
	assert.ok(fits <= tries * 0.001, `${fits} of ${tries}`);
});

for (const Method of METHODS) {
	test(`${Method.name} stops when the image is full, even if a color doesn't fit anywhere`, () => {
		const halfWhite = readPpm("portrait.ppm");
		halfWhite.data.fill(255, halfWhite.data.length / 2);
		const white = emptyBitmap(20, 30);
		white.data.fill(255);
		for (const [image, cropRegion] of [[halfWhite, CROP], [white, null]] as const) {
			const { samples } = stipple(Method, image, "cmyk", { spacing: 4, dotRadius: 3 }, cropRegion);
			assert.ok(samples.length < 1e6);
			if (image === white) assert.equal(samples.length, 0);
		}
	});
}

test("The amounts of each color add up to the color of the image", () => {
	for (const [id, basis] of Object.entries(COLOR_BASES)) {
		if (basis.colors.length === 1) continue;
		const image = readPpm("landscape.ppm");
		const amounts = separateColors(image, basis);
		const numColors = basis.colors.length;
		for (let p = 0; p < image.width * image.height; p++) {
			(["r", "g", "b"] as const).forEach((band, i) => {
				// what is left of the background by dots placed independently
				const left = basis.colors.reduce((product, color, c) => {
					const light = LINEAR_LIGHT[color[band]];
					return product * (1 - amounts[p * numColors + c] * (basis.additiveBlending ? light : 1 - light));
				}, 1);
				const light = basis.additiveBlending ? 1 - left : left;
				assert.ok(Math.abs(light - LINEAR_LIGHT[image.data[p * 4 + i]]) < 1e-5, id);
			});
		}
	}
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
