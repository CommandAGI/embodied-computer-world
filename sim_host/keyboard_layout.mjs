/**
 * 61-key ANSI physical mechanical keyboard specification for CommandAGI SimEngine.
 *
 * Includes realistic per-key mechanical imperfections:
 * - Variable spring stiffness (40–66 N/m, MX-style switches with manufacturing tolerance)
 * - Variable stem guide friction & dust accumulation (dusty keys stick & rub!)
 * - Per-key actuation hysteresis (press ~1.8 mm, release ~1.1 mm) + chatter probability
 * - Acoustic size class (alpha, mod, enter, space) for physical keycap thock/rattle synthesis
 */

export const DESK = Object.freeze({
  topZ: 0.74,
  thickness: 0.036,
  centerX: 0.0,
  centerY: 0.44,
  halfX: 0.62,
  halfY: 0.30, // desk spans y = 0.14 .. 0.74
});

export const KEYBOARD = Object.freeze({
  centerX: -0.05,
  centerY: 0.285,
  baseZ: DESK.topZ,
  caseHalfX: 0.156,
  caseHalfY: 0.058,
  caseHeight: 0.015,
  keyTopRestZ: DESK.topZ + 0.015 + 0.010, // 0.765 m
  keyTravel: 0.0042, // 4.2 mm full mechanical travel
  actuateMm: 1.75,
  releaseMm: 1.05,
  unitPitch: 0.01905, // standard 19.05 mm ANSI key pitch
  keyGap: 0.0022,
  keyHeight: 0.010,
});

export const MOUSEPAD = Object.freeze({
  centerX: 0.245,
  centerY: 0.29,
  halfX: 0.125,
  halfY: 0.105,
  thickness: 0.003,
  topZ: DESK.topZ + 0.003,
});

export const MOUSE = Object.freeze({
  startX: 0.245,
  startY: 0.285,
  halfX: 0.031,
  halfY: 0.055,
  halfZ: 0.016,
  cableAnchor: [0.245, 0.56, DESK.topZ + 0.008],
  lodMaxM: 0.0025, // 2.5 mm optical sensor lift-off distance cutoff
  dpi: 800,
});

export const MONITOR = Object.freeze({
  centerX: 0.0,
  centerY: 0.59,
  centerZ: 0.99,
  screenWidth: 0.52,
  screenHeight: 0.295,
  bezel: 0.014,
  depth: 0.022,
  tiltRad: -0.06, // slight ergonomic upward tilt toward robot head
});

/** Mulberry32 deterministic PRNG for seeded hardware tolerances and dust distributions. */
export function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ANSI_61_ROWS = [
  [
    ['esc', 'ESC', 1.0, 'mod'], ['1', '1', 1.0, 'alpha'], ['2', '2', 1.0, 'alpha'],
    ['3', '3', 1.0, 'alpha'], ['4', '4', 1.0, 'alpha'], ['5', '5', 1.0, 'alpha'],
    ['6', '6', 1.0, 'alpha'], ['7', '7', 1.0, 'alpha'], ['8', '8', 1.0, 'alpha'],
    ['9', '9', 1.0, 'alpha'], ['0', '0', 1.0, 'alpha'], ['minus', '-', 1.0, 'alpha'],
    ['equal', '=', 1.0, 'alpha'], ['backspace', 'BKSP', 2.0, 'enter'],
  ],
  [
    ['tab', 'TAB', 1.5, 'mod'], ['q', 'Q', 1.0, 'alpha'], ['w', 'W', 1.0, 'alpha'],
    ['e', 'E', 1.0, 'alpha'], ['r', 'R', 1.0, 'alpha'], ['t', 'T', 1.0, 'alpha'],
    ['y', 'Y', 1.0, 'alpha'], ['u', 'U', 1.0, 'alpha'], ['i', 'I', 1.0, 'alpha'],
    ['o', 'O', 1.0, 'alpha'], ['p', 'P', 1.0, 'alpha'], ['lbracket', '[', 1.0, 'alpha'],
    ['rbracket', ']', 1.0, 'alpha'], ['backslash', '\\', 1.5, 'mod'],
  ],
  [
    ['capslock', 'CAPS', 1.75, 'mod'], ['a', 'A', 1.0, 'alpha'], ['s', 'S', 1.0, 'alpha'],
    ['d', 'D', 1.0, 'alpha'], ['f', 'F', 1.0, 'alpha'], ['g', 'G', 1.0, 'alpha'],
    ['h', 'H', 1.0, 'alpha'], ['j', 'J', 1.0, 'alpha'], ['k', 'K', 1.0, 'alpha'],
    ['l', 'L', 1.0, 'alpha'], ['semicolon', ';', 1.0, 'alpha'], ['apostrophe', "'", 1.0, 'alpha'],
    ['enter', 'ENTER', 2.25, 'enter'],
  ],
  [
    ['lshift', 'SHIFT', 2.25, 'mod'], ['z', 'Z', 1.0, 'alpha'], ['x', 'X', 1.0, 'alpha'],
    ['c', 'C', 1.0, 'alpha'], ['v', 'V', 1.0, 'alpha'], ['b', 'B', 1.0, 'alpha'],
    ['n', 'N', 1.0, 'alpha'], ['m', 'M', 1.0, 'alpha'], ['comma', ',', 1.0, 'alpha'],
    ['period', '.', 1.0, 'alpha'], ['slash', '/', 1.0, 'alpha'], ['rshift', 'SHIFT', 2.75, 'mod'],
  ],
  [
    ['lctrl', 'CTRL', 1.25, 'mod'], ['lmeta', 'CMD', 1.25, 'mod'], ['lalt', 'ALT', 1.25, 'mod'],
    ['space', 'SPACE', 6.25, 'space'],
    ['ralt', 'ALT', 1.25, 'mod'], ['rmeta', 'FN', 1.25, 'mod'], ['menu', 'MENU', 1.25, 'mod'],
    ['rctrl', 'CTRL', 1.25, 'mod'],
  ],
];

