import { PNG } from 'pngjs';

/** A part of a picture, in the picture's own pixels, from its top left corner. */
export type Area = { x: number; y: number; width: number; height: number };

/**
 * The smallest area that holds every pixel two PNG pictures of one screen differ in; none when
 * they look the same. Pictures of two sizes differ in all of the later one.
 */
export function pictureDifference(before: Buffer, now: Buffer): Area | undefined {
  const [a, b] = [PNG.sync.read(before), PNG.sync.read(now)];
  if (a.width !== b.width || a.height !== b.height) {
    return { x: 0, y: 0, width: b.width, height: b.height };
  }
  let [left, top, right, bottom] = [a.width, a.height, -1, -1];
  for (let pixel = 0; pixel < a.width * a.height; pixel += 1) {
    const at = pixel * 4;
    if (a.data.readUInt32BE(at) === b.data.readUInt32BE(at)) continue;
    const [x, y] = [pixel % a.width, Math.floor(pixel / a.width)];
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  if (right < 0) return undefined;
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}
