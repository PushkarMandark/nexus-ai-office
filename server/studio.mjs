/**
 * Video and 3D work needs real programs. This finds them and tells the agents who need them how to
 * call them, including plainly when a program is missing: an agent that is not told will happily
 * describe a model it never made.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gameTemplate } from '../shared/game-studio.js';
import { ASTROLOGY_TEMPLATES, OPS_SEARCH_TEMPLATES, STUDIO_TEMPLATES } from '../shared/studio-roles.js';

const STUDIO_ROLES = new Map([...STUDIO_TEMPLATES, ...ASTROLOGY_TEMPLATES, ...OPS_SEARCH_TEMPLATES].map((t) => [t.id, t]));
import { findCli } from './cli.mjs';

export const TOOLS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'tools');
/** Raise it when the guide changes: agents in a running session are then told once more. */
const GUIDE_VERSION = 4;

const CORE = { composer: ['video', 'music'], designer: ['ui', 'video', 'image'], frontend: ['ui'], 'game-designer': ['game', 'fx', 'music', 'image', 'mesh', 'texture', 'motion', 'world', 'unity', 'unreal'] };
const isFile = (p) => {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
};
const inside = (dir) => {
  try {
    return fs.readdirSync(dir).filter((n) => !n.startsWith('.')).sort().reverse().map((n) => path.join(dir, n));
  } catch {
    return [];
  }
};
/** An app started from the Dock does not get the shell's PATH, so look in the usual places as well. */
const locate = (cli, places) => places.find(isFile) || findCli(cli);

let cache = { at: 0, tools: null };
export function studioTools() {
  if (cache.tools && Date.now() - cache.at < 60000) return cache.tools;
  const brew = (n) => [`/opt/homebrew/bin/${n}`, `/usr/local/bin/${n}`];
  const winBlender = inside('C:\\Program Files\\Blender Foundation').map((d) => path.join(d, 'blender.exe'));
  const mac = (app) => [`/Applications/${app}`, path.join(os.homedir(), 'Applications', app)];
  const tools = {
    ffmpeg: locate('ffmpeg', brew('ffmpeg')),
    ffprobe: locate('ffprobe', brew('ffprobe')),
    blender: locate('blender', [...mac('Blender.app/Contents/MacOS/Blender'), ...winBlender]),
    unity:
      [...inside('/Applications/Unity/Hub/Editor').map((d) => path.join(d, 'Unity.app/Contents/MacOS/Unity')),
        ...inside('C:\\Program Files\\Unity\\Hub\\Editor').map((d) => path.join(d, 'Editor', 'Unity.exe'))].find(isFile) || null,
    houdini: [...inside('/Applications/Houdini').map((d) => path.join(d, 'Frameworks/Houdini.framework/Versions/Current/Resources/bin/hython')), ...inside('C:\\Program Files\\Side Effects Software').map((d) => path.join(d, 'bin', 'hython.exe'))].find(isFile) || findCli('hython') || null,
    unreal:
      [...inside('/Users/Shared/Epic Games').map((d) => path.join(d, 'Engine/Binaries/Mac/UnrealEditor-Cmd')),
        ...inside('C:\\Program Files\\Epic Games').map((d) => path.join(d, 'Engine\\Binaries\\Win64\\UnrealEditor-Cmd.exe'))].find(isFile) || null,
  };
  cache = { at: Date.now(), tools };
  return tools;
}

const SKILLS = ['ui', 'game', 'clip', 'video', 'film', 'fx', 'music', 'image', 'mesh', 'texture', 'motion', 'world', 'unity', 'unreal'];
const only = (...names) => Object.fromEntries(SKILLS.map((k) => [k, names.includes(k)]));

/** Which studio skills an employee has: the craft of a game team role, or read from the job they were hired for. */
export function studioSkills(agent) {
  const craft = (gameTemplate(agent.jdTemplateId) || STUDIO_ROLES.get(agent.jdTemplateId))?.studio;
  if (craft) return only(...craft);
  if (!agent.custom) return only(...(CORE[agent.id] || []));
  const job = [agent.role, ...(agent.skills || []), ...(agent.pipeline || [])].join(' ');
  const mesh = /blender|\b3d\b|\bmesh|\brig(s|ged|ging|ger)?\b|\bunity\b|\bunreal\b/i.test(job);
  return only(
    /\bui\b|\bux\b|user interface|web design|front.?end|mobile app/i.test(job) && 'ui',
    ...(/\bvideo|ffmpeg|remotion|motion design/i.test(job) ? ['video', 'film', 'fx', 'music'] : []),
    /\bmusic|\bsound|\baudio|\bsfx\b|compos(er|ing)\b/i.test(job) && 'music',
    ...(mesh ? ['image', 'mesh', 'texture', 'motion', 'world'] : []),
    /\bunity\b/i.test(job) && 'unity',
    /\bunreal\b/i.test(job) && 'unreal'
  );
}

