// The marble jar as three.js geometry and materials: a mason jar (thick glass body with a
// shoulder and a threaded neck), its cap (a knurled screw band and a flat lid, one piece that
// screws on and off) and glass marbles with cat's-eye cores, one color per subject.
// All in the units of lib/jar/jarShape.js, so what you see is what the physics collides with.
import * as THREE from 'three';
import { JAR, MARBLE_R } from '../../lib/jar/jarShape.js';
import { SUBJECTS } from '../../lib/jar/subjects.js';

/* ------------------------------------------------------------------ */
/* Profiles                                                            */
/* ------------------------------------------------------------------ */

const V = (x, y) => new THREE.Vector2(x, y);

/** Points on a circle arc from angle a0 to a1 (degrees), excluding the first. */
function arc(pts, cx, cy, r, a0, a1, n) {
  for (let i = 1; i <= n; i++) {
    const a = THREE.MathUtils.degToRad(a0 + ((a1 - a0) * i) / n);
    pts.push(V(cx + r * Math.cos(a), cy + r * Math.sin(a)));
  }
}

/** Points on a cubic Bezier from p0 to p3, excluding p0. */
function bezier(pts, p0, p1, p2, p3, n) {
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    const b0 = u * u * u;
    const b1 = 3 * u * u * t;
    const b2 = 3 * u * t * t;
    const b3 = t * t * t;
    pts.push(V(b0 * p0[0] + b1 * p1[0] + b2 * p2[0] + b3 * p3[0], b0 * p0[1] + b1 * p1[1] + b2 * p2[1] + b3 * p3[1]));
  }
}

export const OUTER_R = JAR.r + JAR.wall;
const NECK_OUT = JAR.rNeck + JAR.wall;
const Y_BASE = JAR.yFloor - JAR.base;
/** Top of the band; the jar's full height runs from Y_BASE to here. */
export const Y_TOP = JAR.yRim + 0.085;
export const Y_BOTTOM = Y_BASE;
const BAND_LOW = JAR.yNeck + 0.15;
/**
 * The cap in its own frame: y = 0 is the lid's underside, which sits on the rim when it is on.
 * It reaches from CAP_LOW (the band's lower edge) to CAP_HIGH, and out to CAP_R.
 */
export const CAP_LOW = BAND_LOW - JAR.yRim;
export const CAP_HIGH = Y_TOP - JAR.yRim;
export const CAP_R = NECK_OUT + 0.03 + 0.075;
/** The neck's thread: THREAD_TURNS turns, rising THREAD_PITCH a turn. The cap screws down it. */
export const THREAD_TURNS = 1.25;
export const THREAD_PITCH = 0.1;
const THREAD_LOW = BAND_LOW + 0.05;

/**
 * The glass as one closed solid of revolution: up the outside from the middle of the base, over
 * the rim, and back down the inside to the middle of the floor. Its inside follows the physics
 * outline or lies just outside it (the shoulder bulges past the straight chord the colliders use),
 * so a marble never looks sunk into the glass.
 */
function glassProfile(n) {
  const pts = [V(0, Y_BASE + 0.04), V(0.42, Y_BASE + 0.025), V(OUTER_R - 0.25, Y_BASE)];
  const heel = 0.17;
  arc(pts, OUTER_R - heel, Y_BASE + heel, heel, -90, 0, n);
  pts.push(V(OUTER_R, JAR.yShoulder));
  bezier(pts, [OUTER_R, JAR.yShoulder], [OUTER_R, JAR.yShoulder + 0.3], [NECK_OUT + 0.05, JAR.yNeck - 0.12], [NECK_OUT, JAR.yNeck], n * 2);
  // The bead the band's lower edge stops at.
  pts.push(V(NECK_OUT, JAR.yNeck + 0.03));
  arc(pts, NECK_OUT, JAR.yNeck + 0.075, 0.045, -90, 90, n);
  pts.push(V(NECK_OUT, JAR.yRim - JAR.wall / 2));
  arc(pts, JAR.rNeck + JAR.wall / 2, JAR.yRim - JAR.wall / 2, JAR.wall / 2, 0, 180, n);
  pts.push(V(JAR.rNeck, JAR.yNeck));
  bezier(pts, [JAR.rNeck, JAR.yNeck], [JAR.rNeck + 0.05, JAR.yNeck - 0.12], [JAR.r, JAR.yShoulder + 0.3], [JAR.r, JAR.yShoulder], n * 2);
  const inHeel = 0.12;
  pts.push(V(JAR.r, JAR.yFloor + inHeel));
  arc(pts, JAR.r - inHeel, JAR.yFloor + inHeel, inHeel, 0, -90, n);
  pts.push(V(0, JAR.yFloor));
  return pts;
}

