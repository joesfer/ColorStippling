/** An image. Pixels are RGBA bytes, so the browser's ImageData is one of these. */
export interface Bitmap {
	readonly width: number;
	readonly height: number;
	readonly data: Uint8ClampedArray<ArrayBufferLike>;
}
