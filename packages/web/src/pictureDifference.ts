import { PNG } from 'pngjs';

/** Says in words how far apart two PNG pictures of one screen are, and where. */
export function pictureDifference(before: Buffer, now: Buffer): string {
  const [a, b] = [PNG.sync.read(before), PNG.sync.read(now)];
  if (a.width !== b.width || a.height !== b.height) {
    return `the picture went from ${a.width}x${a.height} to ${b.width}x${b.height}`;
  }
  let count = 0;
  let most = 0;
  let [left, top, right, bottom] = [a.width, a.height, -1, -1];
  for (let pixel = 0; pixel < a.width * a.height; pixel += 1) {
    let apart = 0;
    for (let channel = pixel * 4; channel < pixel * 4 + 4; channel += 1) {
      apart = Math.max(apart, Math.abs(a.data[channel] - b.data[channel]));
    }
    if (!apart) continue;
    const [x, y] = [pixel % a.width, Math.floor(pixel / a.width)];
    count += 1;
    most = Math.max(most, apart);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  if (!count) return 'the pictures look the same';
  const area = `${right - left + 1}x${bottom - top + 1} at ${left},${top}`;
  return `${count} pixels still change, by up to ${most} of 255, within ${area}`;
}
