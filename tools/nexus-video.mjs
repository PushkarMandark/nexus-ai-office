#!/usr/bin/env node
/**
 * Nexus video toolkit: checks an export the way an editor would before sending it, and puts it in
 * Frame Studio. Cutting itself is the agent's own FFmpeg or Remotion work.
 *
 *   node nexus-video.mjs check   cut.mp4
 *   node nexus-video.mjs publish cut.mp4 --title "Launch film, rough cut" [--notes "…"]
 *   node nexus-video.mjs study   clip.mp4 --out game/reference/clip     what is in a clip, shot by shot
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// What Chromium, and so the Nexus window, can play.
const PLAYS = { video: ['h264', 'vp8', 'vp9', 'av1'], audio: ['aac', 'mp3', 'opus', 'vorbis'], box: ['.mp4', '.m4v', '.mov', '.webm'] };

const stop = (error) => {
  console.log(JSON.stringify({ ok: false, error }));
  process.exit(1);
};

function run(cli, args) {
  const r = spawnSync(process.env[`NEXUS_${cli.toUpperCase()}`] || cli, args, { encoding: 'utf8', maxBuffer: 64e6 });
  if (r.error?.code === 'ENOENT') stop(`${cli} is not installed. On a Mac: brew install ffmpeg`);
  if (r.status !== 0) stop(`${cli} failed: ${(r.stderr || '').trim().split('\n').slice(-3).join(' ')}`);
  return r;
}

const rate = (r) => {
  const [n, d] = String(r || '0').split('/').map(Number);
  return Math.round((n / (d || 1)) * 1000) / 1000 || 0;
};

/** Music, effects and speech. Short sounds have no useful loudness or pauses, but may not be silent or distorted either. */
function checkSound(file, a, seconds) {
  const log = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'silencedetect=n=-55dB:d=1.5,astats=measure_perchannel=none,ebur128=peak=true', '-f', 'null', '-']).stderr;
  const summary = log.slice(log.lastIndexOf('Summary:'));
  const loudness = Number(summary.match(/I:\s+(-?[\d.]+) LUFS/)?.[1] ?? NaN);
  const peak = Number(summary.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1] ?? NaN);
  const flat = Number(log.match(/Flat factor: ([\d.]+)/)?.[1] ?? 0);
  const problems = [];
  if (!(peak > -50)) problems.push('The sound is silent.');
  else {
    if (seconds > 5) for (const [, t] of log.matchAll(/silence_start: (-?[\d.]+)/g)) if (Number(t) < seconds - 3) problems.push(`Silence of 1.5 s or more from ${Math.max(0, Number(t)).toFixed(2)} s.`);
    if (seconds > 5 && (loudness < -30 || loudness > -9)) problems.push(`Loudness is ${loudness} LUFS; music usually sits between -24 and -14.`);
    if (peak > -0.1) problems.push(`Sound peaks at ${peak} dBFS and may distort; keep it below -1.`);
    if (flat > 3) problems.push('The loudest parts are cut flat (clipping).');
  }
  return { file: path.basename(file), seconds, video: null, audio: a.codec_name, loudness_lufs: Number.isFinite(loudness) ? loudness : null, peak_dbfs: Number.isFinite(peak) ? peak : null, problems };
}

