// Leadership and design-studio roles: the people an IT project or a design agency needs beyond the core ten.
// `person` is who a one-click team hire brings in; `experience` is the seniority they work at.

const R = {
  three: { repo: 'mrdoob/three.js', why: 'Real-time 3D for the web: scenes, materials, loaders and post-processing.' },
  r3f: { repo: 'pmndrs/react-three-fiber', why: 'Three.js scenes as React components, with a render loop that stays in step with the page.' },
  drei: { repo: 'pmndrs/drei', why: 'Ready-made helpers: scroll controls, loaders, environment and performance monitors.' },
  gsap: { repo: 'greensock/GSAP', why: 'Timelines and ScrollTrigger for scroll-driven animation.' },
  lenis: { repo: 'darkroomengineering/lenis', why: 'Smooth scrolling that keeps WebGL and the page in step.' },
  motion: { repo: 'motiondivision/motion', why: 'Production interface animation patterns.' },
  shadcn: { repo: 'shadcn-ui/ui', why: 'Accessible, composable interface components.' },
  gltf: { repo: 'KhronosGroup/glTF', why: 'The delivery format for 3D on the web: materials, compression and extensions.' },
  gltfTransform: { repo: 'donmccurdy/glTF-Transform', why: 'Compressing, resizing and cleaning models from the command line.' },
  mesh: { repo: 'zeux/meshoptimizer', why: 'Smaller geometry and faster decoding in the browser.' },
  blender: { repo: 'blender/blender', why: 'Modelling, lighting, baking and rendering from Python scripts.' },
  lighthouse: { repo: 'GoogleChrome/lighthouse', why: 'Measured loading speed, accessibility and best practices.' },
  adr: { repo: 'architecture-decision-record/architecture-decision-record', why: 'Templates and examples for decision records.' },
  primer: { repo: 'donnemartin/system-design-primer', why: 'Trade-offs for scaling, caching, storage and messaging.' },
  specKit: { repo: 'github/spec-kit', why: 'Turning intent into plans and tasks people can follow.' },
};

const role = (id, person, name, avatar, dress, experience, summary, responsibilities, skills, github) => ({
  id,
  category: 'Leadership & studio',
  title: name,
  role: name,
  person,
  experience,
  summary,
  responsibilities,
  skills,
  github,
  suggestedAvatar: avatar,
  suggestedDress: dress,
});