const missing = (name, how) =>
  `${name} is NOT installed on this computer. Do not claim to have made or tested anything that needs it. Say so in your answer and tell the founder: ${how}`;

function videoGuide(t) {
  if (!t.ffmpeg || !t.ffprobe) return `VIDEO TOOLS: ${missing('FFmpeg', 'install it with "brew install ffmpeg" (Mac) and restart Nexus.')}`;
  const node = findCli('node') ? 'node' : `ELECTRON_RUN_AS_NODE=1 "${process.execPath}"`;
  const tool = `NEXUS_FFMPEG="${t.ffmpeg}" NEXUS_FFPROBE="${t.ffprobe}" ${node} "${path.join(TOOLS_DIR, 'nexus-video.mjs')}"`;
  return `VIDEO TOOLS (installed; you really can cut video here):
- FFmpeg: "${t.ffmpeg}", FFprobe: "${t.ffprobe}". Keep every edit as a script under video/ so a change is a re-run, and never overwrite the founder's source files.
- Before you use a filter, check this build has it ("${t.ffmpeg}" -filters). Without drawtext or subtitles, render titles and captions as transparent PNGs and place them with overlay.
- Look at your own work: extract stills from each cut, open them, and fix what is wrong before you deliver.
- Deliver every cut with: ${tool} publish video/<name>.mp4 --title "<title>" --notes "<what changed>"
  It checks for black or frozen picture, silence, loudness and sync, makes a playable copy when needed, and puts the video in Nexus → Frames, where the founder watches it. Fix or explain every problem it lists.`;
}

const GAME_GUIDE = `GAME TEAM: how this studio works together
- One home for everything: game/docs (design, story, plans), game/blender (scripts), game/source (.blend), game/export/<Name> (engine files), game/worlds (layouts), game/frames (stills and clips), game/unity or game/unreal (project code).
- game/docs/production.md is the shared list: each asset or feature with owner, status (blockout, in work, review, done), triangle budget and what it waits for. Read it before you start and update your own rows when you finish.
- Order of work: vision → playable blockout → concept → model → textures → rig → animation → world → light and effects → engine → test. Start from what exists; never redo another craft's work without telling its owner.
- Usual budgets unless the plan says otherwise: hero 30-80k triangles, other characters 10-30k, props 0.5-5k, up to 4 bone weights per vertex, 1-3 materials per asset, textures 1-2k.
- Do your own craft and relay the rest to the teammate who owns it, naming files, sizes, bones, clips and what you need back.
- When the founder marks an issue in the 3D window, repair the source file, export to the same place again and say what was wrong.
- Be honest about quality. Scripts give clean, usable game assets; they do not replace hand sculpting for close-up hero shots. Say what still needs an artist's hand.`;

const toolkit = (t) => `NEXUS_FFMPEG="${t.ffmpeg || 'ffmpeg'}" "${t.blender}" -b --factory-startup --python-exit-code 1 --python "${path.join(TOOLS_DIR, 'nexus3d.py')}" --`;
const needsBlender = (what) => `${what}: ${missing('Blender', 'install it with "brew install --cask blender" (Mac) or from blender.org.')}`;

