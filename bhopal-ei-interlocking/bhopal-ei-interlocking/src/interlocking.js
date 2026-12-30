(function (root) {
  const BPL = root.BPL || (root.BPL = {});

  class VitalInterlockingKernel {
    constructor(yard, onLog, onAlert) {
      this.yard = yard;
      this.onLog = onLog;
      this.onAlert = onAlert;
      this.activeRoutes = new Map();
      this.atpInterventions = 0;
    }

    commandPoint(ptId, targetPos, isManual) {
      const pt = this.yard.points[ptId];
      if (!pt) return { ok: false, reason: "Unknown point" };
      if (pt.pos === targetPos && pt.target === targetPos) {
        return { ok: true, reason: "Already set" };
      }
      if (pt.lockedBy.size > 0) {
        const msg = `${ptId} locked by route ${Array.from(pt.lockedBy).join(",")}`;
        if (isManual) this.onAlert(msg);
        return { ok: false, reason: msg };
      }
      if (this.yard.tcs[pt.tc] && this.yard.tcs[pt.tc].occupiedBy.size > 0) {
        const msg = `${ptId} track ${pt.tc} occupied`;
        if (isManual) this.onAlert(msg);
        return { ok: false, reason: msg };
      }
      pt.target = targetPos;
      pt.pos = "MOVING";
      pt.moveTimer = 0.45;
      return { ok: true, reason: "Moving" };
    }

    commandGateClose(gateId) {
      const g = this.yard.gates[gateId];
      if (!g) return false;
      if (g.state === "OPEN" || g.state === "OPENING") {
        g.state = "CLOSING";
        g.timer = 1.1;
        g.clearTimer = 0;
        return true;
      }
      return g.state === "CLOSED_LOCKED" || g.state === "CLOSING";
    }

    commandGateOpen(gateId, isManual) {
      const g = this.yard.gates[gateId];
      if (!g) return { ok: false, reason: "Unknown gate" };
      if (g.lockedBy.size > 0) {
        const msg = `${gateId} locked by active route`;
        if (isManual) this.onAlert(msg);
        return { ok: false, reason: msg };
      }
      for (const tcId of g.tcs) {
        if (this.yard.tcs[tcId] && this.yard.tcs[tcId].occupiedBy.size > 0) {
          const msg = `${gateId} approach ${tcId} occupied`;
          if (isManual) this.onAlert(msg);
          return { ok: false, reason: msg };
        }
      }
      if (g.state === "CLOSED_LOCKED" || g.state === "CLOSING") {
        g.state = "OPENING";
        g.timer = 1.0;
      }
      return { ok: true, reason: "Opening" };
    }

    reserveShuntTarget(berthTc, trainId) {
      const tc = this.yard.tcs[berthTc];
      if (!tc) return false;
      if (tc.occupiedBy.size > 0 && !(tc.occupiedBy.size === 1 && tc.occupiedBy.has(trainId))) {
        return false;
      }
      if (tc.lockedByRoute) return false;
      if (tc.reservedByShunt && tc.reservedByShunt !== trainId) return false;
      tc.reservedByShunt = trainId;
      return true;
    }

    clearShuntReservation(trainId) {
      for (const tc of Object.values(this.yard.tcs)) {
        if (tc.reservedByShunt === trainId) {
          tc.reservedByShunt = null;
        }
      }
    }

    requestRoute(route, train, isManual) {
      const { SLB_ET_X, SLB_BN_X } = BPL.Topology;

      if (route.isShunt) {
        for (const seg of route.segments) {
          if (seg.x1 < SLB_ET_X || seg.x2 < SLB_ET_X || seg.x1 > SLB_BN_X || seg.x2 > SLB_BN_X) {
            const msg = `SLB VIOLATION: Shunt path crosses Shunting Limit Board`;
            this.onLog("BLOCK", msg);
            if (isManual) this.onAlert(msg);
            return { ok: false, reason: msg };
          }
        }
      }

      for (const gid of route.reqGates) {
        const g = this.yard.gates[gid];
        if (g.state !== "CLOSED_LOCKED") {
          const msg = `WAIT_GATE:${gid}`;
          if (isManual) this.onAlert(`Close ${gid} before clearing ${route.entrySignal}`);
          return { ok: false, reason: msg };
        }
      }

      const ownTcs = train.getOccupiedTcs();
      for (const tcId of route.tcs) {
        const tc = this.yard.tcs[tcId];
        if (!tc) continue;
        for (const occId of tc.occupiedBy) {
          if (occId !== train.id) {
            const msg = `TC_OCCUPIED:${tcId} (${occId})`;
            if (isManual) this.onAlert(msg);
            return { ok: false, reason: msg };
          }
        }
        if (tc.lockedByRoute && tc.lockedByRoute !== route.id) {
          const msg = `TC_LOCKED:${tcId} (${tc.lockedByRoute})`;
          if (isManual) this.onAlert(msg);
          return { ok: false, reason: msg };
        }
        if (tc.reservedByShunt && tc.reservedByShunt !== train.id) {
          const msg = `SHUNT_RESERVED:${tcId} (${tc.reservedByShunt})`;
          if (isManual) this.onAlert(msg);
          return { ok: false, reason: msg };
        }
      }

      for (const [pid, reqPos] of Object.entries(route.reqPts)) {
        const pt = this.yard.points[pid];
        if (!pt) continue;
        if (pt.lockedBy.size > 0 && pt.target !== reqPos) {
          const msg = `PT_CONFLICT:${pid}`;
          if (isManual) this.onAlert(msg);
          return { ok: false, reason: msg };
        }
        if (pt.pos !== reqPos) {
          const pTc = this.yard.tcs[pt.tc];
          if (pTc) {
            for (const occId of pTc.occupiedBy) {
              if (occId !== train.id) {
                const msg = `PT_THROAT_OCC:${pid}`;
                if (isManual) this.onAlert(msg);
                return { ok: false, reason: msg };
              }
            }
          }
        }
      }

      for (const tcId of route.tcs) {
        const tc = this.yard.tcs[tcId];
        if (!ownTcs.has(tcId) || route.isShunt || route.kind === "DEPARTURE") {
          tc.lockedByRoute = route.id;
          tc.lockDir = route.dir;
          tc.isShuntLock = route.isShunt;
        }
      }

      for (const [pid, reqPos] of Object.entries(route.reqPts)) {
        const res = this.commandPoint(pid, reqPos, false);
        if (!res.ok) {
          this._rollback(route);
          return { ok: false, reason: `PT_FAIL:${pid}` };
        }
        this.yard.points[pid].lockedBy.add(route.id);
      }

      for (const gid of route.reqGates) {
        this.yard.gates[gid].lockedBy.add(route.id);
      }

      this.activeRoutes.set(route.id, route);
      return { ok: true, reason: "LOCKED" };
    }

    _rollback(route) {
      for (const tcId of route.tcs) {
        const tc = this.yard.tcs[tcId];
        if (tc && tc.lockedByRoute === route.id) {
          tc.lockedByRoute = null;
          tc.lockDir = 0;
          tc.isShuntLock = false;
        }
      }
      for (const pid of Object.keys(route.reqPts)) {
        if (this.yard.points[pid]) {
          this.yard.points[pid].lockedBy.delete(route.id);
        }
      }
      for (const gid of route.reqGates) {
        if (this.yard.gates[gid]) {
          this.yard.gates[gid].lockedBy.delete(route.id);
        }
      }
    }

    releaseRoute(routeId) {
      const route = this.activeRoutes.get(routeId);
      if (!route) return;
      this.activeRoutes.delete(routeId);
      this._rollback(route);
      const sig = this.yard.signals[route.entrySignal];
      if (sig) {
        sig.aspect = sig.isShunt ? "SHUNT_ON" : "RED";
        sig.ind = "";
      }
    }

    releaseAllRoutes(trains) {
      for (const rid of Array.from(this.activeRoutes.keys())) {
        this.releaseRoute(rid);
      }
      for (const tc of Object.values(this.yard.tcs)) {
        tc.lockedByRoute = null;
        tc.lockDir = 0;
        tc.isShuntLock = false;
        tc.reservedByShunt = null;
      }
      for (const pt of Object.values(this.yard.points)) {
        pt.lockedBy.clear();
      }
      for (const g of Object.values(this.yard.gates)) {
        g.lockedBy.clear();
      }
      for (const tr of trains.values()) {
        tr.activeRouteId = null;
      }
      this.onLog("MANUAL", "EUYN emergency release cleared all route locks");
    }

    reconcileLocks(trains) {
      for (const [rid, route] of Array.from(this.activeRoutes.entries())) {
        const tr = trains.get(route.trainId);
        if (!tr || tr.state === "COMPLETED" || tr.activeRouteId !== rid) {
          this.releaseRoute(rid);
        }
      }

      for (const tc of Object.values(this.yard.tcs)) {
        if (tc.lockedByRoute && !this.activeRoutes.has(tc.lockedByRoute)) {
          tc.lockedByRoute = null;
          tc.lockDir = 0;
          tc.isShuntLock = false;
        }
        if (tc.reservedByShunt) {
          const st = trains.get(tc.reservedByShunt);
          if (!st || st.state === "COMPLETED" || st.state === "HALTED") {
            tc.reservedByShunt = null;
          }
        }
      }

      for (const pt of Object.values(this.yard.points)) {
        for (const rid of Array.from(pt.lockedBy)) {
          if (!this.activeRoutes.has(rid)) pt.lockedBy.delete(rid);
        }
      }

      for (const g of Object.values(this.yard.gates)) {
        for (const rid of Array.from(g.lockedBy)) {
          if (!this.activeRoutes.has(rid)) g.lockedBy.delete(rid);
        }
      }
    }

    tick(dt, trains) {
      for (const pt of Object.values(this.yard.points)) {
        if (pt.pos === "MOVING") {
          pt.moveTimer -= dt;
          if (pt.moveTimer <= 0) {
            pt.pos = pt.target;
            pt.moveTimer = 0;
          }
        }
      }

      for (const g of Object.values(this.yard.gates)) {
        if (g.state === "CLOSING") {
          g.timer -= dt;
          g.boom = Math.max(0, g.timer / 1.1);
          if (g.timer <= 0) {
            g.state = "CLOSED_LOCKED";
            g.boom = 0;
          }
        } else if (g.state === "OPENING") {
          g.timer -= dt;
          g.boom = Math.min(1, 1 - g.timer / 1.0);
          if (g.timer <= 0) {
            g.state = "OPEN";
            g.boom = 1;
          }
        }
      }

      for (const tc of Object.values(this.yard.tcs)) {
        tc.occupiedBy.clear();
      }
      for (const tr of trains.values()) {
        if (tr.state === "QUEUED" || tr.state === "COMPLETED") continue;
        for (const tcId of tr.getOccupiedTcs()) {
          if (this.yard.tcs[tcId]) {
            this.yard.tcs[tcId].occupiedBy.add(tr.id);
          }
        }
      }

      for (const [rid, route] of Array.from(this.activeRoutes.entries())) {
        const tr = trains.get(route.trainId);
        if (!tr || tr.state === "COMPLETED" || tr.activeRouteId !== rid) {
          this.releaseRoute(rid);
          continue;
        }

        if (route.pendingPoints) {
          let allSet = true;
          for (const [pid, reqPos] of Object.entries(route.reqPts)) {
            if (this.yard.points[pid].pos !== reqPos) {
              allSet = false;
              break;
            }
          }
          if (allSet) {
            route.pendingPoints = false;
            const sig = this.yard.signals[route.entrySignal];
            if (sig) {
              sig.aspect = route.targetAspect;
              sig.ind = route.routeInd;
            }
            this.onLog("VITAL", `${rid} locked (${route.entrySignal} -> ${route.targetAspect})`);
          }
        }

        if (!route.pendingPoints && tr.activeRouteId === rid && tr.passedEntrySignal()) {
          const sig = this.yard.signals[route.entrySignal];
          if (sig && sig.aspect !== (sig.isShunt ? "SHUNT_ON" : "RED")) {
            sig.aspect = sig.isShunt ? "SHUNT_ON" : "RED";
            sig.ind = "";
          }
        }

        const occNow = tr.getOccupiedTcs();
        const tailD = Math.max(0, tr.dist - tr.lengthPx);
        for (const seg of route.segments) {
          if (tailD > seg.endD + 6 && !occNow.has(seg.tc) && !route.releasedTcs.has(seg.tc)) {
            route.releasedTcs.add(seg.tc);
            const tc = this.yard.tcs[seg.tc];
            if (tc && tc.lockedByRoute === rid) {
              tc.lockedByRoute = null;
              tc.lockDir = 0;
              tc.isShuntLock = false;
            }
            for (const pid of Object.keys(route.reqPts)) {
              if (this.yard.points[pid].tc === seg.tc) {
                this.yard.points[pid].lockedBy.delete(rid);
              }
            }
            for (const gid of route.reqGates) {
              const g = this.yard.gates[gid];
              const stillBusy = g.tcs.some((t) => occNow.has(t));
              const allRouteGateTcsFree = g.tcs.every((t) => !route.tcs.includes(t) || route.releasedTcs.has(t));
              if (!stillBusy && allRouteGateTcsFree) {
                g.lockedBy.delete(rid);
              }
            }
          }
        }
      }

      this.reconcileLocks(trains);
    }

    runSafetyAudit(trains) {
      const results = [];

      const gEt = this.yard.gates.LC_ET;
      if (gEt.state === "OPEN") {
        const probe = { id: "AUDIT_1", origin: "ET_DN", haltDuration: 5, getOccupiedTcs: () => new Set() };
        const r = BPL.Topology.buildArrivalRoute("R_AUD_LC", probe, "TC_DN_MAIN");
        const res = this.requestRoute(r, probe, false);
        results.push(`LC Gate Interlock: ${!res.ok ? "PASS (blocked " + res.reason + ")" : "FAIL"}`);
      } else {
        const res = this.commandGateOpen("LC_ET", false);
        results.push(`LC Gate Lock: ${!res.ok ? "PASS (" + res.reason + ")" : "OK (track clear)"}`);
      }

      const badShunt = {
        id: "R_AUD_SLB",
        trainId: "AUDIT_SH",
        entrySignal: "S_DN_PF1",
        isShunt: true,
        dir: 1,
        segments: [{ tc: "TC_TH_BN_UP", x1: 900, y1: 635, x2: 1080, y2: 635, startD: 0, endD: 180 }],
        tcs: ["TC_TH_BN_UP"],
        reqPts: {},
        reqGates: []
      };
      const shProbe = { id: "AUDIT_SH", getOccupiedTcs: () => new Set() };
      const resSlb = this.requestRoute(badShunt, shProbe, false);
      results.push(`SLB Boundary: ${!resSlb.ok ? "PASS (blocked past SLB)" : "FAIL"}`);

      const lockedPt = Object.values(this.yard.points).find((p) => p.lockedBy.size > 0);
      if (lockedPt) {
        const opp = lockedPt.target === "NORMAL" ? "REVERSE" : "NORMAL";
        const resPt = this.commandPoint(lockedPt.id, opp, false);
        results.push(`Point Locking (${lockedPt.id}): ${!resPt.ok ? "PASS (rejected)" : "FAIL"}`);
      } else {
        results.push("Point Locking: Spawn a train first to test live point lock");
      }

      const occTc = Object.values(this.yard.tcs).find((t) => t.occupiedBy.size > 0);
      if (occTc) {
        const probe2 = { id: "AUDIT_COL", getOccupiedTcs: () => new Set() };
        const badCol = {
          id: "R_AUD_COL",
          trainId: "AUDIT_COL",
          entrySignal: "S_ET_DN",
          isShunt: false,
          dir: 1,
          segments: [{ tc: occTc.id, x1: 350, y1: 515, x2: 600, y2: 515, startD: 0, endD: 250 }],
          tcs: [occTc.id],
          reqPts: {},
          reqGates: []
        };
        const resCol = this.requestRoute(badCol, probe2, false);
        results.push(`Track Exclusivity (${occTc.id}): ${!resCol.ok ? "PASS (blocked)" : "FAIL"}`);
      }

      for (const line of results) {
        this.onLog("AUDIT", line);
      }
      return results;
    }
  }

  BPL.VitalInterlockingKernel = VitalInterlockingKernel;
})(window);
