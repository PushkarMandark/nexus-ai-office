"""Rebuilds a Nexus world in Unreal. Import the pieces' FBX files (SM_*.fbx), open a level, then run in the
editor's Python console:  py "/path/to/nexus_world_unreal.py" "/path/to/World.layout.json" /Game/Kit
"""
import json
import os
import sys

import unreal

layout_file, folder = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "/Game"
with open(layout_file) as f:
    layout = json.load(f)
by_name = {str(a.asset_name).lower(): a for a in unreal.AssetRegistryHelpers.get_asset_registry().get_assets_by_path(folder, recursive=True)}
actors, missing = unreal.get_editor_subsystem(unreal.EditorActorSubsystem), set()


def place(v):
    # Blender: metres, right-handed. Unreal: centimetres, left-handed, so Y turns round.
    return unreal.Vector(v[0] * 100, -v[1] * 100, v[2] * 100)


with unreal.ScopedEditorTransaction("Import Nexus world"):
    for p in layout["placed"]:
        name = "sm_" + os.path.splitext(os.path.basename(layout["pieces"][p["piece"]]["file"]))[0].lower()
        if name not in by_name:
            missing.add(name)
            continue
        actor = actors.spawn_actor_from_object(by_name[name].get_asset(), place(p["at"]), unreal.Rotator(roll=0, pitch=0, yaw=-p["turn"]))
        actor.set_actor_scale3d(unreal.Vector(p["scale"], p["scale"], p["scale"]))
        actor.set_actor_label(p["name"])
        actor.set_folder_path(layout["name"])
unreal.log(f"Nexus: {len(layout['placed'])} pieces in the layout." + (f" Not found in {folder}: {', '.join(sorted(missing))}" if missing else ""))
