// The game team: one specialist per craft, as studios that make big games divide the work. `studio` says
// which parts of the tool guide (server/studio.mjs) a role is taught; `person` is who the one-click hire brings in.

const R = {
  blender: { repo: 'blender/blender', why: 'Modelling, armatures, baking and rendering from Python scripts.' },
  gltf: { repo: 'KhronosGroup/glTF', why: 'Material, skin and animation conventions that engines share.' },
  validator: { repo: 'KhronosGroup/glTF-Validator', why: 'Checking that exported models are valid.' },
  gltfio: { repo: 'KhronosGroup/glTF-Blender-IO', why: 'How skins, clips and materials leave Blender.' },
  ueStyle: { repo: 'Allar/ue5-style-guide', why: 'Widely used naming and structure rules for Unreal projects.' },
  unityInput: { repo: 'Unity-Technologies/InputSystem', why: 'Input handling across devices in Unity.' },
  godot: { repo: 'godotengine/godot', why: 'Open engine source: animation, physics, rendering and tools.' },
  mesh: { repo: 'zeux/meshoptimizer', why: 'Reducing and ordering geometry for real-time use.' },
};

const role = (id, person, name, avatar, dress, studio, summary, responsibilities, skills, github) => ({
  id,
  category: 'Games & 3D',
  title: name,
  role: name,
  person,
  studio,
  summary,
  responsibilities,
  skills,
  github,
  suggestedAvatar: avatar,
  suggestedDress: dress,
});