/** The screw band: a ring with a knurled outside and a lip curling over the lid. */
function bandProfile(n) {
  const ri = NECK_OUT + 0.03;
  const ro = ri + 0.075;
  const lip = 0.72;
  const pts = [V(ri, BAND_LOW), V(ro - 0.02, BAND_LOW)];
  arc(pts, ro - 0.02, BAND_LOW + 0.02, 0.02, -90, 0, n);
  pts.push(V(ro, Y_TOP - 0.03));
  arc(pts, ro - 0.03, Y_TOP - 0.03, 0.03, 0, 90, n);
  pts.push(V(lip + 0.02, Y_TOP));
  arc(pts, lip + 0.02, Y_TOP - 0.02, 0.02, 90, 270, n);
  pts.push(V(ri, Y_TOP - 0.04));
  pts.push(V(ri, BAND_LOW));
  return { pts, ro };
}

/** The lid's visible middle: flat, with one raised ring, under the band's lip. */
function lidProfile() {
  const y = JAR.yRim;
  return [V(0, y), V(0.76, y), V(0.76, y + 0.03), V(0.6, y + 0.036), V(0.55, y + 0.05), V(0.5, y + 0.052), V(0.45, y + 0.04), V(0.2, y + 0.043), V(0, y + 0.045)];
}

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */

/** Per quality tier: segments around, and the marble sphere's detail. */
export const DETAIL = [
  { around: 128, arcs: 6, bandAround: 192, ribs: 96, sphere: [32, 24] },
  { around: 96, arcs: 5, bandAround: 144, ribs: 72, sphere: [24, 18] },
  { around: 64, arcs: 3, bandAround: 96, ribs: 48, sphere: [18, 12] },
];

export function buildJarGeometry(tier) {
  const d = DETAIL[tier];
  // Seam at the back (phiStart = pi: the lathe's x = sin(phi), z = cos(phi)).
  const glass = new THREE.LatheGeometry(glassProfile(d.arcs), d.around, Math.PI);

  const { pts, ro } = bandProfile(d.arcs);
  const band = new THREE.LatheGeometry(pts, d.bandAround, Math.PI);
  // Knurling: ribs pressed into the outside face, between the rounded top and bottom edges.
  const pos = band.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < ro - 0.004 || y < BAND_LOW + 0.035 || y > Y_TOP - 0.05) continue;
    const phi = Math.atan2(x, z);
    const k = 0.5 + 0.5 * Math.cos(phi * d.ribs);
    const nr = r - 0.011 * (1 - k);
    pos.setXYZ(i, (x / r) * nr, y, (z / r) * nr);
  }
  band.computeVertexNormals();

  const lid = new THREE.LatheGeometry(lidProfile(), d.around, Math.PI);
  band.translate(0, -JAR.yRim, 0);
  lid.translate(0, -JAR.yRim, 0);
  const threads = threadGeometry(d);

  // Embossed fill marks on the front left, like a measuring jar's: a major mark for every 10
  // marbles' worth of height, a minor one between, raised a hair off the glass.
  const marks = [];
  const phi0 = -0.48;
  const top = JAR.yShoulder - 0.06;
  const bottom = JAR.yFloor + 0.28;
  for (let k = 0; k <= 8; k++) {
    const major = k % 2 === 0;
    const box = new THREE.BoxGeometry(major ? 0.2 : 0.11, 0.024, 0.03);
    box.translate(major ? 0 : -0.045, 0, 0);
    box.rotateY(phi0);
    const y = bottom + ((top - bottom) * k) / 8;
    box.translate(Math.sin(phi0) * (OUTER_R + 0.004), y, Math.cos(phi0) * (OUTER_R + 0.004));
    marks.push(box);
  }
  const markGeometry = mergeGeometries(marks);
  marks.forEach((g) => g.dispose());

  return { glass, threads, band, lid, marks: markGeometry };
}

