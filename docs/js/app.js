/*
 * The user interface
 *
 * The page can be opened in a given state through its URL, for instance to embed it in an article:
 *   ?method=uniform   sampling method: harddisk (default) or uniform
 *   ?basis=rgb        color basis: cmyk (default), rgb, rgbw, multi, white or black
 *   ?spacing=2        distance between samples
 */
import { COLOR_BASES } from "./colorBases.js";
import { toXml } from "./dataFile.js";
import { drawSamples, WHOLE_IMAGE } from "./preview.js";
const MAX_IMAGE_SIZE = 600; // larger pictures are scaled down
const MAX_DISTANCES = 2 ** 26; // distances between classes to keep in memory for the whole image, 8 bytes each
const SAMPLE_PICTURE = "self-portrait.jpg";
const element = (id) => document.getElementById(id);
const numberInput = (id) => element(id);
/** Starts the worker on a request. The returned function cancels it. */
function run(request, onResponse) {
    const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => onResponse(data);
    worker.onerror = (event) => onResponse({ type: "error", message: event.message || "Could not start the worker" });
    worker.postMessage(request);
    return () => worker.terminate();
}
function download(content, name) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(content);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
const sourceCanvas = element("source");
const thumbnailList = element("thumbnails");
/** The stippled image. What the page shows is the copy drawn by showResult() */
const resultImage = document.createElement("canvas");
const resultCanvas = element("result");
const resultFrame = element("resultFrame");
const form = element("stipplingForm");
const status = element("status");
const basisList = element("basis");
const previewColor = element("previewColor");
const dotSize = numberInput("dotSize");
const cropCheckBox = element("crop");
const goButton = element("go");
const savePngButton = element("savePng");
const saveXmlButton = element("saveXml");
let sourceFile = SAMPLE_PICTURE;
let cancelStippling = null;
let samples = [];
/** What the samples on display were made with */
let lastRequest = null;
let previewWindow = { ...WHOLE_IMAGE };
let cropRegion = null;
// ---------------------------------------------------------------- Stippling
function loadSource(image) {
    const scale = Math.min(1, MAX_IMAGE_SIZE / Math.max(image.width, image.height));
    sourceCanvas.width = Math.max(1, Math.round(image.width * scale));
    sourceCanvas.height = Math.max(1, Math.round(image.height * scale));
    const g = sourceCanvas.getContext("2d");
    g.fillStyle = "white"; // behind transparent pictures
    g.fillRect(0, 0, sourceCanvas.width, sourceCanvas.height);
    g.imageSmoothingQuality = "high";
    g.drawImage(image, 0, 0, sourceCanvas.width, sourceCanvas.height);
}
function resizeSource(factor) {
    const resized = document.createElement("canvas");
    resized.width = Math.trunc(Math.max(1, sourceCanvas.width * factor));
    resized.height = Math.trunc(Math.max(1, sourceCanvas.height * factor));
    const g = resized.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(sourceCanvas, 0, 0, resized.width, resized.height);
    return g.getImageData(0, 0, resized.width, resized.height);
}
function finishStippling(message) {
    cancelStippling?.();
    cancelStippling = null;
    goButton.textContent = "Go!";
    status.textContent = message;
}
const dotCount = () => `${samples.length.toLocaleString("en")} dots`;
function generateStippling() {
    cancelStippling?.();
    if (!form.reportValidity())
        return finishStippling("");
    const basis = basisList.value;
    const numClasses = COLOR_BASES[basis].colors.length;
    const largestFactor = Math.sqrt(MAX_DISTANCES / (sourceCanvas.width * sourceCanvas.height)) / numClasses;
    const imageResizingFactor = Math.min(numberInput("resize").valueAsNumber, largestFactor);
    const request = {
        method: new FormData(form).get("method"),
        source: resizeSource(imageResizingFactor),
        basis,
        settings: {
            imageResizingFactor,
            totalSamples: numberInput("totalSamples").valueAsNumber,
            spacing: numberInput("spacing").valueAsNumber,
            retries: numberInput("retries").valueAsNumber,
        },
        cropRegion,
    };
    lastRequest = request;
    samples = [];
    updatePreview();
    savePngButton.disabled = saveXmlButton.disabled = false;
    goButton.textContent = "Stop";
    status.textContent = "Preparing…";
    const start = performance.now();
    cancelStippling = run(request, (response) => {
        switch (response.type) {
            case "thumbnails":
                showThumbnails(response.thumbnails);
                break;
            case "samples":
                samples = [];
                for (let i = 0; i < response.samples.length; i += 3) {
                    const [x, y, c] = response.samples.subarray(i, i + 3);
                    samples.push({ x, y, c });
                }
                updatePreview();
                if (response.finished)
                    finishStippling(`${dotCount()} in ${((performance.now() - start) / 1000).toFixed(1)} s`);
                else
                    status.textContent = `Stippling… ${dotCount()}`;
                break;
            case "error":
                finishStippling(response.message);
                break;
        }
    });
}
form.onsubmit = (event) => {
    event.preventDefault();
    if (cancelStippling)
        finishStippling(`Stopped at ${dotCount()}`);
    else
        generateStippling();
};
for (const input of form.querySelectorAll('input[name="method"], #spacing, #totalSamples, #resize, #retries')) {
    input.onchange = generateStippling;
}
basisList.onchange = () => {
    updateBasis();
    generateStippling();
};
function updateBasis() {
    const { colors } = COLOR_BASES[basisList.value];
    previewColor.replaceChildren(new Option("All", ""), ...colors.map(({ name }, c) => new Option(name, String(c))));
}
element("browseSource").onclick = () => element("sourceFile").click();
element("sourceFile").onchange = async (event) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = "";
    if (!file)
        return;
    try {
        loadSource(await createImageBitmap(file));
        sourceFile = file.name;
        previewWindow = { ...WHOLE_IMAGE };
        cropRegion = null;
        generateStippling();
    }
    catch {
        finishStippling(`${file.name} is not an image this browser can open`);
    }
};
// ---------------------------------------------------------------- Preview
const toImageData = ({ width, height, data }) => new ImageData(data, width, height);
function showThumbnails(thumbnails) {
    const { colors } = COLOR_BASES[lastRequest.basis];
    thumbnailList.replaceChildren(...thumbnails.map((thumbnail, c) => {
        const canvas = document.createElement("canvas");
        canvas.width = thumbnail.width;
        canvas.height = thumbnail.height;
        canvas.getContext("2d").putImageData(toImageData(thumbnail), 0, 0);
        const figure = document.createElement("figure");
        const caption = document.createElement("figcaption");
        caption.textContent = colors[c].name;
        figure.append(canvas, caption);
        return figure;
    }));
}
/** Draw the samples, `size` pixels along the longest axis */
function drawResult(size, window, previewClass) {
    const { source, basis } = lastRequest;
    const scale = size / Math.max(source.width, source.height);
    const width = Math.max(1, Math.trunc(source.width * scale));
    const image = new ImageData(width, Math.max(1, Math.trunc(source.height * scale)));
    const dotSizeMultiplier = dotSize.valueAsNumber * scale;
    drawSamples(samples, COLOR_BASES[basis], image, { dotSizeMultiplier, previewWindow: window, previewClass });
    return image;
}
function updatePreview() {
    if (!lastRequest || !dotSize.checkValidity())
        return;
    const { width, height } = lastRequest.source;
    const image = drawResult(Math.max(width, height), previewWindow, previewColor.value === "" ? null : Number(previewColor.value));
    resultImage.width = image.width;
    resultImage.height = image.height;
    resultImage.getContext("2d").putImageData(image, 0, 0);
    showResult();
}
dotSize.oninput = updatePreview;
previewColor.onchange = updatePreview;
/**
 * Fit the result in the page. The fast filter browsers use to scale down a canvas
 * skips pixels, which draws patterns over the dots, so scale it here.
 */