/** @type {Array<{ id: string, category: string, title: string, role: string, person: string, studio: string[], summary: string, responsibilities: string[], skills: string[], github: Array<{ repo: string, why: string }>, suggestedAvatar: string, suggestedDress: string }>} */
export const GAME_TEMPLATES = [
  role('jd-game-director', 'Helena Voss', 'Game Director', 'lead', '#9f1239', ['game'], 'Holds the vision and decides what is good enough to ship.', [
    'Write the vision: player fantasy, three to five pillars, target players, platforms and what the game is not.',
    'Turn the vision into a vertical slice: one short stretch of the game at final quality.',
    'Run a review at every gate and answer with keep, change or cut, always with a reason.',
    'Play the build and compare it with the pillars; settle conflicts between crafts.',
    'Keep a decision log so the team never argues the same point twice.',
  ], ['Creative direction', 'Vertical slice', 'Pillars', 'Milestone reviews', 'Scope'], [R.godot, { repo: 'ellisonleao/magictools', why: 'A broad list of game making resources by craft.' }]),
  role('jd-game-producer', 'Tomas Reyes', 'Game Producer', 'trailblazer', '#b45309', ['game'], 'Turns an ambitious game into a plan the team can finish.', [
    'Keep the asset and feature list: owner, status, dependencies, triangle and memory budget.',
    'Order the work so nobody waits: blockout before art, rig before animation, layout before lighting.',
    'Track milestones from prototype to vertical slice, alpha and beta, with clear exit rules.',
    'Watch scope and risk every week and propose cuts early.',
    'Chase open findings from the founder’s 3D and video reviews until they are closed.',
  ], ['Production planning', 'Asset tracking', 'Milestones', 'Risk', 'Scope control'], [{ repo: 'github/spec-kit', why: 'Turning intent into plans and tasks people can follow.' }, R.godot]),
  role('jd-level-designer', 'Ines Duarte', 'Level Designer', 'explorer', '#0e7490', ['game', 'image', 'mesh', 'world'], 'Builds spaces that lead, challenge and surprise the player.', [
    'Draw the level flow: goals, landmarks, sight lines, pacing, cover, secrets and the way back.',
    'Build a grey blockout at true scale as a layout file, and walk it before any art is made.',
    'Place encounters, pickups, triggers and checkpoints, and list them for the programmers.',
    'Replace blockout pieces with finished kit pieces without breaking distances and jumps.',
    'Fix floating, overlapping and unreachable pieces that the world check or the founder reports.',
  ], ['Level flow', 'Blockouts', 'Encounter design', 'World layouts', 'Playtesting'], [R.godot, R.blender]),
  role('jd-environment-artist', 'Oskar Lind', 'Environment Artist', 'aviator', '#166534', ['game', 'image', 'mesh', 'texture', 'world'], 'Builds worlds out of modular pieces that snap together and run fast.', [
    'Write a kit plan: grid size, piece list, style, materials and triangle budget per piece.',
    'Model modular walls, floors, rocks, terrain and foliage with reproducible Blender scripts.',
    'Keep pivots, grid sizes and names consistent so level designers can snap pieces together.',
    'Dress the level with the world tool: terrain, placed pieces and scattered plants, then walk through it.',
    'Export each piece for Unity and Unreal with levels of detail and collision, plus an asset list.',
  ], ['Modular kits', 'Terrain & foliage', 'Set dressing', 'Blender', 'Unity & Unreal export'], [R.blender, R.mesh, R.gltf]),
  role('jd-3d-artist', 'Yuki Tanabe', '3D Artist', 'creative', '#4d7c0f', ['game', 'image', 'mesh', 'texture'], 'Models props, weapons, vehicles and hard surfaces that hold up close.', [
    'Create reference boards and block out shapes before adding detail.',
    'Model, texture and light props, vehicles and hard surfaces with reproducible Blender scripts.',
    'Polish the mesh: clean topology, normals, bevels, UVs and a triangle budget that suits the target.',
    'Look at turntable stills from every side and improve the model before showing it.',
    'Export GLB and FBX files with correct scale, pivots, names, levels of detail and collision.',
  ], ['Blender', '3D modelling', 'Hard surface', 'Texturing & lighting', 'glTF', 'Optimisation'], [R.blender, { repo: 'mrdoob/three.js', why: 'Real-time 3D for the web.' }, R.gltf]),
  role('jd-character-artist', 'Noor Haddad', 'Character Artist', 'creative', '#be185d', ['game', 'image', 'mesh', 'texture'], 'Sculpts heroes, enemies and creatures with a silhouette you remember.', [
    'Draw up a character sheet: silhouette, proportions, clothing, colours and triangle budget.',
    'Model the body in Blender as one clean skin in a T- or A-pose, with separate named materials.',
    'Place enough edge loops at shoulders, elbows, hips and knees for the rig to bend.',
    'Bake skin, cloth and metal to texture maps and check them under neutral light.',
    'Hand a polished, unrigged mesh to the rigger, and repair mesh faults the founder marks.',
  ], ['Character modelling', 'Sculpting', 'Anatomy', 'Topology', 'Blender', 'Texture baking'], [R.blender, R.gltfio, R.validator]),
  role('jd-rigger', 'Mateo Silva', 'Rigger & Technical Animator', 'coder', '#6d28d9', ['game', 'mesh', 'motion'], 'Gives bodies, creatures and machines bones that move the way they should.', [
    'Add skeletons to people, creatures, machines and props, with names Unity and Unreal understand.',
    'Correct joints that sit wrong and paint weights until shoulders, hips and knees keep their volume.',
    'Test each rig with extreme poses and the motion check before animators get it.',
    'Repair tearing, collapsing or lagging skin that the founder marks in the 3D window.',
    'Document every skeleton: bones, sockets, limits and which clips it carries.',
  ], ['Rigging', 'Skin weights', 'Skeletons', 'Blender Python', 'Motion checks', 'Unity & Unreal export'], [R.blender, R.gltfio, R.godot]),
  role('jd-game-animator', 'Clara Moreau', 'Game Animator', 'storyteller', '#c2410c', ['game', 'mesh', 'motion'], 'Makes movement that reads instantly and feels good under the thumb.', [
    'List every clip the game needs: name, length, loop, speed and the moment that counts.',
    'Animate idle, walk, run, jump, attack, hit and death from pose lists, with anticipation and follow-through.',
    'Check loops, foot contact, floor contact and snapping with the motion check, then watch each clip.',
    'Give programmers the ground speed and event times of every clip.',
    'Fix the clip, frame and bone that the founder marks as broken.',
  ], ['Game animation', 'Posing & timing', 'Loops', 'Motion checks', 'Blender'], [R.blender, R.gltfio, R.godot]),
  role('jd-texture-artist', 'Femi Adeyemi', 'Texture & Material Artist', 'director', '#a16207', ['game', 'image', 'mesh', 'texture'], 'Makes stone feel like stone and wear tell a story.', [
    'Write a material guide: surfaces, colour range, roughness range, wear and texture density per metre.',
    'Build procedural Blender materials and bake them to colour, roughness, metal and normal maps.',
    'Keep texture density even across neighbouring assets and reuse maps where nobody will notice.',
    'Check materials in daylight, shade and at night before approving them.',
    'Fix seams, stretching and flat surfaces that the founder marks.',
  ], ['PBR materials', 'Procedural textures', 'Texture baking', 'UV layout', 'Blender'], [R.blender, R.gltf, { repo: 'AcademySoftwareFoundation/MaterialX', why: 'Describing materials that move between tools.' }]),
  role('jd-lighting-artist', 'Anya Petrova', 'Lighting Artist', 'nightowl', '#4338ca', ['game', 'mesh', 'world'], 'Leads the eye and sets the mood with light.', [
    'Write a light plan per area: time of day, key colour, contrast and what the player should see first.',
    'Light levels and cinematics in Blender for review, and note engine values for the final build.',
    'Render stills at the player’s eye height and compare them with the plan.',
    'Set exposure, fog and colour grading within the frame budget.',
    'Fix dark paths, burnt highlights and leaking light that the founder marks.',
  ], ['Lighting', 'Mood & colour', 'Fog & exposure', 'Look development', 'Blender'], [R.blender, { repo: 'google/filament', why: 'Clear reference for physically based light and cameras.' }]),
  role('jd-vfx-artist', 'Ravi Menon', 'VFX Artist', 'coder', '#991b1b', ['game', 'fx', 'mesh', 'video'], 'Fire, impact, magic and weather that sell every action.', [
    'List effects with purpose, trigger, length, size and particle budget.',
    'Design timing first: build-up, peak and fade, matched to the animation’s contact frame.',
    'Make sprite sheets, meshes and shaders with Blender and scripts, and preview them as short videos.',
    'Write the Unity VFX or Unreal Niagara setup with exact values.',
    'Keep effects readable in combat and within the overdraw budget.',
  ], ['Particles', 'Sprite sheets', 'Shaders', 'Timing', 'Blender', 'FFmpeg'], [R.blender, R.godot]),
  role('jd-fx-td', 'Kaito Mori', 'FX Technical Director', 'coder', '#0f172a', ['game', 'fx', 'mesh', 'motion', 'film', 'video'], 'Builds simulations the Houdini way: procedural, layered and easy to change.', [
    'Break the reference into layers: core, debris, dust, sparks, light and after-effect, each with its own timing.',
    'Build every effect as a recipe of steps with named settings, so another version is a new number and not new work.',
    'Simulate destruction, smoke, fire, liquid, cloth and crowds in Blender, or in Houdini when it is installed.',
    'Deliver for games as sprite sheets, skinned debris clips and meshes, and for film as rendered passes.',
    'Composite the passes with the shot, check them in motion and revise from marks at exact times.',
  ], ['Procedural effects', 'Simulation', 'Destruction', 'Geometry nodes', 'Compositing', 'Houdini', 'Blender'], [{ repo: 'sideeffects/HoudiniEngineForUnreal', why: 'How procedural assets reach Unreal.' }, { repo: 'sideeffects/HoudiniEngineForUnity', why: 'How procedural assets reach Unity.' }, R.blender]),
  role('jd-technical-artist', 'Jonas Weber', 'Technical Artist', 'analyst', '#0f766e', ['game', 'mesh', 'texture', 'motion', 'world', 'unity', 'unreal'], 'Bridges art and code, and keeps the whole pipeline honest.', [
    'Set budgets for triangles, bones, materials, textures and draw calls per asset type.',
    'Automate the path from Blender to engine and refuse assets that fail the checks.',
    'Write shaders and import scripts for Unity and Unreal.',
    'Find what makes a frame slow and fix it together with the artists.',
    'Solve faults that cross crafts: wrong scale, broken normals, missing clips, bad collision.',
  ], ['Asset pipeline', 'Shaders', 'Performance budgets', 'Python tools', 'Unity & Unreal import', 'Blender'], [R.mesh, R.gltfio, R.ueStyle, R.validator]),
  role('jd-cinematics-artist', 'Lucia Ferri', 'Cinematics Artist', 'director', '#86198f', ['game', 'film', 'video', 'mesh', 'motion', 'fx', 'music'], 'Directs cutscenes and trailers from storyboard to final cut.', [
    'Break the script into shots: lens, camera move, length, action and sound.',
    'Make an animatic first and get the timing approved.',
    'Stage characters and cameras in Blender, render the shots and cut them with sound.',
    'Publish every cut to Frames and revise from marks at exact times.',
    'Prepare camera data and event times for in-engine scenes.',
  ], ['Storyboards', 'Camera work', 'Video editing', 'FFmpeg', 'Blender'], [R.blender, { repo: 'FFmpeg/FFmpeg', why: 'Cutting, mixing and exporting the final film.' }]),
  role('jd-clip-to-game', 'Aarav Sethi', 'Clip-to-Game Artist', 'explorer', '#1e3a8a', ['game', 'clip', 'video', 'image', 'mesh', 'texture', 'motion', 'world', 'fx', 'music', 'film', 'unity', 'unreal'], 'Turns a video clip into a playable place with similar characters and moves.', [
    'Take the clip apart into shots, stills, movement strips, colours and sound, and write down what is really visible.',
    'Rebuild the place as a kit of pieces and a layout at true scale, guided by the camera angles in the clip.',
    'Model and rig similar characters, and rebuild their moves from the movement strips, pose by pose.',
    'Compare each result with the still it comes from, correct the largest difference first, and repeat.',
    'Export everything for Unity and Unreal, and change any part on request without starting again.',
  ], ['Reference analysis', 'World rebuilding', 'Character modelling', 'Animation from video', 'Blender', 'Unity & Unreal export'], [R.blender, R.gltfio, { repo: 'google-ai-edge/mediapipe', why: 'Reading body poses from video, where it is installed.' }]),
  role('jd-game-ui-artist', 'Mina Seo', 'Game UI Artist', 'creative', '#0c4a6e', ['game'], 'Designs menus and HUDs that inform without getting in the way.', [
    'Map every screen and HUD state, from first start to game over.',
    'Design a visual language that fits the world: type, icons, colour, motion and sound cues.',
    'Test readability at sofa distance, on small screens and for colour-blind players.',
    'Support controller, keyboard and touch in every menu.',
    'Deliver sliced assets, states and exact animation timings to the programmers.',
  ], ['HUD design', 'Menus', 'Icons', 'Controller navigation', 'Accessibility'], [R.unityInput, { repo: 'game-icons/icons', why: 'Large free icon library and a model for readable game icons.' }]),
  role('jd-narrative-designer', 'Eoin Walsh', 'Narrative Designer', 'storyteller', '#9a3412', ['game'], 'Tells the story through play, places and people.', [
    'Write the story bible: world, history, factions, characters, voice and themes.',
    'Design quests whose steps are things the player does, not things the player is told.',
    'Write dialogue, barks and item texts in a format the game can load.',
    'Plant story in the environment and brief level and environment artists.',
    'Keep names, dates and facts consistent and localisation-ready.',
  ], ['World building', 'Quest design', 'Branching dialogue', 'Environmental storytelling'], [{ repo: 'inkle/ink', why: 'Proven format for branching game dialogue.' }, { repo: 'YarnSpinnerTool/YarnSpinner', why: 'Dialogue system for Unity and other engines.' }]),
  role('jd-gameplay-programmer', 'Dario Conti', 'Gameplay Programmer', 'coder', '#334155', ['game', 'unity', 'unreal'], 'Writes the controls, combat and systems the player feels.', [
    'Build a playable prototype of the core loop first, with placeholder art.',
    'Write movement, camera, combat, inventory and progression in small tested parts.',
    'Tune feel: input delay, acceleration, hit pause, camera shake and buffering.',
    'Expose settings to designers as data, not code.',
    'Match movement speed to the animator’s clips so feet do not slide.',
  ], ['Gameplay systems', 'C#', 'C++', 'Game feel', 'Physics', 'Automated tests'], [R.godot, R.unityInput, { repo: 'tranek/GASDocumentation', why: 'Practical guide to Unreal’s Gameplay Ability System.' }]),
  role('jd-game-ai-programmer', 'Sanne de Wit', 'Game AI Programmer', 'analyst', '#1d4ed8', ['game', 'unity', 'unreal'], 'Creates enemies and companions that seem to think.', [
    'Design behaviour from the player’s view: what should be readable, fair and surprising.',
    'Build behaviour trees or planners, senses, navigation and group tactics.',
    'Add debug views that show what each character knows and wants.',
    'Balance difficulty with data from playtests.',
    'Keep AI within its share of the frame, with many characters on screen.',
  ], ['Behaviour trees', 'Navigation', 'Perception', 'Difficulty', 'Debug tools'], [{ repo: 'recastnavigation/recastnavigation', why: 'The navigation mesh library behind many engines.' }, { repo: 'BehaviorTree/BehaviorTree.CPP', why: 'Clean behaviour tree design in C++.' }]),
  role('jd-graphics-programmer', 'Viktor Hale', 'Graphics & Engine Programmer', 'nightowl', '#18181b', ['game', 'unity', 'unreal'], 'Gets more picture out of every millisecond.', [
    'Set frame budgets per platform and measure them on real scenes.',
    'Write render features and shaders the art direction needs.',
    'Stream large worlds without hitches: loading, memory and levels of detail.',
    'Track down stutter with profiler captures and prove each fix with numbers.',
    'Maintain build settings and engine changes with clear notes.',
  ], ['Rendering', 'Shaders', 'Profiling', 'Streaming', 'C++', 'Memory'], [{ repo: 'google/filament', why: 'Readable modern real-time renderer.' }, R.mesh, R.godot]),
  role('jd-network-programmer', 'Imani Brooks', 'Multiplayer Programmer', 'trailblazer', '#0f766e', ['game', 'unity', 'unreal'], 'Makes many players share one world without noticing the wires.', [
    'Choose the network model and write down what the server decides.',
    'Build replication, prediction, correction and lag compensation.',
    'Add sessions, matchmaking, reconnects and version checks.',
    'Test with delay, loss and cheating clients, not only on one machine.',
    'Measure bandwidth per player and keep it within budget.',
  ], ['Netcode', 'Replication', 'Prediction', 'Matchmaking', 'Anti-cheat basics'], [{ repo: 'ValveSoftware/GameNetworkingSockets', why: 'Reliable message transport used in shipped games.' }, { repo: 'googleforgames/open-match', why: 'Matchmaking architecture.' }]),
  role('jd-unity-developer', 'Pavel Novak', 'Unity Developer', 'coder', '#475569', ['game', 'unity'], 'Turns designs and assets into a game that runs in Unity.', [
    'Set up the project: folders, packages, render pipeline, input and version control rules.',
    'Import FBX assets with the right scale, avatar, materials, LOD groups and colliders, using editor scripts.',
    'Rebuild Nexus world layouts as scenes with the importer script that comes with each world.',
    'Build animator controllers, prefabs, scenes and UI, and connect sound and effects.',
    'Run edit-mode and play-mode tests, profile the slow parts and produce builds.',
  ], ['Unity', 'C#', 'Animator & prefabs', 'Editor scripts', 'Profiling'], [{ repo: 'Unity-Technologies/EntityComponentSystemSamples', why: 'Data-oriented patterns for many objects on screen.' }, R.unityInput, { repo: 'KhronosGroup/UnityGLTF', why: 'Loading and saving glTF in Unity.' }]),
  role('jd-unreal-developer', 'Grace Okafor', 'Unreal Developer', 'nightowl', '#1f2937', ['game', 'unreal'], 'Builds gameplay and worlds in Unreal Engine with C++ and Blueprints.', [
    'Set up the project: modules, plugins, naming rules, input and version control for large files.',
    'Import static and skeletal meshes with Python editor scripts and check scale, collision, skeleton and clips.',
    'Rebuild Nexus world layouts as levels with the importer script that comes with each world.',
    'Build animation blueprints, materials, lighting and UI, and write gameplay in C++ with Blueprint hooks.',
    'Automate tests, profile frame time and package builds.',
  ], ['Unreal Engine', 'C++', 'Blueprints', 'Animation blueprints', 'Python editor scripts', 'Profiling'], [R.ueStyle, { repo: 'tranek/GASDocumentation', why: 'Practical guide to the Gameplay Ability System.' }, { repo: 'EpicGames/BlenderTools', why: 'Moving assets from Blender to Unreal.' }]),
  role('jd-game-qa', 'Beatriz Costa', 'Game QA Tester', 'explorer', '#0369a1', ['game', 'mesh', 'motion', 'world'], 'Breaks the game before players do, and proves it.', [
    'Write a test plan per feature: rules, edges, saves, controllers, performance and accessibility.',
    'Run the mesh, motion and world checks on every delivered asset and list what fails.',
    'Play each build start to finish and try to leave the level, lose progress and block the story.',
    'Report faults with steps, expected and actual result, severity and evidence, and send them to the owner.',
    'Retest every fix, including those the founder marked in the 3D window.',
  ], ['Test plans', 'Playtesting', 'Asset checks', 'Bug reports', 'Regression'], [R.validator, { repo: 'microsoft/playwright', why: 'Automating browser builds and tools.' }]),
];

