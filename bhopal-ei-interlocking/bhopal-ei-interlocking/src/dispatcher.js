(function (root) {
  const BPL = root.BPL || (root.BPL = {});

  class AIDispatcher {
    constructor(yard, vital, onLog) {
      this.yard = yard;
      this.vital = vital;
      this.onLog = onLog;
      this.enabled = true;
      this.routeSeq = 1;
    }

    nextRouteId(prefix) {
      const id = `${prefix}_${String(this.routeSeq).padStart(3, "0")}`;
      this.routeSeq += 1;
      return id;
    }

    isTcCompletelyFree(tcId, ignoreTrainId) {
      const tc = this.yard.tcs[tcId];
      if (!tc) return false;
      for (const occ of tc.occupiedBy) {
        if (occ !== ignoreTrainId) return false;
      }
      if (tc.lockedByRoute) return false;
      if (tc.reservedByShunt && tc.reservedByShunt !== ignoreTrainId) return false;
      return true;
    }

    candidateBerths(train) {
      if (train.requestedVia && train.requestedVia !== "AUTO") {
        return [train.requestedVia];
      }
      if (train.typeKey === "FREIGHT") {
        if (train.origin === "ET_DN" || train.origin === "ET_MID") {
          return train.haltDuration <= 0.1
            ? ["TC_DN_MAIN", "TC_L6", "TC_L7", "TC_PF2", "TC_PF3"]
            : ["TC_L6", "TC_L7", "TC_PF2", "TC_PF3", "TC_DN_MAIN"];
        }
        return train.haltDuration <= 0.1
          ? ["TC_UP_MAIN", "TC_L7", "TC_L6", "TC_PF4", "TC_PF5"]
          : ["TC_L7", "TC_L6", "TC_PF4", "TC_PF5", "TC_UP_MAIN"];
      }
      if (train.origin === "UJN") {
        return ["TC_PF5", "TC_PF6", "TC_PF4", "TC_PF3", "TC_PF2"];
      }
      if (train.origin === "ET_DN" || train.origin === "ET_MID") {
        if (train.haltDuration <= 0.1 && train.destination === "BN_DN") {
          return ["TC_DN_MAIN", "TC_PF2", "TC_PF3", "TC_PF4", "TC_L6"];
        }
        return ["TC_PF2", "TC_PF3", "TC_PF4", "TC_PF5", "TC_PF6", "TC_DN_MAIN"];
      }
      if (train.haltDuration <= 0.1 && train.destination === "ET_UP") {
        return ["TC_UP_MAIN", "TC_PF1", "TC_PF3", "TC_PF4", "TC_L6"];
      }
      return ["TC_PF1", "TC_PF3", "TC_PF4", "TC_PF5", "TC_PF2", "TC_UP_MAIN"];
    }

    scoreBerth(train, berthTc) {
      if (!this.isTcCompletelyFree(berthTc, train.id)) return 1e6;
      const probe = BPL.Topology.buildArrivalRoute("PROBE", train, berthTc);
      if (!probe) return 1e6;

      const cands = this.candidateBerths(train);
      let score = cands.indexOf(berthTc) * 3.0;
      if (score < 0) score = 20.0;

      for (const tcId of probe.tcs) {
        if (tcId === berthTc || tcId === BPL.Topology.ORIGINS[train.origin].appTc) continue;
        if (!this.isTcCompletelyFree(tcId, train.id)) {
          score += 35.0;
        }
      }

      if (train.haltDuration > 0.1 && (berthTc === "TC_DN_MAIN" || berthTc === "TC_UP_MAIN")) {
        score += 18.0;
      }

      if (train.destination && train.destination !== "TERMINATE") {
        const depProbe = BPL.Topology.buildDepartureRoute("DEP_PROBE", train, berthTc, train.destination);
        if (!depProbe) score += 500.0;
      }
      return score;
    }

    hasOpposingApproach(shuntEnd, trains) {
      for (const tr of trains.values()) {
        if (tr.state === "APPROACHING" || tr.state === "WAITING_HOME" || tr.state === "RUNNING_ARRIVAL") {
          if (shuntEnd === "BINA_END" && (tr.origin === "BN_UP" || tr.origin === "BN_MID" || tr.origin === "UJN")) {
            return true;
          }
          if (shuntEnd === "ET_END" && (tr.origin === "ET_DN" || tr.origin === "ET_MID")) {
            return true;
          }
        }
      }
      return false;
    }

    tick(dt, trains) {
      const gatesNeeded = new Set();

      for (const tr of trains.values()) {
        if (tr.state === "QUEUED") {
          this.trySpawnTrain(tr, gatesNeeded);
        }
      }

      if (!this.enabled) {
        return;
      }

      const queue = [];
      for (const tr of trains.values()) {
        if (["APPROACHING", "WAITING_HOME", "WAITING_DEP", "SHUNT_QUEUED", "SHUNT_HOLD_SLB"].includes(tr.state)) {
          queue.push(tr);
        }
      }

      queue.sort((a, b) => {
        const depBiasA = a.state === "WAITING_DEP" ? -2.2 : (a.state === "SHUNT_HOLD_SLB" ? -3.0 : 0);
        const depBiasB = b.state === "WAITING_DEP" ? -2.2 : (b.state === "SHUNT_HOLD_SLB" ? -3.0 : 0);
        const effA = a.priority + depBiasA - a.waitTime / 14;
        const effB = b.priority + depBiasB - b.waitTime / 14;
        return effA - effB;
      });

      for (const tr of queue) {
        if (tr.state === "WAITING_DEP") {
          this.dispatchDeparture(tr, gatesNeeded);
        } else if (tr.state === "APPROACHING" || tr.state === "WAITING_HOME") {
          this.dispatchArrival(tr, gatesNeeded);
        } else if (tr.state === "SHUNT_QUEUED") {
          this.dispatchShuntPullout(tr, trains);
        } else if (tr.state === "SHUNT_HOLD_SLB") {
          this.dispatchShuntPushback(tr);
        }
      }

      this.governGates(dt, trains, gatesNeeded);
      this.restoreFlankTrap();
    }

    trySpawnTrain(tr, gatesNeeded) {
      const orig = BPL.Topology.ORIGINS[tr.origin];
      if (!orig) return;
      if (!this.isTcCompletelyFree(orig.appTc, tr.id)) return;
      if (orig.gate) {
        gatesNeeded.add(orig.gate);
        const g = this.yard.gates[orig.gate];
        if (g.state !== "CLOSED_LOCKED") {
          if (this.enabled) this.vital.commandGateClose(orig.gate);
          return;
        }
      }
      const steps = BPL.Topology.findMonotonicPath(orig.spawnNode, orig.homeNode, orig.dir);
      if (!steps) return;
      tr.direction = orig.dir;
      tr.loadSegments(BPL.Topology.buildSegmentsFromSteps(steps), 0);
      tr.state = "APPROACHING";
      tr.waitTime = 0;
      this.onLog("AI", `${tr.id} entered ${orig.appTc}`);
    }

    dispatchArrival(tr, gatesNeeded) {
      if (tr.activeRouteId) return;
      const orig = BPL.Topology.ORIGINS[tr.origin];
      if (orig.gate) gatesNeeded.add(orig.gate);

      const cands = this.candidateBerths(tr);
      cands.sort((a, b) => this.scoreBerth(tr, a) - this.scoreBerth(tr, b));
      const best = cands[0];
      if (!best || this.scoreBerth(tr, best) >= 1e5) return;

      const rid = this.nextRouteId("ARR");
      const route = BPL.Topology.buildArrivalRoute(rid, tr, best);
      if (!route) return;

      const res = this.vital.requestRoute(route, tr, false);
      if (res.ok) {
        tr.assignedBerth = best;
        tr.activeRouteId = rid;
        tr.attachArrivalRoute(route);
        this.onLog("AI", `Cleared ${tr.id} -> ${best.replace("TC_", "")} (${rid})`);
      } else if (res.reason.startsWith("WAIT_GATE:")) {
        this.vital.commandGateClose(res.reason.split(":")[1]);
      }
    }

    dispatchDeparture(tr, gatesNeeded) {
      if (tr.activeRouteId) return;
      if (tr.destination === "TERMINATE") {
        tr.state = "HALTED";
        tr.isTerminated = true;
        return;
      }
      const berth = tr.currentBerth;
      if (!berth) return;
      const dest = BPL.Topology.DESTINATIONS[tr.destination];
      if (!dest) return;
      if (dest.gate) gatesNeeded.add(dest.gate);

      if (!this.isTcCompletelyFree(dest.depTc, tr.id)) return;

      const rid = this.nextRouteId("DEP");
      const route = BPL.Topology.buildDepartureRoute(rid, tr, berth, tr.destination);
      if (!route) return;

      const res = this.vital.requestRoute(route, tr, false);
      if (res.ok) {
        tr.activeRouteId = rid;
        tr.direction = route.dir;
        tr.loadSegments(route.segments, tr.berthStartOffset(route));
        tr.state = "RUNNING_DEP";
        this.onLog("AI", `Dispatched ${tr.id} from ${berth.replace("TC_", "")} -> ${tr.destination} (${rid})`);
      } else if (res.reason.startsWith("WAIT_GATE:")) {
        this.vital.commandGateClose(res.reason.split(":")[1]);
      }
    }

    dispatchShuntPullout(tr, trains) {
      if (tr.activeRouteId) return;
      const src = tr.currentBerth;
      const dst = tr.shuntTarget;
      if (!src || !dst) return;

      const neckInfo = BPL.Topology.selectShuntNeck(src, dst, tr.shuntEnd);
      if (!neckInfo.isolated && this.hasOpposingApproach(tr.shuntEnd, trains)) {
        return;
      }

      if (!this.vital.reserveShuntTarget(dst, tr.id)) {
        return;
      }

      const rid = this.nextRouteId("SH1");
      const route = BPL.Topology.buildShuntPullout(rid, tr, src, dst, tr.shuntEnd);
      if (!route) {
        this.vital.clearShuntReservation(tr.id);
        return;
      }

      const res = this.vital.requestRoute(route, tr, false);
      if (res.ok) {
        tr.activeRouteId = rid;
        tr.shuntNeckNode = route.neckNode;
        tr.shuntSigBack = route.sigBack;
        tr.shuntOriginTc = src;
        tr.direction = route.dir;
        tr.loadSegments(route.segments, tr.berthStartOffset(route));
        tr.state = "SHUNT_PULLOUT";
        this.onLog("AI", `Shunt ${tr.id} Leg-1 pull-out -> ${route.neckNode} (${rid})`);
      } else {
        this.vital.clearShuntReservation(tr.id);
      }
    }

    dispatchShuntPushback(tr) {
      if (tr.activeRouteId || tr.haltRemaining > 0) return;
      const pushDir = tr.direction * -1;
      const dst = tr.shuntTarget;
      const rid = this.nextRouteId("SH2");
      let route = BPL.Topology.buildShuntPushback(rid, tr, tr.shuntNeckNode, tr.shuntSigBack, dst, pushDir);

      if (route) {
        const res = this.vital.requestRoute(route, tr, false);
        if (res.ok) {
          tr.activeRouteId = rid;
          tr.direction = pushDir;
          tr.loadSegments(route.segments, Math.min(tr.lengthPx, route.segments[route.segments.length - 1].endD * 0.25));
          tr.state = "SHUNT_PUSHBACK";
          this.onLog("AI", `Shunt ${tr.id} Leg-2 push-back -> ${dst.replace("TC_", "")} (${rid})`);
          return;
        }
      }

      if (tr.waitTime > 5.0 && tr.shuntOriginTc) {
        const fbRid = this.nextRouteId("WDG");
        const fallback = BPL.Topology.buildShuntPushback(fbRid, tr, tr.shuntNeckNode, tr.shuntSigBack, tr.shuntOriginTc, pushDir);
        if (fallback) {
          this.vital.clearShuntReservation(tr.id);
          const resFb = this.vital.requestRoute(fallback, tr, false);
          if (resFb.ok) {
            tr.shuntTarget = tr.shuntOriginTc;
            tr.activeRouteId = fbRid;
            tr.direction = pushDir;
            tr.loadSegments(fallback.segments, Math.min(tr.lengthPx, fallback.segments[fallback.segments.length - 1].endD * 0.25));
            tr.state = "SHUNT_PUSHBACK";
            this.onLog("WATCHDOG", `Shunt ${tr.id} auto-returned to ${tr.shuntOriginTc.replace("TC_", "")} to prevent throat stall`);
          }
        }
      }
    }

    governGates(dt, trains, gatesNeeded) {
      for (const tr of trains.values()) {
        if (tr.state === "QUEUED" || tr.state === "APPROACHING" || tr.state === "WAITING_HOME") {
          const g = BPL.Topology.ORIGINS[tr.origin]?.gate;
          if (g) gatesNeeded.add(g);
        }
      }

      for (const g of Object.values(this.yard.gates)) {
        if (gatesNeeded.has(g.id)) {
          g.clearTimer = 0;
          if (g.state === "OPEN" || g.state === "OPENING") {
            this.vital.commandGateClose(g.id);
            this.onLog("AI", `Closing ${g.id} for rail movement`);
          }
          continue;
        }
        const occupied = g.tcs.some((t) => this.yard.tcs[t] && this.yard.tcs[t].occupiedBy.size > 0);
        if (occupied || g.lockedBy.size > 0) {
          g.clearTimer = 0;
        } else if (g.state === "CLOSED_LOCKED") {
          g.clearTimer += dt;
          if (g.clearTimer >= 1.8) {
            const res = this.vital.commandGateOpen(g.id, false);
            if (res.ok) {
              this.onLog("AI", `Track clear — reopening ${g.id}`);
            }
          }
        }
      }
    }

    restoreFlankTrap() {
      const trap = this.yard.points.PT_207;
      if (trap && trap.lockedBy.size === 0 && trap.pos === "REVERSE" && this.yard.tcs.TC_TH_BN_SHS.occupiedBy.size === 0) {
        this.vital.commandPoint("PT_207", "NORMAL", false);
      }
    }
  }

  BPL.AIDispatcher = AIDispatcher;
})(window);
