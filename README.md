# MikroTik hAP ax² — Interaktivní 3D RouterOS v7 Packet Flow

Interaktivní edukační 3D webová aplikace pro GitHub Pages, která spojuje rozebíratelný CAD model **MikroTik hAP ax² (`C52iG-5HaxD2HaxD-TC`)** s datově řízenou simulací (`scenarios.json`) a klikatelným SVG diagramem **MikroTik RouterOS v7 Packet Flow**.

## Klíčové funkce
- **5 plnohodnotných scénářů (`scenarios.json`):**
  1. **Forward + SRC-NAT (Masquerade)** — PC (`192.168.88.10`) → Internet (`1.1.1.1:443`) s živým vizuálním přepisem zdrojové IP na `203.0.113.5`
  2. **DST-NAT (Port Forwarding)** — Internet → `203.0.113.5:8080` → přepis na `192.168.88.10:80` → PC
  3. **Input (WinBox do routeru)** — PC → `192.168.88.1:8291` až do lokálního procesu na ARM CPU jádrech `IPQ-6010`
  4. **Output (DNS / NTP z routeru)** — vznik v `IPQ-6010` → `Output` → `Postrouting` → `ether1` → Internet
  5. **Bridge / HW Offload (L2 LAN ↔ LAN)** — PC (`ether2`) → NAS (`ether3`) s živým přepínačem **`HW Offload: ON / OFF`** ukazujícím zkratku přes hardwarový switch blok **`ipq6010_switch_ppe`** (`CPU ~0 %`) oproti softwarovému bridgi v **`ipq6010_cpu_cores`**
- **Dioramové 3D modely z Blenderu 4.5 LTS:** `mikrotik_hap_ax2_v2.glb`, `desktop_pc.glb`, `lan_nas.glb`, `internet_node.glb`, `rj45_plug.glb` + dynamické prověšené Ethernet kabely (`CatmullRomCurve3` + dirty flag).
- **Debug režim kotev:** Přidej do URL `?debug=anchors` pro vykreslení všech kotev (`ether1–5`, `magnetics`, `qca8075_phy`, `ipq6010_switch_ppe`, `ipq6010_cpu_cores`, portů okolních zařízení) a jejich směrových normál.