function clipGuide(t) {
  const node = findCli('node') ? 'node' : `ELECTRON_RUN_AS_NODE=1 "${process.execPath}"`;
  return `FROM A VIDEO CLIP TO A GAME:
1. Study it: NEXUS_FFMPEG="${t.ffmpeg}" NEXUS_FFPROBE="${t.ffprobe}" ${node} "${path.join(TOOLS_DIR, 'nexus-video.mjs')}" study <clip> --out game/reference/<name>
   It finds the shots and writes three stills, a strip of sixteen movement pictures and the colours of each, plus the sound and study.json. Open every still and strip; do not guess from the file name.
2. Write game/docs/<name>-breakdown.md: per shot the camera (height, lens, move), the place (ground, buildings, plants, props with sizes in metres), every character (body, clothes, colours, proportions), every move with its timing, effects, light and mood. Mark what is hidden or only guessed.
3. Place: plan a kit of 5 to 15 reusable pieces, model them, and build a layout with the world command. Take scale from doors, people and steps. Set "start" where the clip's camera stands, and compare a preview from there with the still.
4. Characters: cut a clear front view (and a side view if there is one) out of a still for the image command, or model from it by script; then polish, texture, rig.
5. Moves: read the poses off the movement strip and write them as key poses for the animate command, at the same times. Use retarget if motion capture of the move is available. Check with motion, then put preview stills next to the strip.
6. Compare every result with its still (compare command, and your own eyes), fix the largest difference, and repeat at least twice.
7. Export pieces, characters and world for Unity and Unreal, make a short cutscene that repeats the first shot, and list in the breakdown what differs from the clip.
- Changes later: "make it night", "swap the hero", "wider street" are edits to the layout, pose or material files. Change those and rebuild; do not start again.
- "Similar" means the same kind of place, mood, build and movement, made new. Do not copy logos, names, recognisable characters or real people's faces from somebody else's film or game; design your own in their place and say so.
- One camera never shows everything: backs, hidden rooms and finger movement are your design. Say that plainly instead of claiming an exact copy.`;
}

function imageGuide(t) {
  if (!t.blender) return needsBlender('PICTURES TO 3D');
  return `PICTURES TO 3D (toolkit: ${toolkit(t)} <command>):
  image <front.png> <out.blend> --height 1.8 [--side side.png] [--back back.png]    solid model with the picture's colours; front plus side gives real proportions, one picture alone a rounded guess (--thickness 0.4 for flat things)
  image <picture> <out.blend> --relief 0.03       carvings, coins, tiles and ornaments: bright is high
  material <photo> <game/materials/name>          tiling colour, normal, roughness and height maps, and a .blend with the material
  compare <model> <reference.png> <out.png> [--angle 90] [--clip walk --time 0.4]    both side by side with their outlines on top of each other and the share that overlaps
- The subject needs a transparent or plain background. A model from pictures is a starting shape: smooth it, give it clean parts and proper joints, and use it as a guide to model over when it has to bend or be seen close up.
- To rebuild from any reference: list its parts and proportions, build, compare, fix the largest difference, repeat. Stop when you see no difference that matters, not after the first try.`;
}

function fxGuide(t) {
  if (!t.blender) return needsBlender('EFFECTS');
  return `EFFECTS (toolkit: ${toolkit(t)} <command>):
  vfx <game/vfx/name> --kind fire|smoke|explosion|magic|sparks [--color #35c8ff] [--frames 36] [--size 256] [--seed 2]    sprite sheet with transparency, settings for Unity and Unreal, and a preview in Nexus → Frames
  shatter <in> <out.blend> --pieces 30 --force 5 [--hit x y z] [--frames 90]    breaks a mesh with real physics; the result has a bone per piece and a clip, so preview and export work as usual
- For anything larger, write Blender scripts under game/blender/fx/: geometry nodes for procedural set-ups, Mantaflow for smoke, fire and liquid, rigid bodies, cloth and particle systems. Simulate small first, then raise the resolution. Bake to disk before you render, and keep every setting at the top of the script.
- Work in layers: core, debris, dust, sparks, light, after-effect. Light the surroundings with the flash. Time it to the animation: anticipation, impact, lingering.
- ${t.houdini ? `Houdini is installed: run Python with "${t.houdini}" <script.py>, build the network there, and save the .hip file beside the result.` : 'Houdini is not installed here. Build the same procedural set-ups in Blender, and do not claim to have used Houdini.'}
- Look at every effect frame by frame in the preview stills. An effect that is only correct in numbers is not finished.`;
}

