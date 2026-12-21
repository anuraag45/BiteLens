import sharp from 'sharp';

export async function sanitize(image) {
  if (
    typeof image !== 'string' ||
    image.length > 2100000 ||
    image.length % 4 ||
    !image.startsWith('/9j/') ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(image)
  )
    throw Error();
  const source = sharp(Buffer.from(image, 'base64'), { limitInputPixels: 4000000, failOn: 'warning' });
  const { format, width, height } = await source.metadata();
  if (format !== 'jpeg' || Math.min(width, height) < 224) throw Error();
  const clean = await source
    .rotate()
    .resize(896, 896, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 76, mozjpeg: true })
    .toBuffer();
  return clean.toString('base64');
}

// Reserve in the same conditional account write as other diary changes.
export function reserve(account, now = Date.now()) {
  const recent = (account.scans || []).filter((t) => t > now - 86400000);
  if (recent.length >= 12 || recent.filter((t) => t > now - 60000).length >= 3) return false;
  account.scans = [...recent, now];
  return true;
}
