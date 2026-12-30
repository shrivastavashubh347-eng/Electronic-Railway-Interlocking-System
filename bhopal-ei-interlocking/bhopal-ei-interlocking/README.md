# Bhopal Junction (BPL) — AI Electronic Interlocking VDU

An interactive browser-based Visual Display Unit (VDU) simulating the Electronic Interlocking (EI) yard at **Bhopal Junction (`BPL`, West Central Railway, KM 836.78)**. You dispatch trains and issue shunting orders, while an autonomous AI Traffic Controller routes trains, throws turnouts, manages Level Crossing (LC) gates, and coordinates two-leg shunting moves—all guarded by a deterministic fail-safe Vital Interlocking Kernel.

![Bhopal Junction Electronic Interlocking VDU](assets/vdu-preview.png)

## Why Two Separate Layers? (How AI Is Used Here)

In real railway signalling (RDSO / EN 50128), an AI model is never allowed to directly drop track locks or clear a signal over an occupied block. This project follows that exact separation:

1. **AI Traffic Dispatcher (`src/dispatcher.js`) — Non-Vital Decision Layer**
   - **Multi-Objective Berth Scoring:** Scores every eligible platform, loop, and goods line based on train category (`Vande Bharat`, `Superfast`, `Express`, `Freight`), halt vs. through-run status, throat congestion, and exit reachability.
   - **Priority & Anti-Starvation Scheduling:** Ranks waiting movements by train priority with a departure-first bias (to drain platforms before filling them) and dynamic priority aging (`waitTime / 14`) so lower-priority freight or shunting rakes never starve.
   - **Automated Level Crossing Governance:** Pre-closes `LC_ET` (Itarsi/RKMP outer) and `LC_UJN` (Sant Hirdaram Nagar / Ujjain branch) ahead of approaching movements and reopens them once all governed track circuits clear.
   - **Two-Leg Shunting & Deadlock Watchdog:** Plans pull-out and push-back shunting within Shunting Limit Boards (`SLB-ET`, `SLB-BINA`), checks G&SR 5.13 opposing-approach guards, reserves the destination track atomically (`SH-RSV`), and triggers a watchdog fallback if a shunt ever stalls in a throat.

2. **Vital Interlocking Kernel (`src/interlocking.js`) — Deterministic Fail-Safe Shield**
   - Every command—whether from the AI Dispatcher or your Manual Override—must pass through the kernel.
   - Enforces track-circuit exclusivity, turnout transition & point locking, flank protection on the Parcel Siding trap point (`PT_207`), LC-gate-to-signal interlocking, sectional route release, and hard `SLB` boundary checks.
   - Runs a real-time **Kavach ATP** lookahead envelope that enforces per-platform speed limits and clamps speed to zero before any rear-end or same-track conflict.

## Bhopal Junction Yard & Speed Profile

| Track / Line | Role | Speed Limit |
| :--- | :--- | :---: |
| `DN MAIN` / `UP MAIN` | Through Itarsi ↔ Bina corridors | 110 km/h |
| `PF-1`, `PF-2`, `PF-3` | Main passenger loops (UP / DN / Line 5) | 30 km/h |
| `PF-4`, `PF-5` | Island platforms (Bina & Ujjain traffic) | 25 km/h |
| `PF-6`, `LINE 6`, `LINE 7` | North terminal platform & goods holding lines | 20 km/h |
| `PARCEL SIDING` & `SOUTH SHUNT NECK` | Isolated parcel rake & `SLB` shunting moves | 15 km/h |

## Key Features

- **Single-Source-of-Truth Track Graph:** Both the Domino VDU schematic and articulated train coaches follow the exact same monotonic-X node/edge graph (`src/topology.js`), keeping every coach locked to rails and crossovers.
- **Isolated South Shunting Neck:** Dedicated `TC_SHUNT_NECK_S` extending from `PT_207`/`PT_209` inside `SLB-BINA` allows `Parcel Siding ↔ PF-1` shunting without blocking `UP MAIN` or deadlocking against `UP BINA` freight arrivals.
- **Seamless Loco Reversals:** Supports bidirectional reversals across the yard (such as `Ujjain → PF-4/5 → Bina` and `Bina → PF-4 → Ujjain`).
- **Full Manual Override:** Toggle out of `AI AUTO` anytime to set 2-button routes (`Signal → Platform / Exit`), throw individual points (`PT_101`–`PT_209`), operate LC gates, or trigger an `EUYN` route release.
- **Live TSR & Vital Safety Audit:** Includes a live Active Routes table, Train Signal Register (TSR), and a one-click Safety Audit that intentionally fires illegal LC gate, SLB breach, locked-point, and occupied-track commands to verify the Vital Kernel rejects them.

## Running Locally or on GitHub Pages

Zero build tools and zero external dependencies—plain HTML, CSS, and JavaScript.

1. Clone the repository:
   ```bash
   git clone https://github.com/<your-username>/bhopal-ei-interlocking.git
   cd bhopal-ei-interlocking
   ```
2. Open `index.html` directly in any modern browser, or enable **GitHub Pages** from `Settings → Pages → Deploy from branch (main / root)`.

## Keyboard Shortcuts

- `Space` — Pause / Resume simulation
- `M` — Toggle between `AI AUTO` and `MANUAL OVERRIDE`
- `1` / `2` / `3` — Simulation speed (`0.5x` / `1x` / `2x`)
- `Esc` — Clear current manual signal or element selection

## Project Structure

```text
bhopal-ei-interlocking/
├── index.html
├── css/
│   └── styles.css
├── src/
│   ├── topology.js
│   ├── interlocking.js
│   ├── dispatcher.js
│   ├── renderer.js
│   └── main.js
├── assets/
│   └── vdu-preview.png
├── LICENSE
└── README.md
```

## License

Released under the [MIT License](LICENSE).