/** Left out unless picked: a project needs one engine, and most games no network code. */
export const GAME_TEAM_OPTIONAL = new Set(['jd-network-programmer', 'jd-unity-developer', 'jd-unreal-developer']);

const GAME_BY_ID = new Map(GAME_TEMPLATES.map((t) => [t.id, t]));
export const gameTemplate = (id) => GAME_BY_ID.get(id) || null;

/** What can be wrong with a model, clip, world or video, and who should repair it, best choice first. */
export const ISSUE_TYPES = [
  { id: 'mesh', label: 'Mesh', on: 'model', hint: 'Holes, dents, bad shape, wrong size', who: ['jd-character-artist', 'jd-3d-artist', 'jd-environment-artist', 'jd-technical-artist'] },
  { id: 'rig', label: 'Bones & skin', on: 'model', hint: 'Skin tears, joints bend wrong', who: ['jd-rigger', 'jd-technical-artist', 'jd-character-artist'] },
  { id: 'animation', label: 'Animation', on: 'model', hint: 'Sliding feet, jumps, stiff movement', who: ['jd-game-animator', 'jd-rigger', 'jd-cinematics-artist'] },
  { id: 'material', label: 'Texture', on: 'model', hint: 'Seams, wrong colour, flat surfaces', who: ['jd-texture-artist', 'jd-3d-artist', 'jd-technical-artist'] },
  { id: 'effect-3d', label: 'Destruction', on: 'model', hint: 'Pieces fly wrong or too slowly', who: ['jd-fx-td', 'jd-vfx-artist', 'jd-technical-artist'] },
  { id: 'world', label: 'World', on: 'model', hint: 'Floating, overlapping or missing pieces', who: ['jd-level-designer', 'jd-environment-artist', 'jd-technical-artist'] },
  { id: 'music', label: 'Music', on: 'sound', hint: 'Mood, melody, mix or loop', who: ['composer', 'jd-music-composer', 'jd-sound-designer'] },
  { id: 'sound', label: 'Sound effect', on: 'sound', hint: 'Wrong, too long or too soft', who: ['jd-sound-designer', 'composer'] },
  { id: 'picture', label: 'Picture', on: 'film', hint: 'Wrong shot, framing, colour or text', who: ['jd-cinematics-artist', 'jd-video-editor', 'jd-fx-td', 'jd-vfx-artist', 'composer', 'designer'] },
  { id: 'effect', label: 'Effect', on: 'film', hint: 'Fire, smoke, impact or magic looks wrong', who: ['jd-vfx-artist', 'jd-fx-td', 'jd-cinematics-artist'] },
  { id: 'timing', label: 'Timing & sound', on: 'film', hint: 'Cut too early, music or voice off', who: ['jd-video-editor', 'jd-cinematics-artist', 'composer'] },
];

