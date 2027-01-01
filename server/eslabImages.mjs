import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {permanentArtifactImage} from './permanentArtifactProjection.mjs';

export const digest=data=>createHash('sha256').update(data).digest('hex');
const options={failOn:'warning',limitInputPixels:16777216};
export async function verifyImage(bytes,expected){
  const image=permanentArtifactImage(bytes,expected);
  const decoder=sharp(bytes,options);
  const info=await decoder.metadata();
  if('image/'+info.format!==image.mime || (info.pages??1)!==1) throw Error('INVALID_ESLAB_IMAGE');
  // Read every pixel. A correct header alone does not establish decodability.
  await decoder.raw().toBuffer();
  return image;
}

export async function albumBackImage(svg){
  if(!/<svg\b/i.test(svg)||/<!|<\?|<(?:image|script|use|foreignObject)\b|\bhref\s*=|url\s*\(|@import/i.test(svg))
    throw Error('INVALID_ESLAB_BACK');
  const png=await sharp(Buffer.from(svg),options).png().toBuffer();
  return permanentArtifactImage(png,digest(png));
}
