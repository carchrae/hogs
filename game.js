/* Hog Invaders: defend the campfire kids from waves of hogs. */
(() => {
'use strict';

// ---------------------------------------------------------------- constants
const ARENA_R = 12;      // clearing the player can walk in
const SPAWN_R = 17;      // hogs appear here, inside the tree line
const ESCAPE_R = 15.2;   // a hog carrying a kid past this radius gets away
const KID_TETHER = 5.5;  // kids never stray further than this from the fire
const MAX_GUN_LEVEL = 5;
const LEVEL_KILLS = [3, 7, 12, 18];   // kills with the current gun needed for levels 2..5
const TRACER_COLORS = [0xffd27a, 0xffb347, 0xff7a3c, 0x7ad7ff, 0xd58bff];

// One gun per wave, in order. Times are seconds, angles radians.
//   fan: angle between neighbouring pellets   jitter: random spread   bloom: spread added per shot
//   shellTime: reload one round at a time (can be interrupted)   magTime: swap the whole magazine
//   snd: [volume, length, filter start Hz, filter end Hz, thump Hz]
const WEAPONS = [
    { name: 'Pump Shotgun', mag: 6, pellets: 7, fan: 0.05, jitter: 0.03, bloom: 0, dmg: 1, cd: 0.5, shellTime: 0.3,
      range: 13, speed: 46, pierce: 0, kick: 1, knock: 1.8, pump: true, snd: [0.7, 0.3, 3200, 300, 140],
      look: { accent: 0xc98a3a, barrels: 2, len: 1.0, r: 0.035, wood: 0x6b4226 } },
    { name: 'Lever Rifle', mag: 8, pellets: 1, fan: 0, jitter: 0.006, bloom: 0.02, dmg: 5, cd: 0.3, shellTime: 0.2,
      range: 26, speed: 80, pierce: 2, kick: 0.7, knock: 3.5, snd: [0.6, 0.22, 6000, 900, 190],
      look: { accent: 0xe8d39a, barrels: 1, len: 1.25, r: 0.03, wood: 0x7a4a26 } },
    { name: 'Auto Shotgun', mag: 8, pellets: 7, fan: 0.055, jitter: 0.035, bloom: 0.01, dmg: 1.2, cd: 0.23, magTime: 1.4,
      range: 13, speed: 46, pierce: 0, kick: 0.8, knock: 1.8, snd: [0.65, 0.24, 3000, 350, 130],
      look: { accent: 0xe2603a, barrels: 1, len: 0.9, r: 0.05, wood: 0x2b2d33, drum: true } },
    { name: 'Hog Chopper', mag: 40, pellets: 1, fan: 0, jitter: 0.018, bloom: 0.01, dmg: 2.1, cd: 0.07, magTime: 1.4,
      range: 18, speed: 60, pierce: 0, kick: 0.3, knock: 0.9, snd: [0.4, 0.1, 4500, 1200, 220],
      look: { accent: 0x4fb0c6, barrels: 1, len: 0.7, r: 0.035, wood: 0x6b4226, drum: true } },
    { name: 'Flamethrower', mag: 100, pellets: 1, fan: 0, jitter: 0.11, bloom: 0, dmg: 0.55, cd: 0.045, magTime: 1.8,
      range: 7.5, speed: 15, pierce: 99, kick: 0.05, knock: 0, flame: true, snd: [0, 0, 1, 1, 1],
      look: { accent: 0xff6a2a, barrels: 1, len: 0.95, r: 0.045, wood: 0x2b2d33, tank: true } },
    { name: 'Boar Buster', mag: 5, pellets: 1, fan: 0, jitter: 0.004, bloom: 0.03, dmg: 18, cd: 0.5, shellTime: 0.34,
      range: 30, speed: 90, pierce: 99, kick: 1.8, knock: 7, snd: [0.9, 0.45, 2400, 120, 90],
      look: { accent: 0xb388eb, barrels: 1, len: 1.3, r: 0.06, wood: 0x4a2f1c } },
    { name: 'Grenade Launcher', mag: 6, pellets: 1, fan: 0, jitter: 0.01, bloom: 0, dmg: 0, blast: { r: 3.3, dmg: 9 }, cd: 0.5, shellTime: 0.35,
      range: 15, speed: 30, pierce: 0, kick: 1.1, knock: 0, snd: [0.45, 0.16, 700, 200, 240],
      look: { accent: 0x8ac926, barrels: 1, len: 0.7, r: 0.09, wood: 0x3d4a2c, drum: true } },
    { name: 'Minigun', mag: 150, pellets: 1, fan: 0, jitter: 0.035, bloom: 0.004, dmg: 1.8, cd: 0.04, magTime: 2.2,
      range: 20, speed: 65, pierce: 1, kick: 0.22, knock: 0.9, snd: [0.35, 0.07, 5000, 1500, 260],
      look: { accent: 0xffd84a, barrels: 6, len: 1.0, r: 0.022, wood: 0x2b2d33 } }
];
const KID_HP = 3;         // pellets a kid can take from the player before going down
const TAU = Math.PI * 2;
const COOK_SPOT = { x: 1.45, z: 0 };   // where the farmer stands to fry bacon: beside the fire, side-on to the camera

const HOG_TYPES = {
    hog:    { scale: 1.0,  hp: 3,  speed: 2.3,  turn: 4, zig: 0.25, color: 0xc98f7e, dark: 0x8f5d50, score: 10, drop: 0.06 },
    piglet: { scale: 0.62, hp: 1,  speed: 3.9,  turn: 7, zig: 0.7,  color: 0xeab0a6, dark: 0xc4837a, score: 15, drop: 0.06 },
    boar:   { scale: 1.55, hp: 10, speed: 1.75, turn: 3, zig: 0.1,  color: 0x5a4233, dark: 0x2e2019, score: 50, drop: 0.65 }
};

const rand = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function angleLerp(a, b, t) {
    const d = (((b - a + Math.PI) % TAU) + TAU) % TAU - Math.PI;
    return a + d * t;
}
// Returns the 0..1 position along segment (x0,z0)-(x1,z1) closest to a circle if it touches it, else -1.
function segHit(x0, z0, x1, z1, cx, cz, r) {
    const dx = x1 - x0, dz = z1 - z0;
    const l2 = dx * dx + dz * dz || 1e-6;
    const t = clamp(((cx - x0) * dx + (cz - z0) * dz) / l2, 0, 1);
    const px = x0 + dx * t - cx, pz = z0 + dz * t - cz;
    return px * px + pz * pz < r * r ? t : -1;
}

// ---------------------------------------------------------------- shared geometry / materials
const GEO = {
    sphere: new THREE.SphereGeometry(0.5, 10, 8),
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
    cone: new THREE.ConeGeometry(0.5, 1, 7),
    ico: new THREE.IcosahedronGeometry(0.5, 0),
    torus: new THREE.TorusGeometry(0.07, 0.024, 5, 10),
    leg: new THREE.CylinderGeometry(0.5, 0.36, 1, 7).translate(0, -0.5, 0),
    limb: new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0),
    tent: new THREE.CylinderGeometry(1, 1, 1, 3)
};
const matCache = {};
function mat(hex, opts) {
    const key = 's' + hex + (opts ? JSON.stringify(opts) : '');
    if (!matCache[key]) {
        const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.92, metalness: 0, flatShading: true }, opts));
        m.color.setHex(hex).convertSRGBToLinear();
        matCache[key] = m;
    }
    return matCache[key];
}
function glow(hex, opts) {
    const key = 'g' + hex + (opts ? JSON.stringify(opts) : '');
    if (!matCache[key]) {
        const m = new THREE.MeshBasicMaterial(Object.assign({ fog: false }, opts));
        m.color.setHex(hex).convertSRGBToLinear();
        matCache[key] = m;
    }
    return matCache[key];
}
function part(geo, material, parent, px, py, pz, sx, sy, sz) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(px, py, pz);
    m.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
    m.castShadow = true;
    parent.add(m);
    return m;
}

// ---------------------------------------------------------------- models (all face +Z)
function buildHog(type) {
    const cfg = HOG_TYPES[type];
    const skin = mat(cfg.color), dark = mat(cfg.dark);
    const g = new THREE.Group();
    const body = new THREE.Group();
    g.add(body);
    part(GEO.sphere, skin, body, 0, 0.58, 0, 0.8, 0.74, 1.25);
    const head = new THREE.Group();
    head.position.set(0, 0.62, 0.62);
    body.add(head);
    part(GEO.sphere, skin, head, 0, 0, 0, 0.6, 0.56, 0.6);
    part(GEO.cyl, dark, head, 0, -0.06, 0.33, 0.3, 0.2, 0.3).rotation.x = Math.PI / 2;
    part(GEO.box, mat(0x1c1210), head, -0.06, -0.05, 0.435, 0.04, 0.08, 0.02);
    part(GEO.box, mat(0x1c1210), head, 0.06, -0.05, 0.435, 0.04, 0.08, 0.02);
    for (const s of [-1, 1]) {
        const ear = part(GEO.cone, dark, head, s * 0.22, 0.27, -0.05, 0.2, 0.28, 0.1);
        ear.rotation.z = -s * 0.5;
        part(GEO.sphere, glow(type === 'boar' ? 0xffb020 : 0xff3a22), head, s * 0.17, 0.08, 0.22, 0.09);
        const big = type === 'boar' ? 1.7 : 1;
        const tusk = part(GEO.cone, mat(0xf3ead2), head, s * 0.15, -0.1, 0.3, 0.06 * big, 0.2 * big, 0.06 * big);
        tusk.rotation.x = 0.5;
        tusk.rotation.z = -s * 0.3;
    }
    const legs = [];
    for (const [x, z] of [[-0.22, 0.38], [0.22, 0.38], [-0.22, -0.38], [0.22, -0.38]]) {
        legs.push(part(GEO.leg, dark, g, x, 0.4, z, 0.15, 0.4, 0.15));
    }
    const tail = part(GEO.torus, skin, body, 0, 0.74, -0.63, 1);
    tail.rotation.y = Math.PI / 2;
    if (type === 'boar') {
        for (let i = 0; i < 6; i++) part(GEO.cone, mat(0x1d1512), body, 0, 1.0 - Math.abs(i - 2.5) * 0.03, -0.45 + i * 0.18, 0.12, 0.24, 0.12);
    }
    g.scale.setScalar(cfg.scale);
    g.userData = { body, head, legs, tail };
    return g;
}

function buildFarmer() {
    const g = new THREE.Group();
    const inner = new THREE.Group();
    g.add(inner);
    const denim = mat(0x3d5f8f), shirt = mat(0xb3402f), skin = mat(0xe8b48a), straw = mat(0xdcbc6c);
    const legL = part(GEO.limb, denim, inner, -0.14, 0.78, 0, 0.2, 0.78, 0.22);
    const legR = part(GEO.limb, denim, inner, 0.14, 0.78, 0, 0.2, 0.78, 0.22);
    part(GEO.box, mat(0x2a1c12), legL, 0, -1, 0.25, 1.1, 0.14, 1.7);
    part(GEO.box, mat(0x2a1c12), legR, 0, -1, 0.25, 1.1, 0.14, 1.7);
    const upper = new THREE.Group();
    inner.add(upper);
    part(GEO.box, shirt, upper, 0, 1.12, 0, 0.62, 0.66, 0.36);
    part(GEO.box, denim, upper, 0, 1.04, 0, 0.46, 0.5, 0.4);
    const armL = part(GEO.limb, shirt, upper, -0.39, 1.4, 0, 0.16, 0.6, 0.16);
    const armR = part(GEO.limb, shirt, upper, 0.39, 1.4, 0, 0.16, 0.56, 0.16);
    armL.rotation.set(-1.35, 0, -0.55);
    armR.rotation.set(-1.0, 0, 0.25);
    part(GEO.sphere, skin, upper, 0, 1.7, 0, 0.46);
    part(GEO.sphere, mat(0x9a9a92), upper, 0, 1.57, 0.13, 0.4, 0.32, 0.3);
    part(GEO.cyl, straw, upper, 0, 1.88, 0, 1.0, 0.04, 1.0);
    part(GEO.cyl, straw, upper, 0, 2.0, 0, 0.5, 0.24, 0.5);
    part(GEO.cyl, shirt, upper, 0, 1.925, 0, 0.53, 0.06, 0.53);
    const gun = new THREE.Group();   // holder; the current weapon model is swapped in by setGun
    gun.position.set(0.2, 1.25, 0.45);
    upper.add(gun);
    g.userData = { inner, upper, legL, legR, gun };
    return g;
}

// A gun pointing +Z with its grip at the origin. look comes from WEAPONS.
// fat thickens the barrels so the gun still reads from the top-down camera.
function buildGun(look, fat = 1) {
    const g = new THREE.Group();
    const metal = mat(0x8a94a3, { roughness: 0.4, metalness: 0.5 }), wood = mat(look.wood), accent = mat(look.accent);
    const L = look.len, r = look.r * fat;
    if (look.barrels === 6) {
        for (let i = 0; i < 6; i++) {
            const a = i / 6 * TAU;
            part(GEO.cyl, metal, g, Math.cos(a) * 0.055 * fat, Math.sin(a) * 0.055 * fat, L / 2 + 0.1, r * 2, L, r * 2).rotation.x = Math.PI / 2;
        }
        part(GEO.cyl, accent, g, 0, 0, 0.22, 0.17 * fat, 0.14, 0.17 * fat).rotation.x = Math.PI / 2;
        part(GEO.cyl, accent, g, 0, 0, L, 0.16 * fat, 0.04, 0.16 * fat).rotation.x = Math.PI / 2;
    } else {
        for (let i = 0; i < look.barrels; i++) {
            part(GEO.cyl, metal, g, (i - (look.barrels - 1) / 2) * r * 2.1, 0, L / 2 + 0.05, r * 2, L, r * 2).rotation.x = Math.PI / 2;
        }
    }
    part(GEO.box, accent, g, 0, -0.01, 0.05, 0.09 * fat, 0.085, 0.3);
    part(GEO.box, wood, g, 0, -0.05, -0.22, 0.07 * fat, 0.12, 0.36);
    part(GEO.box, wood, g, 0, -0.05, 0.36, 0.08 * fat, 0.05, 0.26);
    if (look.drum) part(GEO.cyl, accent, g, 0, -0.13, 0.12, 0.17 * fat, 0.07 * fat, 0.17 * fat).rotation.z = Math.PI / 2;
    if (look.tank) {
        // Fuel tank slung under the barrel, and a pilot light at the nozzle
        part(GEO.cyl, accent, g, 0, -0.17, 0.3, 0.19 * fat, 0.55, 0.19 * fat).rotation.x = Math.PI / 2;
        part(GEO.sphere, glow(0x6ad7ff), g, 0, -0.06 * fat, L + 0.02, 0.06 * fat);
    }
    const flash = part(GEO.cone, glow(0xffe07a, { transparent: true, opacity: 0.9 }), g, 0, 0, L + 0.25, 0.26, 0.46, 0.26);
    flash.rotation.x = Math.PI / 2;
    flash.castShadow = false;
    flash.visible = false;
    g.userData.flash = flash;
    return g;
}

