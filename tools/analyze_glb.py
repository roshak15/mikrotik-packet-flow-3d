#!/usr/bin/env python3
"""Derive exact local anchor coordinates and port normals from mikrotik_hap_ax2_v2.glb vertex clusters."""

from __future__ import annotations

import json
import struct
from collections import defaultdict
from pathlib import Path

GLB_PATH = Path("/home/antigravity/mikrotik-packet-flow-3d/assets/mikrotik_hap_ax2_v2.glb")
ANCHORS_OUT = Path("/home/antigravity/mikrotik-packet-flow-3d/anchors.json")


def load_glb(path: Path) -> tuple[dict, bytes]:
    with open(path, "rb") as f:
        magic, _, _ = struct.unpack("<4sII", f.read(12))
        assert magic == b"glTF", "Not a valid GLB file"
        json_len, json_type = struct.unpack("<I4s", f.read(8))
        assert json_type == b"JSON"
        gltf = json.loads(f.read(json_len).decode("utf-8"))
        bin_len, bin_type = struct.unpack("<I4s", f.read(8))
        assert bin_type == b"BIN\x00"
        bin_data = f.read(bin_len)
    return gltf, bin_data


def read_vec3_accessor(gltf: dict, bin_data: bytes, acc_idx: int) -> list[tuple[float, float, float]]:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    offset = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = bv.get("byteStride", 12)
    return [struct.unpack_from("<fff", bin_data, offset + i * stride) for i in range(acc["count"])]


def read_indices(gltf: dict, bin_data: bytes, acc_idx: int) -> list[int]:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    offset = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    fmt = {5121: "B", 5123: "H", 5125: "I"}[acc["componentType"]]
    size = struct.calcsize("<" + fmt)
    return [struct.unpack_from("<" + fmt, bin_data, offset + i * size)[0] for i in range(acc["count"])]


def bbox(verts: list[tuple[float, float, float]]) -> tuple[list[float], list[float], list[float]]:
    xs = [v[0] for v in verts]
    ys = [v[1] for v in verts]
    zs = [v[2] for v in verts]
    mn = [min(xs), min(ys), min(zs)]
    mx = [max(xs), max(ys), max(zs)]
    ct = [(mn[i] + mx[i]) * 0.5 for i in range(3)]
    return mn, mx, ct


def connected_components(verts: list[tuple[float, float, float]], tris: list[int]) -> list[dict]:
    def key(v: tuple[float, float, float]) -> tuple[int, int, int]:
        return (round(v[0] * 10000), round(v[1] * 10000), round(v[2] * 10000))

    parent: dict[tuple[int, int, int], tuple[int, int, int]] = {}

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[ra] = rb

    keys = [key(v) for v in verts]
    for k in keys:
        if k not in parent:
            parent[k] = k

    for i in range(0, len(tris), 3):
        a, b, c = keys[tris[i]], keys[tris[i + 1]], keys[tris[i + 2]]
        union(a, b)
        union(b, c)

    groups: dict[tuple[int, int, int], list[tuple[float, float, float]]] = defaultdict(list)
    for v, k in zip(verts, keys):
        groups[find(k)].append(v)

    result = []
    for cv in groups.values():
        mn, mx, ct = bbox(cv)
        sz = [mx[i] - mn[i] for i in range(3)]
        result.append({"min": mn, "max": mx, "center": ct, "size": sz, "verts": len(cv)})
    return result


def get_material_components(gltf: dict, bin_data: bytes, node_name: str, mat_name: str) -> list[dict]:
    mats = gltf.get("materials", [])
    nodes = {n["name"]: n for n in gltf.get("nodes", [])}
    mesh = gltf["meshes"][nodes[node_name]["mesh"]]
    for prim in mesh["primitives"]:
        mname = mats[prim["material"]]["name"] if "material" in prim else ""
        if mname == mat_name:
            verts = read_vec3_accessor(gltf, bin_data, prim["attributes"]["POSITION"])
            tris = read_indices(gltf, bin_data, prim["indices"])
            return connected_components(verts, tris)
    return []