/**
 * The glass thread on the outside of the neck, seen while the cap is off: a rounded ridge winding
 * THREAD_TURNS times up from just above the bead, tapering in and out at its ends.
 */
function threadGeometry(d) {
  const steps = Math.round(d.around * THREAD_TURNS);
  const sides = 8;
  const r0 = NECK_OUT - 0.004;
  const pos = [];
  const index = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * THREAD_TURNS * Math.PI * 2 + 0.6;
    const y = THREAD_LOW + t * THREAD_TURNS * THREAD_PITCH;
    const ends = Math.min(1, t / 0.08, (1 - t) / 0.08);
    const h = 0.024 * Math.sin((Math.PI / 2) * ends); // how far it stands out
    const w = 0.016;
    const dir = [Math.sin(a), Math.cos(a)]; // lathe convention: x = sin, z = cos
    for (let k = 0; k <= sides; k++) {
      // A half-round cross-section, flat side on the neck.
      const u = Math.PI * (k / sides);
      const out = r0 + h * Math.sin(u);
      const dy = -w * Math.cos(u);
      pos.push(dir[0] * out, y + dy, dir[1] * out);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let k = 0; k < sides; k++) {
      const a = i * (sides + 1) + k;
      const b = a + sides + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Joins non-indexed BoxGeometries (position, normal, uv) into one geometry. */
function mergeGeometries(list) {
  const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const size = parts[0].attributes[name].itemSize;
    const total = parts.reduce((n, g) => n + g.attributes[name].count, 0);
    const arr = new Float32Array(total * size);
    let off = 0;
    for (const g of parts) {
      arr.set(g.attributes[name].array, off);
      off += g.attributes[name].array.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  parts.forEach((g, i) => g !== list[i] && g.dispose());
  return out;
}

/* ------------------------------------------------------------------ */
/* Materials                                                           */
/* ------------------------------------------------------------------ */

/**
 * The glass. On tiers 0 and 1 it is real transmission: thick, refracting the marbles behind it,
 * tinted faintly toward the page's blue where you look through more of it (the rim, the base).
 * Tier 2 fakes it with a see-through surface that only reflects, for weak GPUs.
 */
/**
 * A thin light line along the glass's outline (rim > 0), for the dark page, where clear glass
 * would otherwise vanish into the background. Added after the lighting, strongest edge on.
 */
function withRim(m, rim) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    prev?.(shader, renderer);
    shader.uniforms.uRim = { value: rim };
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform vec3 uRim;\nvoid main() {')
      .replace(
        '#include <opaque_fragment>',
        'outgoingLight += uRim * pow( 1.0 - clamp( abs( dot( normalize( normal ), normalize( vViewPosition ) ) ), 0.0, 1.0 ), 3.0 );\n#include <opaque_fragment>',
      );
  };
  return m;
}

export function glassMaterial(tier, tint, edge, rim = new THREE.Color(0, 0, 0)) {
  if (tier < 2) {
    const m = new THREE.MeshPhysicalMaterial({
      color: tint,
      transmission: 1,
      thickness: 0.06, // the two walls you look through, face on
      roughness: 0.02,
      ior: 1.5,
      attenuationColor: edge,
      attenuationDistance: 0.5,
      specularIntensity: 1,
      envMapIntensity: 1.4,
    });
    // A jar's walls are thin, so the glass you look through grows toward the outline, where you
    // look along the wall: that is what draws a glass jar's tinted edge lines and bends what is
    // behind it most at the sides. three.js uses one thickness everywhere; scale it by the angle.
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <transmission_fragment>',
        THREE.ShaderChunk.transmission_fragment.replace(
          'vec4 transmitted = getIBLVolumeRefraction(',
          'material.thickness *= 1.0 / max( pow( abs( dot( n, v ) ), 1.5 ), 0.08 );\n\tvec4 transmitted = getIBLVolumeRefraction(',
        ),
      );
    };
    m.customProgramCacheKey = () => 'jar-glass-v1';
    return withRim(m, rim);
  }
  const m = new THREE.MeshPhysicalMaterial({
    color: tint,
    roughness: 0.04,
    transparent: true,
    opacity: 0.22,
    envMapIntensity: 2.2,
    depthWrite: false,
  });
  m.customProgramCacheKey = () => 'jar-glass-flat-v1';
  return withRim(m, rim);
}