function check(file) {
  if (!fs.existsSync(file)) stop(`File not found: ${file}`);
  const info = JSON.parse(run('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', file]).stdout);
  const v = info.streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  const a = info.streams.find((s) => s.codec_type === 'audio');
  if (!v && a) return checkSound(file, a, Number(info.format.duration) || 0);
  if (!v) stop('The file has neither picture nor sound.');
  const seconds = Number(info.format.duration) || 0;
  const filters = ['-vf', 'blackdetect=d=0.25:pix_th=0.08,freezedetect=n=-60dB:d=3'];
  if (a) filters.push('-af', 'silencedetect=n=-50dB:d=2,ebur128=peak=true');
  const log = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, ...filters, '-f', 'null', '-']).stderr;
  const all = (re, map) => [...log.matchAll(re)].map(map);
  const black = all(/black_start:([\d.]+) black_end:([\d.]+)/g, (m) => [Number(m[1]), Number(m[2])]);
  const frozen = all(/freeze_start: ([\d.]+)/g, (m) => Number(m[1]));
  const silent = all(/silence_start: (-?[\d.]+)/g, (m) => Math.max(0, Number(m[1])));
  const summary = log.slice(log.lastIndexOf('Summary:'));
  const loudness = a ? Number(summary.match(/I:\s+(-?[\d.]+) LUFS/)?.[1] ?? NaN) : NaN;
  const peak = a ? Number(summary.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1] ?? NaN) : NaN;
  const problems = [];
  for (const [from, to] of black) problems.push(`Black picture from ${from.toFixed(2)} s to ${to.toFixed(2)} s.`);
  for (const from of frozen) problems.push(`The picture stands still for 3 s or more from ${from.toFixed(2)} s.`);
  for (const from of silent) problems.push(`Silence of 2 s or more from ${from.toFixed(2)} s.`);
  if (!a) problems.push('There is no sound track.');
  if (loudness < -24 || loudness > -9) problems.push(`Loudness is ${loudness} LUFS; web video usually sits near -14.`);
  if (peak > -0.5) problems.push(`Sound peaks at ${peak} dBFS and may distort; keep it below -1.`);
  const [vEnd, aEnd] = [Number(v.duration), Number(a?.duration)];
  if (Math.abs(vEnd - aEnd) > 0.25) problems.push(`Picture lasts ${vEnd.toFixed(2)} s but sound ${aEnd.toFixed(2)} s.`);
  return {
    file: path.basename(file), seconds, width: v.width, height: v.height, fps: rate(v.avg_frame_rate) || rate(v.r_frame_rate),
    video: v.codec_name, pixels: v.pix_fmt, audio: a?.codec_name || null,
    loudness_lufs: Number.isFinite(loudness) ? loudness : null, peak_dbfs: Number.isFinite(peak) ? peak : null, problems,
  };
}

function publish(file, title, notes) {
  const found = check(file);
  if (!found.video) stop('Sound files need no publishing: Nexus → Frames shows them by themselves.');
  const dir = path.dirname(path.resolve(file));
  const name = path.parse(file).name;
  let shown = path.basename(file);
  const plays =
    PLAYS.box.includes(path.extname(file).toLowerCase()) && PLAYS.video.includes(found.video) &&
    /^yuvj?420p$/.test(found.pixels) && (!found.audio || PLAYS.audio.includes(found.audio));
  if (!plays) {
    // ProRes, HEVC or 4:2:2 masters stay as they are; the window gets a copy it can play.
    shown = `${name}.preview.mp4`;
    run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', path.join(dir, shown)]);
  }
  const poster = `${name}.poster.jpg`;
  run('ffmpeg', ['-y', '-v', 'error', '-ss', String(found.seconds / 3), '-i', file, '-frames:v', '1', '-update', '1', '-vf', 'scale=480:-2', path.join(dir, poster)]);
  const manifest = path.join(dir, 'frames.json');
  let old = {};
  if (fs.existsSync(manifest)) {
    try {
      old = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    } catch {
      stop(`${manifest} is not valid JSON. Fix it first; nothing was changed.`);
    }
  }
  const list = Array.isArray(old) ? old : old.sequences || (old.frames || old.video || old.src ? [old] : []);
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const entry = { id, title: title || name, video: shown, poster, fps: found.fps, ...(notes ? { notes } : {}) };
  fs.writeFileSync(manifest, `${JSON.stringify({ sequences: [entry, ...list.filter((s) => s?.id !== id)] }, null, 2)}\n`);
  return { published: shown, manifest, ...found };
}

/**
 * Seconds at which the picture changes to another shot. Compares the pattern of neighbouring small pictures, without
 * brightness and contrast, so a fade is no cut; and a cut has to stand out from the movement around it.
 */
function findCuts(file) {
  const [w, h, fps] = [48, 27, 24];
  const size = w * h * 3;
  const raw = spawnSync(process.env.NEXUS_FFMPEG || 'ffmpeg', ['-v', 'error', '-i', file, '-an', '-vf', `fps=${fps},scale=${w}:${h}:flags=area,format=rgb24`, '-f', 'rawvideo', '-'], { maxBuffer: 1024 ** 3 }).stdout || Buffer.alloc(0);
  const pattern = (i) => {
    const px = Float32Array.from(raw.subarray(i * size, (i + 1) * size));
    const mean = px.reduce((s, v) => s + v, 0) / size;
    const spread = Math.sqrt(px.reduce((s, v) => s + (v - mean) ** 2, 0) / size);
    return { spread, px: px.map((v) => (v - mean) / (spread || 1)) };
  };
  const change = [0];
  let before = raw.length >= size ? pattern(0) : null;
  for (let i = 1; i < Math.floor(raw.length / size); i++) {
    const now = pattern(i);
    // Nearly empty pictures (black, white) have no pattern to compare.
    change.push(before.spread < 4 || now.spread < 4 ? 0 : 1 - before.px.reduce((s, v, k) => s + v * now.px[k], 0) / size);
    before = now;
  }
  // The file may repeat pictures (12 a second in 24), so look a little further than the direct neighbours.
  return change.flatMap((c, i) => {
    const around = Math.max(0.01, ...change.slice(Math.max(0, i - 4), i), ...change.slice(i + 1, i + 5));
    return c > 0.08 && c > 3 * around ? [i / fps] : [];
  });
}

