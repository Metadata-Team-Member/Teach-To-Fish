// Story timeline and keyframed animation state for "Teach a Person to Fish".
// Pure data + math (no DOM or Three.js dependencies) so it can be unit-tested directly.

export const TOTAL_MS = 88000;

export function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function easeOutCubic(t) {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

export function chaptersFor(mode = "capability") {
  const blocked = mode === "blocked";
  return [
    {
      id: "handout",
      start: 0,
      end: 14000,
      title: "The handout",
      key: "Immediate relief helps today.",
      caption:
        "A ready-made meal gets a person through a hard day — and in a crisis, that matters. Yet when tomorrow arrives, the plate is empty again.",
    },
    {
      id: "empty",
      start: 14000,
      end: 28000,
      title: "When it stops",
      key: "Handouts don't build tomorrow.",
      caption:
        "When a single source of help runs dry, a person can be left back at square one — even when opportunity swims right below the surface.",
    },
    {
      id: "teaching",
      start: 28000,
      end: 44000,
      title: "Sharing the craft",
      key: "Teaching takes time upfront.",
      caption:
        "Sharing a skill means working side by side — passing on tools, technique, and patience. The first few tries rarely succeed straight away.",
    },
    {
      id: "breakthrough",
      start: 44000,
      end: 59000,
      title: blocked ? "Blocked access" : "The breakthrough",
      key: blocked ? "Skills still need tools and access." : "Capability lasts.",
      caption: blocked
        ? "Knowing how to fish means little if the pier is fenced off or the gear is out of reach. Real capability pairs know-how with fair access."
        : "Once a person has the skill, the tools, and fair access to the water, they can feed themselves — and adapt when the tide changes.",
    },
    {
      id: "ripple",
      start: 59000,
      end: 74000,
      title: blocked ? "Stalled ripple" : "The ripple effect",
      key: blocked ? "Without access, the ripple stalls." : "Knowledge multiplies.",
      caption: blocked
        ? "Neighbours arrive ready to learn, but a closed pier keeps everyone waiting for handouts instead of building independence together."
        : "Unlike a single meal that disappears once eaten, a shared skill grows every time it's passed on — turning one learner into a mentor for their community.",
    },
    {
      id: "modern",
      start: 74000,
      end: 88000,
      title: "Modern meaning",
      key: blocked ? "Compare the two paths." : "Skill, tools, and fair access.",
      caption: blocked
        ? "Relief solves today, teaching builds skill, and fair access unlocks a lifetime. Switch to 'Skills + tools + fair access' to see the full ripple."
        : "Whether mentoring at work, sharing open tools, or supporting a neighbour: offer relief in a crisis, then invest in skills, tools, and fair access so people thrive for life.",
    },
  ];
}

export function chapterStarts(mode = "capability") {
  return chaptersFor(mode).map((c) => c.start);
}

// Compute full deterministic scene state at time `ms` (0..TOTAL_MS) for `mode`.
export function sceneAt(rawMs, mode = "capability") {
  const ms = clamp(rawMs, 0, TOTAL_MS);
  const blocked = mode === "blocked";
  const chapters = chaptersFor(mode);
  let chapterIndex = chapters.length - 1;
  for (let i = 0; i < chapters.length; i++) {
    if (ms < chapters[i].end || i === chapters.length - 1) {
      chapterIndex = i;
      break;
    }
  }
  const chapter = chapters[chapterIndex];
  const localT = clamp((ms - chapter.start) / Math.max(1, chapter.end - chapter.start), 0, 1);

  // Time-of-day lighting mood:
  // 0..14s: bright Day 1 & Day 2 morning
  // 14..28s: overcast cool Day 3 dusk (feeling of scarcity)
  // 28..44s: crisp hopeful sunrise (learning together)
  // 44..59s: bright sunlit noon (breakthrough) or muted cool (if blocked)
  // 59..74s: golden afternoon (ripple effect) or muted (if blocked)
  // 74..88s: warm sunset glow (modern takeaway)
  let warmth = 0.72;
  let sunElevation = 0.72;
  let lanternGlow = 0.15;

  if (ms < 14000) {
    warmth = 0.75;
    sunElevation = 0.78;
    lanternGlow = 0.1;
  } else if (ms < 28000) {
    const k = smoothstep(14000, 17500, ms);
    warmth = lerp(0.75, 0.18, k);
    sunElevation = lerp(0.78, 0.34, k);
    lanternGlow = lerp(0.1, 0.65, k);
  } else if (ms < 44000) {
    const k = smoothstep(28000, 32500, ms);
    warmth = lerp(0.18, 0.85, k);
    sunElevation = lerp(0.34, 0.68, k);
    lanternGlow = lerp(0.65, 0.2, k);
  } else if (ms < 59000) {
    const k = smoothstep(44000, 48000, ms);
    warmth = blocked ? lerp(0.85, 0.28, k) : lerp(0.85, 0.92, k);
    sunElevation = blocked ? lerp(0.68, 0.42, k) : lerp(0.68, 0.86, k);
    lanternGlow = blocked ? lerp(0.2, 0.5, k) : 0.12;
  } else if (ms < 74000) {
    const k = smoothstep(59000, 64000, ms);
    warmth = blocked ? 0.28 : lerp(0.92, 0.98, k);
    sunElevation = blocked ? 0.4 : lerp(0.86, 0.64, k);
    lanternGlow = blocked ? 0.55 : lerp(0.12, 0.45, k);
  } else {
    const k = smoothstep(74000, 82000, ms);
    warmth = blocked ? lerp(0.28, 0.45, k) : lerp(0.98, 1.0, k);
    sunElevation = blocked ? 0.38 : lerp(0.64, 0.44, k);
    lanternGlow = blocked ? 0.65 : lerp(0.45, 0.95, k);
  }

  // Day label & meals counter (colour-blind friendly numeric + icon HUD)
  let dayLabel = "Day 1";
  let mealsCount = 0;
  let statusText = "Waiting";
  let statusKind = "neutral"; // neutral | relief | empty | learning | thriving | blocked

  if (ms < 7000) {
    dayLabel = "Day 1";
    const hasMeal = ms >= 2400 && ms < 5800;
    mealsCount = hasMeal ? 1 : 0;
    statusText = hasMeal ? "1 meal delivered" : ms < 2400 ? "Parcel arriving" : "Plate empty again";
    statusKind = hasMeal ? "relief" : "empty";
  } else if (ms < 14000) {
    dayLabel = "Day 2";
    const hasMeal = ms >= 9200 && ms < 12600;
    mealsCount = hasMeal ? 1 : 0;
    statusText = hasMeal ? "1 meal delivered" : ms < 9200 ? "Second delivery" : "Plate empty again";
    statusKind = hasMeal ? "relief" : "empty";
  } else if (ms < 28000) {
    dayLabel = "Day 3";
    mealsCount = 0;
    statusText = "No delivery · 0 meals";
    statusKind = "empty";
  } else if (ms < 44000) {
    dayLabel = ms < 36000 ? "Day 4" : "Day 5";
    mealsCount = 0;
    statusText = "Learning together";
    statusKind = "learning";
  } else if (ms < 59000) {
    dayLabel = "Day 6";
    if (blocked) {
      mealsCount = 0;
      statusText = "Pier closed · 0 meals";
      statusKind = "blocked";
    } else {
      const c1 = ms >= 49800 ? 1 : 0;
      const c2 = ms >= 55400 ? 1 : 0;
      mealsCount = c1 + c2;
      statusText = mealsCount >= 2 ? "Self-reliant · 2+ meals" : mealsCount === 1 ? "First catch!" : "Casting solo";
      statusKind = "thriving";
    }
  } else if (ms < 74000) {
    dayLabel = "Week 2";
    if (blocked) {
      mealsCount = 0;
      statusText = "Access blocked · 0 meals";
      statusKind = "blocked";
    } else {
      const extra = Math.floor(clamp((ms - 62000) / 2800, 0, 5));
      mealsCount = 3 + extra;
      statusText = "Community thriving";
      statusKind = "thriving";
    }
  } else {
    dayLabel = "Ongoing";
    if (blocked) {
      mealsCount = 0;
      statusText = "Needs tools & fair access";
      statusKind = "blocked";
    } else {
      mealsCount = 9;
      statusText = "Capability for life";
      statusKind = "thriving";
    }
  }

  // Delivery parcel animation (Chapter 1: two cycles: 0..7s and 7..14s)
  let parcelVisible = false;
  let parcelPos = [-3.2, 1.35, 0.2];
  let parcelOpen = 0;
  let plateFishVisible = false;

  if (ms < 14000) {
    const cycleMs = ms % 7000;
    if (cycleMs < 2400) {
      // Alex carries parcel from shore to Sam's table
      const p = smoothstep(300, 2200, cycleMs);
      parcelVisible = true;
      parcelPos = [lerp(-4.6, -0.35, p), 1.32 + Math.sin(p * Math.PI) * 0.14, lerp(0.5, 0.2, p)];
      parcelOpen = 0;
    } else if (cycleMs < 3600) {
      // Parcel sits on table and opens
      parcelVisible = true;
      parcelPos = [-0.35, 1.18, 0.2];
      parcelOpen = smoothstep(2400, 3100, cycleMs);
      plateFishVisible = cycleMs >= 2600;
    } else if (cycleMs < 5800) {
      // Fish on plate, then eaten
      parcelVisible = false;
      plateFishVisible = true;
    } else {
      parcelVisible = false;
      plateFishVisible = false;
    }
  }

  // Character transforms & poses
  // Coordinate system:
  // Shore is x < -2.4; wooden pier extends from x = -2.4 to x = +3.6 (z in -1.5..+1.5); water surrounds pier & x > -2.0.
  const sam = {
    x: 0.65,
    z: 0.35,
    rotY: -Math.PI * 0.55,
    walk: 0,
    pose: "sit", // sit | idle | lookWater | learn | cast | celebrate | blocked
    hasRod: false,
    rodCast: 0, // 0=resting, 0..1=casting/extended
    rodFlex: 0,
    visible: true,
    tag: "Sam",
    role: "Learner",
  };

  const alex = {
    x: -5.2,
    z: 0.5,
    rotY: Math.PI * 0.5,
    walk: 0,
    pose: "idle",
    hasRod: false,
    rodCast: 0,
    rodFlex: 0,
    visible: true,
    tag: "Alex",
    role: "Helper",
  };

  const mia = {
    x: -6.4,
    z: -0.9,
    rotY: Math.PI * 0.5,
    walk: 0,
    pose: "idle",
    hasRod: false,
    rodCast: 0,
    rodFlex: 0,
    visible: false,
    tag: "Mia",
    role: "Neighbour",
  };

  const noah = {
    x: -6.8,
    z: 1.0,
    rotY: Math.PI * 0.5,
    walk: 0,
    pose: "idle",
    hasRod: false,
    rodCast: 0,
    rodFlex: 0,
    visible: false,
    tag: "Noah",
    role: "Neighbour",
  };

  // Barrier gate (Mode B: blocked access)
  let gateClosed = 0; // 0 = open/hidden, 1 = closed across pier at x = -1.9
  if (blocked && ms >= 44000) {
    gateClosed = smoothstep(44000, 46200, ms);
  }

  // Knowledge transfer sparks (mentor -> learner)
  let knowHowFlow = 0; // 0..1 opacity
  let knowHowFrom = [0, 2.0, 0];
  let knowHowTo = [0, 2.0, 0];

  // Catch fish arcs: array of { progress: 0..1, from: [x,y,z], to: [x,y,z] }
  const catches = [];
  // Ripples: array of { x, z, phase: 0..1, strength: 0..1 }
  const ripples = [];

  // Basket fill counts (0..4 visible fish)
  let samBasketCount = 0;
  let miaBasketCount = 0;
  let noahBasketCount = 0;

  if (ms < 14000) {
    // Chapter 1: Handout cycles
    const cycleMs = ms % 7000;
    sam.x = 0.55;
    sam.z = 0.25;
    sam.rotY = -Math.PI * 0.5;
    sam.pose = plateFishVisible ? "eat" : "idle";
    alex.role = "Helper";

    if (cycleMs < 2400) {
      const p = smoothstep(200, 2200, cycleMs);
      alex.x = lerp(-5.0, -1.0, p);
      alex.z = 0.45;
      alex.rotY = Math.PI * 0.5;
      alex.walk = p > 0.02 && p < 0.98 ? 1 : 0;
      alex.pose = "carry";
    } else if (cycleMs < 4600) {
      const p = smoothstep(2800, 4500, cycleMs);
      alex.x = lerp(-1.0, -5.0, p);
      alex.z = 0.45;
      alex.rotY = p > 0.05 ? -Math.PI * 0.5 : Math.PI * 0.5;
      alex.walk = p > 0.02 && p < 0.98 ? 1 : 0;
      alex.pose = "idle";
    } else {
      alex.x = -5.0;
      alex.z = 0.45;
      alex.rotY = Math.PI * 0.5;
    }
  } else if (ms < 28000) {
    // Chapter 2: Delivery stops, Sam looks at empty plate then gazes at fish in water
    alex.visible = false;
    const moveToEdge = smoothstep(18500, 22000, ms);
    sam.x = lerp(0.55, 2.35, moveToEdge);
    sam.z = lerp(0.25, 0.15, moveToEdge);
    sam.rotY = lerp(-Math.PI * 0.5, Math.PI * 0.45, moveToEdge);
    sam.walk = moveToEdge > 0.02 && moveToEdge < 0.98 ? 1 : 0;
    sam.pose = moveToEdge > 0.8 ? "lookWater" : "idle";
  } else if (ms < 44000) {
    // Chapter 3: Alex returns from workshop with tools, stands beside Sam, teaches casting
    alex.visible = true;
    alex.role = "Mentor";
    const arrive = smoothstep(28200, 32200, ms);
    alex.x = lerp(-4.8, 2.05, arrive);
    alex.z = lerp(0.6, -0.78, arrive);
    alex.rotY = arrive < 0.95 ? Math.PI * 0.5 : Math.PI * 0.38;
    alex.walk = arrive > 0.02 && arrive < 0.98 ? 1 : 0;
    alex.hasRod = true;

    sam.x = 2.35;
    sam.z = 0.45;
    sam.rotY = ms < 33000 ? -Math.PI * 0.15 : Math.PI * 0.48;
    sam.hasRod = ms >= 32500;

    // Alex demonstrates a cast (33s..38s)
    if (ms >= 33000 && ms < 38500) {
      const castP = smoothstep(33200, 34800, ms);
      alex.rodCast = castP;
      alex.pose = "cast";
      sam.pose = "learn";
      knowHowFlow = smoothstep(33000, 34500, ms) * (1 - smoothstep(42000, 43800, ms));
      knowHowFrom = [alex.x, 1.95, alex.z];
      knowHowTo = [sam.x, 1.95, sam.z];
      if (ms >= 34600) {
        ripples.push({ x: 5.0, z: -0.9, phase: ((ms - 34600) % 1800) / 1800, strength: 0.7 });
      }
    } else if (ms >= 38500) {
      // Sam tries first cast — slight wobble/miss (learning curve!)
      alex.rodCast = 0.65;
      alex.pose = "teach";
      const tryP = smoothstep(38800, 40500, ms);
      sam.rodCast = tryP;
      sam.rodFlex = Math.sin(clamp((ms - 40500) / 1400, 0, 1) * Math.PI) * 0.25;
      sam.pose = "cast";
      knowHowFlow = 1 - smoothstep(42200, 43800, ms);
      knowHowFrom = [alex.x, 1.95, alex.z];
      knowHowTo = [sam.x, 1.95, sam.z];
      if (ms >= 40400) {
        ripples.push({ x: 4.5, z: 0.55, phase: ((ms - 40400) % 1600) / 1600, strength: 0.6 });
      }
    }
  } else if (ms < 59000) {
    // Chapter 4: Breakthrough (capability) OR Blocked access (blocked)
    if (!blocked) {
      // Alex steps back proudly to watch; Sam fishes solo and lands 2 fish!
      const stepBack = smoothstep(44000, 47000, ms);
      alex.visible = true;
      alex.role = "Mentor";
      alex.x = lerp(2.05, -0.4, stepBack);
      alex.z = lerp(-0.78, -0.85, stepBack);
      alex.rotY = Math.PI * 0.42;
      alex.walk = stepBack > 0.02 && stepBack < 0.98 ? 1 : 0;
      alex.hasRod = false;
      alex.pose = "celebrate";

      sam.x = 2.45;
      sam.z = 0.3;
      sam.rotY = Math.PI * 0.5;
      sam.hasRod = true;
      sam.pose = "cast";
      sam.rodCast = 1;

      // Catch 1: 47.5s..50.2s
      if (ms >= 47500 && ms < 50200) {
        const p = (ms - 47500) / 2700;
        sam.rodFlex = Math.sin(p * Math.PI) * 0.85;
        catches.push({ progress: p, from: [5.2, -0.05, 0.35], to: [1.55, 0.95, 0.95] });
        ripples.push({ x: 5.2, z: 0.35, phase: p, strength: 1.0 });
      } else if (ms >= 53000 && ms < 55800) {
        // Catch 2: 53.0s..55.8s
        const p = (ms - 53000) / 2800;
        sam.rodFlex = Math.sin(p * Math.PI) * 0.85;
        catches.push({ progress: p, from: [5.35, -0.05, 0.15], to: [1.55, 0.95, 0.95] });
        ripples.push({ x: 5.35, z: 0.15, phase: p, strength: 1.0 });
      } else {
        ripples.push({ x: 5.25, z: 0.3, phase: (ms % 2200) / 2200, strength: 0.5 });
      }
      samBasketCount = ms >= 55400 ? 2 : ms >= 49800 ? 1 : 0;
    } else {
      // Blocked access mode: gate slides shut at x=-1.9, Sam is stuck on shore without rod
      alex.visible = false;
      const moveShore = smoothstep(44000, 46000, ms);
      sam.x = lerp(0.8, -3.25, moveShore);
      sam.z = -0.35;
      sam.rotY = Math.PI * 0.5;
      sam.walk = moveShore > 0.02 && moveShore < 0.98 ? 1 : 0;
      sam.hasRod = false;
      sam.pose = "blocked";
    }
  } else if (ms < 74000) {
    // Chapter 5: Ripple effect (capability) OR Stalled ripple (blocked)
    if (!blocked) {
      alex.visible = true;
      alex.role = "Mentor";
      alex.x = -2.7;
      alex.z = -1.05;
      alex.rotY = Math.PI * 0.35;
      alex.pose = "celebrate";
      alex.hasRod = false;

      sam.role = "Now mentoring";
      sam.x = 2.45;
      sam.z = -0.05;
      sam.rotY = Math.PI * 0.45;
      sam.hasRod = true;
      sam.rodCast = 1;
      sam.pose = "cast";
      samBasketCount = 3;

      mia.visible = true;
      noah.visible = true;
      const miaWalk = smoothstep(59200, 63200, ms);
      mia.x = lerp(-5.5, 1.15, miaWalk);
      mia.z = lerp(-0.8, -1.18, miaWalk);
      mia.rotY = Math.PI * 0.48;
      mia.walk = miaWalk > 0.02 && miaWalk < 0.98 ? 1 : 0;
      mia.hasRod = ms >= 62600;
      mia.rodCast = smoothstep(63600, 65400, ms);
      mia.pose = mia.hasRod ? "cast" : "idle";

      const noahWalk = smoothstep(61000, 65500, ms);
      noah.x = lerp(-6.0, 1.95, noahWalk);
      noah.z = lerp(0.95, 1.18, noahWalk);
      noah.rotY = Math.PI * 0.52;
      noah.walk = noahWalk > 0.02 && noahWalk < 0.98 ? 1 : 0;
      noah.hasRod = ms >= 65000;
      noah.rodCast = smoothstep(66000, 67800, ms);
      noah.pose = noah.hasRod ? "cast" : "idle";

      // Sam passes know-how to Mia!
      if (ms >= 62400 && ms < 69000) {
        knowHowFlow = smoothstep(62400, 63800, ms) * (1 - smoothstep(67600, 69000, ms));
        knowHowFrom = [sam.x, 1.95, sam.z];
        knowHowTo = [mia.x, 1.95, mia.z];
      }

      // Mia catches a fish (67.2..69.8s), Noah catches a fish (69.5..72.2s)
      if (ms >= 67200 && ms < 69800) {
        const p = (ms - 67200) / 2600;
        mia.rodFlex = Math.sin(p * Math.PI) * 0.8;
        catches.push({ progress: p, from: [5.1, -0.05, -1.1], to: [1.55, 0.95, -1.1] });
        ripples.push({ x: 5.1, z: -1.1, phase: p, strength: 1.0 });
      }
      if (ms >= 69500 && ms < 72200) {
        const p = (ms - 69500) / 2700;
        noah.rodFlex = Math.sin(p * Math.PI) * 0.8;
        catches.push({ progress: p, from: [5.1, -0.05, 1.15], to: [1.55, 0.95, 1.2] });
        ripples.push({ x: 5.1, z: 1.15, phase: p, strength: 1.0 });
      }
      ripples.push({ x: 5.2, z: -0.05, phase: (ms % 2000) / 2000, strength: 0.55 });
      if (mia.rodCast > 0.8) ripples.push({ x: 5.1, z: -1.1, phase: ((ms + 650) % 2100) / 2100, strength: 0.55 });
      if (noah.rodCast > 0.8) ripples.push({ x: 5.1, z: 1.15, phase: ((ms + 1300) % 2200) / 2200, strength: 0.55 });

      miaBasketCount = ms >= 69500 ? 2 : ms >= 67000 ? 1 : 0;
      noahBasketCount = ms >= 72000 ? 2 : ms >= 69500 ? 1 : 0;
    } else {
      // Blocked mode: Mia & Noah arrive behind the gate
      alex.visible = false;
      sam.x = -3.25;
      sam.z = -0.35;
      sam.rotY = Math.PI * 0.5;
      sam.pose = "blocked";

      mia.visible = true;
      noah.visible = true;
      const w1 = smoothstep(59500, 64000, ms);
      mia.x = lerp(-5.8, -3.55, w1);
      mia.z = -0.85;
      mia.rotY = Math.PI * 0.45;
      mia.walk = w1 > 0.02 && w1 < 0.98 ? 1 : 0;
      mia.pose = "blocked";

      const w2 = smoothstep(61500, 66000, ms);
      noah.x = lerp(-6.2, -3.75, w2);
      noah.z = 0.95;
      noah.rotY = Math.PI * 0.55;
      noah.walk = w2 > 0.02 && w2 < 0.98 ? 1 : 0;
      noah.pose = "blocked";
    }
  } else {
    // Chapter 6: Modern meaning — calm thriving overview (or blocked contrast)
    if (!blocked) {
      alex.visible = true;
      alex.role = "Mentor";
      alex.x = -2.7;
      alex.z = -1.05;
      alex.rotY = Math.PI * 0.35;
      alex.pose = "celebrate";

      sam.role = "Mentor";
      sam.x = 2.45;
      sam.z = -0.05;
      sam.rotY = Math.PI * 0.5;
      sam.hasRod = true;
      sam.rodCast = 1;
      sam.pose = "cast";
      samBasketCount = 3;

      mia.visible = true;
      mia.x = 1.15;
      mia.z = -1.18;
      mia.rotY = Math.PI * 0.48;
      mia.hasRod = true;
      mia.rodCast = 1;
      mia.pose = "cast";
      miaBasketCount = 2;

      noah.visible = true;
      noah.x = 1.95;
      noah.z = 1.18;
      noah.rotY = Math.PI * 0.52;
      noah.hasRod = true;
      noah.rodCast = 1;
      noah.pose = "cast";
      noahBasketCount = 2;

      ripples.push({ x: 5.2, z: -0.05, phase: (ms % 2200) / 2200, strength: 0.6 });
      ripples.push({ x: 5.1, z: -1.1, phase: ((ms + 700) % 2200) / 2200, strength: 0.6 });
      ripples.push({ x: 5.1, z: 1.15, phase: ((ms + 1400) % 2200) / 2200, strength: 0.6 });
    } else {
      alex.visible = false;
      sam.x = -3.25;
      sam.z = -0.35;
      sam.rotY = Math.PI * 0.5;
      sam.pose = "blocked";

      mia.visible = true;
      mia.x = -3.55;
      mia.z = -0.85;
      mia.rotY = Math.PI * 0.45;
      mia.pose = "blocked";

      noah.visible = true;
      noah.x = -3.75;
      noah.z = 0.95;
      noah.rotY = Math.PI * 0.55;
      noah.pose = "blocked";
    }
  }

  // Cinematic camera framing (position + lookAt) blended gently across chapters
  let camPos = [-1.8, 5.4, 9.6];
  let camLook = [0.5, 1.0, 0.0];

  if (ms < 14000) {
    const k = smoothstep(0, 14000, ms);
    camPos = [lerp(-2.2, -1.4, k), 5.1, lerp(9.4, 8.9, k)];
    camLook = [-0.2, 1.05, 0.1];
  } else if (ms < 28000) {
    const k = smoothstep(14000, 22000, ms);
    camPos = [lerp(-1.4, 1.6, k), lerp(5.1, 4.7, k), lerp(8.9, 8.2, k)];
    camLook = [lerp(-0.2, 2.1, k), 0.9, 0.1];
  } else if (ms < 44000) {
    const k = smoothstep(28000, 34000, ms);
    camPos = [lerp(1.6, 0.4, k), lerp(4.7, 5.0, k), lerp(8.2, 8.8, k)];
    camLook = [lerp(2.1, 2.4, k), 1.15, -0.1];
  } else if (ms < 59000) {
    const k = smoothstep(44000, 49000, ms);
    if (blocked) {
      camPos = [lerp(0.4, -2.5, k), 5.2, lerp(8.8, 8.6, k)];
      camLook = [lerp(2.4, -1.6, k), 1.1, 0.0];
    } else {
      camPos = [lerp(0.4, 2.0, k), lerp(5.0, 4.8, k), lerp(8.8, 8.4, k)];
      camLook = [lerp(2.4, 2.9, k), 1.0, 0.1];
    }
  } else if (ms < 74000) {
    const k = smoothstep(59000, 65000, ms);
    if (blocked) {
      camPos = [lerp(-2.5, -3.2, k), 5.5, 9.4];
      camLook = [-2.0, 1.1, 0.0];
    } else {
      camPos = [lerp(2.0, 0.6, k), lerp(4.8, 5.9, k), lerp(8.4, 10.6, k)];
      camLook = [lerp(2.9, 1.6, k), 1.05, 0.0];
    }
  } else {
    const k = smoothstep(74000, 88000, ms);
    const angle = lerp(0.0, 0.32, k);
    const radius = 11.4;
    camPos = [0.2 + Math.sin(angle) * radius * 0.45, lerp(5.9, 6.7, k), Math.cos(angle) * radius];
    camLook = [blocked ? -1.4 : 0.9, 1.0, 0.0];
  }

  return {
    ms,
    total: TOTAL_MS,
    percent: (ms / TOTAL_MS) * 100,
    mode,
    blocked,
    chapterIndex,
    chapter,
    localT,
    warmth,
    sunElevation,
    lanternGlow,
    dayLabel,
    mealsCount,
    statusText,
    statusKind,
    parcelVisible,
    parcelPos,
    parcelOpen,
    plateFishVisible,
    gateClosed,
    knowHowFlow,
    knowHowFrom,
    knowHowTo,
    catches,
    ripples,
    baskets: {
      sam: samBasketCount,
      mia: miaBasketCount,
      noah: noahBasketCount,
    },
    characters: { sam, alex, mia, noah },
    camera: { pos: camPos, look: camLook },
    showPillars: ms >= 76000 && !blocked,
  };
}

export function describe(state) {
  const meals = state.mealsCount === 1 ? "1 meal" : `${state.mealsCount} meals`;
  const path = state.blocked ? "path: skills without access" : "path: skills, tools, and fair access";
  return `${state.dayLabel} — ${state.chapter.title}. ${meals}. ${state.statusText}. ${path}. ${state.chapter.caption}`;
}