function filmGuide(t) {
  if (!t.blender) return needsBlender('CUTSCENES');
  return `CUTSCENES AND FILMS (toolkit: ${toolkit(t)} <command>):
  cutscene <script.json> <game/cinematics/name> [--draft]    renders actors, cameras, titles, music and sounds to an .mp4, and keeps an editable .blend
      {"title": "The glade", "fps": 24, "size": [1920, 1080], "sky": "#8fb4d2", "fog": 60, "sun": {"height": 35, "side": 40, "power": 3, "color": "#fff1dc"},
       "set": "../../worlds/Glade/Glade.glb", "cast": {"hero": "../../export/Hero/Hero.glb"},
       "shots": [{"seconds": 3, "camera": [[4, -9, 2], [2, -6, 1.7]], "look": "hero", "lens": 35, "blur": 2.8, "text": "The glade", "fade_in": 0.8,
                  "acts": {"hero": {"clip": "walk", "at": [0, 0, 0], "to": [0, -3, 0]}}}],
       "music": "../../audio/theme.wav", "sounds": [{"at": 1.2, "file": "../../audio/sfx/step.wav"}]}
      Paths start at the script. Metres, Z up, turn 0 looks along -Y. Always render --draft first and look at stills of every shot.
- Order: script → shot list → draft → timing with sound → final render → publish with nexus-video. Rendering takes long: final pictures only after the draft is right.
- Good shots: one idea per shot; start wide, then close; move the camera for a reason; keep the eyes at a third of the height; stay on one side of the line between two people; cut on movement; let sound lead the picture. Match walking speed to the clip's ground speed, so feet do not slide.
- Pass effects, titles and generated pictures as extra layers with FFmpeg overlay (premultiply transparency) if the scene needs them.`;
}

function musicGuide(t) {
  if (!t.blender) return needsBlender('MUSIC AND SOUND');
  return `MUSIC AND SOUND (toolkit: ${toolkit(t)} <command>; you really can make playable audio here):
  music <audio/theme.wav> --mood calm|happy|epic|battle|tense|mystery|sad --bars 16 --key D [--bpm 96] [--seed 2] [--stems]    composes, plays and mixes a loop; writes .wav, .mid, one file per instrument and theme.score.json
  music <audio/theme.wav> --score <theme.score.json> [--stems]    plays a score you wrote or edited
      {"title", "bpm": 96, "beats": 64, "loop": true, "reverb": 0.3, "tracks": [{"name": "melody", "instrument": "strings", "volume": 0.9, "pan": 0.1, "notes": [["D4", 0, 1.5, 0.8], ["F4 A4", 2, 2, 0.6]]}]}
      A note is [name or names, start beat, length in beats, loudness 0-1]. Instruments: piano, pluck, bell, bass, strings, pad, flute, brass, choir, lead, drums (kick snare hat openhat clap tom cymbal taiko shaker).
  sfx <audio/sfx/name.wav> --kind jump|coin|laser|hit|explosion|footstep|whoosh|click|powerup|wind|rain [--seed 3]
- The composed piece is a sketch. Edit its score: a motif worth remembering, tension and release, a second section, space between phrases. Write your own score for anything important.
- Stems let the game add layers as danger rises. Keep loops free of clicks; the tool checks the join, silence and level.
- Everything appears in Nexus → Frames, where the founder listens and marks the second that sounds wrong. You cannot hear: say what you checked and ask the founder to listen. These are synthesised instruments, not recorded musicians or singers.`;
}