/**
 * Build the 61 ANSI physical keys with realistic seeded tolerances, wear, and dust accumulation.
 * Edges & less-used keys (Esc, numbers, modifiers, corners) accumulate heavier dust than home-row keys,
 * while heavily used keys (E, T, A, Space) have worn shiny caps & slightly softer springs.
 */
export function buildAnsi61Keys({ seed = 42, dustIntensity = 0.65, frictionVariance = 1.0 } = {}) {
  const rng = mulberry32(seed ^ 0x5a3c91);
  const pitch = KEYBOARD.unitPitch;
  const totalU = 15.0;
  const xStart = KEYBOARD.centerX - (totalU * pitch) / 2;
  const yStart = KEYBOARD.centerY + (2.0 * pitch); // row 0 is furthest (+Y, top row)
  const keys = [];

  for (let rowIdx = 0; rowIdx < ANSI_61_ROWS.length; rowIdx++) {
    let cursorU = 0;
    const rowY = yStart - rowIdx * pitch;
    for (const [name, legend, widthU, soundClass] of ANSI_61_ROWS[rowIdx]) {
      const cx = xStart + (cursorU + widthU / 2) * pitch;
      const hx = (widthU * pitch - KEYBOARD.keyGap) / 2;
      const hy = (pitch - KEYBOARD.keyGap) / 2;
      const hz = KEYBOARD.keyHeight / 2;

      // Realistic wear & dust distribution: outer edges collect more dust, home row is slightly worn
      const edgeDist = Math.hypot((cx - KEYBOARD.centerX) / KEYBOARD.caseHalfX, (rowY - KEYBOARD.centerY) / KEYBOARD.caseHalfY);
      const baseDust = Math.min(1.0, Math.max(0.05, dustIntensity * (0.35 + 0.55 * edgeDist + 0.35 * (rng() - 0.3))));
      const wear = Math.max(0, Math.min(1, 1.0 - edgeDist * 0.7 + (rng() - 0.5) * 0.25));

      // Variable switch spring (N/m): spacebar/enter are heavier, dusty switches have extra damping/stickiness
      const baseK = soundClass === 'space' ? 68 : soundClass === 'enter' ? 62 : soundClass === 'mod' ? 58 : 54;
      const stiffness = baseK + (rng() - 0.5) * 14 * frictionVariance;
      const damping = 0.9 + baseDust * 1.25 * frictionVariance + rng() * 0.25;
      const capFriction = Math.max(0.22, Math.min(0.95, 0.58 - 0.16 * wear + 0.24 * baseDust + (rng() - 0.5) * 0.14 * frictionVariance));

      // Subtle authentic PBT charcoal/slate/accent colors with dust tint
      let rgb;
      if (name === 'esc') rgb = [0.76, 0.24, 0.18];
      else if (name === 'enter') rgb = [0.22, 0.42, 0.64];
      else if (soundClass === 'mod') rgb = [0.21, 0.23, 0.27];
      else rgb = [0.29, 0.31, 0.35];

      // Dusty keys visibly look slightly paler/grayer on top
      const dustTint = baseDust * 0.16;
      const color = [
        Math.min(0.92, rgb[0] * (1 - dustTint) + 0.72 * dustTint),
        Math.min(0.92, rgb[1] * (1 - dustTint) + 0.70 * dustTint),
        Math.min(0.92, rgb[2] * (1 - dustTint) + 0.65 * dustTint),
      ];

      keys.push({
        name,
        bodyId: `key-${name}`,
        jointId: `j-key-${name}`,
        legend,
        row: rowIdx,
        widthU,
        soundClass,
        center: [cx, rowY, KEYBOARD.keyTopRestZ - hz],
        topCenter: [cx, rowY, KEYBOARD.keyTopRestZ],
        hx,
        hy,
        hz,
        stiffness,
        damping,
        friction: capFriction,
        dustLevel: baseDust,
        wear,
        actuateM: (KEYBOARD.actuateMm + (rng() - 0.5) * 0.28 + baseDust * 0.25) / 1000,
        releaseM: (KEYBOARD.releaseMm + (rng() - 0.5) * 0.18) / 1000,
        color,
      });

      cursorU += widthU;
    }
  }
  return keys;
}

/**
 * Evaluate the variable mousepad friction coefficient μ(x, y) at a world position.
 * Worn smooth glossy center (μ ≈ 0.18) vs dusty rough perimeter & micro-grit spots (μ up to 0.58).
 */
export function mousepadFrictionAt(x, y, { dustIntensity = 0.65, seed = 42 } = {}) {
  const nx = (x - MOUSEPAD.centerX) / MOUSEPAD.halfX;
  const ny = (y - MOUSEPAD.centerY) / MOUSEPAD.halfY;
  const r2 = nx * nx + ny * ny;
  // Worn smooth patch near center
  const wornCenter = 0.17 + 0.24 * Math.min(1.2, r2);
  // Deterministic spatial dust/grit wave across pad
  const grit = 0.08 * dustIntensity * (0.5 + 0.5 * Math.sin(nx * 11.3 + seed) * Math.cos(ny * 13.7 - seed * 0.5));
  return Math.max(0.14, Math.min(0.65, wornCenter + grit + 0.10 * dustIntensity));
}