function showResult() {
    const { width, height } = resultImage;
    const shownWidth = Math.min(width, resultFrame.clientWidth);
    const scale = Math.min(1, (shownWidth * devicePixelRatio) / width);
    resultCanvas.width = Math.max(1, Math.round(width * scale));
    resultCanvas.height = Math.max(1, Math.round(height * scale));
    resultCanvas.style.width = `${shownWidth}px`;
    const g = resultCanvas.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(resultImage, 0, 0, resultCanvas.width, resultCanvas.height);
    if (cropRegion) {
        const x = ((cropRegion.x - previewWindow.x) / previewWindow.width) * resultCanvas.width;
        const y = ((cropRegion.y - previewWindow.y) / previewWindow.height) * resultCanvas.height;
        const w = (cropRegion.width / previewWindow.width) * resultCanvas.width;
        const h = (cropRegion.height / previewWindow.height) * resultCanvas.height;
        g.strokeStyle = "black";
        g.strokeRect(x, y, w, h);
        g.strokeStyle = "white";
        g.strokeRect(x - 1, y - 1, w + 2, h + 2);
    }
}
new ResizeObserver(showResult).observe(resultFrame);
/** The mouse position in the image, in the same coordinates as the samples */
function imagePosition(event) {
    const x = (event.offsetX / resultCanvas.clientWidth) * previewWindow.width + previewWindow.x;
    const y = (event.offsetY / resultCanvas.clientHeight) * previewWindow.height + previewWindow.y;
    return { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
}
let cropStart = { x: 0, y: 0 };
resultCanvas.onpointerdown = (event) => {
    resultCanvas.setPointerCapture(event.pointerId);
    if (cropCheckBox.checked)
        cropStart = imagePosition(event);
};
resultCanvas.onpointermove = (event) => {
    if (event.buttons === 0)
        return;
    const dx = event.movementX / resultCanvas.clientWidth;
    const dy = event.movementY / resultCanvas.clientHeight;
    if (event.buttons & 2) {
        // zoom
        const width = Math.max(0.01, Math.min(1, previewWindow.width * (1 - dx)));
        previewWindow.x += (previewWindow.width - width) / 2;
        previewWindow.y += (previewWindow.height - width) / 2;
        previewWindow.width = previewWindow.height = width;
        updatePreview();
    }
    else if (cropCheckBox.checked) {
        const { x, y } = imagePosition(event);
        cropRegion = {
            x: Math.min(x, cropStart.x),
            y: Math.min(y, cropStart.y),
            width: Math.abs(x - cropStart.x),
            height: Math.abs(y - cropStart.y),
        };
        showResult();
    }
    else {
        // pan
        previewWindow.x -= dx * previewWindow.width;
        previewWindow.y -= dy * previewWindow.height;
        updatePreview();
    }
};
resultCanvas.onpointerup = (event) => {
    if (cropCheckBox.checked && event.button === 0 && cropRegion && cropRegion !== lastRequest?.cropRegion) {
        if (cropRegion.width === 0 || cropRegion.height === 0)
            cropRegion = null;
        generateStippling();
    }
};
resultCanvas.oncontextmenu = (event) => event.preventDefault();
resultCanvas.ondblclick = () => {
    previewWindow = { ...WHOLE_IMAGE };
    updatePreview();
};
cropCheckBox.onchange = () => {
    resultCanvas.classList.toggle("cropping", cropCheckBox.checked);
    if (cropCheckBox.checked || !cropRegion)
        return;
    cropRegion = null;
    generateStippling();
};
// ---------------------------------------------------------------- Saving
savePngButton.onclick = () => {
    if (!form.reportValidity())
        return;
    const canvas = document.createElement("canvas");
    const image = drawResult(numberInput("pngSize").valueAsNumber, WHOLE_IMAGE, null);
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d").putImageData(image, 0, 0);
    canvas.toBlob((blob) => blob && download(blob, "stippling.png"));
};
saveXmlButton.onclick = () => {
    const { basis, settings } = lastRequest;
    const xml = toXml(samples, COLOR_BASES[basis], { ...settings, sourceFile, dotSizeMultiplier: dotSize.valueAsNumber });
    download(new Blob([xml], { type: "application/xml" }), "stipplingData.xml");
};
// ---------------------------------------------------------------- Start
const parameters = new URLSearchParams(location.search);
if (parameters.get("method") === "uniform") {
    form.querySelector('input[value="uniform"]').checked = true;
}
if (Object.hasOwn(COLOR_BASES, parameters.get("basis") ?? ""))
    basisList.value = parameters.get("basis");
if (Number(parameters.get("spacing")) > 0)
    numberInput("spacing").value = parameters.get("spacing");
updateBasis();
try {
    goButton.disabled = true;
    const picture = await fetch(SAMPLE_PICTURE);
    if (!picture.ok)
        throw new Error(`Could not load ${SAMPLE_PICTURE}`);
    loadSource(await createImageBitmap(await picture.blob()));
    goButton.disabled = false;
    generateStippling();
}
catch (error) {
    status.textContent = String(error);
}