function meshGuide(t, skills) {
  if (!t.blender) return `3D TOOLS: ${missing('Blender', 'install it with "brew install --cask blender" (Mac) or from blender.org.')}`;
  const cmd = toolkit(t);
  const engine = (name, exe) =>
    exe ? `- ${name} is installed at "${exe}"; import the export there in batch mode and report the result.` : `- ${name} is not installed here: deliver import-ready files and say plainly that they were not opened in ${name}.`;
  return [
    `3D TOOLS (Blender is installed; you really can model, rig, animate and build worlds here):
- Model with your own Python scripts, kept under game/blender/: "${t.blender}" -b --factory-startup --python-exit-code 1 --python <script.py>. Save .blend files under game/source/. Metres, Z up, characters face -Y in a T- or A-pose with the feet at z=0.
- Shape a body from joined, overlapping forms (skin or subdivision modifiers, metaballs, sculpt-like displacement), not from separate boxes, and give every part a named material.
- Nexus toolkit: ${cmd} <command>
  inspect <file>                                  size, triangles, bones, clips and problems
  polish <in> <out.blend> [--fuse 120] [--bevel 0.01] [--subdivide 1] [--max-tris 15000] [--smooth 35]
  rig <in> <out.blend> --type humanoid            body skeleton (Unreal/Unity bone names), weights, idle/walk/run
  rig <in> <out.blend> --type chain --bones 8     tails, tentacles, snakes, ropes
  rig <in> <out.blend> --type custom --joints bones.json   any other mesh: [{"name","head","tail","parent"}], parents first
  preview <file> <game/frames/name> [--clip walk] turntable or animation stills for Nexus → Frames (--cpu if the GPU is unavailable)
  export <file> <game/export/name> --name Hero    GLB, Unity FBX with LODs, Unreal FBX in cm with UCX_ collision, all read back and checked
                                                  (--collision parts gives each separate part its own shape, so doorways stay open)`,
    skills.texture &&
      `- Textures. Blender's procedural materials do not leave Blender, so bake them before export:
  texture <in> <out.blend> [--size 2048]          one UV layout and colour, roughness, metallic and normal images in textures/. Bake before you rig.`,
    skills.motion &&
      `- Animation:
  retarget <in> <moves.bvh|fbx|glb> <out.blend> --clip name [--in-place] [--loop]    puts motion capture or another skeleton's clip on this one
  animate <in> <out.blend> --clip attack --poses attack.json    new clip from key poses. JSON: {"frames": 30, "loop": false, "keys": [{"at": 0},
      {"at": 0.4, "turn": {"upperarm_r": [["X", -90]], "lowerarm_r": [["X", -40]]}, "move": {"pelvis": [0, -0.05, -0.04]}}, {"at": 1}]}
      "at" runs 0 to 1. X turns forward and back (negative swings a hanging limb forward), Y sideways, Z twists; "move" is in metres. Unnamed bones keep the idle pose.
  motion <file> [--clip walk]                     finds torn skin, feet under the floor, jumps and loops that do not close, with bone and frame;
                                                  also gives each clip's ground speed, which the programmer needs so that feet do not slide.
  Run motion on every clip, then look at its preview stills. A clean report does not mean that a movement looks good.`,
    skills.world &&
      `- Worlds. A level is a layout file of pieces, so moving a wall is one number:
  world <layout.json> <game/worlds/Name> --name Name    builds .blend, .glb, terrain, a layout for the engines and importer scripts for Unity and Unreal
      {"terrain": {"size": 80, "height": 5, "seed": 3, "flat": [[x, y, radius]], "color": [0.16, 0.24, 0.09]}, "pieces": {"wall": "../export/wall/Wall.glb"},
       "place": [{"piece": "wall", "at": [0, 4, 0], "turn": 90, "row": 5, "step": [4, 0, 0]}],
       "scatter": [{"piece": "tree", "count": 120, "area": [-38, -38, 38, 38], "avoid": [[0, 0, 14]], "gap": 2, "scale": [0.8, 1.3], "seed": 7}], "start": [0, -10, 0]}
  To rebuild a place from a map or photo from above: "terrain": {"image": "height.png", ...} takes the ground from a height map (bright is high) and "mask": "forest.png" in a scatter covers only its bright parts; north is up.
  Heights are measured from the ground. It reports floating, doubled and unused pieces. Copies share one mesh, so repeat pieces freely. The founder can walk through the world in Nexus → Frames from "start".
  Build the grey blockout first, at true scale: doors 2.1 m, steps 0.18 m, eye height 1.65 m.`,
    `- Usual order: model → polish (--fuse for a body made of parts)${skills.texture ? ' → texture' : ''} → rig${skills.motion ? ' → animate → motion' : ''} → preview → export. If a joint sits wrong, pass --joints with corrected positions (the rig command prints the ones it used). The humanoid rig has no finger or face bones; add those with your own script if the brief needs them.
- Look at your own work: open the preview stills, judge silhouette, proportions, shading and how the skin bends at shoulders, hips and knees, and improve it before you deliver. Every line starting with NEXUS3D is a JSON report; fix or explain every problem in it.
- GLB and FBX files appear in Nexus → Frames, where the founder turns the model, sees its bones, plays its clips and marks what is wrong.`,
    skills.unity && engine('Unity', t.unity),
    skills.unreal && engine('Unreal Engine', t.unreal),
  ]
    .filter(Boolean)
    .join('\n');
}

