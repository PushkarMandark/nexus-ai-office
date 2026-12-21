import fs from 'node:fs';
import path from 'node:path';

const IMAGE_EXT = new Set(['.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif']);
const VIDEO_EXT = new Set(['.mp4', '.webm', '.mov', '.m4v']);
const SKIP_DIRS = new Set([
  '.nexus',
  'node_modules',
  '.git',
  'dist',
  'build',
  'release',
  'coverage',
  '.next',
  '.vite',
  '.cache',
  'out',
  'target',
  'venv',
  '.venv',
  '__pycache__',
  'vendor',
  '.turbo',
]);
const MANIFEST_NAMES = ['frames.json', 'storyboard.json', 'frame-manifest.json'];
const FRAME_DIR_RE = /^(frames?|storyboards?|animatics?|frame[-_ ]?sequences?|sequences?)$/i;
const FRAME_FILE_RE = /^(frame|shot|state|ui|scene|step|beat)[-_ ]?\d+/i;

function isImage(file) {
  return IMAGE_EXT.has(path.extname(file).toLowerCase());
}
function isVideo(file) {
  return VIDEO_EXT.has(path.extname(file).toLowerCase());
}
function toPosix(p) {
  return p.replace(/\\/g, '/');
}
function naturalCompare(a, b) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}
function slugify(text, fallback = 'sequence') {
  const s = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return s || fallback;
}
function assetUrl(projectId, relRelPath) {
  return `/api/projects/${encodeURIComponent(projectId)}/asset?path=${encodeURIComponent(toPosix(relRelPath))}`;
}

/** Resolve a project-relative media path safely (no traversal, media extensions only). */
export function resolveProjectAsset(project, relPath) {
  if (!relPath || typeof relPath !== 'string') return null;
  const root = path.resolve(project.folder);
  const abs = path.resolve(root, relPath);
  if (abs !== root && !abs.startsWith(root + path.sep)) return null;
  const ext = path.extname(abs).toLowerCase();
  if (!IMAGE_EXT.has(ext) && !VIDEO_EXT.has(ext)) return null;
  try {
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return null;
  } catch {
    return null;
  }
  return abs;
}

function safeProjectFile(project, abs) {
  const root = path.resolve(project.folder);
  const resolved = path.resolve(abs);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) return null;
  try {
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null;
  } catch {
    return null;
  }
  return resolved;
}