/** Brushed steel, warmed toward the page's bone, for the band and the lid. */
export function metalMaterial(color, roughness) {
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness: 1,
    roughness,
    clearcoat: 0.3,
    clearcoatRoughness: 0.25,
    envMapIntensity: 1.15,
  });
}

/**
 * The lid's top: lacquered tin, satin under a clear coat, like a real canning lid. A mirror finish
 * would show the studio's dark room whenever it is seen from above (the cap lying beside the
 * open jar); this one keeps reading as pale metal from every side.
 */
export function lidMaterial(color) {
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.55,
    roughness: 0.4,
    clearcoat: 0.7,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.2,
  });
}

/**
 * Glass marbles, drawn opaque (so the jar's transmission sees them) but shaded like glass: what
 * you see through a marble is computed in the shader. The view ray refracts into the sphere and
 * meets the core: three or four thin vanes (a cat's eye) for clear marbles, a soft swirl for milky
 * ones. The rim darkens and a caustic gathers opposite the light, and the material's own clearcoat
 * adds the reflections on top. Per marble: aCore (core color, linear) and aMarble (seed, milky).
 */
export function marbleMaterial({ body, milk, caustic, lightDir }) {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.08,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    ior: 1.5,
    envMapIntensity: 1.35,
  });
  const uniforms = {
    uRadius: { value: MARBLE_R },
    uLightDir: { value: lightDir.clone().normalize() },
    uBody: { value: body.clone() },
    uMilk: { value: milk.clone() },
    uCaustic: { value: caustic.clone() },
  };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uRadius;