/** Takes a clip apart so that somebody who can only look at pictures can rebuild it: shots, stills, movement strips, colours and sound. */
function study(file, out) {
  if (!out) stop('Say where to put the study: --out <folder>');
  const about = check(file);
  if (!about.video) stop('The clip has no picture.');
  if (about.seconds > 600) stop('The clip is longer than 10 minutes. Cut out the part you need first.');
  fs.mkdirSync(out, { recursive: true });
  const at = (name) => path.join(out, name);
  const cuts = findCuts(file).filter((t, i, all) => t > 0.3 && t < about.seconds - 0.3 && (!i || t - all[i - 1] > 0.3));
  const edges = [0, ...cuts, about.seconds];
  let spans = edges.slice(0, -1).map((from, i) => ({ from, to: edges[i + 1] }));
  const found = spans.length;
  spans = spans.slice(0, 40);
  const still = ['-frames:v', '1', '-update', '1', '-vf', "scale='min(1280,iw)':-2"];
  const frames = [];
  const shots = spans.map(({ from, to }, i) => {
    const n = String(i + 1).padStart(2, '0');
    const long = to - from;
    const stills = [0.08, 0.5, 0.92].map((k, j) => {
      const time = from + long * k;
      const name = `shot-${n}-${'abc'[j]}.png`;
      run('ffmpeg', ['-y', '-v', 'error', '-ss', time.toFixed(3), '-i', file, ...still, at(name)]);
      frames.push({ src: name, caption: `Shot ${i + 1}, ${time.toFixed(2)} s` });
      return name;
    });
    // Sixteen moments of up to two seconds: enough to read a step cycle, a blow or the path of the camera.
    const window = Math.min(2, long * 0.96);
    const strip = `shot-${n}-movement.png`;
    run('ffmpeg', ['-y', '-v', 'error', '-ss', (from + (long - window) / 2).toFixed(3), '-t', window.toFixed(3), '-i', file, '-vf', `fps=${(16 / window).toFixed(4)},scale=400:-2,tile=4x4:padding=4`, '-frames:v', '1', '-update', '1', at(strip)]);
    const rgb = spawnSync(process.env.NEXUS_FFMPEG || 'ffmpeg', ['-v', 'error', '-ss', (from + long / 2).toFixed(3), '-i', file, '-frames:v', '1', '-vf', 'scale=4:3:flags=area,format=rgb24', '-f', 'rawvideo', '-']).stdout || Buffer.alloc(0);
    const colours = [...new Set(Array.from({ length: Math.floor(rgb.length / 3) }, (_, k) => `#${rgb.subarray(k * 3, k * 3 + 3).toString('hex')}`))];
    return { shot: i + 1, from: Number(from.toFixed(2)), to: Number(to.toFixed(2)), stills, movement: strip, seconds_between_movement_pictures: Number((window / 16).toFixed(3)), colours_top_to_bottom: colours };
  });
  if (about.audio) run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-vn', '-ac', '2', at('sound.wav')]);
  const name = path.parse(file).name;
  fs.writeFileSync(at('frames.json'), `${JSON.stringify({ sequences: [{ id: `study-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, title: `${name}: shots found`, fps: 1, frames }] }, null, 1)}\n`);
  const result = { clip: path.resolve(file), ...about, problems: undefined, shots, sound: about.audio ? 'sound.wav' : null, ...(found > spans.length ? { left_out: `${found - spans.length} further shots` } : {}) };
  fs.writeFileSync(at('study.json'), `${JSON.stringify(result, null, 1)}\n`);
  return { folder: out, ...result };
}

const [command, file, ...rest] = process.argv.slice(2);
const option = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : '');
if (!file || !['check', 'publish', 'study'].includes(command)) stop('Use: nexus-video.mjs check|publish|study <video> [--title "…"] [--notes "…"] [--out folder]');
console.log(JSON.stringify({ ok: true, ...(command === 'check' ? check(file) : command === 'study' ? study(file, option('--out')) : publish(file, option('--title'), option('--notes'))) }, null, 1));
