# Release notes

## 1.1.0, 24 December 2026: a Mac app that brings everything along

### Added

- **Mac app for Apple silicon** (`npm run dist:mac`). Node.js with npm, Codex, OpenCode, FFmpeg and Blender come inside, so there is nothing else to install. Tools that are already on the Mac are used first. Claude Code is installed from Anthropic's own package the first time Nexus opens, because its licence does not allow passing it on.
- **Sign in** buttons under "CLI connections" on a Mac. They open the tool's own sign-in in a Terminal window.

### Fixed

- Opened from Finder or the Dock, Nexus did not find AI tools that were installed through a terminal.
- Copy, paste, undo and quit keys on a Mac.
- A tool installed while Nexus is open is now found without a restart.
- Checking screens works without Chrome or Edge in the Mac app.

## 23 December 2026: lower memory use

Nexus no longer fills up memory the longer it is used.

### Added

- **Disable animations** button in the top bar. Everyone goes back to their seat and stays there, and the office is drawn only when something changes. The window then uses less memory and far less processor time, also while agents work. The choice is remembered.

### Fixed

- **Programs left behind by agents.** Dev servers, build daemons and emulators that an agent started used to keep running after its task, after you stopped it, and even after Nexus was closed, often at gigabytes each. They are now stopped:
  - at once when you stop a task or close Nexus;
  - 30 minutes after a task finishes, so there is time to look at the result. While colleagues still work on the project, only programs that nobody has used for that long are stopped;
  - at the next start, if Nexus crashed or was killed.
- **Graphics memory in the 3D office.** Every idle break left a picture behind on the graphics card. Pictures are now shared or freed.
- **Long tasks.** The window keeps the latest 160 steps of a running task instead of all of them.

### Changed

- The other view buttons (Overview, Orbit, Labels, Lights off) show only their icon in windows up to 1600 pixels wide, to make room.
- Closing Nexus waits a moment (8 seconds at most) while agents and their programs are stopped.
- Nexus shows a message when it stops programs that a finished task had left running.
- New setting `NEXUS_LEFTOVER_MINUTES` (default `30`): how long those programs may stay. `off` keeps them until Nexus closes.

### Good to know

- Installed desktop apps that an agent opens, such as Docker Desktop, are left running.
- On Windows, programs that an agent puts in the background can still stay behind.
- Programs left by an older version of Nexus are not recognised. Close those once by hand, or restart the computer.