function normalizeManifest(project, manifestPath, raw) {
  const manifestDir = path.dirname(manifestPath);
  let rawSequences = [];
  if (Array.isArray(raw)) rawSequences = raw;
  else if (raw && Array.isArray(raw.sequences)) rawSequences = raw.sequences;
  else if (raw && (raw.frames || raw.video || raw.src)) rawSequences = [raw];
  const results = [];
  const usedIds = new Set();

  rawSequences.slice(0, 36).forEach((seq, index) => {
    if (!seq || typeof seq !== 'object') return;
    const title = String(seq.title || seq.name || `Frame sequence ${index + 1}`).slice(0, 120);
    let id = slugify(seq.id || seq.slug || title, `sequence-${index + 1}`);
    let unique = id;
    let n = 2;
    while (usedIds.has(unique)) unique = `${id}-${n++}`;
    id = unique;
    usedIds.add(id);
    const fps = Math.min(60, Math.max(1, Number(seq.fps) || 4));
    const notes = seq.notes || seq.description ? String(seq.notes || seq.description).slice(0, 500) : undefined;
    const dirRel = toPosix(path.relative(project.folder, manifestDir)) || '.';

    const resolveLocal = (src) => {
      if (!src || typeof src !== 'string') return null;
      if (/^(https?:)?\/\//i.test(src) || src.startsWith('data:')) return null;
      const abs = path.resolve(manifestDir, src);
      return safeProjectFile(project, abs);
    };

    // Video sequence
    const videoCandidate = seq.video || (typeof seq.src === 'string' && !Array.isArray(seq.frames) && isVideo(seq.src) ? seq.src : null);
    if (videoCandidate) {
      const abs = resolveLocal(videoCandidate);
      if (abs && isVideo(abs)) {
        const rel = toPosix(path.relative(project.folder, abs));
        results.push({
          id,
          title,
          fps,
          notes,
          dir: dirRel,
          source: 'manifest',
          frames: [],
          video: { src: assetUrl(project.id, rel), name: path.basename(abs) },
        });
        return;
      }
    }

    // Image / storyboard sequence
    const rawFrames = Array.isArray(seq.frames) ? seq.frames : [];
    const frames = [];
    for (const item of rawFrames.slice(0, 240)) {
      const srcRaw = typeof item === 'string' ? item : item?.src || item?.file || item?.image || item?.path;
      const abs = resolveLocal(srcRaw);
      if (!abs) continue;
      if (isVideo(abs)) {
        // A manifest can also point to a single video in its frames list.
        if (!frames.length && rawFrames.length === 1) {
          const rel = toPosix(path.relative(project.folder, abs));
          results.push({
            id,
            title,
            fps,
            notes,
            dir: dirRel,
            source: 'manifest',
            frames: [],
            video: { src: assetUrl(project.id, rel), name: path.basename(abs) },
          });
          return;
        }
        continue;
      }
      if (!isImage(abs)) continue;
      const rel = toPosix(path.relative(project.folder, abs));
      frames.push({
        src: assetUrl(project.id, rel),
        name: path.basename(abs),
        caption: typeof item === 'object' && item ? String(item.caption || item.title || item.label || '').slice(0, 220) : '',
      });
    }
    if (frames.length) {
      results.push({ id, title, fps, notes, dir: dirRel, source: 'manifest', frames, video: null });
    }
  });
  return results;
}

function autoSequencesForDir(project, dir, files, dirRel, dirName, parentName) {
  const results = [];
  const images = files.filter(isImage).sort(naturalCompare);
  const videos = files.filter(isVideo).sort(naturalCompare);
  const isFrameDir = FRAME_DIR_RE.test(dirName) || FRAME_FILE_RE.test(dirName);
  const hasFrameNames = images.some((f) => FRAME_FILE_RE.test(f));
  const hasStoryVideo = videos.some((f) => /(animatic|storyboard|trailer|teaser|walkthrough|cutscene|sequence)/i.test(f));

  if (images.length >= 2 && (isFrameDir || hasFrameNames)) {
    const baseId = slugify(`${parentName}-${dirName}`.replace(project.name, '').trim() || dirName);
    const frames = images.map((name) => ({
      src: assetUrl(project.id, path.posix.join(dirRel, name)),
      name,
      caption: '',
    }));
    results.push({
      id: `auto-${baseId}`,
      title: `${parentName} — ${dirName}`.replace(/^—\s*/, '').trim(),
      fps: 4,
      notes: 'Auto-detected frame sequence (add frames.json in this folder for titles, captions and fps).',
      dir: dirRel,
      source: 'auto',
      frames,
      video: null,
    });
  }

  if (videos.length >= 1 && (isFrameDir || hasStoryVideo)) {
    for (const name of videos.slice(0, 6)) {
      results.push({
        id: `auto-${slugify(`${dirName}-${name}`)}`,
        title: `${parentName} — ${name}`.replace(/^—\s*/, '').trim(),
        fps: 24,
        notes: 'Video found automatically — step through it frame by frame.',
        dir: dirRel,
        source: 'auto',
        frames: [],
        video: { src: assetUrl(project.id, path.posix.join(dirRel, name)), name },
      });
    }
  }
  return results;
}

/** Scan a project workspace for agent-generated frame sequences and videos. */
export function scanProjectFrames(project) {
  const root = path.resolve(project.folder);
  const sequences = [];
  const usedIds = new Set();
  let visited = 0;

  const addSequences = (list) => {
    for (const seq of list) {
      if (sequences.length >= 48) return;
      let id = seq.id;
      let n = 2;
      while (usedIds.has(id)) id = `${seq.id}-${n++}`;
      usedIds.add(id);
      sequences.push({ ...seq, id });
    }
  };

  const walk = (dir, depth) => {
    if (depth > 5 || visited > 900 || sequences.length >= 48) return;
    visited += 1;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const files = [];
    const subdirs = [];
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith('.')) subdirs.push({ name: entry.name, full });
      } else if (entry.isFile()) {
        files.push(entry.name);
      }
    }

    let handledByManifest = false;
    for (const name of MANIFEST_NAMES) {
      if (!files.includes(name)) continue;
      const manifestPath = path.join(dir, name);
      try {
        const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        const normalized = normalizeManifest(project, manifestPath, raw);
        if (normalized.length) {
          addSequences(normalized);
          handledByManifest = true;
        }
      } catch {
        /* invalid manifest — fall back to auto detection below */
      }
    }

    if (!handledByManifest) {
      const dirName = path.basename(dir);
      const parentName = dir === root ? slugify(project.name, 'nexus') : path.basename(path.dirname(dir));
      const dirRel = toPosix(path.relative(project.folder, dir)) || '.';
      const isRelevantDir =
        dir === root
          ? files.some((f) => isVideo(f) && /(animatic|storyboard|trailer|teaser|walkthrough|cutscene|sequence)/i.test(f)) ||
            files.some((f) => isImage(f) && FRAME_FILE_RE.test(f))
          : true;
      if (isRelevantDir) {
        const auto = autoSequencesForDir(project, dir, files, dirRel, dir === root ? slugify(project.name, 'project') : dirName, parentName);
        addSequences(auto);
      }
    }

    for (const sub of subdirs) walk(sub.full, depth + 1);
  };

  walk(root, 0);
  // Manifest sequences first, then auto-detected, stable natural order within each group.
  sequences.sort((a, b) => {
    if (a.source !== b.source) return a.source === 'manifest' ? -1 : 1;
    return a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
  });
  return sequences;
}
