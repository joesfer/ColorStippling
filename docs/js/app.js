/*
 * The user interface
 *
 * The page can be opened in a given state through its URL, for instance to embed it in an article:
 *   ?method=uniform   sampling method: harddisk (default) or uniform
 *   ?basis=rgb        color basis: cmyk (default), rgb, rgbw, multi, white or black
 *   ?spacing=2        distance between samples, in pixels of the image. See DEFAULT_SPACING
 */
import { COLOR_BASES } from "./colorBases.js";
import { toXml } from "./dataFile.js";
import { drawSamples, WHOLE_IMAGE } from "./preview.js";
const MAX_DISTANCES = 2 ** 26; // distances between classes to keep in memory for the whole image, 8 bytes each
const SAMPLE_PICTURE = "madonna.jpg";
/** At the same spacing the uniform method fits many more dots. With these, both fill the image with a similar number. */
const DEFAULT_SPACING = { harddisk: "0.6", uniform: "1" };
/**
 * The dots are drawn on an image at least this large, in pixels, and then scaled down to the size they are shown at.
 * Otherwise they would be one or two pixels wide, and their size would depend on how it is rounded.
 */
const MIN_DRAWING_SIZE = 2000;
const MAX_SHOWN_SIZE = 1200; // of the result in the page, in CSS pixels along the longest side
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
/** The dots, as they were last drawn. What the page shows is the copy made by showResult() */
let resultImage = null;
const resultCanvas = element("result");
const resultFrame = element("resultFrame");
const form = element("stipplingForm");
const status = element("status");
const basisList = element("basis");
const previewColor = element("previewColor");
const dotSize = numberInput("dotSize");
const spacing = numberInput("spacing");
const cropCheckBox = element("crop");
const goButton = element("go");
const savePngButton = element("savePng");
const saveXmlButton = element("saveXml");
let picture;
let pictureName = SAMPLE_PICTURE;
let cancelStippling = null;
let samples = [];
/** What the samples on display were made with */
let lastRequest = null;
let previewWindow = { ...WHOLE_IMAGE };
let cropRegion = null;
// ---------------------------------------------------------------- Stippling
/** Scales the picture to a size, in pixels along the longest side, and shows it */
function scalePicture(size) {
    const scale = size / Math.max(picture.width, picture.height);
    sourceCanvas.width = Math.max(1, Math.round(picture.width * scale));
    sourceCanvas.height = Math.max(1, Math.round(picture.height * scale));
    const g = sourceCanvas.getContext("2d", { willReadFrequently: true });
    g.fillStyle = "white"; // behind transparent pictures
    g.fillRect(0, 0, sourceCanvas.width, sourceCanvas.height);
    g.imageSmoothingQuality = "high";
    g.drawImage(picture, 0, 0, sourceCanvas.width, sourceCanvas.height);
    return g.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);
}
function finishStippling(message) {
    cancelStippling?.();
    cancelStippling = null;
    goButton.textContent = "Go!";
    status.textContent = message;
}
const selectedMethod = () => new FormData(form).get("method");
const dotCount = () => `${samples.length.toLocaleString("en")} dots`;
function generateStippling() {
    cancelStippling?.();
    if (!form.reportValidity())
        return finishStippling("");
    const basis = basisList.value;
    const numClasses = COLOR_BASES[basis].colors.length;
    const longestSide = Math.max(picture.width, picture.height);
    const shape = (picture.width * picture.height) / longestSide ** 2; // 1 for a square
    const imageSize = Math.min(numberInput("imageSize").valueAsNumber, Math.sqrt(MAX_DISTANCES / shape) / numClasses);
    const request = {
        method: selectedMethod(),
        source: scalePicture(imageSize),
        basis,
        settings: {
            imageResizingFactor: imageSize / longestSide,
            totalSamples: numberInput("totalSamples").valueAsNumber,
            spacing: spacing.valueAsNumber,
            retries: numberInput("retries").valueAsNumber,
        },
        cropRegion,
    };
    lastRequest = request;
    samples = [];
    drawResult();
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
                requestDrawing();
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
for (const input of form.querySelectorAll('input[name="method"]')) {
    input.onchange = () => {
        // keep the spacing if it was set by hand
        if (Object.values(DEFAULT_SPACING).includes(spacing.value))
            spacing.value = DEFAULT_SPACING[selectedMethod()];
        generateStippling();
    };
}
for (const input of form.querySelectorAll("#spacing, #totalSamples, #imageSize, #retries")) {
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
        picture = await createImageBitmap(file);
        pictureName = file.name;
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
/** Size of an image with the shape of the result, given its longest side */
function resultSize(longestSide) {
    const { width, height } = lastRequest.source;
    const scale = longestSide / Math.max(width, height);
    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
/**
 * Draw the samples on an image that can be scaled down to the given size, in pixels along the longest side. The size of
 * the dots is relative to the image, so the result looks the same at any size.
 */
function drawDots(size, previewWindow, previewClass) {
    const { width, height } = resultSize(size * Math.ceil(MIN_DRAWING_SIZE / size));
    const image = new ImageData(width, height);
    const dotSizeMultiplier = dotSize.valueAsNumber * (width / lastRequest.source.width);
    drawSamples(samples, COLOR_BASES[lastRequest.basis], image, { dotSizeMultiplier, previewWindow, previewClass });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").putImageData(image, 0, 0);
    return canvas;
}
/** Copy the dots to a canvas, scaled to its size. The scaling that CSS does skips pixels, which draws patterns over them. */
function copyDots(dots, canvas) {
    const g = canvas.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(dots, 0, 0, canvas.width, canvas.height);
}
/** Size to show the result at, in CSS pixels: it fits in the page */
function shownSize() {
    const { width, height } = resultSize(MAX_SHOWN_SIZE);
    const scale = Math.min(1, resultFrame.clientWidth / width);
    return { width: width * scale, height: height * scale };
}
function drawResult() {
    if (!lastRequest || !dotSize.checkValidity() || resultFrame.clientWidth === 0)
        return;
    const { width, height } = shownSize();
    const previewClass = previewColor.value === "" ? null : Number(previewColor.value);
    resultImage = drawDots(Math.round(Math.max(width, height) * devicePixelRatio), previewWindow, previewClass);
    showResult();
}
let drawingRequest = 0;
/** Draw the result in the next frame, once, no matter how many times it is requested before */
function requestDrawing() {
    cancelAnimationFrame(drawingRequest);
    drawingRequest = requestAnimationFrame(drawResult);
}
dotSize.oninput = requestDrawing;
previewColor.onchange = requestDrawing;
new ResizeObserver(requestDrawing).observe(resultFrame);
/** Show the dots, with the crop region over them */
function showResult() {
    if (!resultImage)
        return;
    const { width, height } = shownSize();
    resultCanvas.width = Math.max(1, Math.round(width * devicePixelRatio));
    resultCanvas.height = Math.max(1, Math.round(height * devicePixelRatio));
    resultCanvas.style.width = `${width}px`;
    copyDots(resultImage, resultCanvas);
    if (cropRegion) {
        const x = ((cropRegion.x - previewWindow.x) / previewWindow.width) * resultCanvas.width;
        const y = ((cropRegion.y - previewWindow.y) / previewWindow.height) * resultCanvas.height;
        const w = (cropRegion.width / previewWindow.width) * resultCanvas.width;
        const h = (cropRegion.height / previewWindow.height) * resultCanvas.height;
        const g = resultCanvas.getContext("2d");
        const line = devicePixelRatio;
        g.lineWidth = line;
        g.strokeStyle = "black";
        g.strokeRect(x, y, w, h);
        g.strokeStyle = "white";
        g.strokeRect(x - line, y - line, w + 2 * line, h + 2 * line);
    }
}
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
        requestDrawing();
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
        requestDrawing();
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
    requestDrawing();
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
    const size = numberInput("pngSize").valueAsNumber;
    const canvas = document.createElement("canvas");
    Object.assign(canvas, resultSize(size));
    copyDots(drawDots(size, WHOLE_IMAGE, null), canvas);
    canvas.toBlob((blob) => blob && download(blob, "stippling.png"));
};
saveXmlButton.onclick = () => {
    const { basis, settings } = lastRequest;
    const xml = toXml(samples, COLOR_BASES[basis], { ...settings, sourceFile: pictureName, dotSizeMultiplier: dotSize.valueAsNumber });
    download(new Blob([xml], { type: "application/xml" }), "stipplingData.xml");
};
// ---------------------------------------------------------------- Start
const parameters = new URLSearchParams(location.search);
if (parameters.get("method") === "uniform") {
    form.querySelector('input[value="uniform"]').checked = true;
}
if (Object.hasOwn(COLOR_BASES, parameters.get("basis") ?? ""))
    basisList.value = parameters.get("basis");
spacing.value = Number(parameters.get("spacing")) > 0 ? parameters.get("spacing") : DEFAULT_SPACING[selectedMethod()];
updateBasis();
try {
    goButton.disabled = true;
    const response = await fetch(SAMPLE_PICTURE);
    if (!response.ok)
        throw new Error(`Could not load ${SAMPLE_PICTURE}`);
    picture = await createImageBitmap(await response.blob());
    goButton.disabled = false;
    generateStippling();
}
catch (error) {
    status.textContent = String(error);
}
