(function (root) {
  const BPL = root.BPL || (root.BPL = {});

  class Train {
    constructor(opts) {
      const spec = BPL.Topology.TRAIN_TYPES[opts.typeKey];
      this.id = opts.id;
      this.code = opts.code;
      this.name = opts.name;
      this.typeKey = opts.typeKey;
      this.priority = spec.priority;
      this.maxKmph = spec.maxKmph;
      this.lengthPx = spec.coaches * (spec.coachLen + 2);
      this.origin = opts.origin;
      this.requestedVia = opts.via || "AUTO";
      this.destination = opts.destination;
      this.haltDuration = opts.haltDuration ?? 5;
      this.state = opts.state || "QUEUED";
      this.currentBerth = opts.currentBerth || null;
      this.assignedBerth = null;
      this.activeRouteId = null;
      this.segments = [];
      this.polyline = [];
      this.totalLen = 0;
      this.dist = 0;
      this.speedKmph = 0;
      this.haltRemaining = 0;
      this.waitTime = 0;
      this.direction = 1;
      this.isReversing = false;
      this.isTerminated = Boolean(opts.isTerminated);
      this.atpBraking = false;
      this.shuntTarget = opts.shuntTarget || null;
      this.shuntEnd = opts.shuntEnd || "BINA_END";
      this.shuntNeckNode = null;
      this.shuntSigBack = null;
      this.shuntOriginTc = null;
      this.arrivalTime = null;
      this.depTime = null;
    }

    loadSegments(segments, startDist) {
      this.segments = segments;
      this.polyline = [];
      if (segments.length > 0) {
        this.polyline.push({ x: segments[0].x1, y: segments[0].y1, d: 0 });
        for (const s of segments) {
          this.polyline.push({ x: s.x2, y: s.y2, d: s.endD });
        }
        this.totalLen = segments[segments.length - 1].endD;
      } else {
        this.totalLen = 0;
      }
      this.dist = Math.max(0, Math.min(this.totalLen, startDist || 0));
    }

    attachArrivalRoute(route) {
      if (this.state === "APPROACHING" && this.segments.length > 0) {
        const offset = this.totalLen;
        const shifted = route.segments.map((s) => ({
          ...s,
          startD: s.startD + offset,
          endD: s.endD + offset
        }));
        const merged = this.segments.concat(shifted);
        const keepDist = this.dist;
        this.loadSegments(merged, keepDist);
        this.entryBoundaryD = offset;
      } else {
        this.loadSegments(route.segments, 0);
        this.entryBoundaryD = 0;
      }
      this.state = "RUNNING_ARRIVAL";
    }

    berthStartOffset(route) {
      const firstSeg = route.segments[0];
      if (!firstSeg) return 0;
      return Math.min(firstSeg.endD * 0.72, Math.max(this.lengthPx, firstSeg.endD * 0.5));
    }

    passedEntrySignal() {
      const ref = this.entryBoundaryD || 0;
      return this.dist > ref + 24;
    }

    sampleAt(d) {
      if (this.polyline.length === 0) return { x: 0, y: 0 };
      if (d <= 0) return { x: this.polyline[0].x, y: this.polyline[0].y };
      if (d >= this.totalLen) {
        const last = this.polyline[this.polyline.length - 1];
        return { x: last.x, y: last.y };
      }
      for (let i = 0; i < this.polyline.length - 1; i++) {
        const a = this.polyline[i];
        const b = this.polyline[i + 1];
        if (d >= a.d && d <= b.d) {
          const t = (d - a.d) / Math.max(1e-5, b.d - a.d);
          return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        }
      }
      const last = this.polyline[this.polyline.length - 1];
      return { x: last.x, y: last.y };
    }

    currentSpeedLimit() {
      let lim = this.maxKmph;
      const head = this.dist;
      const lookahead = this.dist + 85;
      for (const s of this.segments) {
        if (s.endD >= head && s.startD <= lookahead) {
          lim = Math.min(lim, s.limit);
        }
      }
      if (this.state === "SHUNT_PULLOUT" || this.state === "SHUNT_PUSHBACK") {
        lim = Math.min(lim, 15);
      }
      return lim;
    }

    getOccupiedTcs() {
      if (this.state === "QUEUED" || this.state === "COMPLETED") return new Set();
      if ((this.state === "HALTED" || this.state === "WAITING_DEP" || this.state === "SHUNT_QUEUED") && this.currentBerth) {
        return new Set([this.currentBerth]);
      }
      const tail = Math.max(0, this.dist - this.lengthPx);
      const occ = new Set();
      for (const s of this.segments) {
        if (s.endD >= tail && s.startD <= this.dist) {
          occ.add(s.tc);
        }
      }
      return occ;
    }
  }

  const PRESETS = [
    { code: "20171", name: "Vande Bharat", type: "VANDE_BHARAT", orig: "ET_DN", via: "AUTO", dest: "BN_DN", halt: 5, tag: "ET→BINA" },
    { code: "12002", name: "Shatabdi Exp", type: "VANDE_BHARAT", orig: "BN_UP", via: "TC_PF1", dest: "ET_UP", halt: 5, tag: "BINA→ET" },
    { code: "12155", name: "Shaan-e-Bhopal", type: "SUPERFAST", orig: "ET_DN", via: "AUTO", dest: "BN_DN", halt: 6, tag: "ET→BINA" },
    { code: "12434", name: "Rajdhani Exp", type: "VANDE_BHARAT", orig: "BN_UP", via: "TC_UP_MAIN", dest: "ET_UP", halt: 0, tag: "THROUGH" },
    { code: "12723", name: "Telangana Exp", type: "SUPERFAST", orig: "ET_DN", via: "TC_DN_MAIN", dest: "BN_DN", halt: 0, tag: "THROUGH" },
    { code: "11057", name: "Dadar-ASR Exp", type: "EXPRESS", orig: "ET_DN", via: "AUTO", dest: "BN_DN", halt: 5, tag: "ET→BINA" },
    { code: "19324", name: "BPL-UJN Exp", type: "EXPRESS", orig: "UJN", via: "TC_PF5", dest: "UJN", halt: 5, tag: "UJN↔BPL" },
    { code: "12919", name: "Malwa Exp", type: "SUPERFAST", orig: "UJN", via: "TC_PF4", dest: "BN_DN", halt: 6, tag: "UJN→BINA" },
    { code: "12920", name: "Malwa Exp DN", type: "SUPERFAST", orig: "BN_UP", via: "TC_PF4", dest: "UJN", halt: 6, tag: "BINA→UJN" },
    { code: "09369", name: "MEMU Special", type: "EXPRESS", orig: "ET_MID", via: "TC_PF3", dest: "UJN", halt: 5, tag: "ET→UJN" },
    { code: "BOXN", name: "BOXN Coal", type: "FREIGHT", orig: "ET_DN", via: "TC_L6", dest: "BN_DN", halt: 4, tag: "FREIGHT" },
    { code: "BCN", name: "BCN Cement", type: "FREIGHT", orig: "BN_UP", via: "TC_L7", dest: "ET_UP", halt: 4, tag: "FREIGHT" }
  ];

  class SimulatorApp {
    constructor() {
      this.yard = BPL.Topology.createYardState();
      this.trains = new Map();
      this.tsrHistory = [];
      this.seq = 1;
      this.codeCounts = {};
      this.simClockSec = 8 * 3600;
      this.simSpeed = 1;
      this.paused = false;
      this.clearedCount = 0;
      this.autoTrafficLevel = "OFF";
      this.autoTrafficTimer = 4;
      this.uiSyncTimer = 0;

      this.canvas = document.getElementById("vduCanvas");
      this.vital = new BPL.VitalInterlockingKernel(
        this.yard,
        (tag, msg) => this.log(tag, msg),
        (msg) => this.showBanner(msg, true)
      );
      this.ai = new BPL.AIDispatcher(this.yard, this.vital, (tag, msg) => this.log(tag, msg));
      this.renderer = new BPL.VDURenderer(this.canvas, this.yard);

      this.bindUI();
      this.stageRake("PARCEL-1", "TC_PARCEL");
      this.log("SYS", "Bhopal Junction (BPL) Vital Interlocking Kernel & AI Dispatcher ready.");

      this.lastTs = performance.now();
      requestAnimationFrame((ts) => this.loop(ts));
    }

    formatClock(sec) {
      const s = Math.floor(sec) % 86400;
      const hh = String(Math.floor(s / 3600)).padStart(2, "0");
      const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
      const ss = String(s % 60).padStart(2, "0");
      return `${hh}:${mm}:${ss}`;
    }

    log(tag, msg) {
      const box = document.getElementById("eventLog");
      const line = document.createElement("div");
      line.className = "log-line";
      line.innerHTML = `<span class="log-tag tag-${tag}">[${this.formatClock(this.simClockSec)} ${tag}]</span>${msg}`;
      box.appendChild(line);
      while (box.children.length > 140) {
        box.removeChild(box.firstChild);
      }
      box.scrollTop = box.scrollHeight;
    }

    showBanner(text, isAlert) {
      const el = document.getElementById("vitalBanner");
      el.textContent = text;
      el.className = `vital-banner ${isAlert ? "alert" : "ok"}`;
      clearTimeout(this.bannerTimer);
      if (isAlert) {
        this.bannerTimer = setTimeout(() => {
          el.textContent = "VITAL INTERLOCKING KERNEL: NORMAL • KAVACH ATP ACTIVE";
          el.className = "vital-banner ok";
        }, 4000);
      }
    }

    uniqueCode(base) {
      const n = (this.codeCounts[base] || 0) + 1;
      this.codeCounts[base] = n;
      return n === 1 ? base : `${base}-${n}`;
    }

    spawnTrain(cfg) {
      const code = this.uniqueCode(cfg.code);
      const id = `T${this.seq++}_${code}`;
      const tr = new Train({
        id,
        code,
        name: cfg.name || code,
        typeKey: cfg.type || "EXPRESS",
        origin: cfg.orig,
        via: cfg.via || "AUTO",
        destination: cfg.dest,
        haltDuration: cfg.halt ?? 5
      });
      this.trains.set(id, tr);
      this.log("SYS", `Queued ${code} (${cfg.orig} -> ${cfg.via || "AUTO"} -> ${cfg.dest})`);
      return tr;
    }

    stageRake(baseCode, berthTc) {
      if (!this.ai.isTcCompletelyFree(berthTc, null)) {
        this.showBanner(`${berthTc} is occupied or locked`, true);
        return null;
      }
      const code = this.uniqueCode(baseCode);
      const id = `R${this.seq++}_${code}`;
      const b = BPL.Topology.BERTHS[berthTc];
      const nL = BPL.Topology.NODES[b.left];
      const nR = BPL.Topology.NODES[b.right];
      const tr = new Train({
        id,
        code,
        name: code,
        typeKey: "SHUNT",
        origin: "BN_UP",
        destination: "TERMINATE",
        haltDuration: 0,
        state: "HALTED",
        currentBerth: berthTc,
        isTerminated: true
      });
      const len = Math.hypot(nR.x - nL.x, nR.y - nL.y);
      tr.loadSegments([{ tc: berthTc, limit: b.limitKmph, x1: nL.x, y1: nL.y, x2: nR.x, y2: nR.y, startD: 0, endD: len }], Math.min(len * 0.7, tr.lengthPx + 45));
      this.trains.set(id, tr);
      this.log("SYS", `Staged rake ${code} on ${berthTc.replace("TC_", "")}`);
      this.refreshShuntSelectors();
      return tr;
    }

    orderShunt(trainId, targetTc, shuntEnd) {
      const tr = this.trains.get(trainId);
      if (!tr || !tr.currentBerth) {
        this.showBanner("Select a halted/parked rake first", true);
        return;
      }
      if (tr.currentBerth === targetTc) {
        this.showBanner("Rake is already on target track", true);
        return;
      }
      tr.shuntTarget = targetTc;
      tr.shuntEnd = shuntEnd;
      tr.isTerminated = false;
      tr.state = "SHUNT_QUEUED";
      tr.waitTime = 0;
      this.log("SYS", `Shunt order: ${tr.code} (${tr.currentBerth.replace("TC_", "")} -> ${targetTc.replace("TC_", "")} via ${shuntEnd})`);
    }

    convertRakeToTrain(trainId, destKey) {
      const tr = this.trains.get(trainId);
      if (!tr || !tr.currentBerth || tr.currentBerth === "TC_PARCEL") {
        this.showBanner("Move rake out of Parcel Siding before mainline departure", true);
        return;
      }
      const spec = BPL.Topology.TRAIN_TYPES.EXPRESS;
      tr.typeKey = "EXPRESS";
      tr.priority = spec.priority;
      tr.maxKmph = spec.maxKmph;
      tr.destination = destKey;
      tr.isTerminated = false;
      tr.state = "WAITING_DEP";
      tr.waitTime = 0;
      this.log("SYS", `Converted ${tr.code} to mainline departure -> ${destKey}`);
    }

    computeAtpTargetKmph(tr) {
      let lim = tr.currentSpeedLimit();
      tr.atpBraking = false;

      if (tr.activeRouteId) {
        const route = this.vital.activeRoutes.get(tr.activeRouteId);
        if (route && route.pendingPoints) {
          return 0;
        }
      }

      const remaining = Math.max(0, tr.totalLen - tr.dist);
      if (tr.state === "APPROACHING" || tr.state === "RUNNING_ARRIVAL" || tr.state === "SHUNT_PULLOUT" || tr.state === "SHUNT_PUSHBACK") {
        const stopCap = Math.sqrt(Math.max(0, remaining) * 14.5);
        lim = Math.min(lim, stopCap);
      }

      const nose = tr.sampleAt(tr.dist);
      for (const other of this.trains.values()) {
        if (other.id === tr.id || other.state === "QUEUED" || other.state === "COMPLETED") continue;
        const oTail = other.sampleAt(Math.max(0, other.dist - other.lengthPx));
        const oNose = other.sampleAt(other.dist);
        const dy = Math.min(Math.abs(oTail.y - nose.y), Math.abs(oNose.y - nose.y));
        if (dy > 14) continue;
        const dxTail = (oTail.x - nose.x) * tr.direction;
        const dxNose = (oNose.x - nose.x) * tr.direction;
        const ahead = Math.min(dxTail > 0 ? dxTail : Infinity, dxNose > 0 ? dxNose : Infinity);
        if (ahead < 48) {
          tr.atpBraking = true;
          this.vital.atpInterventions += 1;
          return 0;
        }
        if (ahead < 115) {
          tr.atpBraking = true;
          lim = Math.min(lim, (ahead - 42) * 0.45);
        }
      }

      return Math.max(0, lim);
    }

    stepTrains(dt) {
      for (const tr of Array.from(this.trains.values())) {
        if (tr.state === "QUEUED" || tr.state === "COMPLETED") continue;

        if (tr.state === "WAITING_HOME" || tr.state === "WAITING_DEP" || tr.state === "SHUNT_QUEUED") {
          tr.waitTime += dt;
          tr.speedKmph = 0;
          continue;
        }

        if (tr.state === "HALTED") {
          tr.speedKmph = 0;
          if (tr.isTerminated) continue;
          tr.haltRemaining -= dt;
          const nextDest = BPL.Topology.DESTINATIONS[tr.destination];
          tr.isReversing = Boolean(nextDest && nextDest.dir !== tr.direction && tr.haltRemaining <= 1.5);
          if (tr.haltRemaining <= 0) {
            tr.isReversing = false;
            tr.state = "WAITING_DEP";
            tr.waitTime = 0;
          }
          continue;
        }

        if (tr.state === "SHUNT_HOLD_SLB") {
          tr.speedKmph = 0;
          tr.haltRemaining -= dt;
          tr.waitTime += dt;
          continue;
        }

        const targetKmph = this.computeAtpTargetKmph(tr);
        const accel = targetKmph > tr.speedKmph ? 28 : 55;
        if (tr.speedKmph < targetKmph) {
          tr.speedKmph = Math.min(targetKmph, tr.speedKmph + accel * dt);
        } else {
          tr.speedKmph = Math.max(targetKmph, tr.speedKmph - accel * dt);
        }

        const pxSpeed = tr.speedKmph * BPL.Topology.KMPH_TO_PX;
        tr.dist = Math.min(tr.totalLen, tr.dist + pxSpeed * dt);

        if (tr.dist >= tr.totalLen - 0.8) {
          if (tr.state === "APPROACHING") {
            tr.state = "WAITING_HOME";
            tr.speedKmph = 0;
            tr.waitTime = 0;
          } else if (tr.state === "RUNNING_ARRIVAL") {
            if (tr.activeRouteId) this.vital.releaseRoute(tr.activeRouteId);
            tr.activeRouteId = null;
            tr.currentBerth = tr.assignedBerth;
            tr.arrivalTime = this.formatClock(this.simClockSec);
            tr.speedKmph = 0;
            if (tr.destination === "TERMINATE") {
              tr.state = "HALTED";
              tr.isTerminated = true;
              this.log("SYS", `${tr.code} terminated on ${tr.currentBerth.replace("TC_", "")}`);
            } else if (tr.haltDuration > 0.1) {
              tr.state = "HALTED";
              tr.haltRemaining = tr.haltDuration;
            } else {
              tr.state = "WAITING_DEP";
              tr.waitTime = 0;
            }
            this.refreshShuntSelectors();
          } else if (tr.state === "RUNNING_DEP") {
            if (tr.activeRouteId) this.vital.releaseRoute(tr.activeRouteId);
            tr.activeRouteId = null;
            tr.state = "COMPLETED";
            tr.depTime = this.formatClock(this.simClockSec);
            this.clearedCount += 1;
            this.tsrHistory.unshift({
              code: tr.code,
              berth: (tr.currentBerth || "-").replace("TC_", ""),
              arr: tr.arrivalTime || "-",
              dep: tr.depTime,
              dest: tr.destination
            });
            if (this.tsrHistory.length > 25) this.tsrHistory.pop();
            this.log("SYS", `${tr.code} cleared section -> ${tr.destination}`);
            this.trains.delete(tr.id);
            this.refreshShuntSelectors();
          } else if (tr.state === "SHUNT_PULLOUT") {
            if (tr.activeRouteId) this.vital.releaseRoute(tr.activeRouteId);
            tr.activeRouteId = null;
            tr.state = "SHUNT_HOLD_SLB";
            tr.haltRemaining = 1.0;
            tr.waitTime = 0;
            tr.speedKmph = 0;
            this.log("AI", `${tr.code} held inside SLB at ${tr.shuntNeckNode}. Reversing...`);
          } else if (tr.state === "SHUNT_PUSHBACK") {
            if (tr.activeRouteId) this.vital.releaseRoute(tr.activeRouteId);
            this.vital.clearShuntReservation(tr.id);
            tr.activeRouteId = null;
            tr.currentBerth = tr.shuntTarget;
            tr.shuntTarget = null;
            tr.state = "HALTED";
            tr.isTerminated = true;
            tr.speedKmph = 0;
            this.log("SYS", `Shunt ${tr.code} berthed on ${tr.currentBerth.replace("TC_", "")}`);
            this.refreshShuntSelectors();
          }
        }
      }
    }

    stepAutoTraffic(dt) {
      if (this.autoTrafficLevel === "OFF") return;
      this.autoTrafficTimer -= dt;
      if (this.autoTrafficTimer > 0) return;
      const intervals = { LOW: 14, MED: 8, HIGH: 4.5 };
      this.autoTrafficTimer = intervals[this.autoTrafficLevel] || 10;
      if (this.trains.size >= 11) return;
      const pick = PRESETS[Math.floor(Math.random() * PRESETS.length)];
      this.spawnTrain(pick);
    }

    handleCanvasClick(ev) {
      const rect = this.canvas.getBoundingClientRect();
      const mx = (ev.clientX - rect.left) * (this.canvas.width / rect.width);
      const my = (ev.clientY - rect.top) * (this.canvas.height / rect.height);
      const hit = this.renderer.hitTest(mx, my, this.trains);

      if (!hit) {
        this.renderer.selectedEntity = null;
        this.renderer.manualStartSig = null;
        this.renderInspector();
        return;
      }

      if (!this.ai.enabled) {
        if (hit.kind === "POINT") {
          const pt = this.yard.points[hit.id];
          const next = pt.target === "NORMAL" ? "REVERSE" : "NORMAL";
          const res = this.vital.commandPoint(pt.id, next, true);
          if (res.ok) this.log("MANUAL", `Threw ${pt.id} -> ${next}`);
          this.renderer.selectedEntity = hit;
          this.renderInspector();
          return;
        }
        if (hit.kind === "GATE") {
          const g = this.yard.gates[hit.id];
          if (g.state === "OPEN" || g.state === "OPENING") {
            this.vital.commandGateClose(g.id);
            this.log("MANUAL", `Closing ${g.id}`);
          } else {
            const res = this.vital.commandGateOpen(g.id, true);
            if (res.ok) this.log("MANUAL", `Opening ${g.id}`);
          }
          this.renderer.selectedEntity = hit;
          this.renderInspector();
          return;
        }
        if (hit.kind === "SIGNAL" && !this.renderer.manualStartSig) {
          this.renderer.manualStartSig = hit.id;
          this.renderer.selectedEntity = hit;
          this.renderInspector();
          return;
        }
        if (this.renderer.manualStartSig && (hit.kind === "BERTH" || hit.kind === "EXIT")) {
          this.executeManualRoute(this.renderer.manualStartSig, hit);
          this.renderer.manualStartSig = null;
          this.renderInspector();
          return;
        }
      }

      this.renderer.selectedEntity = hit;
      this.renderInspector();
    }

    executeManualRoute(sigId, targetHit) {
      const sig = this.yard.signals[sigId];
      if (!sig) return;

      if (sig.originKey && targetHit.kind === "BERTH") {
        const tr = Array.from(this.trains.values()).find(
          (t) => t.origin === sig.originKey && (t.state === "APPROACHING" || t.state === "WAITING_HOME") && !t.activeRouteId
        );
        if (!tr) {
          this.showBanner(`No train waiting at ${sigId}`, true);
          return;
        }
        const rid = this.ai.nextRouteId("MAN");
        const route = BPL.Topology.buildArrivalRoute(rid, tr, targetHit.id);
        if (!route) {
          this.showBanner(`No track path from ${sigId} to ${targetHit.id}`, true);
          return;
        }
        const res = this.vital.requestRoute(route, tr, true);
        if (res.ok) {
          tr.assignedBerth = targetHit.id;
          tr.activeRouteId = rid;
          tr.attachArrivalRoute(route);
          this.log("MANUAL", `Set ${rid}: ${tr.code} -> ${targetHit.id.replace("TC_", "")}`);
        }
        return;
      }

      if (sig.berthTc && targetHit.kind === "EXIT") {
        const tr = Array.from(this.trains.values()).find(
          (t) => t.currentBerth === sig.berthTc && (t.state === "WAITING_DEP" || t.state === "HALTED") && !t.activeRouteId
        );
        if (!tr) {
          this.showBanner(`No train ready on ${sig.berthTc}`, true);
          return;
        }
        const rid = this.ai.nextRouteId("MAN");
        const route = BPL.Topology.buildDepartureRoute(rid, tr, sig.berthTc, targetHit.id);
        if (!route) {
          this.showBanner(`Cannot depart ${sig.berthTc} to ${targetHit.id}`, true);
          return;
        }
        const res = this.vital.requestRoute(route, tr, true);
        if (res.ok) {
          tr.destination = targetHit.id;
          tr.isTerminated = false;
          tr.activeRouteId = rid;
          tr.direction = route.dir;
          tr.loadSegments(route.segments, tr.berthStartOffset(route));
          tr.state = "RUNNING_DEP";
          this.log("MANUAL", `Dispatched ${tr.code} -> ${targetHit.id} (${rid})`);
        }
      }
    }

    renderInspector() {
      const txt = document.getElementById("inspectorText");
      const act = document.getElementById("inspectorActions");
      act.innerHTML = "";
      const sel = this.renderer.selectedEntity;

      if (this.renderer.manualStartSig) {
        txt.textContent = `MANUAL ROUTE: Origin ${this.renderer.manualStartSig} selected — click a Platform or Exit track to lock route (Esc to cancel).`;
        return;
      }
      if (!sel) {
        txt.textContent = "Click any track, signal, turnout, LC gate, or train on the panel to inspect or command.";
        return;
      }

      if (sel.kind === "TRAIN") {
        const tr = this.trains.get(sel.id);
        if (!tr) {
          this.renderer.selectedEntity = null;
          return;
        }
        const lim = tr.currentSpeedLimit();
        const atp = tr.atpBraking ? "ATP BRAKE" : "NORMAL";
        txt.textContent = `${tr.code} (${tr.name}) | ${tr.state} | ${Math.round(tr.speedKmph)}/${lim} km/h | KAVACH: ${atp} | Dest: ${tr.destination}`;
        if ((tr.state === "HALTED" || tr.state === "WAITING_DEP") && tr.currentBerth && tr.currentBerth !== "TC_PARCEL") {
          for (const d of ["BN_DN", "ET_UP", "UJN"]) {
            const b = document.createElement("button");
            b.className = "btn btn-sm";
            b.textContent = `→ ${d}`;
            b.onclick = () => {
              tr.destination = d;
              tr.isTerminated = false;
              tr.haltRemaining = 0;
              tr.state = "WAITING_DEP";
              this.log("SYS", `Rerouted ${tr.code} -> ${d}`);
            };
            act.appendChild(b);
          }
        }
      } else if (sel.kind === "BERTH") {
        const tc = this.yard.tcs[sel.id];
        const b = BPL.Topology.BERTHS[sel.id];
        const occ = tc.occupiedBy.size ? Array.from(tc.occupiedBy).join(",") : "FREE";
        txt.textContent = `${b.label} | Limit: ${b.limitKmph} km/h | Track: ${occ} | Lock: ${tc.lockedByRoute || tc.reservedByShunt || "NONE"}`;
        const bVia = document.createElement("button");
        bVia.className = "btn btn-sm";
        bVia.textContent = "Set as Dispatch Via";
        bVia.onclick = () => {
          document.getElementById("inVia").value = sel.id;
        };
        const bSh = document.createElement("button");
        bSh.className = "btn btn-sm";
        bSh.textContent = "Set as Shunt Target";
        bSh.onclick = () => {
          document.getElementById("inShuntTarget").value = sel.id;
        };
        act.appendChild(bVia);
        act.appendChild(bSh);
      } else if (sel.kind === "POINT") {
        const pt = this.yard.points[sel.id];
        txt.textContent = `Point ${pt.id} | Pos: ${pt.pos} | Throat: ${pt.tc} | Locked: ${pt.lockedBy.size ? Array.from(pt.lockedBy).join(",") : "FREE"}`;
      } else if (sel.kind === "SIGNAL") {
        const s = this.yard.signals[sel.id];
        txt.textContent = `Signal ${s.id} | Aspect: ${s.aspect} ${s.ind ? "(" + s.ind + ")" : ""}`;
      } else if (sel.kind === "GATE") {
        const g = this.yard.gates[sel.id];
        txt.textContent = `LC Gate ${g.name} | State: ${g.state} | Locked: ${g.lockedBy.size ? "YES" : "NO"}`;
      }
    }

    refreshShuntSelectors() {
      const selShunt = document.getElementById("inShuntRake");
      const selConv = document.getElementById("inConvertRake");
      const prevS = selShunt.value;
      const prevC = selConv.value;
      selShunt.innerHTML = "";
      selConv.innerHTML = "";

      for (const tr of this.trains.values()) {
        if (tr.currentBerth && (tr.state === "HALTED" || tr.state === "WAITING_DEP")) {
          const opt = document.createElement("option");
          opt.value = tr.id;
          opt.textContent = `${tr.code} on ${tr.currentBerth.replace("TC_", "")}`;
          selShunt.appendChild(opt);
          if (tr.isTerminated && tr.currentBerth !== "TC_PARCEL") {
            selConv.appendChild(opt.cloneNode(true));
          }
        }
      }
      if (prevS) selShunt.value = prevS;
      if (prevC) selConv.value = prevC;
    }

    syncPanels() {
      let queued = 0;
      for (const tr of this.trains.values()) {
        if (tr.state === "QUEUED") queued++;
      }
      document.getElementById("hudActive").textContent = String(this.trains.size - queued);
      document.getElementById("hudQueued").textContent = String(queued);
      document.getElementById("hudCleared").textContent = String(this.clearedCount);
      document.getElementById("hudRoutes").textContent = String(this.vital.activeRoutes.size);
      document.getElementById("hudClock").textContent = this.formatClock(this.simClockSec);

      const lampClass = (tcId) => {
        const tc = this.yard.tcs[tcId];
        if (!tc) return "lamp";
        if (tc.occupiedBy.size > 0) return "lamp occ";
        if (tc.lockedByRoute) return "lamp locked";
        return "lamp free";
      };
      document.getElementById("lampEtDn").className = lampClass("TC_ET_DN_APP");
      document.getElementById("lampEtMid").className = lampClass("TC_ET_MID");
      document.getElementById("lampEtUp").className = lampClass("TC_ET_UP_DEP");
      document.getElementById("lampUjn").className = lampClass("TC_UJN_LINE");
      document.getElementById("lampBnDn").className = lampClass("TC_BN_DN_DEP");
      document.getElementById("lampBnUp").className = lampClass("TC_BN_UP_APP");
      document.getElementById("lampLcEt").className = `lamp ${this.yard.gates.LC_ET.state === "CLOSED_LOCKED" ? "occ" : "free"}`;
      document.getElementById("lampLcUjn").className = `lamp ${this.yard.gates.LC_UJN.state === "CLOSED_LOCKED" ? "occ" : "free"}`;

      const pGrid = document.getElementById("pointGrid");
      if (pGrid.children.length === 0) {
        for (const pt of Object.values(this.yard.points)) {
          const btn = document.createElement("button");
          btn.className = "chip-btn";
          btn.dataset.pid = pt.id;
          btn.onclick = () => {
            if (this.ai.enabled) {
              this.showBanner("Switch to MANUAL OVERRIDE to throw points", true);
              return;
            }
            const next = pt.target === "NORMAL" ? "REVERSE" : "NORMAL";
            const res = this.vital.commandPoint(pt.id, next, true);
            if (res.ok) this.log("MANUAL", `Point ${pt.id} -> ${next}`);
          };
          pGrid.appendChild(btn);
        }
      }
      for (const btn of pGrid.children) {
        const pt = this.yard.points[btn.dataset.pid];
        const s = pt.pos === "MOVING" ? "M" : (pt.pos === "REVERSE" ? "R" : "N");
        btn.textContent = `${pt.id.replace("PT_", "P")}:${s}`;
        btn.className = `chip-btn ${pt.pos === "REVERSE" ? "rev" : ""} ${pt.lockedBy.size ? "locked" : ""}`;
      }

      const sGrid = document.getElementById("signalGrid");
      sGrid.innerHTML = "";
      for (const sig of Object.values(this.yard.signals)) {
        const cell = document.createElement("div");
        cell.className = "sig-cell";
        const shortAsp = { RED: "R", YELLOW: "Y", DOUBLE_YELLOW: "YY", GREEN: "G", SHUNT_ON: "S-ON", SHUNT_OFF: "S-OF" }[sig.aspect];
        cell.innerHTML = `<span>${sig.id.replace("S_", "")}</span><span class="sig-badge ${sig.aspect}">${shortAsp}</span>`;
        sGrid.appendChild(cell);
      }

      const rBox = document.getElementById("activeRoutesTable");
      if (this.vital.activeRoutes.size === 0) {
        rBox.innerHTML = "<div class='help-note'>No active routes locked.</div>";
      } else {
        let html = "<table><thead><tr><th>Route</th><th>Train</th><th>Sig</th><th>Pts</th></tr></thead><tbody>";
        for (const r of this.vital.activeRoutes.values()) {
          const tr = this.trains.get(r.trainId);
          html += `<tr><td>${r.id}</td><td>${tr ? tr.code : r.trainId}</td><td>${r.entrySignal.replace("S_", "")}</td><td>${Object.keys(r.reqPts).length}</td></tr>`;
        }
        html += "</tbody></table>";
        rBox.innerHTML = html;
      }

      const tsrBox = document.getElementById("tsrTable");
      if (this.tsrHistory.length === 0) {
        tsrBox.innerHTML = "<div class='help-note'>Completed trains will appear here.</div>";
      } else {
        let html = "<table><thead><tr><th>Train</th><th>PF</th><th>Arr</th><th>Dep</th><th>To</th></tr></thead><tbody>";
        for (const row of this.tsrHistory) {
          html += `<tr><td>${row.code}</td><td>${row.berth}</td><td>${row.arr}</td><td>${row.dep}</td><td>${row.dest}</td></tr>`;
        }
        html += "</tbody></table>";
        tsrBox.innerHTML = html;
      }

      if (this.renderer.selectedEntity?.kind === "TRAIN") {
        this.renderInspector();
      }
    }

    toggleMode() {
      this.ai.enabled = !this.ai.enabled;
      this.renderer.manualStartSig = null;
      const btn = document.getElementById("btnModeToggle");
      const hud = document.getElementById("hudMode");
      if (this.ai.enabled) {
        btn.textContent = "AI AUTO";
        btn.className = "btn btn-primary";
        hud.textContent = "AI AUTO";
        hud.className = "hud-v mode-ai";
        this.log("SYS", "Mode switched to AI AUTO");
      } else {
        btn.textContent = "MANUAL OVERRIDE";
        btn.className = "btn btn-danger";
        hud.textContent = "MANUAL";
        hud.className = "hud-v mode-manual";
        this.log("MANUAL", "Manual Override active — Vital Interlocking remains enforced");
      }
    }

    bindUI() {
      document.querySelectorAll(".tab-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
          document.querySelectorAll(".tab-pane").forEach((p) => p.classList.remove("active"));
          btn.classList.add("active");
          document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
          if (btn.dataset.tab === "shunt") this.refreshShuntSelectors();
        });
      });

      const pList = document.getElementById("presetList");
      for (const p of PRESETS) {
        const b = document.createElement("button");
        b.className = "preset-btn";
        b.innerHTML = `<span><strong>${p.code}</strong> ${p.name}</span><span class="preset-tag">${p.tag}</span>`;
        b.onclick = () => this.spawnTrain(p);
        pList.appendChild(b);
      }

      document.getElementById("btnModeToggle").onclick = () => this.toggleMode();
      document.getElementById("btnPause").onclick = () => {
        this.paused = !this.paused;
        document.getElementById("btnPause").textContent = this.paused ? "Resume" : "Pause";
      };
      document.getElementById("btnSpeed").onclick = () => {
        this.simSpeed = this.simSpeed === 1 ? 2 : (this.simSpeed === 2 ? 0.5 : 1);
        document.getElementById("btnSpeed").textContent = `${this.simSpeed}x`;
      };

      document.getElementById("selAutoTraffic").onchange = (e) => {
        this.autoTrafficLevel = e.target.value;
        this.autoTrafficTimer = 1.5;
        this.log("SYS", `Auto-Traffic set to ${this.autoTrafficLevel}`);
      };

      document.getElementById("btnRushHour").onclick = () => {
        this.spawnTrain(PRESETS[0]);
        this.spawnTrain(PRESETS[1]);
        this.spawnTrain(PRESETS[6]);
        this.spawnTrain(PRESETS[10]);
        this.spawnTrain(PRESETS[11]);
      };

      document.getElementById("btnRevTest").onclick = () => {
        this.spawnTrain(PRESETS[7]);
        this.spawnTrain(PRESETS[8]);
      };

      document.getElementById("btnAudit").onclick = () => this.vital.runSafetyAudit(this.trains);

      document.getElementById("btnClearDone").onclick = () => {
        this.vital.releaseAllRoutes(this.trains);
        this.trains.clear();
        this.tsrHistory = [];
        this.clearedCount = 0;
        this.stageRake("PARCEL-1", "TC_PARCEL");
        this.log("SYS", "Yard reset complete.");
      };

      document.getElementById("btnSpawnCustom").onclick = () => {
        this.spawnTrain({
          code: document.getElementById("inTrainCode").value.trim() || "CUST",
          name: document.getElementById("inTrainCode").value.trim() || "Custom",
          type: document.getElementById("inTrainType").value,
          orig: document.getElementById("inOrigin").value,
          via: document.getElementById("inVia").value,
          dest: document.getElementById("inDest").value,
          halt: Math.max(0, Number(document.getElementById("inHalt").value) || 0)
        });
      };

      document.getElementById("btnOrderShunt").onclick = () => {
        this.orderShunt(
          document.getElementById("inShuntRake").value,
          document.getElementById("inShuntTarget").value,
          document.getElementById("inShuntEnd").value
        );
      };

      document.getElementById("btnStageRake").onclick = () => {
        this.stageRake(
          document.getElementById("inStageName").value.trim() || "RAKE",
          document.getElementById("inStageTrack").value
        );
      };

      document.getElementById("btnConvertRake").onclick = () => {
        this.convertRakeToTrain(
          document.getElementById("inConvertRake").value,
          document.getElementById("inConvertDest").value
        );
      };

      document.getElementById("btnLcEt").onclick = () => {
        const g = this.yard.gates.LC_ET;
        if (g.state === "OPEN" || g.state === "OPENING") {
          this.vital.commandGateClose("LC_ET");
          this.log("MANUAL", "Closing LC_ET");
        } else {
          const res = this.vital.commandGateOpen("LC_ET", true);
          if (res.ok) this.log("MANUAL", "Opening LC_ET");
        }
      };

      document.getElementById("btnLcUjn").onclick = () => {
        const g = this.yard.gates.LC_UJN;
        if (g.state === "OPEN" || g.state === "OPENING") {
          this.vital.commandGateClose("LC_UJN");
          this.log("MANUAL", "Closing LC_UJN");
        } else {
          const res = this.vital.commandGateOpen("LC_UJN", true);
          if (res.ok) this.log("MANUAL", "Opening LC_UJN");
        }
      };

      document.getElementById("btnCancelSel").onclick = () => {
        this.renderer.manualStartSig = null;
        this.renderer.selectedEntity = null;
        this.renderInspector();
      };

      document.getElementById("btnEmergencyRel").onclick = () => this.vital.releaseAllRoutes(this.trains);
      document.getElementById("btnClearLog").onclick = () => {
        document.getElementById("eventLog").innerHTML = "";
      };

      this.canvas.addEventListener("click", (e) => this.handleCanvasClick(e));

      window.addEventListener("keydown", (e) => {
        if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
        if (e.code === "Space") {
          e.preventDefault();
          document.getElementById("btnPause").click();
        } else if (e.key === "m" || e.key === "M") {
          this.toggleMode();
        } else if (e.key === "1") {
          this.simSpeed = 0.5;
          document.getElementById("btnSpeed").textContent = "0.5x";
        } else if (e.key === "2") {
          this.simSpeed = 1;
          document.getElementById("btnSpeed").textContent = "1x";
        } else if (e.key === "3") {
          this.simSpeed = 2;
          document.getElementById("btnSpeed").textContent = "2x";
        } else if (e.key === "Escape") {
          this.renderer.manualStartSig = null;
          this.renderer.selectedEntity = null;
          this.renderInspector();
        }
      });
    }

    loop(ts) {
      const rawDt = Math.min(0.05, (ts - this.lastTs) / 1000);
      this.lastTs = ts;
      const dt = this.paused ? 0 : rawDt * this.simSpeed;

      if (dt > 0) {
        this.simClockSec += dt * 4;
        this.vital.tick(dt, this.trains);
        this.ai.tick(dt, this.trains);
        this.stepTrains(dt);
        this.stepAutoTraffic(dt);
      }

      this.renderer.draw(rawDt, this.trains, this.vital);

      this.uiSyncTimer += rawDt;
      if (this.uiSyncTimer >= 0.2) {
        this.uiSyncTimer = 0;
        this.syncPanels();
      }

      requestAnimationFrame((t) => this.loop(t));
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    BPL.app = new SimulatorApp();
  });
})(window);
