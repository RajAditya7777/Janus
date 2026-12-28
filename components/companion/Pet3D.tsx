"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { petMotion } from "@/lib/companion/pet-motion";
import type { PetState } from "./CompanionProvider";
import type { Reaction } from "@/lib/companion/page-reactions";
import { voicePlaying } from "@/lib/companion/speech-clock";

export type PetPose = PetState | "hover" | "running";

export interface Pet3DProps {
  state: PetPose;
  /** Direction to the element being pointed at, in screen degrees (0 = right, 90 = down). */
  lookAngle: number | null;
  /** Direction to the cursor (degrees), updated without re-rendering; null = no cursor. */
  gazeRef: { readonly current: number | null };
  /** Whether the pup may follow the cursor right now (idle or listening). */
  gazeOn: boolean;
  reaction: Reaction | null;
  sleeping: boolean;
  /** 0..1, mic level while the visitor talks. */
  voiceLevel: number;
  /** How to rest when idle: standing, sitting, or lying down awake. */
  rest?: "stand" | "sit" | "lie";
  size: number;
  reduceMotion?: boolean;
}

/** Janus palette. */
const COL = {
  fur: 0x2e3d58, // navy-slate coat
  furDark: 0x243149,
  cream: 0xf6f1e8,
  blue: 0x358bfb,
  eye: 0x0b1220,
  iris: 0x4a9bff,
  nose: 0x121a28,
  pink: 0xff8fa3,
  tongue: 0xff6f8a,
};

/**
 * Jano: a husky pup in Janus colours, built entirely from three.js geometry (no images, no sprites).
 * Every part is a mesh with a pivot, so it can walk, run, sit, lie down to sleep, point a paw, flip,
 * spin, chase its tail, wag, talk and change its eyes (open, happy, sleepy, hearts, stars, dizzy, sad).
 * The WebGL context is created once; everything animates procedurally from props.
 */
