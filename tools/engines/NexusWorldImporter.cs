// Rebuilds a Nexus world in Unity. Put this file in an Editor folder, import the pieces' FBX files, then
// choose Tools > Nexus > Import World Layout and pick <World>.layout.json. Every piece is matched to the
// prefab or model whose file name equals the exported file's name.
#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using UnityEditor;
using UnityEngine;

public static class NexusWorldImporter
{
    [Serializable] class Placed { public string name; public string piece; public float[] at; public float turn; public float scale; }
    [Serializable] class Layout { public string name; public float[] start; public Placed[] placed; }

    [MenuItem("Tools/Nexus/Import World Layout")]
    static void Import()
    {
        var path = EditorUtility.OpenFilePanel("World layout", Application.dataPath, "json");
        if (string.IsNullOrEmpty(path)) return;
        var text = File.ReadAllText(path);
        var layout = JsonUtility.FromJson<Layout>(text);
        var root = new GameObject(layout.name);
        Undo.RegisterCreatedObjectUndo(root, "Import Nexus world");
        var assets = new Dictionary<string, GameObject>();
        var missing = new HashSet<string>();
        foreach (var p in layout.placed)
        {
            if (!assets.TryGetValue(p.piece, out var asset))
            {
                // JsonUtility has no dictionaries, so the file name is read from the piece's own entry.
                var file = Regex.Match(text, "\"" + Regex.Escape(p.piece) + "\"\\s*:\\s*\\{\\s*\"file\"\\s*:\\s*\"([^\"]+)\"").Groups[1].Value;
                assets[p.piece] = asset = Find(Path.GetFileNameWithoutExtension(file));
            }
            if (asset == null) { missing.Add(p.piece); continue; }
            var o = (GameObject)PrefabUtility.InstantiatePrefab(asset, root.transform);
            o.name = p.name;
            o.transform.position = ToUnity(p.at);
            o.transform.rotation = Quaternion.Euler(0, -p.turn, 0) * asset.transform.rotation;
            o.transform.localScale = asset.transform.localScale * p.scale;
        }
        new GameObject("Start").transform.SetParent(root.transform);
        root.transform.Find("Start").position = ToUnity(layout.start);
        Debug.Log($"Nexus: placed {layout.placed.Length} pieces." + (missing.Count > 0 ? " Not found in the project: " + string.Join(", ", missing) : ""));
    }

    // Blender: metres, Z up, front is -Y. Unity: metres, Y up, front is +Z, left-handed.
    static Vector3 ToUnity(float[] v) => new Vector3(-v[0], v[2], -v[1]);

    static GameObject Find(string name) =>
        AssetDatabase.FindAssets(name + " t:GameObject").Select(AssetDatabase.GUIDToAssetPath)
            .Where(p => string.Equals(Path.GetFileNameWithoutExtension(p), name, StringComparison.OrdinalIgnoreCase))
            .OrderBy(p => p.EndsWith(".prefab") ? 0 : 1).Select(AssetDatabase.LoadAssetAtPath<GameObject>).FirstOrDefault();
}
#endif
