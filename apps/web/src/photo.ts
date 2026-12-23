const MAX_SIDE = 1280;

/**
 * Memperkecil foto dan mengubahnya ke JPEG sebelum dikirim.
 * Menggambar ulang juga membuang data tersembunyi foto, termasuk lokasi.
 */
export async function preparePhoto(file: File): Promise<string> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('Berkas itu tidak bisa dibaca sebagai foto.');
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext('2d')!;
  // Latar putih untuk gambar transparan
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL('image/jpeg', 0.8);
}
