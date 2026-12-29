// Photos : réduites avant d'être gardées, pour ne pas remplir le téléphone.
const COTE_MAX = 1600;

export async function reduire(fichier: Blob): Promise<Blob> {
  const image = await createImageBitmap(fichier);
  const f = Math.min(1, COTE_MAX / Math.max(image.width, image.height));
  const toile = document.createElement('canvas');
  toile.width = Math.round(image.width * f);
  toile.height = Math.round(image.height * f);
  toile.getContext('2d')!.drawImage(image, 0, 0, toile.width, toile.height);
  image.close();
  return new Promise((ok, ko) => toile.toBlob((b) => (b ? ok(b) : ko(new Error('Image illisible.'))), 'image/jpeg', 0.82));
}

export const enAdresse = (b: Blob): Promise<string> =>
  new Promise((ok, ko) => {
    const l = new FileReader();
    l.onload = () => ok(l.result as string);
    l.onerror = () => ko(l.error);
    l.readAsDataURL(b);
  });
