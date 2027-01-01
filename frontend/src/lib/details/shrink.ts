/** The longest side of a cover. The widest card shows 400 pixels of it, and a good screen has three for each of them. */
export const MAX_SIDE = 1600;

/**
 * The same picture in no more bytes than it needs. A photo weighs several megabytes, and everybody who opens the list
 * of campaigns would load all of them. It has to happen here: the creator signs for the bytes, so the server cannot
 * change one. What a camera writes beside the picture, such as the place where it was taken, stays behind as well.
 */
export async function shrink(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();

    const { naturalWidth: width, naturalHeight: height } = image;
    const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));

    const paint = canvas.getContext("2d")!;
    // A JPEG knows nothing of see-through places, and would have them black.
    paint.fillStyle = "#fff";
    paint.fillRect(0, 0, canvas.width, canvas.height);
    paint.imageSmoothingQuality = "high";
    paint.drawImage(image, 0, 0, canvas.width, canvas.height);

    const webp = await write(canvas, "image/webp");
    // A browser that cannot write it gives a PNG instead, and says so only here.
    return webp.type === "image/webp" ? webp : await write(canvas, "image/jpeg");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function write(canvas: HTMLCanvasElement, type: string): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The browser has written nothing"))), type, 0.85)
  );
}