const KID_SHIRTS = [0xf2c14e, 0x4fb0c6, 0xe26d5c, 0x8ac926, 0xb388eb];
const KID_HAIR = [0x3b2618, 0xd9a441, 0x1c1a19, 0x8c4a2f, 0x5a3a22];
const isGirl = i => i % 2 === 0;   // kids 0, 2, 4 are girls; 1 and 3 are boys
function buildKid(i) {
    const g = new THREE.Group();
    const inner = new THREE.Group();
    g.add(inner);
    const skin = mat(0xf0c29c), shirt = mat(KID_SHIRTS[i % 5]), hair = mat(KID_HAIR[i % 5]), pants = mat(0x39405a);
    const legL = part(GEO.limb, pants, inner, -0.12, 0.6, 0, 0.18, 0.6, 0.2);
    const legR = part(GEO.limb, pants, inner, 0.12, 0.6, 0, 0.18, 0.6, 0.2);
    part(GEO.box, shirt, inner, 0, 0.88, 0, 0.5, 0.56, 0.32);
    const armL = part(GEO.limb, shirt, inner, -0.32, 1.12, 0, 0.13, 0.46, 0.13);
    const armR = part(GEO.limb, shirt, inner, 0.32, 1.12, 0, 0.13, 0.46, 0.13);
    part(GEO.sphere, skin, inner, 0, 1.42, 0, 0.5);
    part(GEO.sphere, hair, inner, 0, 1.52, -0.04, 0.55, 0.42, 0.55);
    if (isGirl(i)) {
        // Skirt, plus long hair or pigtails
        part(GEO.cone, shirt, inner, 0, 0.6, 0, 0.74, 0.42, 0.52);
        if (i % 4 === 0) {
            part(GEO.box, hair, inner, 0, 1.24, -0.2, 0.46, 0.5, 0.14);
        } else {
            part(GEO.sphere, hair, inner, -0.33, 1.4, -0.05, 0.22, 0.3, 0.22);
            part(GEO.sphere, hair, inner, 0.33, 1.4, -0.05, 0.22, 0.3, 0.22);
        }
    } else {
        // Baseball cap
        part(GEO.sphere, shirt, inner, 0, 1.6, 0, 0.5, 0.28, 0.5);
        part(GEO.box, shirt, inner, 0, 1.56, 0.3, 0.34, 0.04, 0.3);
    }
    const alert = part(GEO.cone, glow(0xff3322), g, 0, 3.6, 0, 0.5, 0.8, 0.5);
    alert.rotation.x = Math.PI;
    alert.castShadow = false;
    alert.visible = false;
    g.scale.setScalar(0.8);
    g.userData = { inner, legL, legR, armL, armR, alert };
    return g;
}

// Frying pan with three strips of bacon. The handle points to -Z, toward whoever holds it.
function buildPan() {
    const pan = new THREE.Group();
    const iron = mat(0x1d1f24, { roughness: 0.6, metalness: 0.5 });
    part(GEO.cyl, iron, pan, 0, 0, 0, 1.3, 0.07, 1.3);
    part(GEO.cyl, mat(0x2b2e35, { roughness: 0.6, metalness: 0.5 }), pan, 0, 0.03, 0, 1.15, 0.04, 1.15);
    part(GEO.box, iron, pan, 0, 0.03, -1.0, 0.12, 0.06, 0.9);
    pan.userData.bacon = [];
    for (let i = 0; i < 3; i++) {
        const strip = buildBacon();
        strip.position.set(-0.3 + i * 0.3, 0.09, rand(-0.05, 0.05));
        strip.rotation.y = Math.PI / 2 + rand(-0.25, 0.25);
        pan.add(strip);
        pan.userData.bacon.push(strip);
    }
    return pan;
}
function buildBacon() {
    const strip = new THREE.Group();
    part(GEO.box, mat(0xb5412f), strip, 0, 0, 0, 0.8, 0.04, 0.2);
    part(GEO.box, mat(0xf2cfae), strip, 0, 0.012, 0.04, 0.8, 0.03, 0.05);
    part(GEO.box, mat(0xf2cfae), strip, 0, 0.012, -0.06, 0.8, 0.03, 0.03);
    return strip;
}

function buildTree() {
    const g = new THREE.Group();
    part(GEO.cyl, mat(0x4a3423), g, 0, 1.0, 0, 0.36, 2.0, 0.36);
    const greens = [0x2f6b3a, 0x3c7d42, 0x275c36];
    for (let i = 0; i < 4; i++) {
        const s = rand(1.1, 1.7);
        part(GEO.ico, mat(pick(greens)), g, rand(-0.5, 0.5), 2.2 + i * 0.35, rand(-0.5, 0.5), s, s * 0.85, s).rotation.y = rand(0, TAU);
    }
    return g;
}
function buildBush() {
    const g = new THREE.Group();
    const greens = [0x2f6b3a, 0x3c7d42, 0x4a8a45];
    for (let i = 0; i < 4; i++) {
        const s = rand(0.5, 0.9);
        part(GEO.ico, mat(pick(greens)), g, rand(-0.4, 0.4), s * 0.35, rand(-0.4, 0.4), s, s * 0.8, s).rotation.y = rand(0, TAU);
    }
    return g;
}
function buildRock() {
    const g = new THREE.Group();
    const s = rand(0.6, 1.1);
    part(GEO.ico, mat(0x6f7480), g, 0, s * 0.3, 0, s * 1.2, s * 0.8, s).rotation.set(rand(0, 3), rand(0, 3), 0);
    return g;
}
function buildHay() {
    const g = new THREE.Group();
    const bale = part(GEO.cyl, mat(0xd2ad4c), g, 0, 0.6, 0, 1.2, 1.1, 1.2);
    bale.rotation.z = Math.PI / 2;
    for (const x of [-0.3, 0.3]) part(GEO.cyl, mat(0xa9812f), g, x, 0.6, 0, 1.23, 0.06, 1.23).rotation.z = Math.PI / 2;
    return g;
}
function buildCrate() {
    const g = new THREE.Group();
    const wood = mat(0xa8743c), band = mat(0x6b4226);
    const stack = Math.random() > 0.5 ? 2 : 1;
    for (let i = 0; i < stack; i++) {
        const c = new THREE.Group();
        c.position.y = i * 0.86;
        c.rotation.y = i * 0.5;
        const k = i ? 0.8 : 1;
        part(GEO.box, wood, c, 0, 0.43 * k, 0, 0.86 * k);
        part(GEO.box, band, c, 0, 0.43 * k, 0, 0.9 * k, 0.1 * k, 0.9 * k);
        part(GEO.box, band, c, 0, 0.8 * k, 0, 0.9 * k, 0.08 * k, 0.9 * k);
        g.add(c);
    }
    return g;
}
function buildCar() {
    const g = new THREE.Group();
    const paint = mat(pick([0x8a3b2a, 0x3f6f73, 0x8c7a3a]), { roughness: 0.6 }), rust = mat(0x6e3f24), tire = mat(0x17181b);
    part(GEO.box, paint, g, 0, 0.55, 0, 1.15, 0.5, 2.5);
    part(GEO.box, paint, g, 0, 1.0, -0.15, 1.05, 0.5, 1.2);
    part(GEO.box, mat(0x9fc4d6, { roughness: 0.2 }), g, 0, 1.02, -0.15, 1.08, 0.34, 0.95);
    part(GEO.box, rust, g, 0.3, 0.72, 0.9, 0.5, 0.2, 0.6);
    part(GEO.box, rust, g, -0.45, 0.5, -0.6, 0.3, 0.3, 0.7);
    for (const x of [-0.58, 0.58]) for (const z of [-0.8, 0.8]) {
        part(GEO.cyl, tire, g, x, 0.3, z, 0.6, 0.2, 0.6).rotation.z = Math.PI / 2;
    }
    part(GEO.sphere, mat(0xd8d2b0), g, -0.38, 0.6, 1.26, 0.2, 0.2, 0.06);
    part(GEO.sphere, mat(0xd8d2b0), g, 0.38, 0.6, 1.26, 0.2, 0.2, 0.06);
    g.rotation.z = rand(-0.04, 0.04);
    return g;
}