def r5(vec: list[float]) -> list[float]:
    return [round(float(v), 5) for v in vec]


def main() -> None:
    gltf, bin_data = load_glb(GLB_PATH)

    # 1. Detect 5x RJ45 shielded cages in IO_Panel_Ports (largest ~13.6 x 11.4 x 16.0 mm nickel cages)
    nickel_comps = get_material_components(gltf, bin_data, "IO_Panel_Ports", "Mat_Nickel_Shield")
    rj45_cages = [
        c for c in nickel_comps
        if c["size"][0] > 0.010 and c["size"][1] > 0.009 and c["size"][2] > 0.012
    ]
    rj45_cages.sort(key=lambda c: c["center"][1])  # Bottom (ether1) -> Top (ether5)
    assert len(rj45_cages) == 5, f"Expected 5 RJ45 cages, found {len(rj45_cages)}"

    # Port openings face +Z (front I/O panel in glTF Y-up coordinates; matches IO_Faceplate_Bezel at +Z)
    port_normal = [0.0, 0.0, 1.0]
    port_quat_xyzw = [0.0, 0.0, 0.0, 1.0]  # Local +Z aligns with port outward normal (+Z)

    # 2. Detect 5x LAN magnetics behind RJ45 ports (Mat_IC_Epoxy, ~9.6 mm tall, z ~ 0.024)
    io_epoxy = get_material_components(gltf, bin_data, "IO_Panel_Ports", "Mat_IC_Epoxy")
    magnetics_comps = [c for c in io_epoxy if c["size"][1] > 0.007 and c["size"][2] > 0.007]
    magnetics_comps.sort(key=lambda c: c["center"][1])
    assert len(magnetics_comps) == 5, f"Expected 5 LAN magnetics, found {len(magnetics_comps)}"

    # 3. Detect main SoC (IPQ-6010) and Gigabit PHY (QCA8075) from laser-marked IC tops in SoC_And_RF_Chips
    ic_tops = get_material_components(gltf, bin_data, "SoC_And_RF_Chips", "Mat_IC_LaserMarked")
    # Largest square IC (~15.6 x 15.6 mm) is Qualcomm IPQ-6010
    ipq6010 = max(ic_tops, key=lambda c: c["size"][1] * c["size"][2])
    # QCA8075 PHY is the ~10.5 x 10.4 mm IC on the +Y / +Z side closest to RJ45 magnetics
    qca8075 = max(
        [c for c in ic_tops if c is not ipq6010 and c["center"][1] > 0.005 and c["center"][2] > 0.0],
        key=lambda c: c["size"][1] * c["size"][2],
    )

    # Functional split on Qualcomm IPQ-6010 die (+X surface + 1.2 mm visual hover offset):
    # - Switch / PPE engine on the +Y / +Z quadrant closest to QCA8075 PHY
    # - 4x ARM CPU cores in the main -Y / -Z core area
    soc_x = ipq6010["max"][0] + 0.0014
    soc_y_min, soc_y_max = ipq6010["min"][1], ipq6010["max"][1]
    soc_z_min, soc_z_max = ipq6010["min"][2], ipq6010["max"][2]
    soc_switch_ppe = [
        soc_x,
        soc_y_min + (soc_y_max - soc_y_min) * 0.72,
        soc_z_min + (soc_z_max - soc_z_min) * 0.82,
    ]
    soc_cpu_cores = [
        soc_x,
        soc_y_min + (soc_y_max - soc_y_min) * 0.34,
        soc_z_min + (soc_z_max - soc_z_min) * 0.32,
    ]

    phy_pos = [qca8075["max"][0] + 0.0014, qca8075["center"][1], qca8075["center"][2]]

    def port_anchor(cage: dict, label: str, role: str, color: str) -> dict:
        return {
            "parent": "IO_Panel_Ports",
            "position": r5([cage["center"][0], cage["center"][1], cage["max"][2]]),
            "normal": port_normal,
            "quaternion": port_quat_xyzw,
            "label": label,
            "role": role,
            "color": color,
            "bbox_min": r5(cage["min"]),
            "bbox_max": r5(cage["max"]),
        }

    def mag_anchor(comp: dict, label: str) -> dict:
        return {
            "parent": "IO_Panel_Ports",
            "position": r5([comp["max"][0] + 0.0012, comp["center"][1], comp["center"][2]]),
            "normal": [1.0, 0.0, 0.0],
            "quaternion": [0.0, 0.70711, 0.0, 0.70711],
            "label": label,
            "role": "L1 Magnetics",
            "color": "#38bdf8",
        }

    anchors = {
        "meta": {
            "source_glb": "assets/mikrotik_hap_ax2_v2.glb",
            "coordinate_system": "glTF Y-up (+X=Front Logo / Chip Top, +Y=Up, +Z=Front I/O Panel Outward)",
            "router_dimensions_m": {"x_thickness": 0.037, "y_height": 0.120, "z_depth": 0.101},
            "rj45_port_facing_axis": "+Z",
            "rj45_pitch_m": round(rj45_cages[1]["center"][1] - rj45_cages[0]["center"][1], 5),
        },
        "anchors": {
            "ether1": port_anchor(rj45_cages[0], "ether1 (WAN / PoE)", "WAN Port", "#f97316"),
            "ether2": port_anchor(rj45_cages[1], "ether2 (LAN 1 – PC)", "LAN Port", "#3b82f6"),
            "ether3": port_anchor(rj45_cages[2], "ether3 (LAN 2 – NAS)", "LAN Port", "#10b981"),
            "ether4": port_anchor(rj45_cages[3], "ether4 (LAN 3)", "LAN Port", "#64748b"),
            "ether5": port_anchor(rj45_cages[4], "ether5 (LAN 4)", "LAN Port", "#64748b"),
            "magnetics": mag_anchor(magnetics_comps[1], "LAN Magnetics (Transformátory)"),
            "magnetics_ether1": mag_anchor(magnetics_comps[0], "Magnetics ether1"),
            "magnetics_ether2": mag_anchor(magnetics_comps[1], "Magnetics ether2"),
            "magnetics_ether3": mag_anchor(magnetics_comps[2], "Magnetics ether3"),
            "qca8075_phy": {
                "parent": "SoC_And_RF_Chips",
                "position": r5(phy_pos),
                "normal": [1.0, 0.0, 0.0],
                "quaternion": [0.0, 0.70711, 0.0, 0.70711],
                "label": "QCA8075 (5×1G PHY)",
                "role": "Gigabit PHY",
                "color": "#06b6d4",
                "bbox_min": r5(qca8075["min"]),
                "bbox_max": r5(qca8075["max"]),
            },
            "ipq6010_switch_ppe": {
                "parent": "SoC_And_RF_Chips",
                "position": r5(soc_switch_ppe),
                "normal": [1.0, 0.0, 0.0],
                "quaternion": [0.0, 0.70711, 0.0, 0.70711],
                "label": "IPQ-6010 Switch / PPE",
                "role": "L2 HW Offload Switch",
                "color": "#22c55e",
                "bbox_min": r5(ipq6010["min"]),
                "bbox_max": r5(ipq6010["max"]),
            },
            "ipq6010_cpu_cores": {
                "parent": "SoC_And_RF_Chips",
                "position": r5(soc_cpu_cores),
                "normal": [1.0, 0.0, 0.0],
                "quaternion": [0.0, 0.70711, 0.0, 0.70711],
                "label": "IPQ-6010 ARM CPU (4×864 MHz)",
                "role": "RouterOS v7 Kernel / Firewall / NAT",
                "color": "#a855f7",
                "bbox_min": r5(ipq6010["min"]),
                "bbox_max": r5(ipq6010["max"]),
            },
        },
    }

    ANCHORS_OUT.write_text(json.dumps(anchors, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {ANCHORS_OUT} with {len(anchors['anchors'])} anchors.")
    for name, data in anchors["anchors"].items():
        print(f"  {name:20s} parent={data['parent']:18s} pos={data['position']} normal={data['normal']}")


if __name__ == "__main__":
    main()
