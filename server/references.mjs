/** Clips, pictures and models the founder hands to the team as a reference. They are kept in the project under references/. */
import fs from 'node:fs';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { HttpError } from './projects.mjs';

const KINDS = /\.(mp4|mov|m4v|webm|mkv|avi|png|jpe?g|webp|glb|fbx|bvh|wav|mp3|m4a)$/i;
const MAX_BYTES = 2 * 1024 ** 3;

/** Streams the upload to disk, so a large film never has to fit into memory. */
export async function saveReference(project, rawName, req) {
  // Only this content type: a foreign web page cannot send it without the browser asking first.
  if (!/^application\/octet-stream/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'Send the file as application/octet-stream.');
  const base = path.basename(String(rawName || '').replace(/\\/g, '/')).replace(/[^\p{L}\p{N}._ -]+/gu, '_').replace(/^[. ]+/, '').slice(-120);
  if (!KINDS.test(base)) throw new HttpError(400, 'Use a video, picture, 3D model, motion capture (.bvh) or sound file.');
  const dir = path.join(project.folder, 'references');
  fs.mkdirSync(dir, { recursive: true });
  const { name, ext } = path.parse(base);
  let file = path.join(dir, base);
  for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `${name}-${n}${ext}`);
  const part = `${file}.part`;
  let bytes = 0;
  const limit = new Transform({
    transform(chunk, _enc, done) {
      bytes += chunk.length;
      done(bytes > MAX_BYTES ? new HttpError(413, 'The file is larger than 2 GB. Cut out the part you need first.') : null, chunk);
    },
  });
  try {
    await pipeline(req, limit, fs.createWriteStream(part, { flags: 'wx' }));
    if (!bytes) throw new HttpError(400, 'The file is empty.');
    fs.renameSync(part, file);
  } catch (err) {
    fs.rmSync(part, { force: true });
    throw err;
  }
  return { file: `references/${path.basename(file)}`, bytes };
}