function guideFor(skills) {
  const tools = studioTools();
  return [skills.ui && uiGuide(), skills.game && GAME_GUIDE, skills.clip && clipGuide(tools), skills.video && videoGuide(tools), skills.film && filmGuide(tools), skills.fx && fxGuide(tools), skills.music && musicGuide(tools), skills.image && imageGuide(tools), skills.mesh && meshGuide(tools, skills), !skills.mesh && (skills.unity || skills.unreal) && engineGuide(tools, skills)]
    .filter(Boolean)
    .join('\n\n');
}

/** Programmers get finished assets, so they hear about the engines and what the artists deliver, not about Blender. */
function engineGuide(t, skills) {
  const line = (name, exe) => (exe ? `- ${name} is installed at "${exe}": compile and test there in batch mode and report the result.` : `- ${name} is NOT installed here. Write the project code and say plainly that it was not compiled or run in ${name}.`);
  return [
    'ENGINES:',
    skills.unity && line('Unity', t.unity),
    skills.unreal && line('Unreal Engine', t.unreal),
    '- Artists deliver game/export/<Name>/unity/*.fbx (metres, LOD groups by name, *_Collision.fbx) and unreal/SM_* or SK_*.fbx (centimetres, UCX_ collision). Worlds in game/worlds/<Name> come with a .layout.json and an importer script for each engine.',
    '- Keep game rules in plain code that can be tested without the engine wherever possible, and run those tests.',
  ]
    .filter(Boolean)
    .join('\n');
}

/** The part of an agent's brief about game, video and 3D work; empty for everybody else. */
export const studioGuide = (agent) => guideFor(studioSkills(agent));

/** Changes whenever the agent should hear the guide again: new text, or a program that was (un)installed. */
export function studioGuideKey(agent) {
  if (!Object.values(studioSkills(agent)).some(Boolean)) return '';
  return [GUIDE_VERSION, ...Object.values(studioTools()).map(Boolean).map(Number)].join('-');
}

const REPAIR = {
  mesh: 'Repair the shape in the source .blend or its script (inspect lists open edges and loose parts), then rig again if the mesh changed under a skeleton.',
  rig: 'Correct the joints or skin weights at the marked bones. Test with the motion command and with a preview of the marked clip and moment.',
  animation: 'Correct the marked clip at the marked time. Run the motion command on it and look at its preview stills before and after.',
  material: 'Correct the material or UV layout, bake the textures again and compare a preview still with the founder’s picture.',
  world: 'Correct the layout .json (or the piece itself) and build the world again to the same folder. Do not move pieces inside the exported file.',
  'effect-3d': 'Change the force, pieces, hit point or timing in the effect script, simulate again and look at every preview still.',
  effect: 'Change the recipe of the effect (kind, colour, timing, seed or your own script), render it again and look at it frame by frame.',
  music: 'Edit the score at the marked second (beat = second × bpm / 60) and play it again to the same file. Do not start a new piece unless asked.',
  sound: 'Make the sound again with other settings and write it to the same file.',
  picture: 'Correct the shot in the edit or render script, then publish the new cut under the same name.',
  timing: 'Correct the cut or the sound at the marked time, then publish the new cut under the same name.',
};
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const num = (v, digits = 2) => (Number.isFinite(Number(v)) && v !== null ? Number(Number(v).toFixed(digits)) : null);

/** Keeps only known fields of the founder's marks, with bounded sizes: they come from the browser. */
export function cleanMarks(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, 12).map((m) => ({
    part: text(m?.part, 80),
    material: text(m?.material, 80),
    bone: text(m?.bone, 80),
    at: Array.isArray(m?.at) && m.at.length === 3 && m.at.every((v) => num(v) !== null) ? m.at.map((v) => num(v, 3)) : null,
    spot: Array.isArray(m?.spot) && m.spot.length === 2 && m.spot.every((v) => num(v) !== null) ? m.spot.map((v) => Math.round(num(v, 3) * 100)) : null,
    clip: text(m?.clip, 80),
    time: num(m?.time),
    frame: num(m?.frame, 0),
  }));
}

