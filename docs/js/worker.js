/*
 * Runs the stippling in a background thread, so that the page stays responsive.
 */
import { COLOR_BASES } from "./colorBases.js";
import { HardDiskSampling } from "./hardDiskSampling.js";
import { createColorBasisThumbnails } from "./preview.js";
import { Random } from "./random.js";
import { Uniform } from "./uniform.js";
const UPDATE_MILLISECONDS = 100;
const post = (message, transfer = []) => self.postMessage(message, { transfer });
self.onmessage = ({ data }) => {
    try {
        generateStippling(data);
    }
    catch (error) {
        post({ type: "error", message: String(error) });
    }
};
function generateStippling({ method, source, basis, settings, cropRegion }) {
    const Method = method === "uniform" ? Uniform : HardDiskSampling;
    const stippling = new Method(source, COLOR_BASES[basis], settings, new Random());
    stippling.cropRegion = cropRegion;
    post({ type: "thumbnails", thumbnails: createColorBasisThumbnails(stippling) });
    const postSamples = (finished) => {
        const samples = new Float64Array(stippling.samples.length * 3);
        stippling.samples.forEach(({ x, y, c }, i) => samples.set([x, y, c], i * 3));
        post({ type: "samples", samples, finished }, [samples.buffer]);
    };
    let lastUpdate = performance.now();
    stippling.onProgress = () => {
        if (performance.now() - lastUpdate < UPDATE_MILLISECONDS)
            return;
        postSamples(false);
        lastUpdate = performance.now();
    };
    stippling.startStippling();
    postSamples(true);
}
