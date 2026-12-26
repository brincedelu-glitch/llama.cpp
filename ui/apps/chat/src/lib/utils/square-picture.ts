/** The size of a small picture, twice the largest place it shows in */
const SIZE_PX = 192;
const QUALITY = 0.85;
/** Where the square is cut in a tall picture, from its top: a face is high up */
const TOP_SHARE = 0.12;

/** A small square picture of an image file, as a data URL. */
export async function squarePicture(file: Blob): Promise<string> {
	const image = await createImageBitmap(file);

	try {
		const side = Math.min(image.width, image.height);
		const left = (image.width - side) / 2;
		const top = (image.height - side) * TOP_SHARE;
		const canvas = document.createElement('canvas');

		canvas.width = SIZE_PX;
		canvas.height = SIZE_PX;
		const context = canvas.getContext('2d')!;

		context.imageSmoothingQuality = 'high';
		context.drawImage(image, left, top, side, side, 0, 0, SIZE_PX, SIZE_PX);

		// a browser that writes no WebP gives a PNG
		return canvas.toDataURL('image/webp', QUALITY);
	} finally {
		image.close();
	}
}