/** The task an agent gets when the founder points at something wrong in a model, world or video. */
/** Tools for looking at somebody else's work, by kind of file. */
export function reviewGuide(kinds) {
  const t = studioTools();
  const node = findCli('node') ? 'node' : `ELECTRON_RUN_AS_NODE=1 "${process.execPath}"`;
  const lines = [];
  if (kinds.includes('model') && t.blender) lines.push(`${toolkit(t)} preview <model> .nexus/checks/<name> [--clip walk] --frames 8    turntable or clip stills; also: inspect, motion, compare <model> <reference.png> <out.png>`);
  if ((kinds.includes('video') || kinds.includes('sound')) && t.ffmpeg) lines.push(`NEXUS_FFMPEG="${t.ffmpeg}" NEXUS_FFPROBE="${t.ffprobe}" ${node} "${path.join(TOOLS_DIR, 'nexus-video.mjs')}" study <video> --out .nexus/checks/<name>    stills, movement strips and colours of every shot; "check" measures a video or sound`);
  if (kinds.includes('ui')) lines.push(`${node} "${path.join(TOOLS_DIR, 'nexus-ui.mjs')}" check <http://localhost:… or page.html> --out .nexus/checks/<name>    pictures for phone, tablet and desktop with measured faults (Nexus has made some already if a folder is named above)`);
  if (kinds.includes('effect')) lines.push('The stills of an effect are in the frames/ folder beside it.');
  return lines.length ? `\nTools for looking (write only below .nexus/checks):\n${lines.map((l) => `  ${l}`).join('\n')}` : '';
}

const uiGuide = () => {
  const node = findCli('node') ? 'node' : `ELECTRON_RUN_AS_NODE=1 "${process.execPath}"`;
  return `UI CHECK (use it on every screen you design or build):
  ${node} "${path.join(TOOLS_DIR, 'nexus-ui.mjs')}" check <http://localhost:… or page.html> --out design/checks/<screen> [--dark]
  It opens the page as phone, tablet and desktop, takes a picture of each and measures: script errors, pictures that do not load, sideways scrolling, cut or tiny text, weak contrast, covered or tiny buttons, controls without a name.
- Correct everything it lists, then open the pictures and judge like a designer: order of importance, one main action, spacing, alignment, states (empty, loading, error, focus), wording. Repeat until neither the tool nor your eyes find anything.
- If the browser cannot start in your sandbox, say so. Nexus runs the same check when you finish and sends the faults back to you.`;
};

export function issueMessage({ agent, file, title, type, marks, description, screenshot }) {
  const film = !['mesh', 'rig', 'animation', 'material', 'world', 'effect-3d'].includes(type);
  const need = { music: 'music', sound: 'music', effect: 'fx', 'effect-3d': 'fx' }[type] || (film ? 'video' : 'mesh');
  const place = (m, i) =>
    `${i + 1}. ${[
      m.part && `part "${m.part}"`,
      m.material && `material "${m.material}"`,
      m.bone && `moved by bone "${m.bone}"`,
      m.at && `at x ${m.at[0]}, y ${m.at[1]}, z ${m.at[2]} m (Blender axes, Z up)`,
      m.spot && `${m.spot[0]}% from the left and ${m.spot[1]}% from the top of the picture`,
      m.clip && `clip "${m.clip}"`,
      m.time !== null && `at ${m.time} s`,
      m.frame !== null && `frame ${m.frame}`,
    ]
      .filter(Boolean)
      .join(', ')}`;
  const skills = studioSkills(agent);
  const knows = skills[need];
  return [
    `The founder looked at "${title}" in Nexus → Frames and marked something that must be fixed.`,
    `File: ${file}`,
    `What is wrong (${type}): ${description}`,
    marks.length ? `Marked places (numbered in the picture):\n${marks.map(place).join('\n')}` : 'No single place was marked: it concerns the whole thing.',
    screenshot && `Picture of what the founder saw, with the numbered marks: ${screenshot}. Open it first.`,
    `How to go about it:
- See the fault for yourself before you change anything, and find its cause.
- ${REPAIR[type]}
- Work on the source, not on the exported file, and write the result to the same place (${file}), so the founder sees the repaired version when they look again.${film ? '' : ' Export the whole set, so the Unity and Unreal files get the repair too.'}
- Check that nothing else broke, then answer briefly: the cause, what you changed, what you checked, and anything you could not repair.`,
    !knows && guideFor(only(need, ...(need === 'mesh' ? ['texture', 'motion', 'world'] : []))),
  ]
    .filter(Boolean)
    .join('\n\n');
}
