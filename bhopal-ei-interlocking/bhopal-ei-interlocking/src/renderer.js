(function (root) {
  const BPL = root.BPL || (root.BPL = {});

  class VDURenderer {
    constructor(canvas, yard) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.yard = yard;
      this.flash = 0;
      this.selectedEntity = null;
      this.manualStartSig = null;
    }

    tcStyle(tcId) {
      const tc = this.yard.tcs[tcId];
      if (!tc) return { color: "#64748b", dir: 0, tag: "FREE", bg: "#f1f5f9", fg: "#475569" };
      if (tc.occupiedBy.size > 0) {
        return { color: "#dc2626", dir: tc.lockDir, tag: "OCC", bg: "#fee2e2", fg: "#b91c1c" };
      }
      if (tc.lockedByRoute) {
        if (tc.isShuntLock) {
          return { color: "#0d9488", dir: tc.lockDir, tag: "SH", bg: "#ccfbf1", fg: "#0f766e" };
        }
        return { color: "#d97706", dir: tc.lockDir, tag: "LCK", bg: "#fef3c7", fg: "#b45309" };
      }
      if (tc.reservedByShunt) {
        return { color: "#0d9488", dir: 0, tag: "SH-RSV", bg: "#ccfbf1", fg: "#0f766e" };
      }
      return { color: "#64748b", dir: 0, tag: "FREE", bg: "#f8fafc", fg: "#475569" };
    }

    drawArrow(ctx, x, y, angle, color, size) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-size, -size * 0.65);
      ctx.lineTo(size * 0.35, 0);
      ctx.lineTo(-size, size * 0.65);
      ctx.stroke();
      ctx.restore();
    }

    draw(dt, trains, vital) {
      this.flash += dt;
      const ctx = this.ctx;
      const W = this.canvas.width;
      const H = this.canvas.height;
      const { NODES, EDGES, BERTHS, SLB_ET_X, SLB_BN_X } = BPL.Topology;

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = "#e5e7eb";
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= W; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
        ctx.stroke();
      }
      for (let gy = 0; gy <= H; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }

      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 11px Consolas, monospace";
      ctx.textAlign = "left";
      ctx.fillText("◀ ITARSI / RKMP END", 16, 24);
      ctx.textAlign = "right";
      ctx.fillText("BINA (NSZ) / UJJAIN (SHRN) ▶", W - 16, 24);
      ctx.textAlign = "center";
      ctx.font = "bold 15px Consolas, monospace";
      ctx.fillText("BHOPAL JUNCTION   भोपाल जंक्शन   (BPL • WCR)  |  KM 836.78", W / 2, 24);

      const slabs = [
        [345, 58, 470, 22, "PLATFORM 6"],
        [345, 171, 470, 28, "ISLAND PLATFORM 4 & 5"],
        [345, 411, 470, 28, "ISLAND PLATFORM 2 & 3"],
        [345, 649, 470, 24, "PLATFORM 1 (MAIN BUILDING)"]
      ];
      for (const [x, y, w, h, label] of slabs) {
        ctx.fillStyle = "#f1f5f9";
        ctx.strokeStyle = "#94a3b8";
        ctx.lineWidth = 1.2;
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
        ctx.fillStyle = "#334155";
        ctx.font = "bold 10px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText(label, x + w / 2, y + h / 2 + 3.5);
      }

      const occDirByTc = {};
      for (const tr of trains.values()) {
        if (tr.state === "QUEUED" || tr.state === "COMPLETED") continue;
        for (const t of tr.getOccupiedTcs()) {
          occDirByTc[t] = tr.direction;
        }
      }

      for (const e of EDGES) {
        const a = NODES[e.a];
        const b = NODES[e.b];
        if ((a.x < 0 && b.x < 0) || (a.x > W && b.x > W)) continue;
        const st = this.tcStyle(e.tc);

        ctx.strokeStyle = st.color;
        ctx.lineWidth = e.tc === "TC_SHUNT_NECK_S" ? 4 : 4.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(Math.max(8, Math.min(W - 8, a.x)), a.y);
        ctx.lineTo(Math.max(8, Math.min(W - 8, b.x)), b.y);
        ctx.stroke();

        const x1 = Math.max(8, Math.min(W - 8, a.x));
        const x2 = Math.max(8, Math.min(W - 8, b.x));
        const segLen = Math.hypot(x2 - x1, b.y - a.y);
        if (segLen >= 34) {
          const steps = Math.max(1, Math.floor(segLen / 95));
          const dir = occDirByTc[e.tc] || st.dir;
          const baseAngle = Math.atan2(b.y - a.y, x2 - x1);
          const arrowCol = st.tag === "FREE" ? "#94a3b8" : "#ffffff";
          for (let i = 1; i <= steps; i++) {
            const t = i / (steps + 1);
            const mx = x1 + (x2 - x1) * t;
            const my = a.y + (b.y - a.y) * t;
            if (dir > 0) {
              this.drawArrow(ctx, mx, my, baseAngle, arrowCol, 4.2);
            } else if (dir < 0) {
              this.drawArrow(ctx, mx, my, baseAngle + Math.PI, arrowCol, 4.2);
            } else {
              this.drawArrow(ctx, mx - 4, my, baseAngle + Math.PI, "#cbd5e1", 3.2);
              this.drawArrow(ctx, mx + 4, my, baseAngle, "#cbd5e1", 3.2);
            }
          }
        }
      }

      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(NODES.L_PARCEL.x, NODES.L_PARCEL.y - 9);
      ctx.lineTo(NODES.L_PARCEL.x, NODES.L_PARCEL.y + 9);
      ctx.stroke();

      ctx.strokeStyle = "#0f766e";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(NODES.NECK_S_END.x, NODES.NECK_S_END.y - 9);
      ctx.lineTo(NODES.NECK_S_END.x, NODES.NECK_S_END.y + 9);
      ctx.stroke();
      ctx.fillStyle = "#0f766e";
      ctx.font = "bold 9px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("SOUTH SHUNT NECK [15]", 956, 623);

      for (const [tcId, b] of Object.entries(BERTHS)) {
        const st = this.tcStyle(tcId);
        const dir = occDirByTc[tcId] || st.dir;
        const sym = dir > 0 ? "→" : (dir < 0 ? "←" : "↔");
        const midX = tcId === "TC_PARCEL" ? 612 : 580;

        ctx.fillStyle = tcId === "TC_DN_MAIN" || tcId === "TC_UP_MAIN" ? "#0369a1" : "#334155";
        ctx.font = "bold 9.5px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText(b.label, midX, b.y - 8);

        const pillX = tcId === "TC_PARCEL" ? 722 : 776;
        const pillText = `${sym} ${st.tag}`;
        ctx.font = "bold 8.5px Consolas, monospace";
        const pw = ctx.measureText(pillText).width + 8;
        ctx.fillStyle = st.bg;
        ctx.strokeStyle = st.fg;
        ctx.lineWidth = 0.9;
        ctx.fillRect(pillX - pw / 2, b.y - 19, pw, 12);
        ctx.strokeRect(pillX - pw / 2, b.y - 19, pw, 12);
        ctx.fillStyle = st.fg;
        ctx.fillText(pillText, pillX, b.y - 10);
      }

      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 9.5px Consolas, monospace";
      ctx.textAlign = "left";
      ctx.fillText("3RD/MID", 22, 444);
      ctx.fillText("DN ▶", 22, 504);
      ctx.fillText("◀ UP (ET)", 22, 591);
      ctx.textAlign = "right";
      ctx.fillText("UJJAIN (SHRN)", W - 20, 141);
      ctx.fillText("3RD/MID", W - 20, 444);
      ctx.fillText("DN ▶ BINA", W - 20, 504);
      ctx.fillText("◀ UP BINA", W - 20, 591);

      const qCounts = { ET_DN: 0, ET_MID: 0, BN_UP: 0, BN_MID: 0, UJN: 0 };
      for (const tr of trains.values()) {
        if (tr.state === "QUEUED" && qCounts[tr.origin] !== undefined) qCounts[tr.origin]++;
      }
      const qPos = {
        ET_DN: [52, 534],
        ET_MID: [52, 474],
        BN_UP: [1135, 608],
        BN_MID: [1135, 474],
        UJN: [1135, 198]
      };
      for (const [k, cnt] of Object.entries(qCounts)) {
        if (cnt <= 0) continue;
        const [qx, qy] = qPos[k];
        ctx.fillStyle = "#fef3c7";
        ctx.strokeStyle = "#d97706";
        ctx.lineWidth = 1;
        ctx.fillRect(qx - 34, qy - 9, 68, 15);
        ctx.strokeRect(qx - 34, qy - 9, 68, 15);
        ctx.fillStyle = "#92400e";
        ctx.font = "bold 9px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText(`QUEUE: ${cnt}`, qx, qy + 2);
      }

      for (const [sx, title] of [[SLB_ET_X, "SLB-ET"], [SLB_BN_X, "SLB-BINA / UJN"]]) {
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = "#d97706";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(sx, 54);
        ctx.lineTo(sx, 708);
        ctx.stroke();
        ctx.restore();

        const bw = title.length * 6.5 + 12;
        ctx.fillStyle = "#fef3c7";
        ctx.strokeStyle = "#d97706";
        ctx.lineWidth = 1.1;
        ctx.fillRect(sx - bw / 2, 36, bw, 16);
        ctx.strokeRect(sx - bw / 2, 36, bw, 16);
        ctx.fillStyle = "#92400e";
        ctx.font = "bold 9px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText(title, sx, 47);
      }

      for (const g of Object.values(this.yard.gates)) {
        ctx.fillStyle = "#e2e8f0";
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 1.2;
        ctx.fillRect(g.x - 10, g.yTop, 20, g.yBottom - g.yTop);
        ctx.strokeRect(g.x - 10, g.yTop, 20, g.yBottom - g.yTop);

        const closedLen = (1 - g.boom) * ((g.yBottom - g.yTop) / 2);
        const isFlash = Math.floor(this.flash * 5) % 2 === 0;
        const barCol = g.state === "CLOSED_LOCKED" ? "#dc2626" : (g.state === "OPEN" ? "#16a34a" : (isFlash ? "#d97706" : "#dc2626"));

        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(g.x, g.yTop);
        ctx.lineTo(g.x, g.yTop + closedLen);
        ctx.moveTo(g.x, g.yBottom);
        ctx.lineTo(g.x, g.yBottom - closedLen);
        ctx.stroke();

        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(g.x, g.yTop);
        ctx.lineTo(g.x, g.yTop + closedLen);
        ctx.moveTo(g.x, g.yBottom);
        ctx.lineTo(g.x, g.yBottom - closedLen);
        ctx.stroke();
        ctx.restore();

        const lbl = `${g.id}:${g.state === "CLOSED_LOCKED" ? "LOCKED" : g.state}`;
        const lw = lbl.length * 5.8 + 10;
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = barCol;
        ctx.lineWidth = 1.1;
        ctx.fillRect(g.x - lw / 2, g.yBottom + 5, lw, 14);
        ctx.strokeRect(g.x - lw / 2, g.yBottom + 5, lw, 14);
        ctx.fillStyle = barCol;
        ctx.font = "bold 8.5px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText(lbl, g.x, g.yBottom + 15);
      }

      for (const pt of Object.values(this.yard.points)) {
        let fill = "#2563eb";
        if (pt.pos === "MOVING") {
          fill = Math.floor(this.flash * 8) % 2 === 0 ? "#f59e0b" : "#94a3b8";
        } else if (pt.pos === "REVERSE") {
          fill = "#0284c7";
        }
        const locked = pt.lockedBy.size > 0;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, locked ? 5.5 : 4.5, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.lineWidth = locked ? 2 : 1.2;
        ctx.strokeStyle = locked ? "#d97706" : "#0f172a";
        ctx.stroke();

        ctx.fillStyle = pt.isTrap ? "#b45309" : "#1e293b";
        ctx.font = "bold 8px Consolas, monospace";
        ctx.textAlign = "center";
        const suffix = pt.pos === "MOVING" ? "M" : (pt.pos === "REVERSE" ? "R" : "N");
        ctx.fillText(`${pt.id.replace("PT_", "P")}:${suffix}`, pt.x, pt.y - 8);
      }

      for (const sig of Object.values(this.yard.signals)) {
        const isSel = this.manualStartSig === sig.id;
        if (sig.isShunt) {
          ctx.fillStyle = "#111827";
          ctx.fillRect(sig.x - 7, sig.y - 5, 14, 10);
          ctx.strokeStyle = isSel ? "#2563eb" : "#334155";
          ctx.lineWidth = isSel ? 2 : 1;
          ctx.strokeRect(sig.x - 7, sig.y - 5, 14, 10);
          const off = sig.aspect === "SHUNT_OFF";
          ctx.fillStyle = off ? "#ffffff" : "#ef4444";
          ctx.beginPath();
          ctx.arc(sig.x - 3, off ? sig.y + 2 : sig.y, 1.8, 0, Math.PI * 2);
          ctx.arc(sig.x + 3, off ? sig.y - 2 : sig.y, 1.8, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(sig.x, sig.y, 6, 0, Math.PI * 2);
          ctx.fillStyle = "#111827";
          ctx.fill();
          ctx.lineWidth = isSel ? 2.2 : 1;
          ctx.strokeStyle = isSel ? "#2563eb" : "#111827";
          ctx.stroke();

          const colMap = { RED: "#ef4444", YELLOW: "#f59e0b", DOUBLE_YELLOW: "#eab308", GREEN: "#22c55e" };
          ctx.beginPath();
          ctx.arc(sig.x, sig.y, 3.6, 0, Math.PI * 2);
          ctx.fillStyle = colMap[sig.aspect] || "#ef4444";
          ctx.fill();

          if (sig.aspect === "DOUBLE_YELLOW") {
            ctx.beginPath();
            ctx.arc(sig.x - 8 * sig.dir, sig.y, 3.2, 0, Math.PI * 2);
            ctx.fillStyle = "#eab308";
            ctx.fill();
            ctx.strokeStyle = "#111827";
            ctx.lineWidth = 1;
            ctx.stroke();
          }

          if (sig.originKey || sig.aspect !== "RED") {
            const txtMap = { RED: "R/STOP", YELLOW: "Y/CAUT", DOUBLE_YELLOW: "YY/ATTN", GREEN: "G/CLR" };
            const badge = sig.ind ? `${txtMap[sig.aspect]}·${sig.ind}` : txtMap[sig.aspect];
            const bCol = sig.aspect === "RED" ? "#dc2626" : (sig.aspect === "GREEN" ? "#15803d" : "#b45309");
            const by = sig.originKey ? (sig.dir > 0 ? sig.y - 16 : sig.y + 18) : (sig.y - 14);
            ctx.font = "bold 8px Consolas, monospace";
            const bw = ctx.measureText(badge).width + 6;
            ctx.fillStyle = "#ffffff";
            ctx.strokeStyle = bCol;
            ctx.lineWidth = 0.9;
            ctx.fillRect(sig.x - bw / 2, by - 7, bw, 11);
            ctx.strokeRect(sig.x - bw / 2, by - 7, bw, 11);
            ctx.fillStyle = bCol;
            ctx.textAlign = "center";
            ctx.fillText(badge, sig.x, by + 1.5);
          }
        }
      }

      for (const tr of trains.values()) {
        if (tr.state === "QUEUED" || tr.state === "COMPLETED" || tr.polyline.length < 2) continue;
        const spec = BPL.Topology.TRAIN_TYPES[tr.typeKey];
        const gap = 2;
        const cLen = spec.coachLen;
        for (let i = 0; i < spec.coaches; i++) {
          const dHead = tr.dist - i * (cLen + gap);
          const dTail = dHead - cLen;
          if (dHead < 0) continue;
          const p1 = tr.sampleAt(Math.max(0, dTail));
          const p2 = tr.sampleAt(Math.min(tr.totalLen, dHead));
          if (p1.x < -30 && p2.x < -30) continue;
          if (p1.x > W + 30 && p2.x > W + 30) continue;

          const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
          const segL = Math.max(6, Math.hypot(p2.x - p1.x, p2.y - p1.y));
          ctx.save();
          ctx.translate((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
          ctx.rotate(angle);
          ctx.fillStyle = spec.color;
          ctx.strokeStyle = "#0f172a";
          ctx.lineWidth = 1.1;
          ctx.fillRect(-segL / 2, -4.5, segL, 9);
          ctx.strokeRect(-segL / 2, -4.5, segL, 9);
          ctx.fillStyle = spec.stripe;
          ctx.fillRect(-segL / 2 + 1.5, -1, segL - 3, 2);
          ctx.restore();
        }

        const nose = tr.sampleAt(tr.dist);
        if (nose.x >= 4 && nose.x <= W - 4) {
          ctx.beginPath();
          ctx.arc(nose.x, nose.y, 3.6, 0, Math.PI * 2);
          ctx.fillStyle = tr.atpBraking ? "#ef4444" : "#facc15";
          ctx.fill();
          ctx.strokeStyle = "#0f172a";
          ctx.lineWidth = 1.1;
          ctx.stroke();

          const statusExtra = tr.isReversing ? " REV" : (tr.atpBraking ? " ATP" : "");
          const tag = `${tr.code} • ${Math.round(tr.speedKmph)}k${statusExtra}`;
          ctx.font = "bold 9px Consolas, monospace";
          const tw = ctx.measureText(tag).width + 8;
          const labelY = tr.direction > 0 ? nose.y - 18 : nose.y + 20;
          const lx = Math.max(tw / 2 + 6, Math.min(W - tw / 2 - 6, nose.x));
          ctx.fillStyle = "#ffffff";
          ctx.strokeStyle = this.selectedEntity?.id === tr.id ? "#2563eb" : "#0f172a";
          ctx.lineWidth = this.selectedEntity?.id === tr.id ? 1.8 : 1;
          ctx.fillRect(lx - tw / 2, labelY - 9, tw, 13);
          ctx.strokeRect(lx - tw / 2, labelY - 9, tw, 13);
          ctx.fillStyle = tr.atpBraking ? "#b91c1c" : "#0f172a";
          ctx.textAlign = "center";
          ctx.fillText(tag, lx, labelY + 0.5);
        }
      }
    }

    hitTest(mx, my, trains) {
      for (const tr of trains.values()) {
        if (tr.state === "QUEUED" || tr.state === "COMPLETED" || tr.polyline.length < 2) continue;
        const p = tr.sampleAt(tr.dist);
        const mid = tr.sampleAt(Math.max(0, tr.dist - tr.lengthPx * 0.5));
        if (Math.hypot(mx - p.x, my - p.y) <= 18 || Math.hypot(mx - mid.x, my - mid.y) <= 20) {
          return { kind: "TRAIN", id: tr.id };
        }
      }
      for (const sig of Object.values(this.yard.signals)) {
        if (Math.hypot(mx - sig.x, my - sig.y) <= 13) {
          return { kind: "SIGNAL", id: sig.id };
        }
      }
      for (const pt of Object.values(this.yard.points)) {
        if (Math.hypot(mx - pt.x, my - pt.y) <= 12) {
          return { kind: "POINT", id: pt.id };
        }
      }
      for (const g of Object.values(this.yard.gates)) {
        if (mx >= g.x - 16 && mx <= g.x + 16 && my >= g.yTop && my <= g.yBottom + 20) {
          return { kind: "GATE", id: g.id };
        }
      }
      for (const [tcId, b] of Object.entries(BPL.Topology.BERTHS)) {
        const x1 = tcId === "TC_PARCEL" ? 465 : 342;
        const x2 = tcId === "TC_PARCEL" ? 760 : 818;
        if (mx >= x1 && mx <= x2 && Math.abs(my - b.y) <= 14) {
          return { kind: "BERTH", id: tcId };
        }
      }
      if (mx <= 120 && Math.abs(my - 575) <= 22) return { kind: "EXIT", id: "ET_UP" };
      if (mx >= 1080 && Math.abs(my - 515) <= 22) return { kind: "EXIT", id: "BN_DN" };
      if (mx >= 1080 && Math.abs(my - 155) <= 22) return { kind: "EXIT", id: "UJN" };
      return null;
    }
  }

  BPL.VDURenderer = VDURenderer;
})(window);
