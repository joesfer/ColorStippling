/*
 * Runs the stippling in a background thread, so that the page stays responsive.
 */
import { COLOR_BASES } from "./colorBases.ts";
import { HardDiskSampling } from "./hardDiskSampling.ts";
import type { Request, Response } from "./messages.ts";
import { createColorBasisThumbnails } from "./preview.ts";
import { Random } from "./random.ts";
import { Uniform } from "./uniform.ts";

const UPDATE_MILLISECONDS = 100;

const post = (message: Response, transfer: Transferable[] = []) => self.postMessage(message, { transfer });

self.onmessage = ({ data }: MessageEvent<Request>) => {
	try {
		generateStippling(data);
	} catch (error) {
		post({ type: "error", message: String(error) });
	}
};

function generateStippling({ method, source, basis, settings, cropRegion }: Request): void {
	const Method = method === "uniform" ? Uniform : HardDiskSampling;
	const stippling = new Method(source, COLOR_BASES[basis], settings, new Random());
	stippling.cropRegion = cropRegion;
	post({ type: "thumbnails", thumbnails: createColorBasisThumbnails(stippling) });

	const postSamples = (finished: boolean) => {
		const samples = new Float64Array(stippling.samples.length * 3);
		stippling.samples.forEach(({ x, y, c }, i) => samples.set([x, y, c], i * 3));
		post({ type: "samples", samples, finished }, [samples.buffer]);
	};

	let lastUpdate = performance.now();
	stippling.onProgress = () => {
		if (performance.now() - lastUpdate < UPDATE_MILLISECONDS) return;
		postSamples(false);
		lastUpdate = performance.now();
	};
	stippling.startStippling();
	postSamples(true);
}
