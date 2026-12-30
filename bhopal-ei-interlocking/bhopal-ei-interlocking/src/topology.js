(function (root) {
  const BPL = root.BPL || (root.BPL = {});

  const SLB_ET_X = 168;
  const SLB_BN_X = 1020;
  const KMPH_TO_PX = 1.05;

  const TRAIN_TYPES = {
    VANDE_BHARAT: { label: "Vande Bharat", priority: 1, maxKmph: 110, coaches: 5, coachLen: 18, color: "#0284c7", stripe: "#ffffff" },
    SUPERFAST: { label: "Superfast", priority: 2, maxKmph: 100, coaches: 5, coachLen: 18, color: "#2563eb", stripe: "#dbeafe" },
    EXPRESS: { label: "Mail / Express", priority: 3, maxKmph: 85, coaches: 5, coachLen: 18, color: "#15803d", stripe: "#dcfce7" },
    FREIGHT: { label: "Freight / BCN", priority: 4, maxKmph: 65, coaches: 5, coachLen: 20, color: "#92400e", stripe: "#fde68a" },
    SHUNT: { label: "Shunt Rake", priority: 5, maxKmph: 15, coaches: 4, coachLen: 17, color: "#0f766e", stripe: "#99f6e4" }
  };

  const BERTHS = {
    TC_PF6: { y: 95, limitKmph: 20, label: "PF-6 / LINE 10 [20]", short: "PF6", isPlatform: true, left: "L_PF6", right: "R_PF6" },
    TC_PF5: { y: 155, limitKmph: 25, label: "PF-5 / LINE 9 [25]", short: "PF5", isPlatform: true, left: "L_PF5", right: "R_PF5" },
    TC_PF4: { y: 215, limitKmph: 25, label: "PF-4 / LINE 8 [25]", short: "PF4", isPlatform: true, left: "L_PF4", right: "R_PF4" },
    TC_L7: { y: 275, limitKmph: 20, label: "LINE 7 GOODS [20]", short: "L7", isPlatform: false, left: "L_L7", right: "R_L7" },
    TC_L6: { y: 335, limitKmph: 20, label: "LINE 6 GOODS [20]", short: "L6", isPlatform: false, left: "L_L6", right: "R_L6" },
    TC_PF3: { y: 395, limitKmph: 30, label: "PF-3 / LINE 5 [30]", short: "PF3", isPlatform: true, left: "L_PF3", right: "R_PF3" },
    TC_PF2: { y: 455, limitKmph: 30, label: "PF-2 / DN LOOP [30]", short: "PF2", isPlatform: true, left: "L_PF2", right: "R_PF2" },
    TC_DN_MAIN: { y: 515, limitKmph: 110, label: "DN MAIN -> BINA [110]", short: "DNM", isPlatform: false, left: "L_DN_MAIN", right: "R_DN_MAIN" },
    TC_UP_MAIN: { y: 575, limitKmph: 110, label: "UP MAIN -> ET [110]", short: "UPM", isPlatform: false, left: "L_UP_MAIN", right: "R_UP_MAIN" },
    TC_PF1: { y: 635, limitKmph: 30, label: "PF-1 / UP LOOP [30]", short: "PF1", isPlatform: true, left: "L_PF1", right: "R_PF1" },
    TC_PARCEL: { y: 695, limitKmph: 15, label: "PARCEL SIDING [15]", short: "PCL", isPlatform: false, left: "L_PARCEL", right: "R_PARCEL" }
  };

  const NODES = {
    ET_MID_OUT: { x: -140, y: 455 },
    ET_DN_OUT: { x: -140, y: 515 },
    ET_UP_OUT: { x: -140, y: 575 },
    ET_MID_0: { x: 15, y: 455 },
    ET_DN_0: { x: 15, y: 515 },
    ET_UP_0: { x: 15, y: 575 },
    ET_MID_H: { x: 148, y: 455 },
    ET_DN_H: { x: 148, y: 515 },
    ET_MID_IN: { x: 174, y: 455 },
    ET_DN_IN: { x: 174, y: 515 },
    ET_UP_IN: { x: 174, y: 575 },

    P108: { x: 212, y: 575 },
    P109: { x: 212, y: 455 },
    P102: { x: 235, y: 515 },
    P101: { x: 256, y: 575 },
    P103: { x: 256, y: 455 },
    P104: { x: 274, y: 395 },
    P105: { x: 288, y: 335 },
    P106: { x: 300, y: 275 },
    P107: { x: 312, y: 215 },
    L_PF5_J: { x: 322, y: 155 },
    L_PF6_J: { x: 330, y: 95 },

    L_PF6: { x: 342, y: 95 },
    L_PF5: { x: 342, y: 155 },
    L_PF4: { x: 342, y: 215 },
    L_L7: { x: 342, y: 275 },
    L_L6: { x: 342, y: 335 },
    L_PF3: { x: 342, y: 395 },
    L_PF2: { x: 342, y: 455 },
    L_DN_MAIN: { x: 342, y: 515 },
    L_UP_MAIN: { x: 342, y: 575 },
    L_PF1: { x: 342, y: 635 },
    L_PARCEL: { x: 465, y: 695 },

    R_PF6: { x: 818, y: 95 },
    R_PF5: { x: 818, y: 155 },
    R_PF4: { x: 818, y: 215 },
    R_L7: { x: 818, y: 275 },
    R_L6: { x: 818, y: 335 },
    R_PF3: { x: 818, y: 395 },
    R_PF2: { x: 818, y: 455 },
    R_DN_MAIN: { x: 818, y: 515 },
    R_UP_MAIN: { x: 818, y: 575 },
    R_PF1: { x: 818, y: 635 },
    R_PARCEL: { x: 760, y: 695 },

    PARCEL_JOIN: { x: 826, y: 695 },
    P207: { x: 862, y: 635 },
    P209: { x: 904, y: 635 },
    NECK_S_END: { x: 1008, y: 635 },

    R_PF6_J: { x: 830, y: 95 },
    R_PF5_J: { x: 838, y: 155 },
    R_PF4_J: { x: 846, y: 215 },
    P205: { x: 856, y: 275 },
    P205_S: { x: 866, y: 335 },
    P204: { x: 878, y: 395 },
    P203: { x: 896, y: 455 },
    P202_W: { x: 924, y: 515 },
    P201: { x: 936, y: 575 },
    P206: { x: 942, y: 155 },
    P202: { x: 966, y: 515 },
    P208: { x: 982, y: 575 },

    BN_UJN_IN: { x: 1012, y: 155 },
    BN_MID_IN: { x: 1012, y: 455 },
    BN_DN_IN: { x: 1012, y: 515 },
    BN_UP_IN: { x: 1012, y: 575 },

    BN_UJN_H: { x: 1040, y: 155 },
    BN_MID_H: { x: 1040, y: 455 },
    BN_UP_H: { x: 1040, y: 575 },

    BN_UJN_0: { x: 1185, y: 155 },
    BN_MID_0: { x: 1185, y: 455 },
    BN_DN_0: { x: 1185, y: 515 },
    BN_UP_0: { x: 1185, y: 575 },

    BN_UJN_OUT: { x: 1340, y: 155 },
    BN_MID_OUT: { x: 1340, y: 455 },
    BN_DN_OUT: { x: 1340, y: 515 },
    BN_UP_OUT: { x: 1340, y: 575 }
  };

  const EDGES = [
    { a: "ET_MID_OUT", b: "ET_MID_0", tc: "TC_ET_MID", limit: 60 },
    { a: "ET_MID_0", b: "ET_MID_H", tc: "TC_ET_MID", limit: 60 },
    { a: "ET_MID_H", b: "ET_MID_IN", tc: "TC_ET_MID", limit: 45 },
    { a: "ET_DN_OUT", b: "ET_DN_0", tc: "TC_ET_DN_APP", limit: 110 },
    { a: "ET_DN_0", b: "ET_DN_H", tc: "TC_ET_DN_APP", limit: 110 },
    { a: "ET_DN_H", b: "ET_DN_IN", tc: "TC_ET_DN_APP", limit: 90 },
    { a: "ET_UP_OUT", b: "ET_UP_0", tc: "TC_ET_UP_DEP", limit: 110 },
    { a: "ET_UP_0", b: "ET_UP_IN", tc: "TC_ET_UP_DEP", limit: 110 },

    { a: "ET_UP_IN", b: "P108", tc: "TC_TH_ET_S", limit: 110 },
    { a: "P108", b: "P101", tc: "TC_TH_ET_S", limit: 110, pts: { PT_108: "NORMAL" } },
    { a: "P101", b: "L_UP_MAIN", tc: "TC_TH_ET_S", limit: 110, pts: { PT_101: "NORMAL" } },
    { a: "P101", b: "L_PF1", tc: "TC_TH_ET_S", limit: 30, pts: { PT_101: "REVERSE" } },

    { a: "P108", b: "P102", tc: "TC_TH_ET_DN", limit: 30, pts: { PT_108: "REVERSE", PT_102: "REVERSE" } },
    { a: "ET_DN_IN", b: "P102", tc: "TC_TH_ET_DN", limit: 110 },
    { a: "P102", b: "L_DN_MAIN", tc: "TC_TH_ET_DN", limit: 110, pts: { PT_102: "NORMAL" } },
    { a: "P102", b: "P101", tc: "TC_TH_ET_DN", limit: 30, pts: { PT_102: "REVERSE" } },
    { a: "P102", b: "P103", tc: "TC_TH_ET_M", limit: 30, pts: { PT_102: "REVERSE", PT_103: "REVERSE" } },

    { a: "ET_MID_IN", b: "P109", tc: "TC_TH_ET_M", limit: 45 },
    { a: "P109", b: "P103", tc: "TC_TH_ET_M", limit: 45, pts: { PT_109: "NORMAL" } },
    { a: "P109", b: "P102", tc: "TC_TH_ET_DN", limit: 30, pts: { PT_109: "REVERSE" } },
    { a: "P103", b: "L_PF2", tc: "TC_TH_ET_M", limit: 30, pts: { PT_103: "NORMAL" } },
    { a: "P103", b: "P104", tc: "TC_TH_ET_M", limit: 30, pts: { PT_103: "REVERSE" } },
    { a: "P104", b: "L_PF3", tc: "TC_TH_ET_M", limit: 30, pts: { PT_104: "NORMAL" } },
    { a: "P104", b: "P105", tc: "TC_TH_ET_M", limit: 25, pts: { PT_104: "REVERSE" } },
    { a: "P105", b: "L_L6", tc: "TC_TH_ET_M", limit: 20, pts: { PT_105: "NORMAL" } },
    { a: "P105", b: "P106", tc: "TC_TH_ET_N", limit: 25, pts: { PT_105: "REVERSE" } },
    { a: "P106", b: "L_L7", tc: "TC_TH_ET_N", limit: 20, pts: { PT_106: "NORMAL" } },
    { a: "P106", b: "P107", tc: "TC_TH_ET_N", limit: 25, pts: { PT_106: "REVERSE" } },
    { a: "P107", b: "L_PF4", tc: "TC_TH_ET_N", limit: 25, pts: { PT_107: "NORMAL" } },
    { a: "P107", b: "L_PF5_J", tc: "TC_TH_ET_N", limit: 25, pts: { PT_107: "REVERSE" } },
    { a: "L_PF5_J", b: "L_PF5", tc: "TC_TH_ET_N", limit: 25 },
    { a: "L_PF5_J", b: "L_PF6_J", tc: "TC_TH_ET_N", limit: 20 },
    { a: "L_PF6_J", b: "L_PF6", tc: "TC_TH_ET_N", limit: 20 },

    { a: "L_PF6", b: "R_PF6", tc: "TC_PF6", limit: 20 },
    { a: "L_PF5", b: "R_PF5", tc: "TC_PF5", limit: 25 },
    { a: "L_PF4", b: "R_PF4", tc: "TC_PF4", limit: 25 },
    { a: "L_L7", b: "R_L7", tc: "TC_L7", limit: 20 },
    { a: "L_L6", b: "R_L6", tc: "TC_L6", limit: 20 },
    { a: "L_PF3", b: "R_PF3", tc: "TC_PF3", limit: 30 },
    { a: "L_PF2", b: "R_PF2", tc: "TC_PF2", limit: 30 },
    { a: "L_DN_MAIN", b: "R_DN_MAIN", tc: "TC_DN_MAIN", limit: 110 },
    { a: "L_UP_MAIN", b: "R_UP_MAIN", tc: "TC_UP_MAIN", limit: 110 },
    { a: "L_PF1", b: "R_PF1", tc: "TC_PF1", limit: 30 },
    { a: "L_PARCEL", b: "R_PARCEL", tc: "TC_PARCEL", limit: 15 },

    { a: "R_PARCEL", b: "PARCEL_JOIN", tc: "TC_TH_BN_SHS", limit: 15 },
    { a: "PARCEL_JOIN", b: "P207", tc: "TC_TH_BN_SHS", limit: 15, pts: { PT_207: "REVERSE" } },
    { a: "R_PF1", b: "P207", tc: "TC_TH_BN_SHS", limit: 30, pts: { PT_207: "NORMAL" } },
    { a: "P207", b: "P209", tc: "TC_TH_BN_SHS", limit: 30 },
    { a: "P209", b: "NECK_S_END", tc: "TC_SHUNT_NECK_S", limit: 15, pts: { PT_209: "NORMAL" } },
    { a: "P209", b: "P201", tc: "TC_TH_BN_UP", limit: 30, pts: { PT_209: "REVERSE", PT_201: "REVERSE" } },

    { a: "R_UP_MAIN", b: "P201", tc: "TC_TH_BN_UP", limit: 110, pts: { PT_201: "NORMAL" } },
    { a: "P201", b: "P208", tc: "TC_TH_BN_UP", limit: 110, pts: { PT_208: "NORMAL" } },
    { a: "P208", b: "BN_UP_IN", tc: "TC_TH_BN_UP", limit: 110 },
    { a: "P201", b: "P202", tc: "TC_TH_BN_DN", limit: 30, pts: { PT_202: "REVERSE" } },

    { a: "R_DN_MAIN", b: "P202_W", tc: "TC_TH_BN_DN", limit: 110 },
    { a: "P202_W", b: "P202", tc: "TC_TH_BN_DN", limit: 110, pts: { PT_202: "NORMAL" } },
    { a: "P202", b: "BN_DN_IN", tc: "TC_TH_BN_DN", limit: 110 },
    { a: "P202", b: "BN_MID_IN", tc: "TC_TH_BN_DN", limit: 30, pts: { PT_202: "REVERSE" } },
    { a: "R_PF2", b: "P204", tc: "TC_TH_BN_M", limit: 30, pts: { PT_204: "REVERSE" } },
    { a: "P202_W", b: "P208", tc: "TC_TH_BN_DN", limit: 30, pts: { PT_208: "REVERSE" } },

    { a: "R_PF2", b: "P203", tc: "TC_TH_BN_M", limit: 30, pts: { PT_203: "NORMAL" } },
    { a: "P203", b: "BN_MID_IN", tc: "TC_TH_BN_M", limit: 45 },
    { a: "P203", b: "P202_W", tc: "TC_TH_BN_DN", limit: 30, pts: { PT_203: "REVERSE" } },

    { a: "R_PF3", b: "P204", tc: "TC_TH_BN_M", limit: 30, pts: { PT_204: "NORMAL" } },
    { a: "P204", b: "P203", tc: "TC_TH_BN_M", limit: 30, pts: { PT_203: "REVERSE" } },
    { a: "R_L6", b: "P205_S", tc: "TC_TH_BN_M", limit: 20 },
    { a: "P205_S", b: "P204", tc: "TC_TH_BN_M", limit: 25, pts: { PT_204: "REVERSE" } },
    { a: "R_L7", b: "P205", tc: "TC_TH_BN_N", limit: 20, pts: { PT_205: "NORMAL" } },
    { a: "P205", b: "P205_S", tc: "TC_TH_BN_N", limit: 25, pts: { PT_205: "REVERSE" } },
    { a: "R_PF4", b: "R_PF4_J", tc: "TC_TH_BN_N", limit: 25 },
    { a: "R_PF4_J", b: "P205", tc: "TC_TH_BN_N", limit: 25 },
    { a: "R_PF5", b: "R_PF5_J", tc: "TC_TH_BN_N", limit: 25 },
    { a: "R_PF5_J", b: "R_PF4_J", tc: "TC_TH_BN_N", limit: 25 },
    { a: "R_PF6", b: "R_PF6_J", tc: "TC_TH_BN_N", limit: 20 },
    { a: "R_PF6_J", b: "R_PF5_J", tc: "TC_TH_BN_N", limit: 20 },

    { a: "R_PF5_J", b: "P206", tc: "TC_TH_BN_N", limit: 30, pts: { PT_206: "NORMAL" } },
    { a: "R_PF4_J", b: "P206", tc: "TC_TH_BN_N", limit: 25, pts: { PT_206: "REVERSE" } },
    { a: "P204", b: "P206", tc: "TC_TH_BN_N", limit: 25, pts: { PT_206: "REVERSE" } },
    { a: "P206", b: "BN_UJN_IN", tc: "TC_TH_BN_N", limit: 45 },

    { a: "BN_UJN_IN", b: "BN_UJN_H", tc: "TC_UJN_LINE", limit: 45 },
    { a: "BN_UJN_H", b: "BN_UJN_0", tc: "TC_UJN_LINE", limit: 60 },
    { a: "BN_UJN_0", b: "BN_UJN_OUT", tc: "TC_UJN_LINE", limit: 60 },
    { a: "BN_MID_IN", b: "BN_MID_H", tc: "TC_BN_MID", limit: 45 },
    { a: "BN_MID_H", b: "BN_MID_0", tc: "TC_BN_MID", limit: 60 },
    { a: "BN_MID_0", b: "BN_MID_OUT", tc: "TC_BN_MID", limit: 60 },
    { a: "BN_DN_IN", b: "BN_DN_0", tc: "TC_BN_DN_DEP", limit: 110 },
    { a: "BN_DN_0", b: "BN_DN_OUT", tc: "TC_BN_DN_DEP", limit: 110 },
    { a: "BN_UP_IN", b: "BN_UP_H", tc: "TC_BN_UP_APP", limit: 90 },
    { a: "BN_UP_H", b: "BN_UP_0", tc: "TC_BN_UP_APP", limit: 110 },
    { a: "BN_UP_0", b: "BN_UP_OUT", tc: "TC_BN_UP_APP", limit: 110 }
  ];

  const POINT_DEFS = [
    { id: "PT_101", node: "P101", tc: "TC_TH_ET_S" },
    { id: "PT_102", node: "P102", tc: "TC_TH_ET_DN" },
    { id: "PT_103", node: "P103", tc: "TC_TH_ET_M" },
    { id: "PT_104", node: "P104", tc: "TC_TH_ET_M" },
    { id: "PT_105", node: "P105", tc: "TC_TH_ET_M" },
    { id: "PT_106", node: "P106", tc: "TC_TH_ET_N" },
    { id: "PT_107", node: "P107", tc: "TC_TH_ET_N" },
    { id: "PT_108", node: "P108", tc: "TC_TH_ET_S" },
    { id: "PT_109", node: "P109", tc: "TC_TH_ET_M" },
    { id: "PT_201", node: "P201", tc: "TC_TH_BN_UP" },
    { id: "PT_202", node: "P202", tc: "TC_TH_BN_DN" },
    { id: "PT_203", node: "P203", tc: "TC_TH_BN_M" },
    { id: "PT_204", node: "P204", tc: "TC_TH_BN_M" },
    { id: "PT_205", node: "P205", tc: "TC_TH_BN_N" },
    { id: "PT_206", node: "P206", tc: "TC_TH_BN_N" },
    { id: "PT_207", node: "P207", tc: "TC_TH_BN_SHS", isTrap: true },
    { id: "PT_208", node: "P208", tc: "TC_TH_BN_UP" },
    { id: "PT_209", node: "P209", tc: "TC_TH_BN_SHS" }
  ];

  const ORIGINS = {
    ET_DN: { appTc: "TC_ET_DN_APP", spawnNode: "ET_DN_0", homeNode: "ET_DN_H", throatEntry: "ET_DN_IN", homeSig: "S_ET_DN", dir: 1, gate: "LC_ET" },
    ET_MID: { appTc: "TC_ET_MID", spawnNode: "ET_MID_0", homeNode: "ET_MID_H", throatEntry: "ET_MID_IN", homeSig: "S_ET_MID", dir: 1, gate: "LC_ET" },
    BN_UP: { appTc: "TC_BN_UP_APP", spawnNode: "BN_UP_0", homeNode: "BN_UP_H", throatEntry: "BN_UP_IN", homeSig: "S_BN_UP", dir: -1, gate: null },
    BN_MID: { appTc: "TC_BN_MID", spawnNode: "BN_MID_0", homeNode: "BN_MID_H", throatEntry: "BN_MID_IN", homeSig: "S_BN_MID", dir: -1, gate: null },
    UJN: { appTc: "TC_UJN_LINE", spawnNode: "BN_UJN_0", homeNode: "BN_UJN_H", throatEntry: "BN_UJN_IN", homeSig: "S_UJN_HOME", dir: -1, gate: "LC_UJN" }
  };

  const DESTINATIONS = {
    ET_UP: { exitNode: "ET_UP_OUT", depTc: "TC_ET_UP_DEP", dir: -1, gate: "LC_ET" },
    BN_DN: { exitNode: "BN_DN_OUT", depTc: "TC_BN_DN_DEP", dir: 1, gate: null },
    UJN: { exitNode: "BN_UJN_OUT", depTc: "TC_UJN_LINE", dir: 1, gate: "LC_UJN" }
  };

  const ADJ = {};
  for (const id of Object.keys(NODES)) {
    ADJ[id] = [];
  }
  for (const e of EDGES) {
    const na = NODES[e.a];
    const nb = NODES[e.b];
    const len = Math.hypot(nb.x - na.x, nb.y - na.y);
    ADJ[e.a].push({ to: e.b, edge: e, len });
    ADJ[e.b].push({ to: e.a, edge: e, len });
  }

  function findMonotonicPath(startNode, endNode, dir) {
    if (startNode === endNode) {
      return [];
    }
    const queue = [[startNode, []]];
    const bestCost = new Map([[startNode, 0]]);
    let bestPath = null;
    let bestLen = Infinity;

    while (queue.length > 0) {
      const [curr, path] = queue.shift();
      const currNode = NODES[curr];
      const currLen = bestCost.get(curr);
      if (currLen >= bestLen) {
        continue;
      }
      for (const link of ADJ[curr]) {
        const nextNode = NODES[link.to];
        const dx = nextNode.x - currNode.x;
        if (dir > 0 && dx <= 0.1) continue;
        if (dir < 0 && dx >= -0.1) continue;
        const turnPenalty = Math.abs(nextNode.y - currNode.y) * 0.25;
        const nextLen = currLen + link.len + turnPenalty;
        if (nextLen >= (bestCost.get(link.to) ?? Infinity)) continue;
        bestCost.set(link.to, nextLen);
        const nextPath = path.concat([{ from: curr, to: link.to, edge: link.edge, len: link.len }]);
        if (link.to === endNode) {
          if (nextLen < bestLen) {
            bestLen = nextLen;
            bestPath = nextPath;
          }
        } else {
          queue.push([link.to, nextPath]);
        }
      }
    }
    return bestPath;
  }

  function createYardState() {
    const tcs = {};
    for (const e of EDGES) {
      if (!tcs[e.tc]) {
        tcs[e.tc] = {
          id: e.tc,
          occupiedBy: new Set(),
          lockedByRoute: null,
          lockDir: 0,
          isShuntLock: false,
          reservedByShunt: null
        };
      }
    }

    const points = {};
    for (const def of POINT_DEFS) {
      const n = NODES[def.node];
      points[def.id] = {
        id: def.id,
        node: def.node,
        x: n.x,
        y: n.y,
        tc: def.tc,
        isTrap: Boolean(def.isTrap),
        pos: "NORMAL",
        target: "NORMAL",
        moveTimer: 0,
        lockedBy: new Set()
      };
    }

    const gates = {
      LC_ET: {
        id: "LC_ET",
        name: "LC-ET (RKMP)",
        x: 92,
        yTop: 432,
        yBottom: 602,
        tcs: ["TC_ET_MID", "TC_ET_DN_APP", "TC_ET_UP_DEP"],
        state: "OPEN",
        timer: 0,
        boom: 1,
        lockedBy: new Set(),
        clearTimer: 0
      },
      LC_UJN: {
        id: "LC_UJN",
        name: "LC-UJN (SHRN)",
        x: 1106,
        yTop: 128,
        yBottom: 182,
        tcs: ["TC_UJN_LINE"],
        state: "OPEN",
        timer: 0,
        boom: 1,
        lockedBy: new Set(),
        clearTimer: 0
      }
    };

    const signals = {
      S_ET_DN: { id: "S_ET_DN", x: 156, y: 500, dir: 1, isShunt: false, aspect: "RED", ind: "", originKey: "ET_DN" },
      S_ET_MID: { id: "S_ET_MID", x: 156, y: 440, dir: 1, isShunt: false, aspect: "RED", ind: "", originKey: "ET_MID" },
      S_BN_UP: { id: "S_BN_UP", x: 1034, y: 590, dir: -1, isShunt: false, aspect: "RED", ind: "", originKey: "BN_UP" },
      S_BN_MID: { id: "S_BN_MID", x: 1034, y: 470, dir: -1, isShunt: false, aspect: "RED", ind: "", originKey: "BN_MID" },
      S_UJN_HOME: { id: "S_UJN_HOME", x: 1034, y: 170, dir: -1, isShunt: false, aspect: "RED", ind: "", originKey: "UJN" },
      SH_PARCEL: { id: "SH_PARCEL", x: 758, y: 682, dir: 1, isShunt: true, aspect: "SHUNT_ON", ind: "", berthTc: "TC_PARCEL" },
      SH_BN_S: { id: "SH_BN_S", x: 996, y: 648, dir: -1, isShunt: true, aspect: "SHUNT_ON", ind: "" },
      SH_BN_M: { id: "SH_BN_M", x: 1002, y: 468, dir: -1, isShunt: true, aspect: "SHUNT_ON", ind: "" },
      SH_BN_N: { id: "SH_BN_N", x: 1002, y: 168, dir: -1, isShunt: true, aspect: "SHUNT_ON", ind: "" },
      SH_ET_M: { id: "SH_ET_M", x: 184, y: 468, dir: 1, isShunt: true, aspect: "SHUNT_ON", ind: "" }
    };

    for (const [tcId, b] of Object.entries(BERTHS)) {
      if (tcId === "TC_PARCEL") continue;
      const code = tcId.replace("TC_", "");
      signals[`S_DN_${code}`] = { id: `S_DN_${code}`, x: 814, y: b.y - 12, dir: 1, isShunt: false, aspect: "RED", ind: "", berthTc: tcId };
      signals[`S_UP_${code}`] = { id: `S_UP_${code}`, x: 346, y: b.y + 12, dir: -1, isShunt: false, aspect: "RED", ind: "", berthTc: tcId };
    }

    return { tcs, points, gates, signals };
  }

  function buildSegmentsFromSteps(steps) {
    const segs = [];
    let cum = 0;
    for (const st of steps) {
      const a = NODES[st.from];
      const b = NODES[st.to];
      const d0 = cum;
      cum += st.len;
      segs.push({
        tc: st.edge.tc,
        limit: st.edge.limit,
        from: st.from,
        to: st.to,
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        startD: d0,
        endD: cum,
        pts: st.edge.pts || null
      });
    }
    return segs;
  }

  function collectRouteRequirements(steps) {
    const reqPts = {};
    const tcs = [];
    const seen = new Set();
    for (const st of steps) {
      if (!seen.has(st.edge.tc)) {
        seen.add(st.edge.tc);
        tcs.push(st.edge.tc);
      }
      if (st.edge.pts) {
        for (const [pid, pos] of Object.entries(st.edge.pts)) {
          reqPts[pid] = pos;
        }
      }
    }
    if (seen.has("TC_TH_BN_UP") && !seen.has("TC_PARCEL") && !reqPts.PT_207) {
      reqPts.PT_207 = "NORMAL";
    }
    return { reqPts, tcs };
  }

  function buildArrivalRoute(routeId, train, berthTc) {
    const orig = ORIGINS[train.origin];
    const berth = BERTHS[berthTc];
    const targetNode = orig.dir > 0 ? berth.right : berth.left;
    const steps = findMonotonicPath(orig.homeNode, targetNode, orig.dir);
    if (!steps || steps.length === 0) return null;

    const segs = buildSegmentsFromSteps(steps);
    const { reqPts, tcs } = collectRouteRequirements(steps);
    const reqGates = orig.gate ? [orig.gate] : [];
    const isStraight = (NODES[orig.homeNode].y === berth.y);
    const aspect = isStraight
      ? (train.haltDuration <= 0.1 ? "GREEN" : "DOUBLE_YELLOW")
      : "YELLOW";

    return {
      id: routeId,
      kind: "ARRIVAL",
      trainId: train.id,
      entrySignal: orig.homeSig,
      berthTc,
      dir: orig.dir,
      segments: segs,
      tcs,
      reqPts,
      reqGates,
      isShunt: false,
      targetAspect: aspect,
      routeInd: isStraight ? "" : berth.short,
      pendingPoints: true,
      releasedTcs: new Set()
    };
  }

  function buildDepartureRoute(routeId, train, berthTc, destKey) {
    const dest = DESTINATIONS[destKey];
    const berth = BERTHS[berthTc];
    if (!dest || !berth || berthTc === "TC_PARCEL") return null;

    const startNode = dest.dir > 0 ? berth.left : berth.right;
    const steps = findMonotonicPath(startNode, dest.exitNode, dest.dir);
    if (!steps || steps.length === 0) return null;

    const segs = buildSegmentsFromSteps(steps);
    const { reqPts, tcs } = collectRouteRequirements(steps);
    const reqGates = dest.gate ? [dest.gate] : [];
    const code = berthTc.replace("TC_", "");
    const sigId = dest.dir > 0 ? `S_DN_${code}` : `S_UP_${code}`;

    return {
      id: routeId,
      kind: "DEPARTURE",
      trainId: train.id,
      entrySignal: sigId,
      berthTc,
      destKey,
      dir: dest.dir,
      segments: segs,
      tcs,
      reqPts,
      reqGates,
      isShunt: false,
      targetAspect: "GREEN",
      routeInd: destKey === "UJN" ? "UJN" : "",
      pendingPoints: true,
      releasedTcs: new Set()
    };
  }

  function selectShuntNeck(srcTc, dstTc, shuntEnd) {
    if (shuntEnd === "ET_END" && srcTc !== "TC_PARCEL" && dstTc !== "TC_PARCEL") {
      return { neckNode: "ET_MID_IN", sigBack: "SH_ET_M", pullDir: -1, pushDir: 1, isolated: false };
    }
    if (["TC_PARCEL", "TC_PF1"].includes(srcTc) && ["TC_PARCEL", "TC_PF1"].includes(dstTc)) {
      return { neckNode: "NECK_S_END", sigBack: "SH_BN_S", pullDir: 1, pushDir: -1, isolated: true };
    }
    if (["TC_PF4", "TC_PF5", "TC_PF6", "TC_L7"].includes(srcTc) && ["TC_PF4", "TC_PF5", "TC_PF6", "TC_L7"].includes(dstTc)) {
      return { neckNode: "BN_UJN_IN", sigBack: "SH_BN_N", pullDir: 1, pushDir: -1, isolated: false };
    }
    return { neckNode: "BN_MID_IN", sigBack: "SH_BN_M", pullDir: 1, pushDir: -1, isolated: false };
  }

  function buildShuntPullout(routeId, train, srcTc, dstTc, shuntEnd) {
    const neck = selectShuntNeck(srcTc, dstTc, shuntEnd);
    const srcBerth = BERTHS[srcTc];
    const startNode = neck.pullDir > 0 ? srcBerth.left : srcBerth.right;
    let steps = findMonotonicPath(startNode, neck.neckNode, neck.pullDir);
    if (!steps || steps.length === 0) {
      const fallbackNeck = neck.pullDir > 0 ? "BN_MID_IN" : "ET_MID_IN";
      steps = findMonotonicPath(startNode, fallbackNeck, neck.pullDir);
      if (!steps || steps.length === 0) return null;
      neck.neckNode = fallbackNeck;
      neck.sigBack = neck.pullDir > 0 ? "SH_BN_M" : "SH_ET_M";
    }
    const segs = buildSegmentsFromSteps(steps);
    const { reqPts, tcs } = collectRouteRequirements(steps);
    const entrySig = srcTc === "TC_PARCEL"
      ? "SH_PARCEL"
      : `${neck.pullDir > 0 ? "S_DN" : "S_UP"}_${srcTc.replace("TC_", "")}`;

    return {
      id: routeId,
      kind: "SHUNT_PULLOUT",
      trainId: train.id,
      entrySignal: entrySig,
      neckNode: neck.neckNode,
      sigBack: neck.sigBack,
      isolated: neck.isolated,
      srcTc,
      dstTc,
      dir: neck.pullDir,
      segments: segs,
      tcs,
      reqPts,
      reqGates: [],
      isShunt: true,
      targetAspect: "SHUNT_OFF",
      routeInd: "SH",
      pendingPoints: true,
      releasedTcs: new Set()
    };
  }

  function buildShuntPushback(routeId, train, neckNode, sigBack, dstTc, pushDir) {
    const dstBerth = BERTHS[dstTc];
    const endNode = pushDir < 0 ? dstBerth.left : dstBerth.right;
    const steps = findMonotonicPath(neckNode, endNode, pushDir);
    if (!steps || steps.length === 0) return null;
    const segs = buildSegmentsFromSteps(steps);
    const { reqPts, tcs } = collectRouteRequirements(steps);
    return {
      id: routeId,
      kind: "SHUNT_PUSHBACK",
      trainId: train.id,
      entrySignal: sigBack,
      dstTc,
      dir: pushDir,
      segments: segs,
      tcs,
      reqPts,
      reqGates: [],
      isShunt: true,
      targetAspect: "SHUNT_OFF",
      routeInd: "SH",
      pendingPoints: true,
      releasedTcs: new Set()
    };
  }

  BPL.Topology = {
    SLB_ET_X,
    SLB_BN_X,
    KMPH_TO_PX,
    TRAIN_TYPES,
    BERTHS,
    NODES,
    EDGES,
    POINT_DEFS,
    ORIGINS,
    DESTINATIONS,
    findMonotonicPath,
    createYardState,
    buildSegmentsFromSteps,
    buildArrivalRoute,
    buildDepartureRoute,
    selectShuntNeck,
    buildShuntPullout,
    buildShuntPushback
  };
})(window);