// ---------------------------------------------------------------- audio
class Sound {
    constructor() {
        this.muted = false;
        this.files = {};
        this.lastSqueal = 0;
        const load = (name, vol) => {
            const a = new Audio('sounds/' + name);
            a.preload = 'auto';
            a.volume = vol;
            this.files[name] = a;
        };
        this.deaths = ['pig_hit1.mp3', 'pig_hit2.mp3', 'hit-1.wav', 'hit-2.wav', 'hit-3.wav'];
        this.grunts = ['pig_idle.mp3', 'pig_idle2.mp3', 'pig_idle3.mp3', 'pig_idle4.mp3'];
        this.bigDeaths = ['die-1.wav', 'die-2.wav', 'belch.wav'];
        this.deaths.forEach(n => load(n, 0.55));
        this.grunts.forEach(n => load(n, 0.35));
        this.bigDeaths.forEach(n => load(n, 0.7));
    }
    unlock() {
        if (this.ac) { this.ac.resume(); return; }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ac = new AC();
        const len = this.ac.sampleRate;
        this.noise = this.ac.createBuffer(1, len, len);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.master = this.ac.createGain();
        this.master.gain.value = 0.8;
        this.master.connect(this.ac.destination);
    }
    file(name, vol) {
        if (this.muted || !this.files[name]) return;
        const a = this.files[name].cloneNode();
        a.volume = vol === undefined ? this.files[name].volume : vol;
        a.play().catch(() => {});
    }
    squeal(big) {
        const now = performance.now();
        if (now - this.lastSqueal < 90) return;
        this.lastSqueal = now;
        this.file(pick(big ? this.bigDeaths : this.deaths));
    }
    grunt(vol) { this.file(pick(this.grunts), vol); }
    burst(vol, dur, f0, f1, type) {
        if (this.muted || !this.ac) return;
        const t = this.ac.currentTime;
        const src = this.ac.createBufferSource();
        src.buffer = this.noise;
        const filter = this.ac.createBiquadFilter();
        filter.type = type || 'lowpass';
        filter.frequency.setValueAtTime(f0, t);
        filter.frequency.exponentialRampToValueAtTime(f1, t + dur);
        const gain = this.ac.createGain();
        gain.gain.setValueAtTime(vol, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
        src.connect(filter); filter.connect(gain); gain.connect(this.master);
        src.start(t, Math.random() * 0.5, dur + 0.05);
    }
    tone(vol, dur, f0, f1, type, delay) {
        if (this.muted || !this.ac) return;
        const t = this.ac.currentTime + (delay || 0);
        const osc = this.ac.createOscillator();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(f0, t);
        osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
        const gain = this.ac.createGain();
        gain.gain.setValueAtTime(vol, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
        osc.connect(gain); gain.connect(this.master);
        osc.start(t); osc.stop(t + dur + 0.02);
    }
    shot(snd) { this.burst(snd[0], snd[1], snd[2], snd[3]); this.tone(snd[0] * 0.85, Math.min(0.2, snd[1]), snd[4], snd[4] * 0.3); }
    hit() {
        const now = performance.now();
        if (now - (this.lastHit || 0) < 45) return;
        this.lastHit = now;
        this.tone(0.1, 0.035, 1900, 1400, 'square');
    }
    kill() { this.tone(0.22, 0.1, 620, 240, 'triangle'); }
    shellIn() { this.burst(0.2, 0.035, 2400, 1200, 'bandpass'); }
    levelUp() { [520, 660, 880].forEach((f, i) => this.tone(0.22, 0.14, f, f * 1.02, 'triangle', i * 0.08)); }
    click() { this.burst(0.25, 0.04, 3000, 1500, 'highpass'); }
    pump() { this.click(); setTimeout(() => this.burst(0.2, 0.07, 1800, 700, 'bandpass'), 110); }
    boom(v = 1) { this.burst(v, 0.9 * v, 1800, 60); this.tone(0.9 * v, 0.6 * v, 90, 25); }
    pickup() { this.tone(0.25, 0.12, 520, 780, 'triangle'); this.tone(0.25, 0.18, 780, 1170, 'triangle', 0.09); }
    rescue() { this.tone(0.2, 0.12, 660, 660, 'triangle'); this.tone(0.2, 0.2, 990, 990, 'triangle', 0.1); }
    lost() { this.tone(0.35, 0.5, 330, 110, 'sawtooth'); }
    oof() { this.tone(0.4, 0.2, 180, 70, 'square'); }
    // Bacon sizzle: looping hissing noise that crackles. Call every frame with whether it should be on.
    sizzle(on) {
        if (!this.ac) return;
        on = on && !this.muted;
        const t = this.ac.currentTime;
        if (on && !this.siz) {
            const src = this.ac.createBufferSource();
            src.buffer = this.noise;
            src.loop = true;
            const filter = this.ac.createBiquadFilter();
            filter.type = 'highpass';
            filter.frequency.value = 3200;
            const gain = this.ac.createGain();
            gain.gain.value = 0;
            src.connect(filter); filter.connect(gain); gain.connect(this.master);
            src.start();
            this.siz = { src, gain };
        } else if (!on && this.siz) {
            const { src, gain } = this.siz;
            gain.gain.setTargetAtTime(0, t, 0.08);
            src.stop(t + 0.5);
            this.siz = null;
        }
        if (this.siz) this.siz.gain.gain.setTargetAtTime(0.03 + Math.random() * Math.random() * 0.12, t, 0.02);
    }
    // Flamethrower roar: looping low noise. Call every frame with whether it should be on.
    flame(on) {
        if (!this.ac) return;
        on = on && !this.muted;
        const t = this.ac.currentTime;
        if (on && !this.roar) {
            const src = this.ac.createBufferSource();
            src.buffer = this.noise;
            src.loop = true;
            const filter = this.ac.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 900;
            const gain = this.ac.createGain();
            gain.gain.value = 0;
            src.connect(filter); filter.connect(gain); gain.connect(this.master);
            src.start();
            this.roar = { src, gain, filter };
        } else if (!on && this.roar) {
            this.roar.gain.gain.setTargetAtTime(0, t, 0.06);
            this.roar.src.stop(t + 0.4);
            this.roar = null;
        }
        if (this.roar) {
            this.roar.gain.gain.setTargetAtTime(0.32 + Math.random() * 0.12, t, 0.04);
            this.roar.filter.frequency.setTargetAtTime(700 + Math.random() * 500, t, 0.05);
        }
    }
    // A grabbed kid's yelp: two quick rising-then-falling notes, pitched per kid.
    yelp(kidIndex, vol = 0.16) {
        const base = 700 + (kidIndex % 5) * 80;
        this.tone(vol, 0.16, base, base * 1.5, 'triangle');
        this.tone(vol, 0.3, base * 1.5, base * 0.8, 'triangle', 0.15);
    }
}

// ---------------------------------------------------------------- game
class Game {
    constructor() {
        this.$ = id => document.getElementById(id);
        this.state = 'menu';
        this.mode = 'top';      // 'top' (top-down) or 'fps' (first person)
        this.fpsView = false;   // true while the first-person camera is in use
        this.hard = false;      // hard mode: the player's pellets hurt the kids too
        this.pitch = 0;
        this.time = 0;
        this.keys = {};
        this.mouse = new THREE.Vector2(0, 0.3);
        this.firing = false;
        this.fireBuffer = 0;
        this.sway = 0;       // first-person gun lag behind mouse movement
        this.kick = 0;       // first-person camera recoil
        this.hitT = 0;       // hit marker timer
        this.hitKill = false;
        this.aim = new THREE.Vector3(0, 0, -5);
        this.shake = 0;
        this.sound = new Sound();

        this.hogs = []; this.corpses = []; this.kids = []; this.pellets = [];
        this.particles = []; this.pickups = []; this.obstacles = []; this.queue = [];

        this.initRenderer();
        this.buildWorld();
        this.buildHud();
        this.player = { mesh: buildFarmer() };
        this.scene.add(this.player.mesh);
        // The farmer holds a pan of bacon between waves, in both views.
        this.heldPan = buildPan();
        this.heldPan.position.set(0.1, 1.2, 1.05);
        this.heldPan.scale.setScalar(0.8);
        this.player.mesh.userData.upper.add(this.heldPan);
        this.vmPan = buildPan();
        this.vmPan.position.set(-0.14, -0.02, -0.62);
        this.vmPan.rotation.set(0.25, Math.PI, 0);
        this.vmPan.scale.setScalar(0.3);
        this.vmPan.traverse(o => { o.castShadow = false; });
        this.viewModel.add(this.vmPan);
        this.heldPan.visible = this.vmPan.visible = false;
        this.panK = 0;
        this.tossed = [];
        this.bindInput();
        this.bindTouch();
        this.reset();

        this.last = performance.now();
        requestAnimationFrame(t => this.loop(t));
    }

    // ------------------------------------------------------------ setup
    initRenderer() {
        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.outputEncoding = THREE.sRGBEncoding;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.25;
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.$('gameContainer').appendChild(this.renderer.domElement);

        this.scene = new THREE.Scene();
        const night = new THREE.Color(0x0a1022).convertSRGBToLinear();
        this.scene.background = night;
        this.scene.fog = new THREE.FogExp2(night.getHex(), 0.03);

        this.camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.5, 120);
        this.camTarget = new THREE.Vector3(0, 0, 0);
        this.zoom = 1;
        this.raycaster = new THREE.Raycaster();
        this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

        window.addEventListener('resize', () => {
            this.camera.aspect = window.innerWidth / window.innerHeight;
            this.fitCamera();
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(window.innerWidth, window.innerHeight);
        });
    }

    buildWorld() {
        const scene = this.scene;

        // Lights: moon, sky bounce, campfire, flashlight, and one reusable flash.
        scene.add(new THREE.HemisphereLight(0x7f96d9, 0x1a2414, 0.9));
        const moon = new THREE.DirectionalLight(0x9db4ff, 0.85);
        moon.position.set(-14, 22, 8);
        moon.castShadow = true;
        moon.shadow.mapSize.set(2048, 2048);
        const sc = moon.shadow.camera;
        sc.left = -20; sc.right = 20; sc.top = 20; sc.bottom = -20; sc.near = 1; sc.far = 60;
        moon.shadow.bias = -0.0015;
        scene.add(moon);

        this.fireLight = new THREE.PointLight(0xff8a3c, 2.4, 20, 1.6);
        this.fireLight.position.set(0, 1.3, 0);
        scene.add(this.fireLight);

        this.torch = new THREE.SpotLight(0xfff0cf, 5, 26, 0.55, 0.55, 1);
        scene.add(this.torch, this.torch.target);

        this.flash = new THREE.PointLight(0xffd27a, 0, 14, 2);
        scene.add(this.flash);

        // Ground
        const ground = new THREE.Mesh(
            new THREE.PlaneGeometry(90, 90),
            new THREE.MeshStandardMaterial({ map: this.makeGroundTexture(), roughness: 1, metalness: 0 })
        );
        ground.rotation.x = -Math.PI / 2;
        ground.receiveShadow = true;
        scene.add(ground);

        // Campfire
        const fire = new THREE.Group();
        for (let i = 0; i < 9; i++) {
            const a = i / 9 * TAU;
            part(GEO.ico, mat(0x70747c), fire, Math.cos(a) * 0.75, 0.1, Math.sin(a) * 0.75, rand(0.3, 0.42), 0.26, 0.34).rotation.y = rand(0, 3);
        }
        for (let i = 0; i < 4; i++) {
            const log = part(GEO.cyl, mat(0x3a2718), fire, 0, 0.2, 0, 0.16, 1.1, 0.16);
            log.rotation.set(Math.PI / 2 - 0.35, i / 4 * TAU, 0, 'YXZ');
        }
        this.flames = [];
        const flameMats = [glow(0xff5a14, { transparent: true, opacity: 0.9 }), glow(0xff9a24, { transparent: true, opacity: 0.9 }), glow(0xffe07a, { transparent: true, opacity: 0.95 })];
        for (let i = 0; i < 3; i++) {
            const f = part(GEO.cone, flameMats[i], fire, 0, 0.5, 0, 0.6 - i * 0.16, 1.1 - i * 0.2, 0.6 - i * 0.16);
            f.castShadow = false;
            this.flames.push(f);
        }
        scene.add(fire);
        this.obstacles.push({ x: 0, z: 0, r: 0.85, bullets: false });

        // Tent
        const tent = new THREE.Group();
        const canvasMat = mat(0xc9603a);
        const shell = part(GEO.tent, canvasMat, tent, 0, 0.62, 0, 1.25, 2.6, 1.25);
        shell.rotation.set(Math.PI / 2, 0, 0);
        shell.rotation.z = Math.PI;
        part(GEO.box, mat(0x1b1410), tent, 0, 0.4, 1.31, 0.7, 0.8, 0.02);
        tent.position.set(4.6, 0, -4.4);
        tent.rotation.y = -0.8;
        scene.add(tent);
        this.obstacles.push({ x: 4.6, z: -4.4, r: 1.45, bullets: true });

        // Scattered cover
        const placed = [{ x: 0, z: 0, r: 4.2 }, { x: 4.6, z: -4.4, r: 2 }, { x: 0, z: 3.5, r: 1.5 }];
        const scatter = (count, build, r, bullets, minR, maxR) => {
            for (let i = 0; i < count; i++) {
                for (let tries = 0; tries < 40; tries++) {
                    const a = rand(0, TAU), d = rand(minR, maxR);
                    const x = Math.cos(a) * d, z = Math.sin(a) * d;
                    if (placed.some(p => Math.hypot(p.x - x, p.z - z) < p.r + r + 1.3)) continue;
                    const m = build();
                    m.position.set(x, 0, z);
                    m.rotation.y = rand(0, TAU);
                    scene.add(m);
                    placed.push({ x, z, r });
                    if (bullets !== null) {
                        this.obstacles.push({ x, z, r, bullets });
                    }
                    break;
                }
            }
        };
        scatter(2, buildCar, 1.3, true, 6, 10.5);
        scatter(4, buildTree, 0.4, true, 6, 11.5);
        scatter(4, buildHay, 0.75, true, 5, 11);
        scatter(4, buildCrate, 0.62, true, 5, 11);
        scatter(5, buildRock, 0.55, true, 5, 11.5);
        scatter(9, buildBush, 0.3, null, 5, 12.5);

        // Surrounding pine forest (instanced)
        const N = 150;
        const trunks = new THREE.InstancedMesh(GEO.cyl, mat(0x33261b), N);
        const lower = new THREE.InstancedMesh(GEO.cone, mat(0x1f4a30), N);
        const upper = new THREE.InstancedMesh(GEO.cone, mat(0x28573a), N);
        const d = new THREE.Object3D();
        for (let i = 0; i < N; i++) {
            const a = rand(0, TAU), dist = 14.2 + Math.pow(Math.random(), 1.6) * 16;
            const x = Math.cos(a) * dist, z = Math.sin(a) * dist;
            // Keep the trees nearest the camera short so they don't hide the clearing.
            const h = rand(4.5, 8) * (z > 9 ? 0.5 : 1);
            d.rotation.set(0, rand(0, TAU), 0);
            d.position.set(x, h * 0.15, z); d.scale.set(0.45, h * 0.3, 0.45); d.updateMatrix(); trunks.setMatrixAt(i, d.matrix);
            d.position.set(x, h * 0.5, z); d.scale.set(h * 0.5, h * 0.62, h * 0.5); d.updateMatrix(); lower.setMatrixAt(i, d.matrix);
            d.position.set(x, h * 0.8, z); d.scale.set(h * 0.34, h * 0.48, h * 0.34); d.updateMatrix(); upper.setMatrixAt(i, d.matrix);
        }
        for (const m of [trunks, lower, upper]) { m.castShadow = true; scene.add(m); }

        // Fireflies
        const count = 46, pos = new Float32Array(count * 3);
        this.fireflySeeds = [];
        for (let i = 0; i < count; i++) {
            const a = rand(0, TAU), dist = rand(3, 15);
            this.fireflySeeds.push({ x: Math.cos(a) * dist, z: Math.sin(a) * dist, y: rand(0.5, 2.6), p: rand(0, TAU), s: rand(0.3, 0.9) });
        }
        const ffGeo = new THREE.BufferGeometry();
        ffGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        const dotCanvas = document.createElement('canvas');
        dotCanvas.width = dotCanvas.height = 32;
        const dc = dotCanvas.getContext('2d'), dg = dc.createRadialGradient(16, 16, 0, 16, 16, 16);
        dg.addColorStop(0, 'rgba(255,255,255,1)');
        dg.addColorStop(0.35, 'rgba(255,255,255,0.5)');
        dg.addColorStop(1, 'rgba(255,255,255,0)');
        dc.fillStyle = dg;
        dc.fillRect(0, 0, 32, 32);
        this.fireflies = new THREE.Points(ffGeo, new THREE.PointsMaterial({
            map: new THREE.CanvasTexture(dotCanvas), color: 0xc8f060, size: 0.2, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false
        }));
        scene.add(this.fireflies);

        // Sky, only visible in first person
        const starPos = new Float32Array(500 * 3);
        for (let i = 0; i < 500; i++) {
            const a = rand(0, TAU), e = Math.asin(rand(0.08, 1));
            starPos[i * 3] = Math.cos(a) * Math.cos(e) * 95;
            starPos[i * 3 + 1] = Math.sin(e) * 95;
            starPos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 95;
        }
        const starGeo = new THREE.BufferGeometry();
        starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
        scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xdfe6ff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 })));
        const moonBall = new THREE.Mesh(GEO.sphere, glow(0xe6ecff));
        moonBall.position.set(-14, 22, 8).normalize().multiplyScalar(92);
        moonBall.scale.setScalar(9);
        scene.add(moonBall);

        // First-person shotgun, attached to the camera
        scene.add(this.camera);
        const vm = new THREE.Group();
        this.vmGun = new THREE.Group();   // holder; the current weapon model is swapped in by setGun
        this.vmGun.position.z = -0.22;
        this.vmGun.rotation.y = Math.PI;
        this.vmGun.scale.setScalar(0.6);
        vm.add(this.vmGun);
        part(GEO.sphere, mat(0xe8b48a), vm, -0.01, -0.065, -0.44, 0.085, 0.06, 0.11).castShadow = false;
        const sleeve = part(GEO.limb, mat(0xb3402f), vm, -0.03, -0.08, -0.42, 0.065, 0.45, 0.065);
        sleeve.rotation.set(0.5, 0, -1.0);
        sleeve.castShadow = false;
        vm.visible = false;
        this.camera.add(vm);
        this.viewModel = vm;

        // Aim reticle
        this.reticle = new THREE.Mesh(
            new THREE.RingGeometry(0.3, 0.38, 28),
            new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.75, depthTest: false, fog: false })
        );
        this.reticle.rotation.x = -Math.PI / 2;
        this.reticle.renderOrder = 5;
        this.reticle.visible = false;
        scene.add(this.reticle);

        this.pelletGeo = new THREE.BoxGeometry(0.05, 0.05, 0.9);
        this.tracerMats = TRACER_COLORS.map(c => glow(c));
        this.flameMats = [0xfff0a0, 0xffa030, 0xe2401a, 0x7a2a1a].map(c => glow(c, { transparent: true, opacity: 0.85 }));
        this.particleMats = {
            blood: mat(0x8f1d1d), dust: mat(0x8d7c5c), spark: glow(0xffd27a), brass: mat(0xd9b24a, { roughness: 0.4, metalness: 0.7 }), ember: glow(0xff8a3c), smoke: mat(0x555555)
        };
    }

    makeGroundTexture() {
        const S = 1024, c = document.createElement('canvas');
        c.width = c.height = S;
        const g = c.getContext('2d');
        g.fillStyle = '#2f5230';
        g.fillRect(0, 0, S, S);
        const blot = (n, colors, rMin, rMax, alpha, area) => {
            for (let i = 0; i < n; i++) {
                const a = rand(0, TAU), d = Math.sqrt(Math.random()) * area;
                g.globalAlpha = alpha;
                g.fillStyle = pick(colors);
                g.beginPath();
                g.ellipse(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, rand(rMin, rMax), rand(rMin, rMax), rand(0, 3), 0, TAU);
                g.fill();
            }
        };
        blot(900, ['#28482a', '#37603a', '#3f6b3c', '#254226'], 6, 30, 0.35, S * 0.7);
        blot(160, ['#5b4a31', '#4f432c'], 4, 16, 0.3, S * 0.2);
        // Trampled dirt around the fire
        const px = S / 90;
        const grad = g.createRadialGradient(S / 2, S / 2, px * 0.5, S / 2, S / 2, px * 5.2);
        grad.addColorStop(0, 'rgba(94,72,46,0.95)');
        grad.addColorStop(0.6, 'rgba(86,70,44,0.6)');
        grad.addColorStop(1, 'rgba(86,70,44,0)');
        g.globalAlpha = 1;
        g.fillStyle = grad;
        g.fillRect(0, 0, S, S);
        blot(5000, ['#4c7a45', '#20391f', '#5a8a4c'], 0.6, 1.6, 0.5, S * 0.7);
        const tex = new THREE.CanvasTexture(c);
        tex.encoding = THREE.sRGBEncoding;
        tex.anisotropy = 8;
        return tex;
    }

    buildHud() {
        const kids = this.$('kids'), shells = this.$('shells');
        this.kidIcons = []; this.shellIcons = [];
        for (let i = 0; i < 5; i++) {
            const s = document.createElement('span');
            s.textContent = isGirl(i) ? '👧' : '👦';
            kids.appendChild(s);
            this.kidIcons.push(s);
        }
        this.$('startBtn').addEventListener('click', () => this.start('top'));
        this.$('startFpsBtn').addEventListener('click', () => this.start('fps'));
        this.$('restartBtn').addEventListener('click', () => this.start(this.mode));
        this.$('menuBtn').addEventListener('click', () => this.toMenu());
        this.$('pauseScreen').addEventListener('click', () => this.togglePause());
        this.mapCtx = this.$('minimap').getContext('2d');
    }

    bindInput() {
        window.addEventListener('keydown', e => {
            if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
            if (e.repeat) return;
            this.keys[e.code] = true;
            if (e.code === 'Space') this.fireBuffer = 0.25;
            if (e.code === 'KeyR') this.reload();
            if (this.state === 'playing') {
                if (/^Digit[1-9]$/.test(e.code)) this.equip(+e.code.slice(5) - 1);
                if (e.code === 'KeyQ') this.cycleGun(-1);
                if (e.code === 'KeyE') this.cycleGun(1);
            }
            if (e.code === 'KeyP' || e.code === 'Escape') this.togglePause();
            if (e.code === 'KeyM') this.sound.muted = !this.sound.muted;
            if (e.code === 'Enter' && (this.state === 'menu' || this.state === 'over')) this.start(this.mode);
        });
        window.addEventListener('keyup', e => { this.keys[e.code] = false; });
        window.addEventListener('blur', () => { this.keys = {}; this.firing = false; });
        window.addEventListener('mousemove', e => {
            this.mouse.set(e.clientX / window.innerWidth * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
            if (this.fpsView && this.state === 'playing' && this.player.stun <= 0) {
                this.sway = clamp(this.sway + (e.movementX || 0) * 0.0005, -0.12, 0.12);
                this.player.rot -= (e.movementX || 0) * 0.0023;
                this.pitch = clamp(this.pitch - (e.movementY || 0) * 0.0023, -1.15, 1.15);
            }
        });
        document.addEventListener('pointerlockchange', () => {
            // Esc releases the mouse in first person: treat that as pause.
            if (!document.pointerLockElement && this.fpsView && this.state === 'playing') this.togglePause();
        });
        const el = this.$('gameContainer');
        el.addEventListener('mousedown', e => {
            if (e.button !== 0) return;
            this.setTouch(false);   // touches on the playfield never produce mouse events, so this is a real mouse
            if (this.fpsView && this.state === 'playing' && !document.pointerLockElement) this.lockPointer();
            this.firing = true;
            this.fireBuffer = 0.25;   // remember the click briefly so it can interrupt a reload or land right after the cooldown
        });
        window.addEventListener('mouseup', () => { this.firing = false; });
        el.addEventListener('contextmenu', e => e.preventDefault());
        let lastWheel = 0;
        window.addEventListener('wheel', e => {
            if (performance.now() - lastWheel < 140 || !e.deltaY) return;
            lastWheel = performance.now();
            this.cycleGun(e.deltaY > 0 ? 1 : -1);
        }, { passive: true });
    }

    // ------------------------------------------------------------ touch
    setTouch(on) {
        if (this.touch === on) return;
        this.touch = on;
        document.body.classList.toggle('touch', on);
        this.fitCamera();
    }

    // Two thumbs: the left one is a floating move stick. The right one is an aim-and-fire stick in the
    // top-down view one finger shoots and two fingers move; first person gets a look pad plus FIRE button.
    bindTouch() {
        const R = 46;
        this.touch = false;
        this.moveStick = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
        this.aimStick = { id: null, ox: 0, oy: 0, x: 0, y: 0, moved: false };
        this.looks = new Map();   // finger id -> last position, for first-person look
        this.fireId = null;
        this.zoomStep = 0;
        const el = this.$('gameContainer'), fire = this.$('fireBtn');
        const aimAt = (x, y) => this.mouse.set(x / window.innerWidth * 2 - 1, -(y / window.innerHeight) * 2 + 1);
        // Top-down: one finger shoots where it touches, two fingers together drag the farmer around.
        this.fingers = new Map();
        this.twoMove = false;
        let fireTimer = 0;
        const centre = () => {
            let x = 0, y = 0;
            for (const f of this.fingers.values()) { x += f.x; y += f.y; }
            return { x: x / this.fingers.size, y: y / this.fingers.size };
        };
        const topBegin = (id, x, y) => {
            this.fingers.set(id, { x, y });
            if (this.fingers.size >= 2) {
                clearTimeout(fireTimer);
                this.firing = false; this.aimStick.id = null; this.twoMove = true;
                const c = centre();
                Object.assign(this.moveStick, { id: 'two', ox: c.x, oy: c.y, x: 0, y: 0 });
            } else if (!this.twoMove) {
                this.aimStick.id = id;
                aimAt(x, y);
                // Wait a moment before firing, in case a second finger is about to land.
                clearTimeout(fireTimer);
                fireTimer = setTimeout(() => { if (this.aimStick.id === id && this.state === 'playing') this.firing = true; }, 90);
            }
        };
        const topEnd = id => {
            if (!this.fingers.delete(id)) return;
            if (this.twoMove) {
                if (this.fingers.size < 2) Object.assign(this.moveStick, { id: null, x: 0, y: 0 });
                if (this.fingers.size === 0) this.twoMove = false;
            } else if (this.aimStick.id === id) {
                clearTimeout(fireTimer);
                if (!this.firing) this.fireBuffer = 0.25;   // a quick tap: one shot
                this.firing = false; this.aimStick.id = null;
            }
        };
        const begin = (e, onFire) => {
            if (e.cancelable) e.preventDefault();
            this.setTouch(true);
            if (this.state !== 'playing') return;
            for (const t of e.changedTouches) {
                const id = t.identifier, x = t.clientX, y = t.clientY;
                if (onFire) {
                    this.fireId = id; this.firing = true; this.fireBuffer = 0.25;
                    this.looks.set(id, { x, y });
                    fire.classList.add('on');
                } else if (!this.fpsView) {
                    topBegin(id, x, y);
                } else if (this.moveStick.id === null && x < window.innerWidth / 2) {
                    Object.assign(this.moveStick, { id, ox: x, oy: y, x: 0, y: 0 });
                } else {
                    this.looks.set(id, { x, y });
                }
            }
            this.drawSticks();
        };
        el.addEventListener('touchstart', e => begin(e, false), { passive: false });
        fire.addEventListener('touchstart', e => begin(e, true), { passive: false });
        window.addEventListener('touchstart', () => this.setTouch(true), { passive: true, capture: true });
        window.addEventListener('touchmove', e => {
            for (const t of e.changedTouches) {
                const id = t.identifier;
                if (this.aimStick.id === id) aimAt(t.clientX, t.clientY);
                const f = this.fingers.get(id);
                if (f) { f.x = t.clientX; f.y = t.clientY; }
                const two = f && this.moveStick.id === 'two' && this.fingers.size >= 2;
                const c = two ? centre() : { x: t.clientX, y: t.clientY };
                for (const s of [this.moveStick]) {
                    if (s.id !== id && !two) continue;
                    let dx = c.x - s.ox, dy = c.y - s.oy;
                    const d = Math.hypot(dx, dy);
                    if (d > R) {   // drag the stick's centre along so the thumb never runs off it
                        s.ox += dx * (1 - R / d); s.oy += dy * (1 - R / d);
                        dx *= R / d; dy *= R / d;
                    }
                    s.x = dx / R; s.y = dy / R;
                }
                const l = this.looks.get(id);
                if (l) {
                    if (this.fpsView && this.state === 'playing' && this.player.stun <= 0) {
                        const mx = t.clientX - l.x, my = t.clientY - l.y;
                        this.sway = clamp(this.sway + mx * 0.001, -0.12, 0.12);
                        this.player.rot -= mx * 0.0058;
                        this.pitch = clamp(this.pitch - my * 0.0045, -1.15, 1.15);
                    }
                    l.x = t.clientX; l.y = t.clientY;
                }
            }
            this.drawSticks();
        }, { passive: true });
        const end = e => {
            for (const t of e.changedTouches) {
                const id = t.identifier;
                if (this.moveStick.id === id) Object.assign(this.moveStick, { id: null, x: 0, y: 0 });
                topEnd(id);
                this.looks.delete(id);
                if (this.fireId === id) { this.fireId = null; this.firing = false; fire.classList.remove('on'); }
            }
            this.drawSticks();
        };
        window.addEventListener('touchend', end);
        window.addEventListener('touchcancel', end);
        const tap = (name, fn) => this.$(name).addEventListener('pointerdown', e => { e.preventDefault(); fn(); });
        tap('pauseBtn', () => this.togglePause());
        tap('reloadBtn', () => { if (this.state === 'playing') this.reload(); });
        tap('swapBtn', () => { if (this.state === 'playing') this.cycleGun(1); });
        tap('zoomBtn', () => { this.zoomStep = (this.zoomStep + 1) % 3; });
        if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) this.setTouch(true);
    }

    drawSticks() {
        for (const [name, s] of [['stickL', this.moveStick]]) {
            const el = this.$(name), on = s.id !== null;
            el.classList.toggle('on', on);
            el.style.left = on ? (s.ox - 46) + 'px' : '';
            el.style.top = on ? (s.oy - 46) + 'px' : '';
            el.style.right = el.style.bottom = on ? 'auto' : '';
            el.lastElementChild.style.transform = on ? `translate(${s.x * 30}px, ${s.y * 30}px)` : '';
        }
    }

    // Narrow (portrait) screens need a wider lens in first person and a higher camera top-down.
    fitCamera() {
        const aspect = window.innerWidth / window.innerHeight;
        this.camera.fov = this.fpsView ? (aspect < 1 ? 95 : 72) : 46;
        this.camera.updateProjectionMatrix();
    }

    // ------------------------------------------------------------ flow
    reset() {
        this.fingers.clear(); this.twoMove = false; this.aimStick.id = null;
        Object.assign(this.moveStick, { id: null, x: 0, y: 0 });
        for (const h of this.hogs) this.scene.remove(h.mesh);
        for (const c of this.corpses) this.scene.remove(c.mesh);
        for (const k of this.kids) { this.scene.remove(k.mesh); if (k.bubble) k.bubble.remove(); }
        for (const p of this.pellets) this.scene.remove(p.mesh);
        for (const p of this.pickups) this.scene.remove(p.mesh);
        for (const p of this.particles) this.scene.remove(p.mesh);
        for (const q of this.tossed) this.scene.remove(q.mesh);
        this.tossed = [];
        this.hogs = []; this.corpses = []; this.kids = []; this.pellets = []; this.pickups = []; this.particles = []; this.queue = [];

        // Two of the five kids are vegetarian for the whole game; the rest love bacon.
        const vegOne = Math.floor(Math.random() * 5), vegTwo = (vegOne + 1 + Math.floor(Math.random() * 4)) % 5;
        for (let i = 0; i < 5; i++) {
            const a = i / 5 * TAU + 0.6;
            const kid = {
                veg: i === vegOne || i === vegTwo,
                i, mesh: buildKid(i), hx: Math.cos(a) * 2.4, hz: Math.sin(a) * 2.4,
                state: 'idle', gone: false, hp: KID_HP, hurt: 0, rot: 0, safe: 0, phase: rand(0, TAU), moving: 0, scared: 0, helpT: 0, arghT: rand(0.2, 1.2), bubble: null, bubbleT: 0
            };
            kid.x = kid.hx; kid.z = kid.hz;
            kid.rot = Math.atan2(-kid.x, -kid.z);
            this.scene.add(kid.mesh);
            this.kids.push(kid);
        }
        Object.assign(this.player, {
            x: 0, z: 3.6, rot: Math.PI, kx: 0, kz: 0, stun: 0, cooldown: 0, shells: 0,
            reloading: false, reloadT: 0, rapid: 0, walk: 0, recoil: 0, moving: false,
            gun: -1, level: 1, gunKills: 0, bloom: 0, flashT: 0, dip: 0, flameT: 0
        });
        this.arsenal = WEAPONS.map(w => ({ unlocked: false, level: 1, kills: 0, shells: w.mag }));
        this.setGun(0, 1);
        this.score = 0; this.combo = 0; this.comboT = 0;
        this.wave = 0; this.intermission = 1.6; this.spawnT = 0; this.gruntT = 3;
        this.cooking = false; this.baconT = 0;
        this.overFire = 0;       // 0..1, how far the pan is held out over the flames
        this.syncMeshes(0);
        this.updateHud();
    }

    start(mode) {
        this.sound.unlock();
        this.mode = mode === 'fps' ? 'fps' : 'top';
        this.hard = this.$('hardToggle').checked;
        this.reset();
        this.state = 'playing';
        this.pitch = -0.05;
        this.$('startScreen').classList.add('hidden');
        this.$('gameOverScreen').classList.add('hidden');
        this.$('hud').style.display = 'block';
        this.applyView(this.mode === 'fps');
        if (this.fpsView) this.lockPointer();
        if (this.touch) {
            // Phones: go fullscreen where the browser allows it, to get the address bar out of the way.
            const root = document.documentElement;
            try {
                const r = !document.fullscreenElement && root.requestFullscreen && root.requestFullscreen();
                if (r && r.catch) r.catch(() => {});
            } catch (e) { /* not allowed here; play in the page */ }
        }
    }

    toMenu() {
        this.reset();
        this.state = 'menu';
        this.$('gameOverScreen').classList.add('hidden');
        this.$('startScreen').classList.remove('hidden');
        this.$('hud').style.display = 'none';
        this.applyView(false);
    }

    // Switch everything that differs between the top-down and first-person views.
    applyView(fps) {
        this.fpsView = fps;
        this.player.mesh.visible = !fps;
        this.viewModel.visible = fps;
        this.reticle.visible = !fps && this.state === 'playing';
        this.$('crosshair').style.display = fps ? 'block' : 'none';
        this.$('minimap').style.display = fps ? 'block' : 'none';
        document.body.classList.toggle('fps', fps);
        this.camera.near = fps ? 0.06 : 0.5;
        this.fitCamera();
    }

    lockPointer() {
        const el = this.renderer.domElement;
        if (this.touch || !el.requestPointerLock) return;
        try {
            const r = el.requestPointerLock();
            if (r && r.catch) r.catch(() => {});
        } catch (e) { /* the browser refused; mouse look still works until the cursor hits the edge */ }
    }

    bestKey() { return (this.mode === 'fps' ? 'hogInvadersBestFps' : 'hogInvadersBest') + (this.hard ? 'Hard' : ''); }

    togglePause() {
        if (this.state === 'playing') this.state = 'paused';
        else if (this.state === 'paused') this.state = 'playing';
        else return;
        this.firing = false;
        if (this.state === 'paused') { this.sound.sizzle(false); this.sound.flame(false); }
        this.$('pauseScreen').classList.toggle('hidden', this.state !== 'paused');
        if (this.fpsView) {
            if (this.state === 'playing') this.lockPointer();
            else if (document.pointerLockElement) document.exitPointerLock();
        }
    }

    gameOver() {
        this.state = 'over';
        this.firing = false;
        this.reticle.visible = false;
        if (document.pointerLockElement) document.exitPointerLock();
        let best = 0;
        try { best = +localStorage.getItem(this.bestKey()) || 0; } catch (e) { /* storage unavailable */ }
        const isBest = this.score > best;
        if (isBest) {
            best = this.score;
            try { localStorage.setItem(this.bestKey(), best); } catch (e) { /* storage unavailable */ }
        }
        this.best = best;
        this.$('finalScore').textContent = this.score;
        this.$('finalWave').textContent = this.wave;
        this.$('bestScore').textContent = this.best;
        this.$('newBest').textContent = isBest && this.score > 0 ? 'NEW BEST!' : '';
        this.$('banner').classList.remove('show');
        setTimeout(() => { if (this.state === 'over') this.$('gameOverScreen').classList.remove('hidden'); }, 900);
    }

    nextWave() {
        this.wave++;
        const n = this.wave, q = [];
        for (let i = 0; i < 5 + n * 2; i++) q.push('hog');
        if (n >= 2) for (let i = 0; i < Math.floor(1 + (n - 1) * 1.5); i++) q.push('piglet');
        if (n >= 3) for (let i = 0; i < Math.floor(n / 3) + (n >= 6 ? 1 : 0); i++) q.push('boar');
        for (let i = q.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [q[i], q[j]] = [q[j], q[i]];
        }
        this.queue = q;
        this.spawnT = 0.8;
        // A better gun every wave; past the end of the list the last gun starts at a higher level.
        // The new gun is equipped automatically; earlier ones stay available to switch back to.
        const last = WEAPONS.length - 1;
        this.stashGun();
        if (n - 1 <= last) this.setGun(n - 1, 1);
        else this.setGun(last, Math.max(this.arsenal[last].level, clamp(n - last, 1, MAX_GUN_LEVEL)));
        const gun = WEAPONS[this.player.gun].name;
        this.banner('Wave ' + n, n === 1 ? 'Here they come' : n - 1 <= last ? 'New gun: ' + gun : gun + ' level ' + this.player.level);
    }

    banner(title, sub) {
        const b = this.$('banner');
        b.innerHTML = '';
        b.appendChild(document.createTextNode(title));
        if (sub) {
            const s = document.createElement('small');
            s.textContent = sub;
            b.appendChild(s);
        }
        b.classList.add('show');
        clearTimeout(this.bannerTimer);
        this.bannerTimer = setTimeout(() => b.classList.remove('show'), 2200);
    }

    floatText(text, x, y, z, cls) {
        const v = new THREE.Vector3(x, y, z);
        if (this.fpsView) {
            const p = this.player;
            if (Math.hypot(x - p.x, z - p.z) < 1.3) {
                // Text about the player themselves: show it just above the crosshair.
                v.set(0, 0.25, 0);
            } else {
                if (v.clone().applyMatrix4(this.camera.matrixWorldInverse).z > 0) return; // behind us
                v.project(this.camera);
            }
        } else {
            v.project(this.camera);
        }
        if (v.z > 1) return;
        const el = document.createElement('div');
        el.className = 'float ' + (cls || '');
        el.textContent = text;
        el.style.left = clamp((v.x + 1) / 2 * window.innerWidth, 40, window.innerWidth - 40) + 'px';
        el.style.top = clamp((1 - v.y) / 2 * window.innerHeight, 70, window.innerHeight - 40) + 'px';
        document.body.appendChild(el);
        el.addEventListener('animationend', () => el.remove());
    }

    // ------------------------------------------------------------ spawning
    spawnHog(type) {
        const cfg = HOG_TYPES[type];
        const a = rand(0, TAU);
        const speedUp = 1 + Math.min(this.wave - 1, 12) * 0.035;
        const h = {
            type, cfg, mesh: buildHog(type),
            x: Math.cos(a) * SPAWN_R, z: Math.sin(a) * SPAWN_R,
            r: 0.5 * cfg.scale, hp: cfg.hp * (1 + Math.min(this.wave - 1, 12) * 0.15), speed: cfg.speed * speedUp * rand(0.9, 1.1),
            kx: 0, kz: 0, stagger: 0, punch: 0, hitCd: 0, retarget: 0, target: null, carrying: null,
            phase: rand(0, TAU), zigF: rand(1.5, 3), side: Math.random() < 0.5 ? -1 : 1
        };
        h.rot = Math.atan2(-h.x, -h.z);
        this.hogs.push(h);
        this.scene.add(h.mesh);
    }

    spawnPickup(type, x, z) {
        const g = new THREE.Group();
        if (type === 'rapid') {
            part(GEO.box, mat(0xd8372c), g, 0, 0, 0, 0.6, 0.4, 0.42);
            for (let i = 0; i < 3; i++) part(GEO.cyl, mat(0xd9b24a, { metalness: 0.6, roughness: 0.4 }), g, -0.18 + i * 0.18, 0.26, 0, 0.13, 0.14, 0.13);
        } else {
            for (let i = 0; i < 3; i++) part(GEO.cyl, mat(0xc62f2f), g, -0.16 + i * 0.16, 0, 0, 0.15, 0.62, 0.15);
            part(GEO.box, mat(0x2a2a2a), g, 0, 0, 0, 0.52, 0.1, 0.18);
            part(GEO.sphere, glow(0xffe07a), g, 0, 0.42, 0, 0.12);
        }
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 24), glow(type === 'rapid' ? 0xffb347 : 0xff5a4a, { transparent: true, opacity: 0.7 }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = -0.82;
        g.add(ring);
        g.position.set(x, 0.9, z);
        this.scene.add(g);
        this.pickups.push({ type, x, z, t: 0, mesh: g });
    }

    burst(x, y, z, n, kind, speed, life, size, dirX, dirZ) {
        if (this.particles.length > 320) return;
        for (let i = 0; i < n; i++) {
            const m = new THREE.Mesh(GEO.box, this.particleMats[kind]);
            const s = size * rand(0.6, 1.3);
            m.scale.setScalar(s);
            m.position.set(x, y, z);
            m.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
            this.scene.add(m);
            const a = rand(0, TAU), v = rand(0.3, 1) * speed;
            this.particles.push({
                mesh: m, s, life: life * rand(0.6, 1.2), t: 0,
                vx: Math.cos(a) * v + (dirX || 0) * speed, vz: Math.sin(a) * v + (dirZ || 0) * speed,
                vy: kind === 'ember' || kind === 'smoke' ? rand(1, 2.4) : rand(1.5, 4.5) * (speed / 4),
                g: kind === 'ember' || kind === 'smoke' ? 0.6 : -13
            });
        }
    }

    // ------------------------------------------------------------ player
    // Current weapon with the level bonuses applied.
    gunStats() {
        const p = this.player, w = WEAPONS[p.gun], up = p.level - 1;
        return {
            w,
            dmg: w.dmg * (1 + 0.18 * up),
            blastDmg: w.blast ? w.blast.dmg * (1 + 0.18 * up) : 0,
            cd: w.cd * (1 - 0.07 * up),
            pellets: w.pellets + (w.pellets > 1 ? up : 0),
            reloadMul: 1 + 0.15 * up
        };
    }

    // Unlock a gun at the given level with a full magazine, and equip it.
    setGun(index, level) {
        const a = this.arsenal[index];
        a.unlocked = true;
        a.level = level;
        a.kills = level > 1 ? LEVEL_KILLS[level - 2] : 0;
        a.shells = WEAPONS[index].mag;
        this.equip(index, false);
    }

    // Remember the equipped gun's level, kills and ammo so it can be picked up again later.
    stashGun() {
        const p = this.player, a = this.arsenal[p.gun];
        if (a) { a.level = p.level; a.kills = p.gunKills; a.shells = p.shells; }
    }

    // Step to the next or previous unlocked gun.
    cycleGun(dir) {
        const owned = this.arsenal.map((a, i) => a.unlocked ? i : -1).filter(i => i >= 0);
        if (owned.length < 2 || this.state !== 'playing') return;
        const at = owned.indexOf(this.player.gun);
        this.equip(owned[(at + dir + owned.length) % owned.length]);
    }

    // Switch to an unlocked gun. Each gun keeps its own level and whatever was left in its magazine.
    equip(index, stash = true) {
        const p = this.player, a = this.arsenal[index], w = WEAPONS[index];
        if (!a || !a.unlocked || (stash && index === p.gun)) return;
        if (stash) {
            this.stashGun();
            this.sound.click();
        }
        p.gun = index;
        p.level = a.level;
        p.gunKills = a.kills;
        p.shells = a.shells;
        p.reloading = false;
        p.bloom = 0;
        p.cooldown = Math.max(p.cooldown, 0.25);
        const slots = this.$('gunSlots');
        slots.innerHTML = '';
        this.arsenal.forEach((g, i) => {
            if (!g.unlocked) return;
            const el = document.createElement('span');
            el.textContent = i + 1;
            if (i === index) el.className = 'on';
            slots.appendChild(el);
        });
        // Swap the models
        const holders = [p.mesh.userData.gun, this.vmGun];
        this.gunFlashes = [];
        holders.forEach((h, i) => {
            while (h.children.length) h.remove(h.children[0]);
            const g = buildGun(w.look, i === 0 ? 2 : 1);
            if (i === 0) g.scale.setScalar(1.35);
            if (i === 1) g.traverse(o => { o.castShadow = false; });
            h.add(g);
            this.gunFlashes.push(g.userData.flash);
        });
        // Ammo display: icons for small magazines, a number for big ones
        const box = this.$('shells');
        box.innerHTML = '';
        this.shellIcons = [];
        if (w.mag <= 10) {
            for (let i = 0; i < w.mag; i++) {
                const el = document.createElement('div');
                el.className = 'shell';
                box.appendChild(el);
                this.shellIcons.push(el);
            }
        }
        this.$('ammoCount').style.display = w.mag <= 10 ? 'none' : 'block';
        this.$('gunName').textContent = w.name;
    }

    reload() {
        const p = this.player, s = this.gunStats(), w = s.w;
        if (this.state !== 'playing' || p.reloading || p.shells >= w.mag) return;
        p.reloading = true;
        p.reloadT = (w.shellTime ? w.shellTime + 0.18 : w.magTime) / s.reloadMul;
        this.sound.click();
    }

    shoot() {
        const p = this.player, s = this.gunStats(), w = s.w;
        const rapid = p.rapid > 0;
        if (!rapid && p.shells <= 0) {
            if (this.fireBuffer > 0) this.sound.click();
            this.reload();
            return;
        }
        p.reloading = false;
        this.fireBuffer = 0;
        if (!rapid) p.shells--;
        p.cooldown = s.cd * (rapid ? 0.45 : 1);
        p.recoil = clamp(0.35 + w.kick * 0.65, 0, 1.5);
        p.flashT = 0.05;
        this.kick += w.kick * 0.035;
        this.shake = Math.max(this.shake, 0.08 + 0.15 * w.kick);
        const fx = Math.sin(p.rot), fz = Math.cos(p.rot);
        // Recoil shoves the farmer back a little.
        p.kx -= fx * w.kick * 0.8; p.kz -= fz * w.kick * 0.8;
        const mx = p.x + fx * 1.15, mz = p.z + fz * 1.15;
        this.flash.color.setHex(w.flame ? 0xff7a2a : 0xffd27a);
        this.flash.position.set(mx, 1.2, mz);
        this.flash.intensity = 3 + w.kick * 4;
        this.flash.distance = 14;
        if (w.kick > 0.5) {
            this.burst(mx, 1.1, mz, 4, 'spark', 5, 0.18, 0.09, fx, fz);
            this.burst(mx, 1.1, mz, 2, 'smoke', 0.6, 0.6, 0.16);
        }
        // Eject a casing to the right
        if (!w.flame) this.burst(p.x - fz * 0.35 + fx * 0.5, 1.2, p.z + fx * 0.35 + fz * 0.5, 1, 'brass', 2.2, 0.9, 0.07, -fz * 0.8, fx * 0.8);

        const y = this.fpsView ? 1.3 : 1.0;
        for (let i = 0; i < s.pellets; i++) {
            const a = p.rot + (i - (s.pellets - 1) / 2) * w.fan + rand(-1, 1) * (w.jitter + p.bloom);
            let mesh;
            if (w.flame) {
                mesh = new THREE.Mesh(GEO.ico, this.flameMats[0]);
                mesh.scale.setScalar(0.25);
            } else if (w.blast) {
                mesh = new THREE.Mesh(GEO.sphere, mat(0x3d4a2c));
                mesh.scale.setScalar(0.28);
            } else {
                mesh = new THREE.Mesh(this.pelletGeo, this.tracerMats[p.level - 1]);
                const thick = 0.8 + w.dmg * 0.12;
                mesh.scale.set(thick, thick, 0.7 + w.speed / 50);
            }
            mesh.rotation.y = a;
            this.scene.add(mesh);
            this.pellets.push({
                x: p.x + fx * 0.3, z: p.z + fz * 0.3, y, dx: Math.sin(a), dz: Math.cos(a),
                left: w.range, speed: w.speed * rand(0.93, 1.07), dmg: s.dmg, pierce: w.pierce, knock: w.knock,
                blast: w.blast ? { r: w.blast.r, dmg: s.blastDmg } : null, hit: [], mesh,
                flame: !!w.flame, range: w.range, burnDps: 2.2 * (1 + 0.18 * (p.level - 1))
            });
        }
        p.bloom = Math.min(0.09, p.bloom + w.bloom);
        if (w.flame) p.flameT = 0.15;   // keeps the roar going while the trigger is held
        else this.sound.shot(w.snd);
        if (w.pump && !rapid && p.shells > 0) setTimeout(() => this.sound.pump(), 160);
    }

    updatePlayer(dt) {
        const p = this.player, k = this.keys;
        let ix = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
        let iz = (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0);
        ix += this.moveStick.x; iz += this.moveStick.y;   // touch stick, analog
        const len = Math.hypot(ix, iz);
        p.stun = Math.max(0, p.stun - dt);
        p.moving = len > 0.12 && p.stun <= 0 && !this.cooking;   // the game moves the farmer while he cooks
        if (p.moving) {
            if (this.fpsView) {
                // Move relative to where we are looking: W forward, D strafe right.
                const fx = Math.sin(p.rot), fz = Math.cos(p.rot);
                const wx = -fz * ix - fx * iz, wz = fx * ix - fz * iz;
                ix = wx; iz = wz;
            }
            const speed = (p.reloading ? 5.2 : 6.2) * (this.fpsView ? 0.9 : 1) * Math.min(1, len);
            p.x += ix / len * speed * dt;
            p.z += iz / len * speed * dt;
            p.walk += dt * 13;
        }
        // Bacon time: the game takes over, walks the farmer to a spot beside the campfire and faces him at it.
        // The player gets control back when the hogs arrive (stopCooking).
        let atFire = false;
        if (this.cooking) {
            if (p.stun <= 0) {
                const dx = COOK_SPOT.x - p.x, dz = COOK_SPOT.z - p.z, d = Math.hypot(dx, dz);
                atFire = d < 0.15;
                if (!atFire) {
                    const step = Math.min(5.5 * dt, d);
                    p.x += dx / d * step; p.z += dz / d * step;
                    p.walk += dt * 13;
                    p.moving = true;
                }
                // Top-down: keep facing the fire. First person: turn and look down at it on the way, then look freely.
                if (!this.fpsView || !atFire) {
                    const face = d > 0.6 ? Math.atan2(dx, dz) : Math.atan2(-p.x, -p.z);
                    p.rot = angleLerp(p.rot, face, Math.min(1, dt * 9));
                    if (this.fpsView) this.pitch += (-0.5 - this.pitch) * Math.min(1, dt * 4);
                }
            }
        }
        this.overFire += ((atFire ? 1 : 0) - this.overFire) * Math.min(1, dt * 8);
        p.x += p.kx * dt; p.z += p.kz * dt;
        const decay = Math.exp(-6 * dt);
        p.kx *= decay; p.kz *= decay;
        const d = Math.hypot(p.x, p.z);
        if (d > ARENA_R) { p.x *= ARENA_R / d; p.z *= ARENA_R / d; }
        this.pushOut(p, 0.42);

        const want = Math.atan2(this.aim.x - p.x, this.aim.z - p.z);
        if (p.stun <= 0 && !this.fpsView && !this.cooking) p.rot = angleLerp(p.rot, want, Math.min(1, dt * 22));

        p.cooldown = Math.max(0, p.cooldown - dt);
        p.recoil = Math.max(0, p.recoil - dt * 6);
        p.flashT = Math.max(0, p.flashT - dt);
        p.flameT = Math.max(0, p.flameT - dt);
        p.bloom *= Math.exp(-4 * dt);
        this.fireBuffer = Math.max(0, this.fireBuffer - dt);
        this.kick *= Math.exp(-10 * dt);
        this.sway *= Math.exp(-9 * dt);
        this.hitT = Math.max(0, this.hitT - dt);
        const w = WEAPONS[p.gun];
        if (p.rapid > 0) {
            p.rapid = Math.max(0, p.rapid - dt);
            if (p.rapid === 0) this.floatText('Rapid fire over', p.x, 2.2, p.z);
        }
        if (p.reloading) {
            p.reloadT -= dt;
            if (p.reloadT <= 0) {
                if (w.shellTime) {
                    // One round at a time, so the reload can be cut short to fire.
                    p.shells++;
                    this.sound.shellIn();
                    if (p.shells >= w.mag) { p.reloading = false; this.sound.pump(); }
                    else p.reloadT = w.shellTime / this.gunStats().reloadMul;
                } else {
                    p.shells = w.mag;
                    p.reloading = false;
                    this.sound.pump();
                }
            }
        }
        if (this.cooking) this.fireBuffer = 0;
        const wantFire = !this.cooking && (this.firing || k.Space || this.fireBuffer > 0);   // no shooting with a pan in hand
        if (wantFire && p.cooldown <= 0 && p.stun <= 0) {
            if (p.rapid > 0 || !p.reloading) this.shoot();
            else if (w.shellTime && p.shells > 0 && this.fireBuffer > 0) this.shoot();   // a fresh click interrupts the reload
        }
        if (!p.reloading && p.shells <= 0 && p.cooldown <= 0 && p.rapid <= 0) this.reload();
    }

    pushOut(e, radius, slide) {
        for (const o of this.obstacles) {
            const dx = e.x - o.x, dz = e.z - o.z, min = o.r + radius;
            const d2 = dx * dx + dz * dz;
            if (d2 < min * min) {
                const d = Math.sqrt(d2) || 0.001;
                e.x = o.x + dx / d * min;
                e.z = o.z + dz / d * min;
                if (slide) {
                    // Walk around the obstacle, on whichever side the hog is already heading.
                    const tx = -dz / d, tz = dx / d;
                    const dot = tx * Math.sin(e.rot) + tz * Math.cos(e.rot);
                    if (Math.abs(dot) > 0.35) e.side = dot > 0 ? 1 : -1;
                    e.x += tx * e.side * slide;
                    e.z += tz * e.side * slide;
                }
            }
        }
    }

    // ------------------------------------------------------------ pellets
    updatePellets(dt) {
        for (let i = this.pellets.length - 1; i >= 0; i--) {
            const b = this.pellets[i];
            const step = Math.min(b.speed * dt, b.left);
            const x1 = b.x + b.dx * step, z1 = b.z + b.dz * step;
            let done = false;
            // A piercing round can hit several hogs in one step, so keep looking until nothing is left in the way.
            for (let guard = 0; guard < 8 && !done; guard++) {
                let bestT = 2, hitHog = null, hitWall = false, hitKid = null;
                for (const h of this.hogs) {
                    if (b.hit.includes(h)) continue;
                    const t = segHit(b.x, b.z, x1, z1, h.x, h.z, h.r + (b.flame ? 0.4 : 0.12));
                    if (t >= 0 && t < bestT) { bestT = t; hitHog = h; }
                }
                for (const o of this.obstacles) {
                    if (!o.bullets) continue;
                    const t = segHit(b.x, b.z, x1, z1, o.x, o.z, o.r * 0.9);
                    if (t >= 0 && t < bestT) { bestT = t; hitHog = null; hitWall = true; }
                }
                // Hard mode friendly fire: kids on foot can be hit too.
                for (const k of this.kids) {
                    if (!this.hard || b.blast || k.gone || k.state === 'carried' || b.hit.includes(k)) continue;
                    const t = segHit(b.x, b.z, x1, z1, k.x, k.z, 0.32);
                    if (t >= 0 && t < bestT) { bestT = t; hitHog = null; hitWall = false; hitKid = k; }
                }
                if (bestT > 1) break;
                const hx = b.x + (x1 - b.x) * bestT, hz = b.z + (z1 - b.z) * bestT;
                if (b.blast) {
                    this.explode(hx, hz, b.blast.r, b.blast.dmg, false);
                    done = true;
                } else if (hitKid) {
                    if (b.flame) { this.burnKid(hitKid, hx, hz); b.hit.push(hitKid); }
                    else { this.damageKid(hitKid, hx, hz); done = true; }
                } else if (hitWall) {
                    if (!b.flame) this.burst(hx, 0.9, hz, 2, 'spark', 2.5, 0.2, 0.07);
                    done = true;
                } else {
                    if (this.hard && hitHog.carrying && Math.random() < 0.12) {
                        if (b.flame) this.burnKid(hitHog.carrying, hx, hz);
                        else this.damageKid(hitHog.carrying, hx, hz);
                    } else if (b.flame) this.burnHog(hitHog, b.dmg, b.dx, b.dz, b.burnDps);
                    else this.damageHog(hitHog, b.dmg, b.dx, b.dz, b.knock);
                    if (b.pierce > 0) { b.pierce--; b.dmg *= 0.8; b.hit.push(hitHog); }
                    else done = true;
                }
            }
            if (!done) {
                b.x = x1; b.z = z1; b.left -= step;
                b.mesh.position.set(b.x, b.y, b.z);
                if (b.flame) {
                    // Flame puffs swell and cool from yellow to dark red as they travel.
                    const f = 1 - b.left / b.range;
                    b.mesh.scale.setScalar(0.25 + f * 1.3);
                    b.mesh.material = this.flameMats[Math.min(3, Math.floor(f * 4))];
                    b.mesh.rotation.x += dt * 9;
                    b.mesh.position.y = b.y + f * 0.5;
                }
                if (b.left <= 0) {
                    if (b.blast) this.explode(b.x, b.z, b.blast.r, b.blast.dmg, false);
                    else if (!b.flame && Math.random() < 0.35) this.burst(b.x, 0.1, b.z, 1, 'dust', 1.2, 0.35, 0.1);
                    done = true;
                }
            }
            if (done) {
                this.scene.remove(b.mesh);
                this.pellets.splice(i, 1);
            }
        }
    }

    // ------------------------------------------------------------ hogs
    damageHog(h, dmg, dx, dz, knock = 1.8) {
        if (h.hp <= 0) return;
        h.hp -= dmg;
        const push = knock / h.cfg.scale;
        h.kx += dx * push; h.kz += dz * push;
        h.stagger = 0.2;
        h.punch = 1;
        this.hitT = 0.12;
        this.hitKill = h.hp <= 0;
        this.burst(h.x, 0.7 * h.cfg.scale, h.z, 2, 'blood', 3, 0.5, 0.1, dx * 0.6, dz * 0.6);
        if (h.hp <= 0) {
            this.hitT = 0.22;
            this.sound.kill();
            this.killHog(h, dx, dz, knock);
        } else {
            this.sound.hit();
        }
    }

    // Flamethrower hit: a little damage now and the hog keeps burning for a few seconds.
    burnHog(h, dmg, dx, dz, burnDps) {
        if (h.hp <= 0) return;
        h.hp -= dmg;
        h.burn = 3;
        h.burnDps = burnDps;
        if (!h.fire) {
            h.fire = part(GEO.cone, this.flameMats[1], h.mesh.userData.body, 0, 1.25, -0.05, 0.6, 0.9, 0.9);
            h.fire.castShadow = false;
        }
        h.fire.visible = true;
        this.hitT = 0.1;
        this.hitKill = h.hp <= 0;
        if (h.hp <= 0) {
            this.hitT = 0.22;
            this.sound.kill();
            this.killHog(h, dx, dz, 1);
        }
    }

    // Hard mode: flames singe a kid at most once every 0.7 seconds, so a brush with the stream isn't instantly fatal.
    burnKid(kid, x, z) {
        if (this.time - (kid.lastBurn || -9) < 0.7) return;
        kid.lastBurn = this.time;
        this.damageKid(kid, x, z);
    }

    killHog(h, dx, dz, knock = 1.8) {
        const i = this.hogs.indexOf(h);
        if (i < 0) return;
        this.hogs.splice(i, 1);
        if (h.carrying) {
            const kid = h.carrying;
            kid.state = 'return';
            kid.safe = 1.4;
            kid.x = h.x; kid.z = h.z;
            h.carrying = null;
            this.score += 25;
            this.floatText('RESCUED! +25', h.x, 2.4, h.z, 'good');
            this.sound.rescue();
        }
        this.combo++;
        this.comboT = 2.6;
        const mult = this.multiplier();
        const pts = h.cfg.score * mult;
        this.score += pts;
        this.floatText('+' + pts, h.x, 1.6 * h.cfg.scale, h.z, mult > 1 ? 'big' : '');
        this.burst(h.x, 0.6, h.z, 9, 'blood', 4, 0.7, 0.13, dx * 0.5, dz * 0.5);
        this.burst(h.x, 0.2, h.z, 5, 'dust', 2.5, 0.6, 0.16);
        const fling = (3 + knock * 1.2) / h.cfg.scale;
        if (h.burn > 0) {
            // A hog that dies on fire pops into a shower of bacon.
            this.scene.remove(h.mesh);
            const n = Math.min(Math.round(5 * h.cfg.scale + 1), Math.max(0, 90 - this.tossed.length));
            for (let i = 0; i < n; i++) {
                const strip = buildBacon();
                strip.scale.setScalar(1.1);
                strip.position.set(h.x, 0.6 * h.cfg.scale, h.z);
                strip.rotation.y = rand(0, TAU);
                this.scene.add(strip);
                this.tossed.push({ mesh: strip, vx: rand(-3.5, 3.5), vy: rand(5, 9.5), vz: rand(-3.5, 3.5), sx: rand(-9, 9), sz: rand(-9, 9) });
            }
            this.burst(h.x, 0.7, h.z, 8, 'ember', 5, 0.6, 0.14);
            this.burst(h.x, 0.8, h.z, 5, 'smoke', 2, 0.9, 0.3);
            this.flash.color.setHex(0xff9a4a);
            this.flash.position.set(h.x, 1.2, h.z);
            this.flash.intensity = Math.max(this.flash.intensity, 5);
            this.flash.distance = 12;
            this.sound.burst(0.5, 0.18, 1400, 200);
        } else {
            this.corpses.push({ mesh: h.mesh, t: 0, vx: dx * fling, vz: dz * fling, scale: h.cfg.scale, spin: rand(-1, 1) });
        }
        // Kills level the current gun up.
        const p = this.player;
        p.gunKills++;
        if (p.level < MAX_GUN_LEVEL && p.gunKills >= LEVEL_KILLS[p.level - 1]) {
            p.level++;
            p.shells = WEAPONS[p.gun].mag;
            p.reloading = false;
            this.floatText(WEAPONS[p.gun].name + ' level ' + p.level + '!', p.x, 2.6, p.z, 'big');
            this.sound.levelUp();
        }
        this.sound.squeal(h.type === 'boar');
        if (h.type === 'boar') this.shake = Math.max(this.shake, 0.3);
        if (Math.random() < h.cfg.drop && this.pickups.length < 3 && Math.hypot(h.x, h.z) < ARENA_R) {
            this.spawnPickup(Math.random() < 0.6 ? 'rapid' : 'dynamite', h.x, h.z);
        }
    }

    // The hogs are back (or the player wants to shoot): fling the pan in the air and grab the gun.
    stopCooking() {
        if (!this.cooking) return;
        this.cooking = false;
        const p = this.player, fx = Math.sin(p.rot), fz = Math.cos(p.rot);
        const x = p.x + fx * 1.0, z = p.z + fz * 1.0;
        const pan = buildPan();
        pan.userData.bacon.forEach(b => pan.remove(b));
        pan.position.set(x, 1.25, z);
        pan.rotation.y = p.rot;
        this.scene.add(pan);
        this.tossed.push({ mesh: pan, vx: fx * 1.5 + rand(-0.6, 0.6), vy: 11, vz: fz * 1.5 + rand(-0.6, 0.6), sx: rand(7, 11), sz: rand(-4, 4), pan: true });
        for (let i = 0; i < 3; i++) {
            const strip = buildBacon();
            strip.position.set(x, 1.35, z);
            this.scene.add(strip);
            this.tossed.push({ mesh: strip, vx: fx * 1.5 + rand(-2.2, 2.2), vy: rand(8, 12), vz: fz * 1.5 + rand(-2.2, 2.2), sx: rand(-9, 9), sz: rand(-9, 9) });
        }
        this.sound.tone(0.2, 0.12, 300, 700, 'triangle');
        p.cooldown = Math.max(p.cooldown, 0.3);   // a moment to get the gun back up
    }

    updateTossed(dt) {
        for (let i = this.tossed.length - 1; i >= 0; i--) {
            const q = this.tossed[i], m = q.mesh;
            if (q.rest !== undefined) {
                // Bacon lies on the ground for a moment, then shrinks away.
                q.rest -= dt;
                if (q.rest < 0.4) m.scale.multiplyScalar(Math.max(0, 1 - dt * 6));
                if (q.rest <= 0) { this.scene.remove(m); this.tossed.splice(i, 1); }
                continue;
            }
            q.vy -= 20 * dt;
            m.position.x += q.vx * dt; m.position.y += q.vy * dt; m.position.z += q.vz * dt;
            m.rotation.x += q.sx * dt; m.rotation.z += q.sz * dt;
            if (m.position.y < 0.08 && q.vy < 0) {
                if (q.pan) {
                    this.burst(m.position.x, 0.15, m.position.z, 5, 'dust', 2.5, 0.5, 0.14);
                    this.sound.tone(0.25, 0.35, 900, 860, 'square');
                    this.sound.tone(0.15, 0.5, 1350, 1300, 'triangle');
                    this.scene.remove(m);
                    this.tossed.splice(i, 1);
                } else {
                    m.position.y = 0.04;
                    m.rotation.x = 0; m.rotation.z = 0;
                    q.rest = 2.2;
                }
            }
        }
    }

    multiplier() { return Math.min(1 + Math.floor(this.combo / 3), 8); }

    pickTarget(h) {
        const free = this.kids.filter(k => !k.gone && k.state !== 'carried');
        if (!free.length) return null;
        if (Math.random() < 0.3) return pick(free);
        let best = null, bd = Infinity;
        for (const k of free) {
            const d = (k.x - h.x) ** 2 + (k.z - h.z) ** 2;
            if (d < bd) { bd = d; best = k; }
        }
        return best;
    }

    updateHogs(dt) {
        const p = this.player;
        for (let i = this.hogs.length - 1; i >= 0; i--) {
            const h = this.hogs[i];
            h.retarget -= dt;
            h.hitCd -= dt;
            h.stagger = Math.max(0, h.stagger - dt);
            h.punch = Math.max(0, h.punch - dt * 7);
            if (h.burn > 0) {
                h.burn -= dt;
                h.hp -= h.burnDps * dt;
                h.fire.scale.y = 0.7 + Math.random() * 0.5;
                h.fire.position.y = 0.95 + h.fire.scale.y / 2;
                if (Math.random() < dt * 8) this.burst(h.x, 1.0 * h.cfg.scale, h.z, 1, 'ember', 1, 0.7, 0.07);
                if (h.burn <= 0) h.fire.visible = false;
                if (h.hp <= 0) {
                    this.sound.kill();
                    this.killHog(h, Math.sin(h.rot), Math.cos(h.rot), 0.5);
                    continue;
                }
            }

            let tx, tz;
            if (h.carrying) {
                const d = Math.hypot(h.x, h.z) || 1;
                tx = h.x / d * 40; tz = h.z / d * 40;
            } else {
                if (h.retarget <= 0 || !h.target || h.target.gone || h.target.state === 'carried') {
                    h.target = this.pickTarget(h);
                    h.retarget = rand(0.8, 1.8);
                }
                tx = h.target ? h.target.x : p.x;
                tz = h.target ? h.target.z : p.z;
            }
            const zig = h.carrying ? 0 : Math.sin(this.time * h.zigF + h.phase) * h.cfg.zig;
            h.rot = angleLerp(h.rot, Math.atan2(tx - h.x, tz - h.z) + zig, Math.min(1, h.cfg.turn * dt));
            let speed = h.carrying ? Math.min(h.speed * 0.7, 1.7) : h.speed;
            if (h.stagger > 0) speed *= 0.25;
            h.x += (Math.sin(h.rot) * speed + h.kx) * dt;
            h.z += (Math.cos(h.rot) * speed + h.kz) * dt;
            const decay = Math.exp(-7 * dt);
            h.kx *= decay; h.kz *= decay;
            h.moveSpeed = speed;

            // Keep hogs from stacking on each other
            for (let j = 0; j < i; j++) {
                const o = this.hogs[j];
                const dx = h.x - o.x, dz = h.z - o.z, min = (h.r + o.r) * 0.95;
                const d2 = dx * dx + dz * dz;
                if (d2 < min * min && d2 > 1e-6) {
                    const d = Math.sqrt(d2), push = (min - d) / 2;
                    h.x += dx / d * push; h.z += dz / d * push;
                    o.x -= dx / d * push; o.z -= dz / d * push;
                }
            }
            this.pushOut(h, h.r * 0.8, speed * dt);

            if (h.carrying) {
                if (Math.hypot(h.x, h.z) > ESCAPE_R) {
                    this.loseKid(h.carrying);
                    this.scene.remove(h.mesh);
                    this.hogs.splice(i, 1);
                    continue;
                }
            } else {
                // Grab a kid
                for (const k of this.kids) {
                    if (k.gone || k.state === 'carried' || k.safe > 0) continue;
                    if (Math.hypot(k.x - h.x, k.z - h.z) < h.r + 0.35) {
                        k.state = 'carried';
                        k.helpT = 0.35;
                        this.sound.yelp(k.i, 0.2);
                        this.say(k, pick(['Eek!', 'Aah!', 'Hey!', 'No!']), 0.9);
                        h.carrying = k;
                        this.sound.grunt(0.6);
                        break;
                    }
                }
                // Shove the farmer
                const dx = p.x - h.x, dz = p.z - h.z, d = Math.hypot(dx, dz) || 0.001, min = h.r + 0.42;
                if (d < min) {
                    h.x -= dx / d * (min - d); h.z -= dz / d * (min - d);
                    if (h.type === 'boar' && h.hitCd <= 0) {
                        h.hitCd = 1.4;
                        p.kx = dx / d * 13; p.kz = dz / d * 13;
                        p.stun = 0.45;
                        this.shake = Math.max(this.shake, 0.5);
                        this.floatText('OOF!', p.x, 2.3, p.z, 'bad');
                        this.sound.oof();
                    }
                }
            }
        }
    }

    // A pellet from the player hit a kid.
    damageKid(kid, x, z) {
        if (kid.gone) return;
        kid.hp--;
        kid.hurt = 1;
        this.combo = 0;
        this.burst(x, 0.9, z, 4, 'blood', 3, 0.5, 0.1);
        this.sound.oof();
        if (kid.hp > 0) {
            this.floatText('OUCH!', kid.x, 2.2, kid.z, 'bad');
            return;
        }
        const carrier = this.hogs.find(h => h.carrying === kid);
        if (carrier) carrier.carrying = null;
        this.burst(kid.x, 0.8, kid.z, 12, 'blood', 4, 0.8, 0.13);
        this.loseKid(kid, 'You shot a kid!');
    }

    // Things a carried kid might say. Vegetarians and bacon lovers each stick to their own lines.
    jokesFor(kid) {
        const shared = ["I'm not even tasty!", isGirl(kid.i) ? 'Take my brother instead!' : 'Take my sister instead!',
            'I have homework to do!', 'Bad piggy! Bad piggy!', 'Mommy, help!'];
        return shared.concat(kid.veg
            ? ["But I'm a vegetarian!", 'I never ate any of you!', "I'm on your side!"]
            : ['I only had one hot dog!', 'It was just one sandwich!']);
    }

    // Things a kid might say while the bacon cooks.
    baconLinesFor(kid) {
        return kid.veg
            ? ['None for me, I am a vegetarian.', 'Poor piggies...', "I'll just have toast.", 'Is there a veggie option?', 'Can we grill some corn?']
            : ['Bacon!', 'Yum!', 'Smells so good!', 'Is it ready yet?', 'Extra crispy, please!', 'Revenge is tasty!', 'Dibs on the big one!'];
    }

    // Show a speech bubble over a kid for a moment.
    say(kid, text, seconds) {
        if (!kid.bubble) {
            kid.bubble = document.createElement('div');
            kid.bubble.className = 'bubble';
            document.body.appendChild(kid.bubble);
        }
        kid.bubble.textContent = text;
        kid.bubble.classList.remove('pop');
        void kid.bubble.offsetWidth;   // restart the pop animation
        kid.bubble.classList.add('pop');
        kid.bubbleT = seconds;
    }

    // Keep each bubble over its kid's head on screen.
    updateBubbles(dt) {
        const v = new THREE.Vector3();
        for (const k of this.kids) {
            if (!k.bubble) continue;
            if (this.state !== 'paused') k.bubbleT -= dt;
            let show = k.bubbleT > 0 && !k.gone && (this.state === 'playing' || this.state === 'paused');
            if (show) {
                const m = k.mesh.position;
                v.set(m.x, m.y + (k.state === 'carried' ? 1.3 : 1.75), m.z);
                if (this.fpsView && v.clone().applyMatrix4(this.camera.matrixWorldInverse).z > 0) show = false;   // behind us
                else {
                    v.project(this.camera);
                    k.bubble.style.left = ((v.x + 1) / 2 * window.innerWidth) + 'px';
                    k.bubble.style.top = ((1 - v.y) / 2 * window.innerHeight) + 'px';
                }
            }
            k.bubble.style.display = show ? 'block' : 'none';
        }
    }

    loseKid(kid, message) {
        kid.gone = true;
        kid.state = 'gone';
        this.scene.remove(kid.mesh);
        this.sound.lost();
        this.combo = 0;
        const dmg = this.$('damage');
        dmg.classList.add('on');
        setTimeout(() => dmg.classList.remove('on'), 80);
        if (this.kids.every(k => k.gone)) this.gameOver();
        else this.banner(message || 'A kid was taken!');
    }

    // ------------------------------------------------------------ kids
    updateKids(dt) {
        for (const k of this.kids) {
            if (k.gone) continue;
            k.safe = Math.max(0, k.safe - dt);
            k.hurt = Math.max(0, k.hurt - dt * 4);
            if (k.state === 'carried') {
                k.helpT -= dt;
                if (k.helpT <= 0) {
                    const joke = Math.random() < 0.35;
                    k.helpT = joke ? 3.0 : 2.0;
                    this.say(k, pick(joke ? this.jokesFor(k) : ['Help!', 'Help!', 'Help!', 'No!']), joke ? 2.5 : 1.4);
                    this.sound.yelp(k.i);
                }
                continue;
            }
            let threat = null, td = 4.5;
            for (const h of this.hogs) {
                if (h.carrying) continue;
                const d = Math.hypot(h.x - k.x, h.z - k.z);
                if (d < td) { td = d; threat = h; }
            }
            let mx = 0, mz = 0, speed = 0;
            if (k.state === 'return') {
                mx = k.hx - k.x; mz = k.hz - k.z; speed = 3.6;
                if (Math.hypot(mx, mz) < 0.4) k.state = 'idle';
            } else if (threat) {
                mx = k.x - threat.x; mz = k.z - threat.z; speed = 1.6;
            } else {
                mx = k.hx - k.x; mz = k.hz - k.z;
                speed = Math.hypot(mx, mz) > 0.25 ? 1.5 : 0;
            }
            k.scared = threat ? 1 : Math.max(0, k.scared - dt * 2);
            // Running from a hog: the odd "Argh!"
            if (threat && k.state !== 'return') {
                k.arghT -= dt;
                if (k.arghT <= 0) {
                    k.arghT = rand(1.8, 3.6);
                    this.say(k, pick(['Argh!', 'Argh!', 'Aaargh!']), 1.0);
                }
            }
            const len = Math.hypot(mx, mz);
            k.moving = speed > 0 && len > 0.01 ? 1 : 0;
            if (k.moving) {
                k.x += mx / len * speed * dt;
                k.z += mz / len * speed * dt;
                k.rot = angleLerp(k.rot, Math.atan2(mx, mz), Math.min(1, dt * 10));
                k.phase += dt * speed * 5;
            } else {
                k.rot = angleLerp(k.rot, Math.atan2(-k.x, -k.z), Math.min(1, dt * 4));
            }
            const d = Math.hypot(k.x, k.z);
            if (d > KID_TETHER && k.state !== 'return') { k.x *= KID_TETHER / d; k.z *= KID_TETHER / d; }
            this.pushOut(k, 0.3);
        }
    }

    // ------------------------------------------------------------ pickups, corpses, particles
    updatePickups(dt) {
        const p = this.player;
        for (let i = this.pickups.length - 1; i >= 0; i--) {
            const u = this.pickups[i];
            u.t += dt;
            u.mesh.rotation.y += dt * 2.2;
            u.mesh.children.forEach((c, n, all) => { if (n < all.length - 1) c.position.y += Math.sin(this.time * 4) * 0.002; });
            u.mesh.visible = u.t < 9 || Math.floor(u.t * 8) % 2 === 0;
            const taken = Math.hypot(p.x - u.x, p.z - u.z) < 1.1;
            if (taken) {
                this.sound.pickup();
                if (u.type === 'rapid') {
                    p.rapid = 8; p.reloading = false; p.shells = WEAPONS[p.gun].mag;
                    this.floatText('RAPID FIRE!', p.x, 2.4, p.z, 'big');
                } else {
                    this.explode(u.x, u.z);
                }
            }
            if (taken || u.t > 12) {
                this.scene.remove(u.mesh);
                this.pickups.splice(i, 1);
            }
        }
    }

    explode(x, z, r = 7, dmg = 12, big = true) {
        if (big) this.floatText('KABOOM!', x, 2.6, z, 'big');
        this.sound.boom(big ? 1 : 0.6);
        this.shake = Math.max(this.shake, big ? 1 : 0.45);
        this.flash.color.setHex(0xff9a4a);
        this.flash.position.set(x, 2, z);
        this.flash.intensity = big ? 16 : 9;
        this.flash.distance = big ? 30 : 16;
        const n = big ? 1 : 0.45;
        this.burst(x, 0.6, z, Math.round(26 * n), 'ember', big ? 9 : 6, 0.8, 0.2);
        this.burst(x, 0.4, z, Math.round(16 * n), 'dust', big ? 7 : 5, 0.9, 0.25);
        this.burst(x, 0.8, z, Math.round(10 * n), 'smoke', 3, 1.2, 0.4);
        for (const h of this.hogs.slice()) {
            const dx = h.x - x, dz = h.z - z, d = Math.hypot(dx, dz) || 0.001;
            if (d < r) this.damageHog(h, d < r * 0.65 ? dmg : dmg * 0.35, dx / d, dz / d, 5);
        }
    }

    updateCorpses(dt) {
        for (let i = this.corpses.length - 1; i >= 0; i--) {
            const c = this.corpses[i];
            c.t += dt;
            const m = c.mesh;
            m.position.x += c.vx * dt; m.position.z += c.vz * dt;
            const decay = Math.exp(-5 * dt);
            c.vx *= decay; c.vz *= decay;
            const roll = Math.min(c.t / 0.28, 1);
            m.rotation.z = roll * Math.PI / 2 * (c.spin < 0 ? -1 : 1);
            m.rotation.y += c.spin * dt * 3 * (1 - roll);
            m.position.y = Math.sin(roll * Math.PI) * 0.5 + roll * 0.28 * c.scale;
            if (c.t > 1.1) {
                const k = Math.max(0, 1 - (c.t - 1.1) / 0.5);
                m.scale.setScalar(c.scale * k);
                if (k <= 0) { this.scene.remove(m); this.corpses.splice(i, 1); }
            }
        }
    }

    updateParticles(dt) {
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const q = this.particles[i];
            q.t += dt;
            if (q.t >= q.life) { this.scene.remove(q.mesh); this.particles.splice(i, 1); continue; }
            q.vy += q.g * dt;
            const m = q.mesh;
            m.position.x += q.vx * dt; m.position.y += q.vy * dt; m.position.z += q.vz * dt;
            if (m.position.y < 0.04) { m.position.y = 0.04; q.vy *= -0.3; q.vx *= 0.6; q.vz *= 0.6; }
            m.rotation.x += dt * 6; m.rotation.y += dt * 4;
            m.scale.setScalar(q.s * (1 - q.t / q.life));
        }
    }

    // ------------------------------------------------------------ frame
    update(dt) {
        this.updatePlayer(dt);
        this.updatePellets(dt);

        if (this.intermission > 0) {
            this.intermission -= dt;
            if (this.intermission <= 0) this.nextWave();
        } else if (this.queue.length) {
            this.spawnT -= dt;
            if (this.spawnT <= 0) {
                this.spawnHog(this.queue.pop());
                this.spawnT = Math.max(0.3, 1.25 - this.wave * 0.08) * rand(0.6, 1.3);
            }
        } else if (!this.hogs.length && this.state === 'playing') {
            const alive = this.kids.filter(k => !k.gone).length;
            const bonus = alive * 20 * this.wave;
            this.score += bonus;
            this.banner('Wave ' + this.wave + ' cleared', alive + ' kids safe  +' + bonus);
            this.intermission = 5;
            // Victory bacon, cooked until the next hogs show up.
            if (alive > 0) { this.cooking = true; this.baconT = 0.8; }
        }

        if (this.cooking) {
            if (this.hogs.some(h => Math.hypot(h.x, h.z) < ARENA_R)) {
                this.stopCooking();
                const k = pick(this.kids.filter(c => !c.gone));
                if (k) this.say(k, pick(["They're back!", 'Uh oh...', 'Not again!']), 1.4);
            } else {
                this.baconT -= dt;
                if (this.baconT <= 0) {
                    this.baconT = rand(1.3, 2.2);
                    const k = pick(this.kids.filter(c => !c.gone && c.state === 'idle'));
                    if (k) this.say(k, Math.random() < 0.12 ? 'Best camping trip ever!' : pick(this.baconLinesFor(k)), 1.6);
                }
            }
        }

        this.updateHogs(dt);
        this.updateKids(dt);
        this.updatePickups(dt);

        if (this.comboT > 0) {
            this.comboT -= dt;
            if (this.comboT <= 0) this.combo = 0;
        }
        this.gruntT -= dt;
        if (this.gruntT <= 0) {
            this.gruntT = rand(2.5, 6);
            if (this.hogs.length) this.sound.grunt(0.22);
        }
        this.updateHud();
    }

    updateHud() {
        const p = this.player;
        this.$('score').textContent = this.score;
        const mult = this.multiplier();
        this.$('combo').textContent = mult > 1 ? 'COMBO x' + mult : '';
        this.$('wave').textContent = 'Wave ' + Math.max(1, this.wave) + (this.hard ? ' · Hard' : '');
        const left = this.queue.length + this.hogs.length;
        this.$('hogsLeft').textContent = this.intermission > 0 ? 'Get ready…' : left + (left === 1 ? ' hog left' : ' hogs left');
        this.kids.forEach((k, i) => {
            this.kidIcons[i].className = k.gone ? 'lost' : (k.state === 'carried' ? 'carried ' : '') + (k.hp < KID_HP ? 'hurt' + k.hp : '');
        });
        const rapid = p.rapid > 0, w = WEAPONS[p.gun];
        this.shellIcons.forEach((s, i) => s.classList.toggle('spent', !rapid && i >= p.shells));
        if (!this.shellIcons.length) this.$('ammoCount').textContent = rapid ? '∞' : p.shells + ' / ' + w.mag;
        this.$('ammoNote').textContent = rapid ? 'RAPID FIRE' : p.reloading ? 'RELOADING…' : '';
        this.$('gunLevel').textContent = '★'.repeat(p.level) + '☆'.repeat(MAX_GUN_LEVEL - p.level);
        const from = p.level > 1 ? LEVEL_KILLS[p.level - 2] : 0, to = LEVEL_KILLS[p.level - 1];
        this.$('xpBar').style.width = (p.level >= MAX_GUN_LEVEL ? 100 : (p.gunKills - from) / (to - from) * 100) + '%';
        this.$('crosshair').className = this.hitT > 0 ? (this.hitKill ? 'kill' : 'hit') : '';
        this.$('powerBar').style.width = rapid ? (p.rapid / 8 * 100) + '%' : '0';
        if (this.fpsView) this.drawMinimap();
    }

    // Radar for first person: forward is up, the player is in the middle.
    drawMinimap() {
        const g = this.mapCtx, S = 340, c = S / 2, R = c - 6, range = 21, p = this.player;
        const fx = Math.sin(p.rot), fz = Math.cos(p.rot);
        const dot = (x, z, r, color, ring) => {
            const dx = x - p.x, dz = z - p.z;
            let u = (-fz * dx + fx * dz) / range, v = (fx * dx + fz * dz) / range;
            const len = Math.hypot(u, v);
            if (len > 0.94) { u *= 0.94 / len; v *= 0.94 / len; }
            g.beginPath();
            g.arc(c + u * R, c - v * R, r, 0, TAU);
            g.fillStyle = color;
            g.fill();
            if (ring) { g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); }
        };
        g.clearRect(0, 0, S, S);
        g.beginPath();
        g.arc(c, c, R, 0, TAU);
        g.fillStyle = 'rgba(14,16,28,0.72)';
        g.fill();
        g.lineWidth = 2;
        g.strokeStyle = 'rgba(246,234,208,0.3)';
        g.stroke();
        dot(0, 0, ARENA_R / range * R * 0.5, 'rgba(255,138,60,0.12)');
        dot(0, 0, 9, '#ff8a3c');
        for (const u of this.pickups) dot(u.x, u.z, 7, '#ffd84a');
        const blink = Math.floor(this.time * 6) % 2 === 0;
        for (const h of this.hogs) {
            if (h.carrying) dot(h.x, h.z, 11, blink ? '#ff2a1a' : '#ffffff', true);
            else dot(h.x, h.z, h.type === 'boar' ? 10 : h.type === 'piglet' ? 5 : 7, h.type === 'boar' ? '#b8743a' : '#ff8f8f');
        }
        for (const k of this.kids) if (!k.gone && k.state !== 'carried') dot(k.x, k.z, 6, '#8fe37a');
        g.beginPath();
        g.moveTo(c, c - 13); g.lineTo(c + 9, c + 9); g.lineTo(c, c + 4); g.lineTo(c - 9, c + 9);
        g.closePath();
        g.fillStyle = '#f6ead0';
        g.fill();
    }

    syncMeshes(dt) {
        const t = this.time;
        // Farmer
        const p = this.player, pu = p.mesh.userData;
        p.mesh.position.set(p.x, 0, p.z);
        p.mesh.rotation.y = p.rot;
        const swing = p.moving ? Math.sin(p.walk) * 0.7 : 0;
        pu.legL.rotation.x = swing; pu.legR.rotation.x = -swing;
        pu.inner.position.y = p.moving ? Math.abs(Math.sin(p.walk)) * 0.06 : Math.sin(t * 2.4) * 0.015;
        pu.inner.rotation.x = p.stun > 0 ? -0.5 : 0;
        pu.upper.rotation.x = -p.recoil * 0.16;
        pu.gun.position.z = 0.45 - p.recoil * 0.2;
        pu.gun.rotation.x = -p.recoil * 0.3 + p.dip * 0.7;
        p.dip += ((p.reloading && p.rapid <= 0 ? 1 : 0) - p.dip) * Math.min(1, dt * 12);
        for (const f of this.gunFlashes) {
            f.visible = p.flashT > 0;
            if (f.visible) { f.rotation.y = rand(0, TAU); f.scale.set(rand(0.2, 0.34), rand(0.35, 0.6), rand(0.2, 0.34)); }
        }

        const fx = Math.sin(p.rot), fz = Math.cos(p.rot);
        if (this.fpsView) {
            const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
            this.torch.position.set(p.x + fx * 0.5, 1.6, p.z + fz * 0.5);
            this.torch.target.position.set(p.x + fx * cp * 9, 1.6 + sp * 9, p.z + fz * cp * 9);
        } else {
            this.torch.position.set(p.x + fx * 0.4, 1.5, p.z + fz * 0.4);
            this.torch.target.position.set(p.x + fx * 9, 0.2, p.z + fz * 9);
        }

        // Hogs
        for (const h of this.hogs) {
            const u = h.mesh.userData, s = h.cfg.scale;
            h.mesh.position.set(h.x, 0, h.z);
            h.mesh.rotation.y = h.rot;
            const gait = t * (4 + h.moveSpeed * 3.2) / Math.sqrt(s) + h.phase;
            u.legs.forEach((leg, n) => { leg.rotation.x = Math.sin(gait + (n === 0 || n === 3 ? 0 : Math.PI)) * 0.75; });
            u.body.position.y = Math.abs(Math.sin(gait)) * 0.05;
            u.body.rotation.z = Math.sin(gait) * 0.05;
            u.head.rotation.x = h.carrying ? -0.25 : Math.sin(gait * 0.5) * 0.08;
            u.tail.rotation.x = Math.sin(t * 9 + h.phase) * 0.5;
            const punch = 1 + h.punch * 0.18;
            h.mesh.scale.set(s * punch, s * (2 - punch), s * punch);
            if (h.carrying) {
                const k = h.carrying, ku = k.mesh.userData;
                k.x = h.x; k.z = h.z;
                k.mesh.position.set(h.x, 1.0 * s, h.z);
                k.mesh.rotation.y = h.rot + Math.PI / 2;
                ku.inner.rotation.x = -Math.PI / 2;
                ku.inner.position.set(0, 0, 0.85);
                const flail = Math.sin(t * 18 + k.i);
                ku.armL.rotation.set(0, 0, -2.6 + flail * 0.4);
                ku.armR.rotation.set(0, 0, 2.6 + flail * 0.4);
                ku.legL.rotation.x = flail * 0.6; ku.legR.rotation.x = -flail * 0.6;
                ku.alert.visible = true;
                k.mesh.scale.setScalar(0.8 * (1 + k.hurt * 0.3));
                ku.alert.position.y = 3.6 + Math.sin(t * 8) * 0.25;
            }
        }

        // Kids on foot
        for (const k of this.kids) {
            if (k.gone || k.state === 'carried') continue;
            const u = k.mesh.userData;
            k.mesh.position.set(k.x, 0, k.z);
            k.mesh.rotation.y = k.rot;
            k.mesh.scale.setScalar(0.8 * (1 + k.hurt * 0.3));
            u.inner.rotation.x = 0;
            u.inner.position.set(0, k.moving ? Math.abs(Math.sin(k.phase)) * 0.08 : 0, 0);
            u.alert.visible = false;
            const sw = k.moving ? Math.sin(k.phase) * 0.8 : 0;
            u.legL.rotation.x = sw; u.legR.rotation.x = -sw;
            if (k.scared > 0.2) {
                const w = Math.sin(t * 16 + k.i) * 0.3;
                u.armL.rotation.set(0, 0, -2.7 + w);
                u.armR.rotation.set(0, 0, 2.7 - w);
            } else {
                u.armL.rotation.set(-sw, 0, -0.12);
                u.armR.rotation.set(sw, 0, 0.12);
            }
        }
    }

    updateAmbient(dt) {
        const t = this.time;
        // Fire
        const flick = 0.82 + Math.sin(t * 11) * 0.08 + Math.sin(t * 23.7) * 0.06 + Math.random() * 0.06;
        this.fireLight.intensity = 2.5 * flick;
        this.flames.forEach((f, i) => {
            const base = 1.1 - i * 0.2;
            f.scale.y = base * (0.85 + Math.sin(t * (9 + i * 3) + i) * 0.18 + Math.random() * 0.08);
            f.position.y = 0.2 + f.scale.y / 2;
            f.rotation.y += dt * (2 + i);
        });
        if (Math.random() < dt * 9) this.burst(rand(-0.3, 0.3), 0.8, rand(-0.3, 0.3), 1, 'ember', 0.5, 1.4, 0.06);

        // Bacon pan: held by the farmer while cooking. It only sizzles and steams once it is over the fire.
        const p = this.player;
        const cooking = this.cooking && this.state === 'playing';
        this.panK += ((cooking ? 1 : 0) - this.panK) * Math.min(1, dt * 10);
        const holding = this.panK > 0.05;
        const nearFire = cooking && this.overFire > 0.7;   // only once the pan is actually held over the flames
        p.mesh.userData.gun.visible = this.vmGun.visible = !holding;
        for (const pan of [this.heldPan, this.vmPan]) {
            pan.visible = holding;
            if (!holding) continue;
            const base = pan === this.heldPan ? 0.8 + this.overFire * 0.25 : 0.3;
            pan.scale.setScalar(base * this.panK);
            // Reach the pan out over the flames once standing at the fire.
            if (pan === this.heldPan) pan.position.set(0.1, 1.2 + this.overFire * 0.12, 1.05 + this.overFire * 0.35);
            pan.userData.bacon.forEach((b, i) => {
                const k = nearFire ? 1 : 0.2;
                b.rotation.z = Math.sin(t * 13 + i * 2.1) * 0.07 * k;
                b.position.y = 0.09 + Math.abs(Math.sin(t * 9 + i * 1.7)) * 0.03 * k;
            });
        }
        if (nearFire && Math.random() < dt * 7) {
            const reach = 1.0 + this.overFire * 0.35;
            this.burst(p.x + Math.sin(p.rot) * reach + rand(-0.25, 0.25), 1.5, p.z + Math.cos(p.rot) * reach + rand(-0.25, 0.25), 1, 'smoke', 0.3, 1.1, 0.12);
        }
        this.sound.sizzle(nearFire);
        this.sound.flame(this.state === 'playing' && p.flameT > 0);
        this.updateTossed(dt);
        this.flash.intensity *= Math.exp(-16 * dt);
        if (this.flash.intensity < 0.02) this.flash.intensity = 0;

        // Fireflies
        const arr = this.fireflies.geometry.attributes.position.array;
        this.fireflySeeds.forEach((f, i) => {
            arr[i * 3] = f.x + Math.sin(t * f.s + f.p) * 1.2;
            arr[i * 3 + 1] = f.y + Math.sin(t * f.s * 1.7 + f.p) * 0.4;
            arr[i * 3 + 2] = f.z + Math.cos(t * f.s * 0.8 + f.p) * 1.2;
        });
        this.fireflies.geometry.attributes.position.needsUpdate = true;
        this.fireflies.material.opacity = 0.6 + Math.sin(t * 2.3) * 0.3;

        this.updateParticles(dt);
        this.updateCorpses(dt);
    }

    updateCamera(dt) {
        const p = this.player;
        // Top-down: pull the camera back on narrow screens so the camp still fits; ZOOM steps it out or in.
        const aspect = window.innerWidth / window.innerHeight;
        const wantZoom = this.fpsView ? 1 : clamp(0.95 / aspect, 1, 2) * [1, 1.45, 0.75][this.zoomStep];
        this.zoom += (wantZoom - this.zoom) * Math.min(1, dt * 6);
        const zoom = this.zoom;
        this.scene.fog.density = 0.03 / zoom;
        if (this.fpsView) {
            this.shake = Math.max(0, this.shake - dt * 2.4);
            const s = this.shake * this.shake * 0.12;
            const bob = p.moving ? Math.sin(p.walk) : 0;
            this.camera.position.set(p.x + rand(-s, s), 1.72 + Math.abs(bob) * 0.05 + rand(-s, s), p.z + rand(-s, s));
            this.camera.rotation.set(clamp(this.pitch + this.kick, -1.3, 1.3), p.rot + Math.PI, p.stun > 0 ? Math.sin(p.stun * 14) * 0.12 : 0, 'YXZ');
            this.camera.updateMatrixWorld();
            // The gun dips while reloading and bumps as each round goes in.
            const dip = p.dip * (1 - (p.reloading && WEAPONS[p.gun].shellTime ? Math.max(0, 0.25 - p.reloadT * 1.5) : 0));
            const vm = this.viewModel;
            vm.position.set(0.19 + bob * 0.008 - this.sway * 0.25, -0.19 - Math.abs(bob) * 0.01 - dip * 0.14, -0.12 + p.recoil * 0.1);
            vm.rotation.set(p.recoil * 0.2 - dip * 0.5, 0.03 + this.sway, dip * 0.3 + this.sway * 0.6);
            return;
        }
        const playing = this.state === 'playing' || this.state === 'paused';
        const follow = aspect < 1 ? 0.9 : 0.55;   // a narrow view has to stay on the farmer
        const tx = playing ? p.x * follow : Math.sin(this.time * 0.15) * 1.5;
        const tz = playing ? p.z * follow : 0;
        const k = Math.min(1, dt * 4);
        this.camTarget.x += (tx - this.camTarget.x) * k;
        this.camTarget.z += (tz - this.camTarget.z) * k;
        this.shake = Math.max(0, this.shake - dt * 2.4);
        const s = this.shake * this.shake * 0.9;
        this.camera.position.set(this.camTarget.x + rand(-s, s), 18.5 * zoom + rand(-s, s), this.camTarget.z + 12.5 * zoom + rand(-s, s));
        this.camera.lookAt(this.camTarget.x, 0, this.camTarget.z + 0.6);
        this.camera.updateMatrixWorld();

        this.raycaster.setFromCamera(this.mouse, this.camera);
        const hit = this.raycaster.ray.intersectPlane(this.groundPlane, new THREE.Vector3());
        if (hit) this.aim.copy(hit);
        this.reticle.position.set(this.aim.x, 0.05, this.aim.z);
        // The ring grows with recoil and spread, and flashes on a hit.
        const pulse = 1 + this.player.recoil * 0.4 + this.player.bloom * 9 + (this.hitT > 0 ? 0.35 : 0);
        this.reticle.scale.set(pulse, pulse, pulse);
        this.reticle.material.color.setHex(this.hitT > 0 ? (this.hitKill ? 0xff4a3a : 0xffffff) : 0xffe9a8);
    }

    loop(now) {
        requestAnimationFrame(t => this.loop(t));
        const dt = Math.min((now - this.last) / 1000, 0.05);
        this.last = now;
        if (this.state !== 'paused') {
            this.time += dt;
            if (this.state === 'playing') this.update(dt);
            else this.updateKids(dt);
            this.updateAmbient(dt);
            this.syncMeshes(dt);
        }
        this.updateCamera(dt);
        this.updateBubbles(dt);
        this.renderer.render(this.scene, this.camera);
    }
}

window.addEventListener('load', () => { window.hogGame = new Game(); });
})();