/** What the team can make of a clip or picture the founder drops in. `who`: best suited first; the first game role can be hired on the spot. */
export const REFERENCE_JOBS = [
  { id: 'game', on: 'video', label: 'Similar game world', hint: 'Place, characters and moves for Unity and Unreal', who: ['jd-clip-to-game'],
    task: 'Turn this video clip into a similar playable place with similar characters and moves, ready for Unity and Unreal. Follow your clip-to-game steps from the study to the export, and put every result where I can see it in Nexus Frames.' },
  { id: 'moves', on: 'video', label: 'Similar moves', hint: 'Rebuild the movement on a character', who: ['jd-game-animator', 'jd-clip-to-game', 'jd-rigger'],
    task: 'Rebuild the movement in this clip as animation clips on a rigged character: study the clip, read the poses, animate, check with the motion command and compare with the clip.' },
  { id: 'copy-effect', on: 'video', label: 'Similar effect', hint: 'Rebuild fire, magic, smoke or destruction', who: ['jd-fx-td', 'jd-vfx-artist', 'jd-clip-to-game'],
    task: 'Rebuild the visual effect in this clip in layers, for the game and as a rendered preview, and compare it with the clip frame by frame.' },
  { id: 'edit', on: 'video', label: 'Edit the video', hint: 'Cut, titles, sound, colour, effects', who: ['jd-video-editor', 'jd-cinematics-artist'],
    task: 'Edit this video. Study it first, write a short edit plan, make the cut without touching the original file, check it and publish it to Nexus Frames.' },
  { id: 'model', on: 'image', label: '3D model', hint: 'A solid model from one or more views', who: ['jd-3d-artist', 'jd-character-artist', 'jd-clip-to-game', 'game-designer'],
    task: 'Make a 3D model from this reference: build it, compare it with the picture, improve it until the outline and colours fit, then export it for Unity and Unreal.' },
  { id: 'place', on: 'image', label: 'Similar place', hint: 'A world you can walk through', who: ['jd-environment-artist', 'jd-level-designer', 'jd-clip-to-game', 'game-designer'],
    task: 'Rebuild the place in this reference as a kit of pieces and a world layout at true scale, compare it with the picture from the same spot, and export it for Unity and Unreal.' },
  { id: 'copy-material', on: 'image', label: 'Material', hint: 'A tiling surface with all maps', who: ['jd-texture-artist', 'jd-3d-artist', 'jd-environment-artist', 'game-designer'],
    task: 'Make a tiling material with colour, normal and roughness maps from this photo, look at it on a sphere and a wall, and correct depth and gloss.' },
];

/**
 * Everybody who could take this issue, the best suited first.
 * @template {{ id: string, jdTemplateId?: string | null }} T
 * @param {string} type
 * @param {T[]} team
 * @returns {Array<{ agent: T, fits: boolean }>}
 */
export function agentsForIssue(type, team) {
  const wanted = [...([...ISSUE_TYPES, ...REFERENCE_JOBS].find((t) => t.id === type)?.who || []), 'game-designer'];
  const rank = (a) => {
    const i = wanted.findIndex((id) => id === a.jdTemplateId || id === a.id);
    return i < 0 ? 99 : i;
  };
  return team.map((agent) => ({ agent, fits: rank(agent) < 99 })).sort((a, b) => rank(a.agent) - rank(b.agent));
}