uniform vec3 uLightDir;
attribute vec3 aCore;
attribute vec2 aMarble;
varying vec3 vLocalPos;
varying vec3 vLocalCam;
varying vec3 vLocalLight;
varying vec3 vCore;
varying vec2 vMarble;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
#ifdef USE_INSTANCING
mat4 jarInst = modelMatrix * instanceMatrix;
#else
mat4 jarInst = modelMatrix;
#endif
mat3 jarRot = mat3(jarInst);
float jarS2 = max(dot(jarRot[0], jarRot[0]), 1e-6);
vLocalPos = position / uRadius;
vLocalCam = (transpose(jarRot) * (cameraPosition - jarInst[3].xyz)) / (jarS2 * uRadius);
vLocalLight = normalize(transpose(jarRot) * uLightDir);
vCore = aCore;
vMarble = aMarble;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uBody;
uniform vec3 uMilk;
uniform vec3 uCaustic;
varying vec3 vLocalPos;
varying vec3 vLocalCam;
varying vec3 vLocalLight;
varying vec3 vCore;
varying vec2 vMarble;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  vec3 o = normalize(vLocalPos);
  vec3 d = normalize(vLocalPos - vLocalCam);
  vec3 ray = refract(d, o, 0.6667);
  float tExit = max(-2.0 * dot(o, ray), 0.0);
  float seed = vMarble.x;
  vec3 see;
  if (vMarble.y > 0.5) {
    // Milky: the swirl where the ray passes closest to the middle.
    vec3 p = o + ray * (tExit * 0.5);
    float a = atan(p.z, p.x);
    float band = sin(a * 2.0 + p.y * 5.0 + seed * 6.2831);
    float swirl = smoothstep(0.15, 0.75, band) * smoothstep(1.05, 0.2, length(p));
    see = mix(uMilk, vCore, swirl * 0.85);
  } else {
    // Clear with a cat's eye: the nearest vane the ray meets.
    see = uBody;
    float hitT = 1e3;
    float lit = 0.0;
    for (int k = 0; k < 4; k++) {
      float ang = float(k) * 0.7854 + seed * 6.2831;
      vec3 n = vec3(cos(ang), 0.0, sin(ang));
      float dn = dot(ray, n);
      if (abs(dn) < 1e-4) continue;
      float t = -dot(o, n) / dn;
      if (t <= 0.0 || t >= tExit || t >= hitT) continue;
      vec3 p = o + ray * t;
      float h = p.y / 0.8;
      float w = length(p.xz);
      if (abs(h) < 1.0 && w < 0.5 * (1.0 - h * h)) {
        hitT = t;
        lit = 0.55 + 0.45 * abs(dot(n, vLocalLight));
      }
    }
    if (hitT < 1e2) see = vCore * lit * (1.0 - 0.18 * hitT);
  }
  // Light gathers on the far side, opposite where it comes in.
  vec3 back = normalize(o + ray * tExit);
  see += uCaustic * pow(max(dot(back, -vLocalLight), 0.0), 10.0) * 0.55;
  // Toward the rim the glass reflects instead: what is seen through it fades out.
  float facing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  float rim = pow(1.0 - facing, 2.5);
  see *= 1.0 - 0.8 * rim;
  diffuseColor.rgb = see * 0.1;
  totalEmissiveRadiance += see * 0.82;
}`,
      );
  };
  m.customProgramCacheKey = () => 'jar-marble-v1';
  return m;
}

/* ------------------------------------------------------------------ */
/* Marbles' looks                                                      */
/* ------------------------------------------------------------------ */

/**
 * Each subject's marble, by SUBJECTS order: its core color from the page's --marble-* tokens, and
 * Reading's marbles milky (a swirl in white glass) where the others are clear with a cat's eye.
 */
export function marbleLooks(palette) {
  return SUBJECTS.map((s) => ({ core: palette.subjects[s.key], milky: s.key === 'R' }));
}

/** Each marble's own turn of its core, from its place in the jar (the same count looks the same). */
export function marbleSeed(i) {
  let s = (i + 1) * 16807;
  s = (s * 16807) % 2147483647;
  return s / 2147483647;
}

/** A soft round shadow for the floor under the jar (a radial gradient). */
export function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * A small photo studio to reflect: a dim warm room (what clear glass shows at its edges, so its
 * outline reads as dark lines on the light page), a softbox overhead and tall strips at the sides,
 * which draw the long highlights down the glass and the lid. Rendered once into an environment map.
 */
export function studioEnvironment(gl, size, dark = false) {
  const scene = new THREE.Scene();
  // On the dark page the room is lighter, so the glass's outline reads as light lines instead.
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(16, 12, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.045, 0.04, 0.036).multiplyScalar(dark ? 4.5 : 1), side: THREE.BackSide }),
  );
  scene.add(room);
  const panel = (w, h, intensity, pos, look) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.98, 0.95).multiplyScalar(intensity), side: THREE.DoubleSide }));
    mesh.position.set(...pos);
    mesh.lookAt(...look);
    scene.add(mesh);
  };
  panel(6, 6, 4, [0, 5.8, 0], [0, 0, 0]); // overhead softbox
  panel(1.2, 9, 16, [-6, 1, 2.5], [0, 1, 0]); // left strip, toward the camera
  panel(0.6, 9, 9, [6, 1, 1], [0, 1, 0]); // right strip
  panel(3, 1.6, 0.9, [-2.5, 2, 7.5], [0, 0.5, 0]); // small front fill, high left
  panel(16, 3, 0.3, [0, -5.9, 0], [0, 0, 0]); // floor bounce
  const pmrem = new THREE.PMREMGenerator(gl);
  const target = pmrem.fromScene(scene, 0.02, 0.1, 40, { size });
  pmrem.dispose();
  scene.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
  return target;
}
