import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const productMediaDirectory=resolve(dirname(fileURLToPath(import.meta.url)),'../../storage/products');
export const publicProductMediaUrl=(filename:string)=>`/api/media/products/${filename}`;
export function localProductMediaFilename(imageUrl:string){
  const match=/^\/api\/media\/products\/([a-f0-9-]+\.(?:jpg|png|webp|ico))$/i.exec(imageUrl);
  return match?.[1]||null;
}