export function Pet3D(props: Pet3DProps) {
  const { size } = props;
  const hostRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const reactionRef = useRef<{ type: Reaction; start: number } | null>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    if (props.reaction) reactionRef.current = { type: props.reaction, start: performance.now() };
  }, [props.reaction]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
    } catch {
      setFallback(true);
      return;
    }
    const W = size;
    const H = size;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(W, H);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setClearColor(0x000000, 0);
    host.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
    camera.position.set(0, 0.75, 6.1);
    camera.lookAt(0, 0.38, 0);

    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(2.5, 4, 5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x7fb3ff, 2.0);
    rim.position.set(-3, 2, -3);
    scene.add(rim);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x3a4a66, 0.35));

    // ── Materials ──
    const fur = new THREE.MeshPhysicalMaterial({ color: COL.fur, roughness: 0.62, sheen: 1, sheenColor: new THREE.Color(0x8fb4ff), sheenRoughness: 0.5 });
    const furDark = new THREE.MeshPhysicalMaterial({ color: COL.furDark, roughness: 0.7, sheen: 0.6, sheenColor: new THREE.Color(0x6f8fd0) });
    const cream = new THREE.MeshPhysicalMaterial({ color: COL.cream, roughness: 0.55, sheen: 1, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.4 });
    const gloss = new THREE.MeshPhysicalMaterial({ color: COL.eye, roughness: 0.05, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02 });
    const iris = new THREE.MeshPhysicalMaterial({ color: COL.iris, roughness: 0.15, clearcoat: 1, emissive: new THREE.Color(0x1d5fd6), emissiveIntensity: 0.35 });
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const nose = new THREE.MeshPhysicalMaterial({ color: COL.nose, roughness: 0.2, clearcoat: 1 });
    const mouthMat = new THREE.MeshStandardMaterial({ color: 0x3a1420, roughness: 0.6 });
    const tongueMat = new THREE.MeshPhysicalMaterial({ color: COL.tongue, roughness: 0.35, clearcoat: 0.6 });
    const pink = new THREE.MeshStandardMaterial({ color: COL.pink, roughness: 0.6 });
    const blush = new THREE.MeshBasicMaterial({ color: COL.pink, transparent: true, opacity: 0.45, depthWrite: false });
    const collarMat = new THREE.MeshPhysicalMaterial({ color: COL.blue, roughness: 0.25, metalness: 0.2, clearcoat: 1, emissive: new THREE.Color(COL.blue), emissiveIntensity: 0.25 });
    const lineMat = new THREE.MeshBasicMaterial({ color: COL.eye });

    const sph = (r: number, mat: THREE.Material, seg = 40) => new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), mat);

    // ── Rig ──
    const root = new THREE.Group(); // hops, flips, spins
    scene.add(root);
    const yawG = new THREE.Group(); // faces travel / target direction
    root.add(yawG);
    const body = new THREE.Group(); // breathing, pitch for sit / bow / lie down
    yawG.add(body);

    // Torso: navy coat with a cream chest and belly
    const torso = sph(0.5, fur);
    torso.scale.set(1.0, 0.86, 1.32);
    body.add(torso);
    const chest = sph(0.4, cream);
    chest.scale.set(0.95, 0.95, 0.8);
    chest.position.set(0, -0.05, 0.36);
    body.add(chest);
    const belly = sph(0.42, cream);
    belly.scale.set(0.9, 0.6, 1.15);
    belly.position.set(0, -0.2, 0.02);
    body.add(belly);

    // Collar with a glowing Janus tag
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.055, 16, 48), collarMat);
    collar.position.set(0, 0.26, 0.42);
    collar.rotation.x = Math.PI / 2 - 0.45;
    body.add(collar);
    const tag = new THREE.Group();
    tag.position.set(0, 0.06, 0.74);
    body.add(tag);
    const tagDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.03, 32), collarMat);
    tagDisc.rotation.x = Math.PI / 2;
    tag.add(tagDisc);
    for (let i = -1; i <= 1; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.1 - Math.abs(i) * 0.02, 0.012), white);
      bar.position.set(i * 0.032, 0, 0.018);
      tag.add(bar);
    }

    // Head
    const head = new THREE.Group();
    head.position.set(0, 0.52, 0.5);
    body.add(head);
    const skull = sph(0.46, fur);
    skull.scale.set(1.08, 0.94, 0.96);
    head.add(skull);
    const mask = sph(0.38, cream);
    mask.scale.set(1.08, 0.82, 0.75);
    mask.position.set(0, -0.1, 0.17);
    head.add(mask);
    // Everything on the face lies on its curve. Markings and eyes used to sit on a flat plane in front of
    // the round head, which looked right from the front but floated off the face when it turned sideways.
    /** Front surface of the head (skull or mask, whichever is further forward) at x, y. */
    const faceZ = (x: number, y: number) => {
      const dome = (rx: number, ry: number, rz: number, cy: number, cz: number) => cz + rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2 - ((y - cy) / ry) ** 2));
      return Math.max(dome(0.497, 0.432, 0.442, 0, 0), dome(0.41, 0.312, 0.285, -0.1, 0.17));
    };
    /** A soft marking that hugs the face: raised a touch in the middle, its edge tucked under the fur. */
    const marking = (cx: number, cy: number, w: number, h: number, lift: number, taper = 0) => {
      const g = new THREE.RingGeometry(0.001, 1, 40, 10);
      const pos = g.attributes.position as THREE.BufferAttribute;
      const base = faceZ(cx, cy);
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i);
        const v = pos.getY(i);
        const x = u * w * (1 - taper * v);
        const y = v * h;
        pos.setXYZ(i, x, y, faceZ(cx + x, cy + y) - base + lift * (1 - (u * u + v * v)) - 0.005);
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, cream);
      m.position.set(cx, cy, base);
      head.add(m);
      return m;
    };
    /** A spot on the face that eyes are attached to, turned to face outward like the surface there. */
    const EYE_X = 0.168;
    const faceSpot = (parent: THREE.Object3D, s: number, y = 0.04) => {
      const g = new THREE.Group();
      const x = s * EYE_X;
      const z = faceZ(x, y);
      g.position.set(x, y, z);
      g.rotation.y = Math.atan((faceZ(x - 0.02, y) - faceZ(x + 0.02, y)) / 0.04) * 0.9;
      parent.add(g);
      return g;
    };
    marking(0, 0.18, 0.066, 0.215, 0.016, 0.3); // the white stripe up the forehead
    // Eyebrow dots (husky markings) that move with the expression
    const BROW_Y = 0.185;
    const brows = [-1, 1].map((s) => marking(s * 0.165, BROW_Y, 0.056, 0.034, 0.02));

    // Neck, so the head sits on the body instead of floating
    const neck = sph(0.3, fur, 28);
    neck.scale.set(1, 1.15, 1);
    neck.position.set(0, 0.32, 0.36);
    body.add(neck);
    // Husky cheeks (one soft shape blending into the mask) and a chest tuft
    [-1, 1].forEach((s) => {
      const f = sph(0.2, cream, 32);
      f.scale.set(0.9, 0.92, 0.95);
      f.position.set(s * 0.275, -0.12, 0.13);
      head.add(f);
    });
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.24, 20), cream);
    tuft.rotation.x = Math.PI;
    tuft.position.set(0, -0.02, 0.66);
    tuft.scale.z = 0.6;
    body.add(tuft);

    // Snout, nose, mouth, tongue
    const snout = new THREE.Group();
    snout.position.set(0, -0.15, 0.36);
    head.add(snout);
    const muzzle = sph(0.2, cream);
    muzzle.scale.set(1.15, 0.78, 0.95);
    snout.add(muzzle);
    const noseM = sph(0.07, nose, 24);
    noseM.scale.set(1.3, 0.85, 0.9);
    noseM.position.set(0, 0.07, 0.165);
    snout.add(noseM);
    [-1, 1].forEach((s) => {
      const n = sph(0.016, mouthMat, 10);
      n.position.set(s * 0.032, 0.055, 0.22);
      snout.add(n);
      // whisker spots
      for (let i = 0; i < 3; i++) {
        const w = sph(0.009, lineMat, 8);
        w.position.set(s * (0.1 + i * 0.035), 0.0 - i * 0.012, 0.15 - i * 0.02);
        snout.add(w);
      }
    });
    const noseHi = sph(0.018, white, 12);
    noseHi.position.set(-0.03, 0.1, 0.217);
    snout.add(noseHi);
    const mouth = sph(0.085, mouthMat, 24);
    mouth.scale.set(1.25, 0.15, 0.6);
    mouth.position.set(0, -0.07, 0.115);
    snout.add(mouth);
    const tongue = sph(0.06, tongueMat, 20);
    tongue.scale.set(1.0, 0.45, 1.3);
    tongue.position.set(0, -0.1, 0.16);
    tongue.visible = false;
    snout.add(tongue);
    // Little smile: two soft curves drawn on the muzzle itself, so they stay on it from every angle
    const smile = new THREE.Group();
    snout.add(smile);
    const muzzleZ = (x: number, y: number) => 0.19 * Math.sqrt(Math.max(0, 1 - (x / 0.23) ** 2 - (y / 0.156) ** 2));
    const drawn = (pts: [number, number][]) =>
      smile.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, muzzleZ(x, y) + 0.001))), 24, 0.0065, 8), lineMat));
    [-1, 1].forEach((s) => drawn([[0, -0.022], [s * 0.012, -0.042], [s * 0.036, -0.052], [s * 0.062, -0.046], [s * 0.08, -0.028]]));
    const cheeks = [-1, 1].map((s) => {
      const c = sph(0.07, blush, 16);
      c.scale.set(1.1, 0.6, 0.25);
      c.position.set(s * 0.29, -0.09, 0.325);
      c.rotation.y = s * 0.75;
      head.add(c);
      return c;
    });

    // Eyes: every expression is its own little set of meshes
    type EyeSet = { group: THREE.Group; parts: THREE.Object3D[] };
    const eyeSets: Record<string, EyeSet> = {};
    const mkSet = (name: string) => {
      const g = new THREE.Group();
      head.add(g);
      eyeSets[name] = { group: g, parts: [] };
      return eyeSets[name]!;
    };
    // open
    const open = mkSet("open");
    const openEyes = [-1, 1].map((s) => {
      const e = new THREE.Group();
      const ball = sph(0.09, gloss, 32);
      ball.scale.set(1, 1.12, 0.27);
      e.add(ball);
      const ir = sph(0.06, iris, 28);
      ir.scale.set(1, 1.1, 0.2);
      ir.position.z = 0.0155;
      e.add(ir);
      const pupil = sph(0.034, gloss, 16);
      pupil.scale.set(1, 1.1, 0.16);
      pupil.position.z = 0.0245;
      e.add(pupil);
      const hi1 = sph(0.022, white, 12);
      hi1.scale.z = 0.3;
      hi1.position.set(0.028 * -s + 0.01, 0.035, 0.0265);
      e.add(hi1);
      const hi2 = sph(0.011, white, 10);
      hi2.scale.z = 0.3;
      hi2.position.set(-0.02, -0.03, 0.0275);
      e.add(hi2);
      faceSpot(open.group, s).add(e);
      return { e, ir, pupil };
    });
    open.parts = openEyes.map((o) => o.e);
    // happy ^ ^
    const happy = mkSet("happy");
    [-1, 1].forEach((s) => {
      const a = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.022, 10, 28, Math.PI), gloss);
      a.position.set(0, -0.02, 0.008);
      a.scale.z = 0.7;
      faceSpot(happy.group, s).add(a);
    });
    // closed (sleepy) ‿ ‿
    const closed = mkSet("closed");
    [-1, 1].forEach((s) => {
      const a = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 10, 28, Math.PI), gloss);
      a.rotation.z = Math.PI;
      a.position.set(0, 0.02, 0.008);
      a.scale.z = 0.7;
      faceSpot(closed.group, s).add(a);
    });
    // shapes for hearts, stars, Zzz
    const heartShape = new THREE.Shape();
    heartShape.moveTo(0, -0.9);
    heartShape.bezierCurveTo(-1.5, 0.1, -0.7, 1.25, 0, 0.45);
    heartShape.bezierCurveTo(0.7, 1.25, 1.5, 0.1, 0, -0.9);
    const heartGeo = new THREE.ExtrudeGeometry(heartShape, { depth: 0.35, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 4, curveSegments: 24 });
    heartGeo.center();
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.42 : 1;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      if (i) starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const starGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08, bevelSegments: 3 });
    starGeo.center();
    const heartMat = new THREE.MeshPhysicalMaterial({ color: 0xff4d79, roughness: 0.25, clearcoat: 1, emissive: new THREE.Color(0xff2d5f), emissiveIntensity: 0.25 });
    const starMat = new THREE.MeshPhysicalMaterial({ color: 0xffc94a, roughness: 0.25, clearcoat: 1, emissive: new THREE.Color(0xffb000), emissiveIntensity: 0.3 });
    const hearts = mkSet("hearts");
    [-1, 1].forEach((s) => {
      const h = new THREE.Mesh(heartGeo, heartMat);
      h.scale.setScalar(0.085);
      h.position.z = 0.012;
      faceSpot(hearts.group, s).add(h);
      hearts.parts.push(h);
    });
    const stars = mkSet("stars");
    [-1, 1].forEach((s) => {
      const st = new THREE.Mesh(starGeo, starMat);
      st.scale.setScalar(0.085);
      st.position.z = 0.012;
      faceSpot(stars.group, s).add(st);
      stars.parts.push(st);
    });
    // dizzy @ @
    const dizzy = mkSet("dizzy");
    [-1, 1].forEach((s) => {
      const ring = new THREE.Group();
      ring.position.z = 0.014;
      ring.add(new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.014, 8, 28, Math.PI * 1.6), gloss));
      const inner = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.012, 8, 20, Math.PI * 1.5), gloss);
      inner.rotation.z = 1.5;
      ring.add(inner);
      faceSpot(dizzy.group, s).add(ring);
      dizzy.parts.push(ring);
    });
    const setEyes = (name: string) => {
      for (const [k, v] of Object.entries(eyeSets)) v.group.visible = k === name;
    };

    // Ears (pivot at the base so they can perk, flop and twitch)
    const ears = [-1, 1].map((s) => {
      const pivot = new THREE.Group();
      pivot.position.set(s * 0.27, 0.32, 0.02);
      pivot.rotation.z = -s * 0.32;
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.4, 32), fur);
      outer.position.y = 0.18;
      outer.scale.z = 0.55;
      pivot.add(outer);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 24), pink);
      inner.position.set(0, 0.16, 0.06);
      inner.scale.z = 0.35;
      pivot.add(inner);
      const tip = sph(0.05, furDark, 16);
      tip.position.y = 0.35;
      tip.scale.set(0.9, 1.1, 0.5);
      pivot.add(tip);
      head.add(pivot);
      return pivot;
    });

    // Legs (pivot at hip / shoulder)
    const legs = (
      [
        [-0.25, 0.34, "fl"],
        [0.25, 0.34, "fr"],
        [-0.25, -0.38, "bl"],
        [0.25, -0.38, "br"],
      ] as const
    ).map(([x, z, id]) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, -0.2, z);
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.2, 8, 20), id.startsWith("f") ? cream : fur);
      leg.position.y = -0.17;
      pivot.add(leg);
      const paw = sph(0.13, cream, 24);
      paw.scale.set(1, 0.7, 1.25);
      paw.position.set(0, -0.34, 0.04);
      pivot.add(paw);
      for (let tIdx = -1; tIdx <= 1; tIdx++) {
        const toe = sph(0.045, cream, 12);
        toe.position.set(tIdx * 0.055, -0.36, 0.16);
        pivot.add(toe);
      }
      body.add(pivot);
      return { pivot, id };
    });
    const [fl, fr, bl, br] = legs;

    // Tail: three segments curling up, cream tip
    const tail = new THREE.Group();
    tail.position.set(0, 0.12, -0.6);
    body.add(tail);
    const tailSegs: THREE.Group[] = [];
    let parent: THREE.Object3D = tail;
    [0.13, 0.125, 0.115, 0.1, 0.085].forEach((r, i, all) => {
      const seg = new THREE.Group();
      if (i) seg.position.y = 0.14;
      const m = sph(r, i >= all.length - 2 ? cream : fur, 24);
      m.scale.set(1, 1.35, 1);
      m.position.y = 0.07;
      seg.add(m);
      parent.add(seg);
      parent = seg;
      tailSegs.push(seg);
    });
    tail.rotation.x = -0.9;

    // Floor shadow (procedural gradient, no image file)
    const shadowCanvas = document.createElement("canvas");
    shadowCanvas.width = shadowCanvas.height = 128;
    const sg = shadowCanvas.getContext("2d")!;
    const grd = sg.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, "rgba(10,16,30,0.5)");
    grd.addColorStop(1, "rgba(10,16,30,0)");
    sg.fillStyle = grd;
    sg.fillRect(0, 0, 128, 128);
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -0.68;
    scene.add(shadow);

    // Floating particles: Zzz while asleep, hearts, sparkles
    const zShape = new THREE.Shape();
    const zp: [number, number][] = [
      [0, 1], [1, 1], [1, 0.78], [0.3, 0.22], [1, 0.22], [1, 0], [0, 0], [0, 0.22], [0.7, 0.78], [0, 0.78],
    ];
    zp.forEach(([x, y], i) => (i ? zShape.lineTo(x, y) : zShape.moveTo(x, y)));
    const zGeo = new THREE.ExtrudeGeometry(zShape, { depth: 0.25, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2 });
    zGeo.center();
    const zMat = new THREE.MeshPhysicalMaterial({ color: 0xdce9ff, roughness: 0.3, clearcoat: 1, emissive: new THREE.Color(COL.blue), emissiveIntensity: 0.35, transparent: true });
    const zzz = [0, 1, 2].map(() => {
      const m = new THREE.Mesh(zGeo, zMat.clone());
      m.visible = false;
      scene.add(m);
      return m;
    });
    const floaters = Array.from({ length: 5 }, () => {
      const m = new THREE.Mesh(heartGeo, heartMat);
      m.visible = false;
      scene.add(m);
      return m;
    });
    const sparkles = Array.from({ length: 6 }, () => {
      const m = new THREE.Mesh(starGeo, starMat);
      m.visible = false;
      scene.add(m);
      return m;
    });

    // ── Animation state ──
    const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
    const lerpAngle = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
    let blinkAt = performance.now() + 2200;
    let blinkStart = -1;
    let yaw = 0;
    let headYaw = 0;
    let headPitch = 0;
    let headRoll = 0;
    let crouch = 0; // 0 standing, 1 lying down
    let sit = 0;
    let bow = 0;
    let wasAsleep = false;
    let wokeAt = -10_000;
    let frame = 0;
    let disposed = false;
    let last = performance.now();
    let lie = 0;
    let settle = 0; // lean that decays after stopping
    let wasMoving = false;
    // Springs: ears and tail lag behind the body, so they flop and swing like real ones.
    const earSpring = [0, 1].map(() => ({ x: 0, vx: 0, z: 0, vz: 0 }));
    const tailSpring = { y: 0, v: 0 };
    const segSprings = [0, 0, 0, 0, 0].map(() => ({ a: 0, v: 0 }));
    let glance = { yaw: 0, pitch: 0, until: 0 };
    const spring = (o: { v: number }, pos: number, target: number, k: number, d: number) => {
      o.v += ((target - pos) * k - o.v * d) * dt;
      return pos + o.v * dt;
    };
    let dt = 0.016;

    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (document.hidden) return;
      // Sitting still (idle, nothing moving, no trick playing) it only needs ~30 frames a second:
      // half the GPU and CPU work for the same look.
      const pm = propsRef.current;
      const calmNow = pm.state === "idle" && !pm.reaction && petMotion.frame.speed < 4 && petMotion.frame.phase === "ground" && !reactionRef.current;
      if (calmNow && now - last < 30) return;
      dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const p = propsRef.current;
      const gazeAngle = p.gazeOn ? p.gazeRef.current : null;
      const calm = p.reduceMotion ? 0.3 : 1;
      const st = p.state;
      const asleep = p.sleeping && st === "idle";
      if (wasAsleep && !asleep) wokeAt = now;
      wasAsleep = asleep;
      const sinceWake = (now - wokeAt) / 1000;
      // Locomotion comes from the physics (lib/companion/locomotion.ts), not from the pet's mood:
      // the legs move exactly as fast as the pup really travels, so its feet never slide.
      const m = petMotion.frame;
      const speed = m.speed;
      const airborne = m.phase === "air";
      const moving = speed > 6 || airborne;
      const running = moving && m.gait === "gallop";
      const trotting = moving && m.gait === "trot";
      const gait = m.stride * Math.PI * 2;
      const effort = Math.min(1, speed / 440);
      // Crouch before a jump, and the knees absorbing the landing.
      const spring01 = m.phase === "crouch" ? Math.sin((m.phaseT * Math.PI) / 2) : m.phase === "land" ? Math.sin(((1 - m.phaseT) * Math.PI) / 2) * 0.85 : 0;
      // Rising (+1) … falling (-1) while in the air.
      const rise = airborne ? Math.max(-1, Math.min(1, -m.vy / 1100)) : 0;

      // Reactions
      const r = reactionRef.current;
      const re = r ? (now - r.start) / 1000 : 0;
      const dur: Partial<Record<Reaction, number>> = { flip: 1.0, spin: 0.9, chase: 1.8, wave: 1.5, cheer: 1.4, hearts: 1.8, hop: 0.8, wiggle: 0.9, nod: 0.8, stretch: 1.8, yawn: 1.6, scratch: 1.6, shake: 0.9, bow: 1.4, sniff: 2.2, look: 2.4, hi: 2.2, tap: 1.2 };
      const rDur = r ? (dur[r.type] ?? 1) : 0;
      if (r && re > rDur) reactionRef.current = null;
      const on = (k: Reaction) => !!r && r.type === k && re <= rDur;
      const k = r ? Math.min(1, re / rDur) : 0;

      // ── Facing: profile when travelling, toward the target when pointing, front otherwise ──
      let yawT = 0;
      if (moving || m.phase === "turn") {
        // Side-on when walking across; turned away when walking up the page, toward you when walking down.
        const up = airborne || speed < 1 ? 0 : Math.max(-1, Math.min(1, -m.vy / speed));
        yawT = m.facing * (up > 0 ? 1.2 + up * 0.95 : 1.2 * (1 + up * 0.55));
      }
      else if (p.lookAngle != null) yawT = Math.cos((p.lookAngle * Math.PI) / 180) * 0.7;
      else if (gazeAngle != null && !asleep) yawT = Math.cos((gazeAngle * Math.PI) / 180) * 0.35; // the body turns a little toward the cursor too
      else if (asleep) yawT = 0.35;
      if (on("chase")) yawT = k * Math.PI * 4 * (p.reduceMotion ? 0 : 1);
      yaw = on("chase") ? yawT : lerpAngle(yaw, yawT, moving ? 0.18 : 0.1);
      yawG.rotation.y = yaw;

      // ── Pose blends: lying down to sleep, resting, sitting, play bow ──
      const restPose = st === "idle" && !moving && !r ? (p.rest ?? "stand") : "stand";
      crouch = lerp(crouch, asleep ? 1 : 0, 0.06);
      lie = lerp(lie, restPose === "lie" && !asleep ? 1 : 0, 0.05);
      crouch = Math.max(crouch, lie * 0.85);
      sit = lerp(sit, on("hi") || on("scratch") || (st === "listening" && !moving) || st === "thinking" || restPose === "sit" ? 1 : 0, 0.08);
      // A small forward lean as it brakes after a run, then it settles back.
      if (wasMoving && !moving) settle = 1;
      wasMoving = moving;
      settle = Math.max(0, settle - dt * 2.2);
      bow = lerp(bow, on("bow") || on("stretch") ? Math.sin(k * Math.PI) : 0, 0.2);
      body.rotation.x =
        -sit * 0.38 + bow * 0.42 + crouch * 0.05 + Math.sin(settle * Math.PI) * 0.12 * Math.max(0.3, effort) + (moving && !airborne ? Math.sin(gait * 2) * (running ? 0.07 : 0.03) : 0) - rise * 0.32 + spring01 * 0.08;
      const restY = -crouch * 0.28 - sit * 0.1 - bow * 0.12 - spring01 * 0.16;

      // ── Vertical motion: breathing, gait bounce, hops, flips ──
      let y = restY;
      const breathe = Math.sin(t * (asleep ? 1.3 : 2.4)) * (asleep ? 0.015 : 0.02);
      body.scale.set(1 + breathe * 0.6, 1 + breathe, 1 + breathe * 0.4);
      // Each footfall lifts the body a little: barely at a walk, more at a trot, a lot at a gallop.
      if (moving && !airborne) y += Math.abs(Math.sin(gait)) * (running ? 0.13 : trotting ? 0.07 : 0.03) * calm;
      const hopping = on("hop") || on("cheer") || on("hearts") || on("flip") || on("wave");
      if (hopping) y += Math.sin(Math.min(1, k * 1.15) * Math.PI) * (on("flip") ? 1.0 : 0.5) * calm;
      if (st === "celebrating") y += Math.abs(Math.sin(t * 7)) * 0.25 * calm;
      if (sinceWake < 0.6) y += Math.sin((sinceWake / 0.6) * Math.PI) * 0.45 * calm; // startled jump on waking
      root.position.y = y;
      root.rotation.x = on("flip") ? -easeInOut(Math.min(1, k * 1.1)) * Math.PI * 2 * (p.reduceMotion ? 0 : 1) : 0;
      root.rotation.y = on("spin") ? easeInOut(k) * Math.PI * 2 * (p.reduceMotion ? 0 : 1) : 0;
      // Weight shift while standing: a slow sway from one side to the other.
      const sway = st === "idle" && !moving && !asleep ? Math.sin(t * 0.6) * 0.025 : 0;
      root.rotation.z = on("shake") ? Math.sin(re * 40) * 0.12 * (1 - k) : on("wiggle") ? Math.sin(re * 22) * 0.14 * (1 - k) : lerp(root.rotation.z, moving ? -m.facing * 0.06 * effort + Math.sin(gait) * 0.02 : sway, 0.1);
      // Squash on take-off and landing, a slight stretch in the air.
      root.scale.set(1 + spring01 * 0.06, 1 - spring01 * 0.1 + (airborne ? 0.04 : 0), 1 + spring01 * 0.06);

      // ── Legs: a real footfall pattern for each gait ──
      // Order: front-left, front-right, back-left, back-right. Offsets are fractions of one stride.
      //   walk  : 4-beat (back-left, front-left, back-right, front-right), always 3 feet down
      //   trot  : diagonal pairs move together
      //   gallop: front pair then back pair, each slightly staggered
      const offsets = running ? [0, 0.08, 0.5, 0.58] : trotting ? [0, 0.5, 0.5, 0] : [0.25, 0.75, 0, 0.5];
      const amp = (running ? 0.95 : trotting ? 0.62 : 0.3 + 0.2 * Math.min(1, speed / 115)) * calm;
      const lift = running ? 0.075 : trotting ? 0.055 : 0.035;
      legs.forEach(({ pivot }, i) => {
        if (airborne) {
          // In the air: front legs reach forward as it rises and reach down to land; back legs push back.
          pivot.rotation.x = i < 2 ? -0.5 - rise * 0.45 : 0.45 + rise * 0.4;
          pivot.position.y = -0.2 + 0.05;
          return;
        }
        const ph = gait + offsets[i]! * Math.PI * 2;
        pivot.rotation.x = moving ? Math.sin(ph) * amp : 0;
        // The paw lifts only on the forward swing; on the ground it stays planted.
        pivot.position.y = -0.2 + (moving ? Math.max(0, Math.cos(ph)) * lift : 0);
      });
      // Bent knees when crouching to jump or absorbing a landing.
      fl!.pivot.rotation.x -= spring01 * 0.45;
      fr!.pivot.rotation.x -= spring01 * 0.45;
      bl!.pivot.rotation.x += spring01 * 0.7;
      br!.pivot.rotation.x += spring01 * 0.7;
      // lie down: legs fold forward / back
      fl!.pivot.rotation.x += -crouch * 1.25 - bow * 1.0;
      fr!.pivot.rotation.x += -crouch * 1.25 - bow * 1.0;
      bl!.pivot.rotation.x += crouch * 1.3 + sit * 1.25;
      br!.pivot.rotation.x += crouch * 1.3 + sit * 1.25;
      // sitting: front legs stay straight under the chest
      fl!.pivot.rotation.x += sit * 0.38;
      fr!.pivot.rotation.x += sit * 0.38;
      // pointing paw, waving, scratching
      const pointing = !moving && p.lookAngle != null && (st === "pointing" || st === "speaking" || st === "waiting");
      if (pointing) {
        const a = (p.lookAngle! * Math.PI) / 180;
        fr!.pivot.rotation.x = lerp(fr!.pivot.rotation.x, -1.3 - Math.max(-0.4, Math.min(0.6, -Math.sin(a) * 0.6)) + Math.sin(t * 5) * 0.05, 0.5);
      }
      if (on("wave") || st === "hover") fr!.pivot.rotation.x = -2.0 + Math.sin(t * 16) * 0.35;
      // "Hi!": paw raised high, waving side to side like a hand.
      // "Tap": lifts a front paw slowly, presses it down on the link (at 0.6 s), then lifts it off.
      if (on("tap")) {
        const press = re < 0.45 ? -1.75 * (re / 0.45) : re < 0.65 ? -1.75 + ((re - 0.45) / 0.2) * 1.1 : re < 0.9 ? -0.65 - ((re - 0.65) / 0.25) * 0.8 : -1.45 * Math.max(0, (rDur - re) / 0.3);
        fr!.pivot.rotation.x = lerp(fr!.pivot.rotation.x, press, 0.45);
      }
      if (on("hi")) {
        const lift = Math.min(1, re / 0.25) * Math.min(1, (rDur - re) / 0.3);
        fr!.pivot.rotation.x = lerp(fr!.pivot.rotation.x, -2.55 * lift, 0.5);
      }
      if (st === "celebrating" || on("cheer")) {
        fl!.pivot.rotation.x = -1.8 + Math.sin(t * 14) * 0.3;
        fr!.pivot.rotation.x = -1.8 - Math.sin(t * 14) * 0.3;
      }
      if (on("scratch")) br!.pivot.rotation.x = -0.4 + Math.sin(re * 32) * 0.4;
      fr!.pivot.rotation.z = on("hi") ? -0.25 + Math.sin(re * 13) * 0.5 : on("wave") || st === "hover" ? -0.3 : 0;

      // ── Head: look at target / cursor, tilt when listening or thinking ──
      let hy = 0;
      let hp = asleep ? 0.45 : 0;
      let hr = 0;
      const angle = p.lookAngle ?? (st === "idle" || st === "listening" ? gazeAngle : null);
      if (angle != null && !asleep && !moving) {
        const a = (angle * Math.PI) / 180;
        hy = Math.cos(a) * (p.lookAngle != null ? 0.25 : 0.62);
        hp = Math.sin(a) * 0.42;
      }
      if (st === "listening") {
        hr = 0.28 + p.voiceLevel * 0.1;
        hp -= 0.08;
      }
      if (st === "thinking") {
        hr = -0.22;
        hp = -0.3;
        hy = 0.2 + Math.sin(t * 1.3) * 0.1;
      }
      if (st === "speaking") hp += Math.sin(t * 9) * 0.04;
      if (st === "error") {
        hp = 0.3;
        hr = 0.1;
      }
      // Idle glances: now and then it looks somewhere else for a moment.
      if (st === "idle" && !asleep && !moving && gazeAngle == null) {
        if (now > glance.until + 1500 && Math.random() < dt * 0.4) glance = { yaw: (Math.random() - 0.5) * 1.1, pitch: (Math.random() - 0.6) * 0.4, until: now + 900 + Math.random() * 1400 };
        if (now < glance.until) {
          hy += glance.yaw;
          hp += glance.pitch;
        }
      }
      if (on("sniff")) {
        hp = 0.55 + Math.sin(re * 3) * 0.08;
        hy = Math.sin(re * 2.2) * 0.45;
        snout.scale.setScalar(1 + Math.max(0, Math.sin(re * 28)) * 0.05);
      } else snout.scale.setScalar(1);
      if (on("look")) {
        hy = k < 0.45 ? -0.7 : k < 0.9 ? 0.7 : 0;
        hp = -0.08;
      }
      if (on("nod")) hp += Math.sin(re * 18) * 0.25;
      if (on("tap")) hp += Math.max(0, Math.sin(((re - 0.35) / 0.5) * Math.PI)) * 0.22 * (re > 0.35 && re < 0.85 ? 1 : 0); // looks down at its paw as it presses
      if (on("hi")) {
        hr = 0.2 + Math.sin(re * 3) * 0.05;
        hp = -0.14;
        hy = 0;
      }
      if (on("yawn")) hp = -0.45 * Math.sin(k * Math.PI);
      if (on("scratch")) hr = 0.35;
      if (sit > 0.5 && st === "idle") hp -= 0.1;
      // Head counter-bobs against the stride so the eyes stay level, like a real dog.
      if (moving) hp -= Math.sin(gait * 2) * 0.05;
      if (lie > 0.5 && !asleep) hp -= 0.15;
      headYaw = lerp(headYaw, hy, on("look") ? 0.06 : 0.12);
      headPitch = lerp(headPitch, hp, 0.12);
      headRoll = lerp(headRoll, hr, 0.12);
      head.rotation.set(headPitch, headYaw, headRoll);

      // ── Ears: perk when listening, flop when sad or asleep, flap when running ──
      ears.forEach((ear, i) => {
        const s = i ? 1 : -1;
        let ex = 0;
        let ez = -s * 0.32;
        if (st === "listening") {
          ex = -0.25;
          ez = -s * 0.18 + (i ? Math.sin(t * 12) * p.voiceLevel * 0.3 : 0);
        } else if (asleep || st === "error") {
          ex = 0.55;
          ez = -s * 0.75;
        } else if (moving) {
          ex = 0.35 + Math.sin(gait * 2 + i) * 0.25;
        } else if (st === "speaking") {
          ez += Math.sin(t * 9 + i) * 0.06;
        } else if (Math.sin(t * 0.7 + i * 2) > 0.985) {
          ez += Math.sin(t * 40) * 0.15; // random twitch
        }
        // Springy ears: they overshoot and wobble when the head moves or the pup lands.
        const es = earSpring[i]!;
        const kick = (root.position.y - restY) * 0.6 + (moving ? Math.sin(gait * 2) * 0.1 : 0);
        es.vx += ((ex + kick - es.x) * 160 - es.vx * 12) * dt;
        es.x += es.vx * dt;
        es.vz += ((ez - es.z) * 160 - es.vz * 12) * dt;
        es.z += es.vz * dt;
        ear.rotation.x = es.x;
        ear.rotation.z = es.z;
      });

      // ── Tail: wag speed carries mood ──
      const wagSpeed = asleep ? 1 : st === "error" ? 1.5 : st === "celebrating" || st === "hover" || on("hearts") || on("bow") ? 22 : moving ? 16 : st === "speaking" ? 10 : 6;
      const wagAmp = asleep ? 0.08 : st === "error" ? 0.05 : st === "celebrating" || st === "hover" ? 0.75 : 0.4;
      tailSpring.y = spring(tailSpring, tailSpring.y, Math.sin(t * wagSpeed) * wagAmp * calm, 220, 14);
      tail.rotation.y = tailSpring.y;
      tail.rotation.x = lerp(tail.rotation.x, asleep || lie > 0.5 ? -0.25 : st === "error" ? 0.3 : -0.95, 0.1);
      // Each segment follows the one before with a little delay: the wag travels down the tail.
      tailSegs.forEach((s, i) => {
        if (!i) return;
        const ss = segSprings[i]!;
        ss.a = spring(ss, ss.a, tailSpring.y * 0.35, 260, 16);
        s.rotation.y = ss.a;
        s.rotation.x = -0.32 - (asleep ? 0.12 : 0) - i * 0.02;
      });

      // ── Mouth: talks while speaking, pants when happy, yawns ──
      let mo = 0;
      // Lip sync: the mouth moves only while the voice is actually playing, in a syllable rhythm.
      if (st === "speaking" && voicePlaying()) mo = 0.15 + Math.max(0, Math.sin(t * 15.5)) * 0.5 + Math.max(0, Math.sin(t * 6.3 + 1)) * 0.35;
      if (st === "hover" || st === "celebrating" || moving) mo = Math.max(mo, 0.55 + Math.sin(t * 14) * 0.1);
      if (on("hi")) mo = Math.max(mo, 0.6);
      if (on("yawn")) mo = Math.sin(k * Math.PI) * 1.4;
      if (sinceWake < 0.8) mo = 0.9;
      mouth.scale.y = lerp(mouth.scale.y, 0.15 + mo * 0.6, 0.35);
      tongue.visible = mo > 0.5 && !on("yawn");
      tongue.position.y = -0.1 - mo * 0.03;
      smile.visible = mo < 0.3;

      // ── Eyes ──
      if (now > blinkAt) {
        blinkStart = now;
        blinkAt = now + 2400 + Math.random() * 3200;
      }
      const bk = blinkStart > 0 ? (now - blinkStart) / 150 : 2;
      const blink = bk < 1 ? Math.max(0.08, Math.abs(Math.cos(bk * Math.PI))) : 1;
      const expr = asleep || on("yawn")
        ? "closed"
        : on("hearts")
          ? "hearts"
          : st === "celebrating" || on("cheer")
            ? "stars"
            : on("flip") && k > 0.6
              ? "dizzy"
              : on("chase") && k > 0.5
                ? "dizzy"
                : st === "hover" || on("hi") || on("wave") || on("hop") || on("bow") || on("scratch") || moving
                  ? "happy"
                  : "open";
      setEyes(expr);
      if (expr === "open") {
        const wide = sinceWake < 1 ? 1.3 : st === "listening" ? 1.12 : 1;
        const lid = st === "error" ? 0.6 : st === "thinking" ? 0.8 : 1;
        openEyes.forEach(({ e, ir, pupil }) => {
          e.scale.set(wide, wide * blink * lid, wide);
          const lx = Math.cos(((angle ?? 90) * Math.PI) / 180) * (angle != null ? 0.028 : 0);
          const ly = st === "thinking" ? 0.03 : -Math.sin(((angle ?? 90) * Math.PI) / 180) * (angle != null ? 0.022 : 0);
          ir.position.x = pupil.position.x = lx;
          ir.position.y = pupil.position.y = ly;
        });
      }
      eyeSets.hearts!.parts.forEach((h, i) => h.scale.setScalar(0.085 * (1 + Math.sin(t * 10 + i) * 0.15)));
      eyeSets.stars!.parts.forEach((s, i) => (s.rotation.z = t * 3 * (i ? 1 : -1)));
      eyeSets.dizzy!.parts.forEach((d, i) => (d.rotation.z = t * 8 * (i ? 1 : -1)));
      brows.forEach((b, i) => {
        const s = i ? 1 : -1;
        b.position.y = lerp(b.position.y, st === "listening" || sinceWake < 1 ? BROW_Y + 0.035 : st === "error" ? BROW_Y - 0.02 : BROW_Y, 0.2);
        b.position.z = faceZ(b.position.x, b.position.y); // slides along the forehead, not off it
        b.rotation.z = lerp(b.rotation.z, st === "error" ? s * 0.5 : st === "thinking" ? (i ? 0.4 : 0) : 0, 0.2);
      });
      cheeks.forEach((c) => ((c.material as THREE.MeshBasicMaterial).opacity = st === "hover" || on("hearts") || st === "celebrating" ? 0.75 : 0.4));

      // Collar tag glints
      collarMat.emissiveIntensity = 0.2 + (st === "listening" ? 0.4 + p.voiceLevel * 0.6 : st === "thinking" ? 0.3 + Math.sin(t * 8) * 0.25 : 0.05);

      // ── Particles ──
      const headWorld = new THREE.Vector3();
      head.getWorldPosition(headWorld);
      zzz.forEach((z, i) => {
        z.visible = asleep && crouch > 0.6;
        if (!z.visible) return;
        const ph = (t * 0.45 + i / 3) % 1;
        z.position.set(headWorld.x + 0.35 + ph * 0.55, headWorld.y + 0.35 + ph * 0.9, headWorld.z);
        z.scale.setScalar(0.12 + ph * 0.14);
        z.rotation.z = Math.sin(t * 2 + i) * 0.3;
        (z.material as THREE.MeshPhysicalMaterial).opacity = Math.sin(ph * Math.PI);
      });
      floaters.forEach((f, i) => {
        f.visible = on("hearts");
        if (!f.visible) return;
        const ph = (k * 1.4 + i * 0.17) % 1;
        f.position.set(Math.sin(i * 2.3) * 0.7, 0.6 + ph * 1.2, 0.3);
        f.scale.setScalar(0.09 * Math.sin(ph * Math.PI));
        f.rotation.y = t * 3;
      });
      sparkles.forEach((s, i) => {
        s.visible = st === "celebrating" || on("cheer") || (on("flip") && k > 0.7);
        if (!s.visible) return;
        const a = (i / sparkles.length) * Math.PI * 2 + t * 1.5;
        s.position.set(Math.cos(a) * 1.05, 0.3 + Math.sin(a * 2) * 0.35, Math.sin(a) * 0.4);
        s.scale.setScalar(0.06 + Math.abs(Math.sin(t * 6 + i)) * 0.04);
        s.rotation.z = t * 4;
      });

      // Shadow shrinks as the pup leaves the ground
      const sh = 1 - Math.min(0.55, Math.max(0, root.position.y - restY) * 0.6);
      shadow.scale.set(sh * (1 + crouch * 0.2), sh, 1);

      renderer.render(scene, camera);
    };
    // Compile every material's shader up front, off the main thread where the GPU allows, including
    // the hidden ones (hearts, stars, Zzz, other eyes). Otherwise each compiles mid-animation the
    // first time it shows and the page stutters exactly while the visitor is scrolling.
    let started = false;
    const start = () => {
      if (started || disposed) return;
      started = true;
      frame = requestAnimationFrame(loop);
    };
    const hidden: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    const compiled = renderer.compileAsync(scene, camera);
    hidden.forEach((o) => (o.visible = false));
    compiled.then(start, start);
    setTimeout(start, 1_500);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          geos.add(o.geometry);
          mats.add(o.material as THREE.Material);
        }
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      shadowTex.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, [size]);

  if (fallback) return <div style={{ width: size, height: size }} aria-hidden />;
  return <div ref={hostRef} style={{ width: size, height: size, pointerEvents: "none" }} aria-hidden />;
}

function easeInOut(x: number) {
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}