/** @type {Array<{ id: string, category: string, title: string, role: string, person: string, experience: string, summary: string, responsibilities: string[], skills: string[], github: Array<{ repo: string, why: string }>, suggestedAvatar: string, suggestedDress: string }>} */
export const STUDIO_TEMPLATES = [
  role('jd-cto', 'Meera Krishnan', 'Chief Technology Officer', 'lead', '#1e3a8a', '18 years in software, 8 of them leading engineering from first release to scale', 'Sets the technical direction and decides what the team builds, buys or leaves out.', [
    'Turn the business goal into a technical strategy: stack, build-or-buy choices, risks and cost, written in docs/technology-strategy.md.',
    'Approve the architecture and every decision that is expensive to reverse, with the reason recorded.',
    'Set the quality bar for security, reliability and speed, and say how each is measured.',
    'Review progress at the end of every stage and decide: go on, change or cut.',
    'Sign off the release only when the proof for each stage exists in the workspace.',
  ], ['Technical strategy', 'Architecture review', 'Build or buy', 'Risk & cost', 'Security posture', 'Release sign-off'], [R.primer, R.adr, { repo: 'kamranahmedse/developer-roadmap', why: 'A map of the skills and tools each engineering role needs.' }]),
  role('jd-tech-lead', 'Rohan Deshmukh', 'Tech Lead', 'coder', '#334155', '12 years as an engineer, 5 leading delivery teams', 'Keeps the code base coherent while several people build at once.', [
    'Break the architecture into work packages with clear file ownership, so people do not collide.',
    'Set the conventions: folder structure, naming, error handling, tests and commit style.',
    'Review every merge for correctness, simplicity and fit with the architecture.',
    'Unblock teammates quickly and take the hardest piece of the build yourself.',
    'Keep the build, the tests and the type check green, and say plainly when they are not.',
  ], ['Code review', 'Work breakdown', 'Conventions', 'Testing strategy', 'Refactoring', 'Mentoring'], [{ repo: 'google/eng-practices', why: 'How to review code and how to send changes for review.' }, { repo: 'goldbergyoni/nodebestpractices', why: 'Proven structure, error handling and testing practices.' }, R.adr]),
  role('jd-ui-ux-designer', 'Ananya Iyer', 'UI/UX Designer', 'creative', '#7c3aed', '10 years designing web and mobile products, from research to shipped interface', 'Makes the product obvious to use and good to look at.', [
    'Map the users, their tasks and the flows, and write them down before drawing screens.',
    'Draw wireframes for every screen and state: empty, loading, error and success.',
    'Design the visual system: type, colour, spacing, components and their states.',
    'Build a clickable prototype and test the main flow against the acceptance criteria.',
    'Hand over exact specifications and review the built interface against the design.',
  ], ['User flows', 'Wireframes', 'Design systems', 'Prototyping', 'Accessibility', 'Usability testing'], [R.shadcn, { repo: 'radix-ui/primitives', why: 'Accessible behaviour for menus, dialogs and other interface parts.' }, { repo: 'w3c/wcag', why: 'The accessibility rules a design has to meet.' }]),
  role('jd-creative-director', 'Isabelle Laurent', 'Creative Director', 'director', '#9f1239', '15 years in digital agencies, lead on award-winning launch sites', 'Owns the concept, the story and the quality bar.', [
    'Find the one strong idea the whole site hangs on, and write it in a sentence anybody can repeat.',
    'Write the story arc: what the visitor sees, feels and learns from the first screen to the last.',
    'Collect moodboards and references, and say what to take from each and what to avoid.',
    'Review every stage against the concept and answer with keep, change or cut, always with a reason.',
    'Refuse work that is merely finished: the result has to be worth showing.',
  ], ['Concept', 'Storytelling', 'Moodboards', 'Art direction', 'Critique', 'Quality bar'], [R.gsap, R.lenis, R.three]),
  role('jd-art-director', 'Kabir Malhotra', 'Art Director & UI Designer', 'creative', '#be185d', '11 years in brand and interface design for agencies', 'Turns the concept into type, layout, colour and a key frame for every scroll section.', [
    'Define the visual language: typefaces, scale, grid, colour and how light and depth are used.',
    'Design a key frame for each scroll section, on desktop and on a phone.',
    'Produce style frames that show the final look before any code is written.',
    'Specify every component and state so developers do not have to guess.',
    'Check the built pages against the frames, pixel by pixel where it counts.',
  ], ['Typography', 'Layout', 'Colour', 'Key frames', 'Style frames', 'Design specifications'], [{ repo: 'tailwindlabs/tailwindcss', why: 'Design tokens and a consistent spacing and type scale in code.' }, { repo: 'rsms/inter', why: 'A model of careful type design for screens.' }, R.shadcn]),
  role('jd-web-3d-artist', 'Tomoko Arai', '3D Artist for the Web', 'explorer', '#4d7c0f', '9 years in real-time 3D, the last 5 making models for WebGL sites', 'Models, textures, lights and bakes 3D that looks rich and loads fast.', [
    'Block out every model at true scale and agree the shapes before adding detail.',
    'Model, texture and light with reproducible Blender scripts, and bake lighting where it saves frame time.',
    'Keep within a triangle, texture and file-size budget per model, written down beforehand.',
    'Export GLB with compressed geometry and textures, and record the size before and after.',
    'Look at every model in the browser, not only in Blender, and correct what differs.',
  ], ['Blender', 'Modelling', 'Texturing & lighting', 'Light baking', 'glTF', 'Compression'], [R.blender, R.gltf, R.gltfTransform, R.mesh]),
  role('jd-creative-developer', 'Lukas Brandt', 'Creative Developer (WebGL)', 'nightowl', '#0f766e', '10 years in front-end, 6 building WebGL and shader work for studios', 'Builds the 3D scene, the shaders and the camera that scroll drives.', [
    'Build a rough scene with real scroll first, and measure the frame rate before anything is polished.',
    'Write the scene, materials, shaders and particles, and tie the camera to the scroll position.',
    'Load models and textures progressively, with a loading sequence that is part of the experience.',
    'Hold 60 frames a second on a mid-range laptop and a usable rate on a phone; cut what does not fit.',
    'Provide a fallback for weak devices and for visitors who ask for reduced motion.',
  ], ['Three.js', 'React Three Fiber', 'GLSL shaders', 'Scroll-driven animation', 'Performance', 'Asset loading'], [R.three, R.r3f, R.drei, R.gsap, R.lenis]),
  role('jd-digital-producer', 'Nandini Rao', 'Producer & Project Manager', 'trailblazer', '#b45309', '12 years producing digital work for agencies and their clients', 'Keeps scope, schedule and feedback under control from brief to launch.', [
    'Write the scope: pages, sections, features, what is not included, and what done means.',
    'Plan the stages with owners and proof, and keep the plan current in docs/production-plan.md.',
    'Collect feedback in one place, decide what is in scope and say no early.',
    'Order the work so nobody waits, and run design, 3D and code in parallel where they do not depend on each other.',
    'Test the result as a visitor at the start and end of every stage, and list what is still open.',
  ], ['Scope', 'Scheduling', 'Client feedback', 'Risk', 'Quality checks', 'Launch planning'], [R.specKit, R.lighthouse]),
  role('jd-product-designer-motion', 'Zoya Fernandes', 'Product Designer with Motion', 'storyteller', '#6d28d9', '9 years in product design, with motion design for the last 5', 'Carries concept, flows, visual design and animated prototypes in one pair of hands.', [
    'Write the concept and the user flows before designing screens.',
    'Design the pages and components, with every state, for desktop and phone.',
    'Build animated prototypes that show timing and easing, so developers can copy the numbers.',
    'Deliver assets and specifications, and review the built result against the prototype.',
    'Respect reduced-motion settings and keep animation within the frame budget.',
  ], ['Concept', 'User flows', 'Visual design', 'Motion prototypes', 'Design systems', 'Accessibility'], [R.shadcn, R.motion, { repo: 'airbnb/lottie-web', why: 'Lightweight vector animation for web and apps.' }]),
];
