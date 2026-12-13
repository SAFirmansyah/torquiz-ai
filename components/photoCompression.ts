const MAX_COMPRESSED_UPLOAD_BYTES = 4 * 1024 * 1024 - 64 * 1024;
const MAX_IMAGE_DIMENSION = 2800;
const MIN_IMAGE_DIMENSION = 1600;

export const MAX_SOURCE_PHOTO_BYTES = 20 * 1024 * 1024;
export const MAX_SOURCE_PHOTO_UPLOAD_BYTES = 50 * 1024 * 1024;

export class PhotoPreparationError extends Error {
  constructor() {
    super("Photos could not be optimized to fit the upload limit.");
    this.name = "PhotoPreparationError";
  }
}

async function compressPhoto(file: File, maxBytes: number): Promise<File> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new PhotoPreparationError();
  }

  try {
    const canvas = document.createElement("canvas");
    const originalDimension = Math.max(bitmap.width, bitmap.height);
    let scale = Math.min(1, MAX_IMAGE_DIMENSION / originalDimension);
    let quality = 0.9;

    for (let attempt = 0; attempt < 12; attempt++) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new PhotoPreparationError();
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) =>
            result
              ? resolve(result)
              : reject(new PhotoPreparationError()),
          "image/jpeg",
          quality,
        );
      });

      if (blob.size <= maxBytes) {
        const baseName = file.name.replace(/\.[^.]+$/, "");
        return new File([blob], `${baseName}.jpg`, {
          type: "image/jpeg",
          lastModified: file.lastModified,
        });
      }

      if (quality > 0.66) {
        quality = Math.max(0.66, quality - 0.08);
      } else {
        const nextScale = scale * 0.85;
        if (originalDimension * nextScale < MIN_IMAGE_DIMENSION) break;
        scale = nextScale;
        quality = 0.82;
      }
    }

    throw new PhotoPreparationError();
  } finally {
    bitmap.close();
  }
}

export async function preparePhotosForUpload(files: File[]): Promise<File[]> {
  const maxBytesPerPhoto = Math.floor(
    MAX_COMPRESSED_UPLOAD_BYTES / files.length,
  );
  const prepared: File[] = [];

  for (const file of files) {
    prepared.push(
      file.size <= maxBytesPerPhoto
        ? file
        : await compressPhoto(file, maxBytesPerPhoto),
    );
  }

  const totalBytes = prepared.reduce((total, file) => total + file.size, 0);
  if (totalBytes > MAX_COMPRESSED_UPLOAD_BYTES) {
    throw new PhotoPreparationError();
  }

  return prepared;
}
