import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  ConstructorSceneData,
  KitchenModuleItem,
  WardrobeSection,
  RoomObstacleItem,
  HandleKind,
  HandleOrientation,
  HandlePlacement,
  computeKitchenWorktopCut,
  resolveEffectiveDrawerDepth,
} from './constructorPresets';

export interface DraggedLibraryPreviewItem {
  kind: 'module' | 'obstacle';
  name: string;
  width: number;
  height: number;
  depth: number;
  category?: 'lower' | 'upper' | 'tall' | 'anthresole';
  elevationY: number;
}

interface SceneViewport3DProps {
  scene: ConstructorSceneData;
  selectedId: string | null;
  multiSelectedIds?: string[];
  photorealMode?: boolean;
  onSelect: (
    id: string | null,
    kind: 'module' | 'section' | 'obstacle' | null,
    screenPos?: { x: number; y: number },
    ctrlKey?: boolean
  ) => void;
  onDoubleClickItem?: (id: string, kind: 'module' | 'section' | 'obstacle') => void;
  doorsOpen: boolean;
  xrayMode: boolean;
  cameraPreset: '3d' | 'front' | 'top' | 'left' | 'right';
  onMoveItem?: (
    id: string,
    kind: 'module' | 'obstacle',
    newPositionX: number,
    newElevationY?: number,
    newWall?: 'center' | 'left' | 'right',
    newPositionZ?: number
  ) => void;
  draggedLibraryItem?: DraggedLibraryPreviewItem | null;
  onDropLibraryItem?: (
    positionX: number,
    elevationY: number,
    wall: 'center' | 'left' | 'right'
  ) => void;
}

const MM_TO_M = 0.001; // 1000mm = 1.0 unit in Three.js

let GLOBAL_SUPPRESS_EDGES = false;

// Shared immutable unit geometries reused across all boxes & edge contours
const UNIT_BOX_GEOMETRY = new THREE.BoxGeometry(1, 1, 1);
UNIT_BOX_GEOMETRY.userData = { shared: true };

const UNIT_BOX_EDGES_GEOMETRY = new THREE.EdgesGeometry(UNIT_BOX_GEOMETRY);
(UNIT_BOX_EDGES_GEOMETRY as any).userData = { shared: true };

const EDGE_MATERIAL_POOL = new Map<string, THREE.LineBasicMaterial>();
const STD_MATERIAL_POOL = new Map<string, THREE.MeshStandardMaterial>();

function getSharedEdgeMaterial(color = 0x1e242b, opacity = 0.32): THREE.LineBasicMaterial {
  const qOpacity = Math.round(opacity * 100) / 100;
  const visible = qOpacity > 0.001;
  const key = `${color}_${qOpacity}_${visible ? 1 : 0}`;
  let mat = EDGE_MATERIAL_POOL.get(key);
  if (!mat) {
    mat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: qOpacity,
      visible,
    });
    mat.userData = { pooled: true };
    EDGE_MATERIAL_POOL.set(key, mat);
  }
  return mat;
}

function getPooledStdMaterial(opts: {
  color: string | number;
  roughness?: number;
  metalness?: number;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
  emissive?: string | number;
  emissiveIntensity?: number;
}): THREE.MeshStandardMaterial {
  const cHex =
    typeof opts.color === 'number'
      ? `#${opts.color.toString(16).padStart(6, '0')}`
      : String(opts.color).toLowerCase();
  const rough = Math.round((opts.roughness ?? 0.5) * 100) / 100;
  const metal = Math.round((opts.metalness ?? 0.05) * 100) / 100;
  const opac = Math.round((opts.opacity ?? 1) * 100) / 100;
  const transp = Boolean(opts.transparent || opac < 1);
  const dWrite = opts.depthWrite ?? !transp;
  const emHex =
    opts.emissive !== undefined
      ? typeof opts.emissive === 'number'
        ? `#${opts.emissive.toString(16).padStart(6, '0')}`
        : String(opts.emissive).toLowerCase()
      : '#000000';
  const emInt = Math.round((opts.emissiveIntensity ?? 0) * 100) / 100;
  const key = `${cHex}|${rough}|${metal}|${transp ? 1 : 0}|${opac}|${dWrite ? 1 : 0}|${emHex}|${emInt}`;
  let mat = STD_MATERIAL_POOL.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(opts.color as any),
      roughness: rough,
      metalness: metal,
      transparent: transp,
      opacity: opac,
      depthWrite: dWrite,
      emissive: new THREE.Color(emHex),
      emissiveIntensity: emInt,
    });
    mat.userData = { pooled: true };
    STD_MATERIAL_POOL.set(key, mat);
  }
  return mat;
}

function createEdgeLines(geometry: THREE.BufferGeometry, color = 0x1e242b, opacity = 0.32) {
  const effectiveOpacity = GLOBAL_SUPPRESS_EDGES ? 0 : opacity;
  const edges =
    geometry === UNIT_BOX_GEOMETRY ? UNIT_BOX_EDGES_GEOMETRY : new THREE.EdgesGeometry(geometry);
  const line = new THREE.LineSegments(edges, getSharedEdgeMaterial(color, effectiveOpacity));
  // Prevent Three.js raycaster from matching LineSegments with large world-unit threshold
  line.userData.ignoreRaycast = true;
  line.raycast = () => {};
  return line;
}

function createBoxWithEdges(
  wMm: number,
  hMm: number,
  dMm: number,
  material: THREE.Material,
  edgeColor = 0x1e242b,
  edgeOpacity = 0.32,
  ignoreRaycast = false
): THREE.Group {
  const group = new THREE.Group();
  const sx = Math.max(1, wMm) * MM_TO_M;
  const sy = Math.max(1, hMm) * MM_TO_M;
  const sz = Math.max(1, dMm) * MM_TO_M;

  const mesh = new THREE.Mesh(UNIT_BOX_GEOMETRY, material);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  if (ignoreRaycast) {
    mesh.userData.ignoreRaycast = true;
  }
  group.add(mesh);
  if (!GLOBAL_SUPPRESS_EDGES && edgeOpacity > 0.001) {
    const edgeLine = createEdgeLines(UNIT_BOX_GEOMETRY, edgeColor, edgeOpacity);
    edgeLine.scale.set(sx, sy, sz);
    group.add(edgeLine);
  }
  if (ignoreRaycast) {
    group.userData.ignoreRaycast = true;
  }
  return group;
}

/**
 * Merges static Mesh and LineSegments descendants inside a local module/room group by material
 * so each module renders in ~3-6 draw calls instead of 60-120 draw calls.
 * Respects `userData.mergeBoundary` (stops recursion at sub-selectables) and `userData.noMerge`.
 */
function mergeStaticGroupChildren(root: THREE.Group) {
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const meshBuckets = new Map<
    string,
    { material: THREE.Material; ignoreRaycast: boolean; sources: THREE.Mesh[]; geoms: THREE.BufferGeometry[] }
  >();
  const lineBuckets = new Map<
    string,
    { material: THREE.Material; sources: THREE.LineSegments[]; geoms: THREE.BufferGeometry[] }
  >();
  const removableContainers: THREE.Object3D[] = [];

  const collect = (node: THREE.Object3D, isRoot: boolean) => {
    if (!isRoot && node.userData?.mergeBoundary) {
      return;
    }
    if (!isRoot && node.userData?.noMerge) {
      return;
    }
    if (node instanceof THREE.Mesh) {
      const mat = node.material;
      if (
        !Array.isArray(mat) &&
        node.visible !== false &&
        (mat as any)?.opacity !== 0 &&
        node.geometry
      ) {
        const ign = Boolean(node.userData?.ignoreRaycast || node.parent?.userData?.ignoreRaycast);
        const key = `${mat.uuid}__${ign ? 1 : 0}`;
        let bucket = meshBuckets.get(key);
        if (!bucket) {
          bucket = { material: mat, ignoreRaycast: ign, sources: [], geoms: [] };
          meshBuckets.set(key, bucket);
        }
        const relMat = new THREE.Matrix4().multiplyMatrices(invRoot, node.matrixWorld);
        let g = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone();
        // Keep consistent attributes across all geometries (position + normal)
        for (const attrName of Object.keys(g.attributes)) {
          if (attrName !== 'position' && attrName !== 'normal') {
            g.deleteAttribute(attrName);
          }
        }
        if (!g.attributes.normal) {
          g.computeVertexNormals();
        }
        g.applyMatrix4(relMat);
        bucket.sources.push(node);
        bucket.geoms.push(g);
      }
      return;
    }
    if (node instanceof THREE.LineSegments) {
      const mat = node.material;
      if (
        !Array.isArray(mat) &&
        node.visible !== false &&
        mat.visible !== false &&
        node.geometry
      ) {
        const key = mat.uuid;
        let bucket = lineBuckets.get(key);
        if (!bucket) {
          bucket = { material: mat, sources: [], geoms: [] };
          lineBuckets.set(key, bucket);
        }
        const relMat = new THREE.Matrix4().multiplyMatrices(invRoot, node.matrixWorld);
        let g = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone();
        for (const attrName of Object.keys(g.attributes)) {
          if (attrName !== 'position') {
            g.deleteAttribute(attrName);
          }
        }
        g.applyMatrix4(relMat);
        bucket.sources.push(node);
        bucket.geoms.push(g);
      }
      return;
    }
    if (!isRoot && node.children.length === 0) {
      removableContainers.push(node);
      return;
    }
    // Traverse children copy because array might mutate later
    const childrenCopy = [...node.children];
    childrenCopy.forEach((c) => collect(c, false));
    if (!isRoot) {
      removableContainers.push(node);
    }
  };

  collect(root, true);

  meshBuckets.forEach((bucket) => {
    if (bucket.geoms.length === 0) return;
    try {
      const mergedGeom =
        bucket.geoms.length === 1 ? bucket.geoms[0] : mergeGeometries(bucket.geoms, false);
      if (!mergedGeom) {
        bucket.geoms.forEach((g) => g.dispose());
        return;
      }
      if (bucket.geoms.length > 1) {
        bucket.geoms.forEach((g) => g.dispose());
      }
      bucket.sources.forEach((src) => {
        if (src.geometry && !src.geometry.userData?.shared) {
          src.geometry.dispose();
        }
        src.parent?.remove(src);
      });
      const mergedMesh = new THREE.Mesh(mergedGeom, bucket.material);
      mergedMesh.castShadow = false;
      mergedMesh.receiveShadow = false;
      if (bucket.ignoreRaycast) {
        mergedMesh.userData.ignoreRaycast = true;
      }
      root.add(mergedMesh);
    } catch {
      bucket.geoms.forEach((g) => g.dispose());
    }
  });

  lineBuckets.forEach((bucket) => {
    if (bucket.geoms.length === 0) return;
    try {
      const mergedGeom =
        bucket.geoms.length === 1 ? bucket.geoms[0] : mergeGeometries(bucket.geoms, false);
      if (!mergedGeom) {
        bucket.geoms.forEach((g) => g.dispose());
        return;
      }
      if (bucket.geoms.length > 1) {
        bucket.geoms.forEach((g) => g.dispose());
      }
      bucket.sources.forEach((src) => {
        if (src.geometry && !(src.geometry as any).userData?.shared) {
          src.geometry.dispose();
        }
        src.parent?.remove(src);
      });
      const mergedLine = new THREE.LineSegments(mergedGeom, bucket.material);
      mergedLine.userData.ignoreRaycast = true;
      mergedLine.raycast = () => {};
      root.add(mergedLine);
    } catch {
      bucket.geoms.forEach((g) => g.dispose());
    }
  });

  // Prune now-empty intermediate wrapper groups
  removableContainers.forEach((c) => {
    if (c.parent && c.children.length === 0 && !c.userData?.selectableId && !c.userData?.noMerge) {
      c.parent.remove(c);
    }
  });
}

/**
 * Places a local module/obstacle group (where X is 0..width along the wall and Z is 0..depth out from the wall)
 * onto the specified room wall ('center', 'left', 'right'), with optional depth offset into the room.
 */
function placeGroupOnWall(
  group: THREE.Object3D,
  wall: 'center' | 'left' | 'right',
  posAlongWallMm: number,
  itemWidthMm: number,
  startX: number,
  backWallZ: number,
  roomW: number,
  depthOffsetMm = 0
) {
  if (wall === 'left') {
    // Left wall runs along Z from backWallZ forward (+Z), facing +X into the room.
    // depthOffsetMm moves forward into the room (+X)
    group.position.set(
      (startX + depthOffsetMm) * MM_TO_M,
      0,
      (backWallZ + posAlongWallMm + itemWidthMm) * MM_TO_M
    );
    group.rotation.set(0, Math.PI / 2, 0);
  } else if (wall === 'right') {
    // Right wall runs along Z from backWallZ forward (+Z), facing -X into the room.
    // depthOffsetMm moves forward into the room (-X)
    group.position.set(
      (startX + roomW - depthOffsetMm) * MM_TO_M,
      0,
      (backWallZ + posAlongWallMm) * MM_TO_M
    );
    group.rotation.set(0, -Math.PI / 2, 0);
  } else {
    // Center wall runs along X from startX to startX + roomW, facing +Z.
    // depthOffsetMm moves forward into the room (+Z)
    group.position.set(
      (startX + posAlongWallMm) * MM_TO_M,
      0,
      (backWallZ + depthOffsetMm) * MM_TO_M
    );
    group.rotation.set(0, 0, 0);
  }
}

/**
 * Builds realistic 3D concealed hinges on carcass side panels and doors.
 */
function buildHinges3D(
  targetGroup: THREE.Group,
  t: number,
  modW: number,
  doorH: number,
  baseY: number,
  carcassFrontZ: number,
  hingeSide: 'left' | 'right',
  chromeMat: THREE.Material,
  darkMat: THREE.Material
) {
  const hingeCount = doorH > 1600 ? 4 : doorH > 900 ? 3 : 2;
  const offsets =
    hingeCount === 4
      ? [90, doorH * 0.38, doorH * 0.65, doorH - 90]
      : hingeCount === 3
        ? [90, doorH / 2, doorH - 90]
        : [90, doorH - 90];

  offsets.forEach((off) => {
    const hy = baseY + off;
    const isLeft = hingeSide === 'left';
    // Mounting cruciform plate on carcass side panel
    const plate = createBoxWithEdges(10, 28, 36, chromeMat, 0x475569, 0.4);
    plate.position.set(
      (isLeft ? t + 5 : modW - t - 5) * MM_TO_M,
      hy * MM_TO_M,
      (carcassFrontZ - 26) * MM_TO_M
    );
    // Articulated chrome hinge arm with adjusting screws
    const arm = createBoxWithEdges(8, 16, 24, chromeMat, 0x475569, 0.4);
    arm.position.set(
      (isLeft ? t + 10 : modW - t - 10) * MM_TO_M,
      hy * MM_TO_M,
      (carcassFrontZ - 10) * MM_TO_M
    );
    // Hinge round cup
    const cupGeom = new THREE.CylinderGeometry(0.016, 0.016, 0.01, 14);
    const cup = new THREE.Mesh(cupGeom, darkMat);
    cup.rotation.x = Math.PI / 2;
    cup.position.set(
      (isLeft ? t + 16 : modW - t - 16) * MM_TO_M,
      hy * MM_TO_M,
      (carcassFrontZ + t / 2) * MM_TO_M
    );
    targetGroup.add(plate, arm, cup);
  });
}

/**
 * Builds pneumatic gas lift struts on anthresoles and lift-up doors.
 */
function buildGasLifts3D(
  targetGroup: THREE.Group,
  innerW: number,
  localCenterX: number,
  baseElevY: number,
  doorH: number,
  carcassCenterZ: number,
  doorsOpen: boolean,
  chromeMat: THREE.Material,
  darkMat: THREE.Material
) {
  [-1, 1].forEach((dir) => {
    const gasSideX = localCenterX + dir * (innerW / 2 - 12);
    const pivotY = baseElevY + doorH * 0.4;
    // Mounting bracket on carcass side
    const bracket = createBoxWithEdges(6, 24, 18, darkMat);
    bracket.position.set(
      gasSideX * MM_TO_M,
      (baseElevY + doorH * 0.25) * MM_TO_M,
      (carcassCenterZ - 20) * MM_TO_M
    );
    // Pneumatic cylinder (angled)
    const cylGeom = new THREE.CylinderGeometry(0.009, 0.009, 0.12, 12);
    const cylMesh = new THREE.Mesh(cylGeom, darkMat);
    cylMesh.rotation.x = doorsOpen ? -0.65 : -0.22;
    cylMesh.position.set(
      gasSideX * MM_TO_M,
      pivotY * MM_TO_M,
      carcassCenterZ * MM_TO_M
    );
    // Chrome piston rod extending to facade bracket
    const rodGeom = new THREE.CylinderGeometry(0.005, 0.005, 0.09, 10);
    const rodMesh = new THREE.Mesh(rodGeom, chromeMat);
    rodMesh.rotation.x = cylMesh.rotation.x;
    rodMesh.position.set(
      gasSideX * MM_TO_M,
      (pivotY + 28) * MM_TO_M,
      (carcassCenterZ + 32) * MM_TO_M
    );
    targetGroup.add(bracket, cylMesh, rodMesh);
  });
}

/**
 * Builds a configurable 3D handle ('bar', 'edge', 'knob') or omits it ('push_to_open', 'overhang', 'gola', 'none'),
 * respecting orientation, placement, fine X/Y offsets, color, and ergonomic tall-cabinet positioning.
 */
function buildFacadeHandle3D(params: {
  targetGroup: THREE.Group;
  doorW: number;
  doorH: number;
  facadeThickness: number;
  doorCenterX: number; // mm in targetGroup coordinates
  doorCenterY: number; // mm in targetGroup coordinates
  doorFrontZ: number;  // mm in targetGroup coordinates (front surface of facade)
  defaultSide: 'left' | 'right' | 'center_top' | 'center_bottom' | 'center';
  mod: KitchenModuleItem;
  scene: ConstructorSceneData;
  doorVerticalZone?: 'standard' | 'full_tall' | 'upper_tall' | 'lower_tall';
}) {
  const {
    targetGroup,
    doorW,
    doorH,
    facadeThickness,
    doorCenterX,
    doorCenterY,
    doorFrontZ,
    defaultSide,
    mod,
    scene,
    doorVerticalZone = 'standard',
  } = params;

  const handleType: HandleKind =
    mod.handleType || scene.materials.defaultHandleType || 'bar';

  if (
    handleType === 'none' ||
    handleType === 'push_to_open' ||
    handleType === 'overhang' ||
    handleType === 'gola'
  ) {
    return;
  }

  const handleColorHex =
    mod.handleColor || scene.materials.defaultHandleColor || '#1E242B';
  const isLightChrome =
    handleColorHex.toLowerCase() === '#d0d7de' ||
    handleColorHex.toLowerCase() === '#cbd5e1' ||
    handleColorHex.toLowerCase() === '#d4af37';

  const handleMat = getPooledStdMaterial({
    color: handleColorHex,
    roughness: isLightChrome ? 0.25 : 0.42,
    metalness: isLightChrome ? 0.85 : 0.45,
  });

  const rawOrientation: HandleOrientation =
    mod.handleOrientation || scene.materials.defaultHandleOrientation || 'auto';
  const rawPlacement: HandlePlacement =
    mod.handlePlacement || scene.materials.defaultHandlePlacement || 'auto';

  const isDrawerOrLift =
    defaultSide === 'center_top' ||
    defaultSide === 'center_bottom' ||
    defaultSide === 'center';

  const isHorizontal =
    rawOrientation === 'horizontal' ||
    (rawOrientation === 'auto' &&
      (isDrawerOrLift || rawPlacement === 'center'));

  // Compute handle dimensions BEFORE positioning so the handle tips stay strictly inside the facade
  const maxBarSpanMm = Math.max(40, (isHorizontal ? doorW : doorH) - 24);
  const barLengthMm = Math.min(
    168,
    Math.min(maxBarSpanMm, Math.max(96, (isHorizontal ? doorW : doorH) - 40))
  );
  const barLengthM = barLengthMm * MM_TO_M;

  const maxProfileSpanMm = Math.max(40, (isHorizontal ? doorW : doorH) - 16);
  const profileLenMm = Math.min(
    maxProfileSpanMm,
    Math.min(Math.max(120, (isHorizontal ? doorW : doorH) * 0.45), 240)
  );

  const handleHalfWMm =
    handleType === 'knob'
      ? 14
      : handleType === 'edge'
        ? isHorizontal
          ? profileLenMm / 2
          : 9
        : isHorizontal
          ? barLengthMm / 2
          : 5;
  const handleHalfHMm =
    handleType === 'knob'
      ? 14
      : handleType === 'edge'
        ? isHorizontal
          ? 9
          : profileLenMm / 2
        : isHorizontal
          ? 5
          : barLengthMm / 2;

  // Determine base X & Y in mm relative to door center
  let relX = 0; // -doorW/2 .. +doorW/2
  let relY = 0; // -doorH/2 .. +doorH/2

  const edgeMarginX = Math.max(25, Math.min(40, doorW / 2 - handleHalfWMm - 10));
  // Margin from the nearest edge to the handle CENTER (so the handle tip stays ~35 mm inside the facade)
  const tipClearanceY = handleType === 'bar' && !isHorizontal ? 35 : 40;
  const edgeMarginY =
    !isHorizontal && (handleType === 'bar' || handleType === 'edge')
      ? handleHalfHMm + tipClearanceY
      : Math.max(handleHalfHMm + 14, Math.min(40, doorH / 2 - handleHalfHMm));

  // Horizontal X position
  if (rawPlacement === 'center' || isDrawerOrLift) {
    relX = 0;
  } else if (defaultSide === 'left') {
    relX = -doorW / 2 + edgeMarginX;
  } else if (defaultSide === 'right') {
    relX = doorW / 2 - edgeMarginX;
  }

  // Vertical Y position (tip stays strictly inside facade bounds)
  if (rawPlacement === 'center' || rawPlacement === 'middle') {
    relY = 0;
  } else if (rawPlacement === 'top') {
    relY = doorH / 2 - edgeMarginY;
  } else if (rawPlacement === 'bottom') {
    relY = -doorH / 2 + edgeMarginY;
  } else {
    // Standard rule:
    // - Lower doors: near top edge (tip ~35-40 mm below top edge)
    // - Upper doors, Anthresoles, and Refrigerator big upper door: near bottom edge (tip ~35-40 mm above bottom edge)
    if (doorVerticalZone === 'full_tall' || doorVerticalZone === 'upper_tall' || mod.category === 'upper' || mod.category === 'anthresole') {
      relY = -doorH / 2 + edgeMarginY;
    } else if (doorVerticalZone === 'lower_tall' || mod.category === 'lower') {
      relY = doorH / 2 - edgeMarginY;
    } else if (defaultSide === 'center_top') {
      relY = doorH > 200 ? doorH / 2 - edgeMarginY : 0;
    } else if (defaultSide === 'center_bottom') {
      relY = -doorH / 2 + edgeMarginY;
    } else {
      relY = doorH / 2 - edgeMarginY;
    }
  }

  // Apply user fine offsets (mm) and clamp strictly inside the facade using actual handle half-extents
  const offsetX = mod.handleOffsetX || 0;
  const offsetY = mod.handleOffsetY || 0;
  const maxRelX = Math.max(0, doorW / 2 - handleHalfWMm - 10);
  const maxRelY = Math.max(0, doorH / 2 - handleHalfHMm - 10);
  relX = Math.max(-maxRelX, Math.min(maxRelX, relX + offsetX));
  relY = Math.max(-maxRelY, Math.min(maxRelY, relY + offsetY));

  const handleGroup = new THREE.Group();

  if (handleType === 'knob') {
    // Cylindrical knob
    const stemGeom = new THREE.CylinderGeometry(0.005, 0.005, 0.014, 14);
    stemGeom.rotateX(Math.PI / 2);
    const stem = new THREE.Mesh(stemGeom, handleMat);
    stem.position.z = 0.007;
    handleGroup.add(stem);

    const capGeom = new THREE.CylinderGeometry(0.014, 0.012, 0.01, 20);
    capGeom.rotateX(Math.PI / 2);
    const cap = new THREE.Mesh(capGeom, handleMat);
    cap.position.z = 0.016;
    handleGroup.add(cap);

    handleGroup.position.set(
      (doorCenterX + relX) * MM_TO_M,
      (doorCenterY + relY) * MM_TO_M,
      doorFrontZ * MM_TO_M
    );
  } else if (handleType === 'edge') {
    // Торцевая профильная ручка (mounts onto top/bottom or side edge of the facade)
    if (isHorizontal) {
      // Mount on top or bottom horizontal edge of the facade
      const mountOnBottom =
        mod.category === 'upper' ||
        mod.category === 'anthresole' ||
        doorVerticalZone === 'upper_tall' ||
        rawPlacement === 'bottom';
      const edgeY = mountOnBottom
        ? doorCenterY - doorH / 2 + 2
        : doorCenterY + doorH / 2 - 2;
      // Top/bottom plate + front lip
      const topPlate = new THREE.Mesh(
        new THREE.BoxGeometry(
          profileLenMm * MM_TO_M,
          0.003,
          (facadeThickness + 22) * MM_TO_M
        ),
        handleMat
      );
      topPlate.position.set(0, 0, (-facadeThickness / 2 + 11) * MM_TO_M);
      handleGroup.add(topPlate);

      const frontLip = new THREE.Mesh(
        new THREE.BoxGeometry(profileLenMm * MM_TO_M, 0.018, 0.004),
        handleMat
      );
      frontLip.position.set(
        0,
        mountOnBottom ? 0.007 : -0.007,
        0.02
      );
      handleGroup.add(frontLip);

      const edgeMaxRelX = Math.max(0, doorW / 2 - profileLenMm / 2 - 8);
      handleGroup.position.set(
        (doorCenterX + Math.max(-edgeMaxRelX, Math.min(edgeMaxRelX, offsetX))) * MM_TO_M,
        edgeY * MM_TO_M,
        doorFrontZ * MM_TO_M
      );
    } else {
      // Mount on left or right vertical edge of the facade
      const mountOnLeft = defaultSide === 'left';
      const edgeX = mountOnLeft
        ? doorCenterX - doorW / 2 + 2
        : doorCenterX + doorW / 2 - 2;
      const sidePlate = new THREE.Mesh(
        new THREE.BoxGeometry(
          0.003,
          profileLenMm * MM_TO_M,
          (facadeThickness + 22) * MM_TO_M
        ),
        handleMat
      );
      sidePlate.position.set(0, 0, (-facadeThickness / 2 + 11) * MM_TO_M);
      handleGroup.add(sidePlate);

      const frontLip = new THREE.Mesh(
        new THREE.BoxGeometry(0.018, profileLenMm * MM_TO_M, 0.004),
        handleMat
      );
      frontLip.position.set(mountOnLeft ? 0.007 : -0.007, 0, 0.02);
      handleGroup.add(frontLip);

      handleGroup.position.set(
        edgeX * MM_TO_M,
        (doorCenterY + relY) * MM_TO_M,
        doorFrontZ * MM_TO_M
      );
    }
  } else {
    // Standard bar handle ('bar' — Ручка-скоба)
    const legSpanM = Math.max(0.032, Math.min(barLengthM - 0.028, barLengthM * 0.8));

    const barGeom = isHorizontal
      ? new THREE.BoxGeometry(barLengthM, 0.01, 0.01)
      : new THREE.BoxGeometry(0.01, barLengthM, 0.01);
    const barMesh = new THREE.Mesh(barGeom, handleMat);
    barMesh.position.z = 0.022;
    handleGroup.add(barMesh);

    const legGeom = new THREE.BoxGeometry(0.008, 0.008, 0.022);
    const leg1 = new THREE.Mesh(legGeom, handleMat);
    const leg2 = new THREE.Mesh(legGeom, handleMat);
    if (isHorizontal) {
      leg1.position.set(-legSpanM / 2, 0, 0.011);
      leg2.position.set(legSpanM / 2, 0, 0.011);
    } else {
      leg1.position.set(0, -legSpanM / 2, 0.011);
      leg2.position.set(0, legSpanM / 2, 0.011);
    }
    handleGroup.add(leg1, leg2);

    handleGroup.position.set(
      (doorCenterX + relX) * MM_TO_M,
      (doorCenterY + relY) * MM_TO_M,
      doorFrontZ * MM_TO_M
    );
  }

  targetGroup.add(handleGroup);
}

const SceneViewport3DComponent: React.FC<SceneViewport3DProps> = ({
  scene,
  selectedId,
  multiSelectedIds = [],
  photorealMode = false,
  onSelect,
  onDoubleClickItem,
  doorsOpen,
  xrayMode,
  cameraPreset,
  onMoveItem,
  draggedLibraryItem,
  onDropLibraryItem,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const contentGroupRef = useRef<THREE.Group | null>(null);
  const roomGroupRef = useRef<THREE.Group | null>(null);
  const wardrobeGroupRef = useRef<THREE.Group | null>(null);
  const kitchenModulesGroupRef = useRef<THREE.Group | null>(null);
  const kitchenObstaclesGroupRef = useRef<THREE.Group | null>(null);
  const worktopsGroupRef = useRef<THREE.Group | null>(null);
  const selectionGroupRef = useRef<THREE.Group | null>(null);
  const dragPreviewGroupRef = useRef<THREE.Group | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);
  const raycasterRef = useRef<THREE.Raycaster>(new THREE.Raycaster());
  const pointerDownPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const ensureEnvTexRef = useRef<((enabled: boolean) => void) | null>(null);

  // Structural cache refs so selection, camera movement, and drag never rebuild unrelated meshes
  const lastRoomSigRef = useRef<string>('');
  const lastWardrobeSigRef = useRef<string>('');
  const lastWorktopSigRef = useRef<string>('');
  const moduleCacheRef = useRef<
    Map<
      string,
      {
        sig: string;
        group: THREE.Group;
        width: number;
        height: number;
        depth: number;
        elevY: number;
        positionZ: number;
      }
    >
  >(new Map());
  const obstacleCacheRef = useRef<
    Map<
      string,
      {
        sig: string;
        group: THREE.Group;
        width: number;
        height: number;
        depth: number;
        initialElevationY: number;
        positionZ: number;
      }
    >
  >(new Map());
  const syncSelectionHighlightsRef = useRef<
    ((override?: {
      id: string;
      wall: 'center' | 'left' | 'right';
      positionX: number;
      elevationY?: number;
    }) => void) | null
  >(null);

  const disposeObject3D = (root: THREE.Object3D | null | undefined) => {
    if (!root) return;
    root.traverse((obj: any) => {
      if (
        obj.geometry &&
        !obj.geometry.userData?.shared &&
        typeof obj.geometry.dispose === 'function'
      ) {
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      mats.forEach((m: any) => {
        if (!m || m.userData?.pooled) return;
        const texKeys = [
          'map',
          'normalMap',
          'roughnessMap',
          'metalnessMap',
          'aoMap',
          'emissiveMap',
          'alphaMap',
          'bumpMap',
          'envMap',
        ];
        texKeys.forEach((k) => {
          if (m[k] && typeof m[k].dispose === 'function') {
            m[k].dispose();
          }
        });
        if (typeof m.dispose === 'function') {
          m.dispose();
        }
      });
    });
  };

  // Toggle whether dragging directly on a module moves it or if modules are locked
  const [dragModulesEnabled, setDragModulesEnabled] = useState<boolean>(true);
  const [isDraggingItem, setIsDraggingItem] = useState<boolean>(false);

  // Interactive 3D Drag state for moving placed modules/obstacles across walls
  const dragStateRef = useRef<{
    active: boolean;
    hasMoved: boolean;
    id: string;
    kind: 'module' | 'obstacle';
    category?: 'lower' | 'upper' | 'tall' | 'anthresole';
    itemWidth: number;
    itemHeight: number;
    wall: 'center' | 'left' | 'right';
    grabOffsetAlongWallMm: number;
    currentPositionX: number;
    currentElevationY: number;
    initialElevationY: number;
  } | null>(null);

  const onMoveItemRef = useRef(onMoveItem);
  useEffect(() => {
    onMoveItemRef.current = onMoveItem;
  }, [onMoveItem]);

  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  const onDoubleClickItemRef = useRef(onDoubleClickItem);
  useEffect(() => {
    onDoubleClickItemRef.current = onDoubleClickItem;
  }, [onDoubleClickItem]);

  const clickTrackerRef = useRef<{ id: string; time: number }>({ id: '', time: 0 });

  const sceneDataRef = useRef(scene);
  useEffect(() => {
    sceneDataRef.current = scene;
  }, [scene]);

  // Configure raycaster so it never matches LineSegments with 1m threshold
  useEffect(() => {
    raycasterRef.current.params.Line = { threshold: 0.0001 };
    raycasterRef.current.params.Points = { threshold: 0.0001 };
  }, []);

  // Initialize Three.js WebGL scene
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    const threeScene = new THREE.Scene();
    threeScene.background = new THREE.Color(0xf1f5f9);
    sceneRef.current = threeScene;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 50);
    camera.position.set(2.4, 2.0, 3.8);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    const glCtx = renderer.getContext();
    const dbgRenderInfo = glCtx.getExtension('WEBGL_debug_renderer_info');
    const glRendererStr = dbgRenderInfo
      ? String(glCtx.getParameter(dbgRenderInfo.UNMASKED_RENDERER_WEBGL) || '')
      : String(glCtx.getParameter(glCtx.RENDERER) || '');
    const isSoftwareGl = /SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(glRendererStr);

    renderer.setSize(width, height);
    // Cap pixel ratio cleanly to cut GPU fill-rate on HiDPI laptops while keeping uniform sharp visuals
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.25));
    renderer.shadowMap.enabled = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    // Lazy studio IBL environment map: generated only if photorealMode is toggled on
    let envTex: THREE.Texture | null = null;
    ensureEnvTexRef.current = (enableEnv: boolean) => {
      if (enableEnv) {
        if (!envTex) {
          const pmremGenerator = new THREE.PMREMGenerator(renderer);
          pmremGenerator.compileEquirectangularShader();
          envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
          pmremGenerator.dispose();
        }
        threeScene.environment = envTex;
      } else {
        threeScene.environment = null;
      }
    };

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.1;
    controls.target.set(0, 1.05, 0);
    controls.minDistance = 0.8;
    controls.maxDistance = 12;
    controls.maxPolarAngle = Math.PI / 2 + 0.03;
    controls.update();
    controlsRef.current = controls;

    // Lightweight uniform studio lighting (zero shadow-map passes)
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.85);
    threeScene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0xcbd5e1, 0.55);
    hemiLight.position.set(0, 4, 0);
    threeScene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfffbeb, 0.9);
    dirLight.position.set(3.2, 4.8, 4.2);
    dirLight.castShadow = false;
    threeScene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(0xe0f2fe, 0.42);
    fillLight.position.set(-3.0, 2.2, 2.5);
    threeScene.add(fillLight);

    const contentGroup = new THREE.Group();
    threeScene.add(contentGroup);
    contentGroupRef.current = contentGroup;

    const roomGroup = new THREE.Group();
    const wardrobeGroup = new THREE.Group();
    const kitchenModulesGroup = new THREE.Group();
    const kitchenObstaclesGroup = new THREE.Group();
    const worktopsGroup = new THREE.Group();
    const selectionGroup = new THREE.Group();
    selectionGroup.userData.ignoreRaycast = true;
    contentGroup.add(
      roomGroup,
      wardrobeGroup,
      kitchenModulesGroup,
      kitchenObstaclesGroup,
      worktopsGroup,
      selectionGroup
    );
    roomGroupRef.current = roomGroup;
    wardrobeGroupRef.current = wardrobeGroup;
    kitchenModulesGroupRef.current = kitchenModulesGroup;
    kitchenObstaclesGroupRef.current = kitchenObstaclesGroup;
    worktopsGroupRef.current = worktopsGroup;
    selectionGroupRef.current = selectionGroup;

    const dragPreviewGroup = new THREE.Group();
    dragPreviewGroup.visible = false;
    threeScene.add(dragPreviewGroup);
    dragPreviewGroupRef.current = dragPreviewGroup;

    // On-demand render scheduler (0% CPU/GPU when idle)
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let pendingRafId = 0;
    let pendingTimeoutId: ReturnType<typeof setTimeout> | null = null;
    const prevCamPos = new THREE.Vector3();
    const prevCtrlTarget = new THREE.Vector3();

    const finishDraw = () => {
      pendingRafId = 0;
      pendingTimeoutId = null;
      renderBusy = false;
      if (disposed) return;
      if (renderDirty) {
        renderDirty = false;
        renderFrame();
      }
    };

    const scheduleAfterDraw = () => {
      if (isSoftwareGl) {
        pendingTimeoutId = setTimeout(finishDraw, 250);
      } else {
        pendingRafId = requestAnimationFrame(finishDraw);
      }
    };

    const renderFrame = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      prevCamPos.copy(camera.position);
      prevCtrlTarget.copy(controls.target);
      const dampingChanged = controls.update();
      renderer.render(threeScene, camera);
      const movedSq =
        camera.position.distanceToSquared(prevCamPos) +
        controls.target.distanceToSquared(prevCtrlTarget);
      if (dampingChanged && movedSq > 1e-8) {
        renderDirty = true;
      }
      scheduleAfterDraw();
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      if (!pendingRafId && !pendingTimeoutId) {
        pendingRafId = requestAnimationFrame(() => {
          pendingRafId = 0;
          renderFrame();
        });
      }
    };

    requestRenderRef.current = requestRender;
    controls.addEventListener('change', requestRender);
    requestRender();

    const handleResize = () => {
      if (!container || !rendererRef.current || !cameraRef.current) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 600;
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
      requestRender();
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      if (pendingRafId) cancelAnimationFrame(pendingRafId);
      if (pendingTimeoutId) clearTimeout(pendingTimeoutId);
      requestRenderRef.current = null;
      ensureEnvTexRef.current = null;
      controls.removeEventListener('change', requestRender);
      resizeObserver.disconnect();
      disposeObject3D(contentGroup);
      contentGroup.clear();
      disposeObject3D(dragPreviewGroup);
      dragPreviewGroup.clear();
      moduleCacheRef.current.clear();
      obstacleCacheRef.current.clear();
      lastRoomSigRef.current = '';
      lastWardrobeSigRef.current = '';
      lastWorktopSigRef.current = '';
      if (envTex) envTex.dispose();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      rendererRef.current = null;
      controlsRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      contentGroupRef.current = null;
      roomGroupRef.current = null;
      wardrobeGroupRef.current = null;
      kitchenModulesGroupRef.current = null;
      kitchenObstaclesGroupRef.current = null;
      worktopsGroupRef.current = null;
      selectionGroupRef.current = null;
      dragPreviewGroupRef.current = null;
    };
  }, []);

  // Camera presets
  useEffect(() => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;

    const targetY = scene.mode === 'wardrobe' ? (scene.wardrobe.height * MM_TO_M) / 2 : 1.15;
    controls.target.set(0, targetY, 0);

    if (cameraPreset === 'front') {
      camera.position.set(0, targetY, 4.2);
    } else if (cameraPreset === 'top') {
      camera.position.set(0, 4.8, 0.01);
    } else if (cameraPreset === 'left') {
      camera.position.set(-3.8, targetY + 0.3, 1.8);
    } else if (cameraPreset === 'right') {
      camera.position.set(3.8, targetY + 0.3, 1.8);
    } else {
      camera.position.set(2.3, targetY + 0.85, 3.7);
    }
    controls.update();
    requestRenderRef.current?.();
  }, [cameraPreset, scene.mode]);

  // Rebuild structural 3D layers incrementally (NEVER triggered by selection changes)
  useEffect(() => {
    const roomGroup = roomGroupRef.current;
    const wardrobeGroup = wardrobeGroupRef.current;
    const kitchenModulesGroup = kitchenModulesGroupRef.current;
    const kitchenObstaclesGroup = kitchenObstaclesGroupRef.current;
    const worktopsGroup = worktopsGroupRef.current;
    if (
      !roomGroup ||
      !wardrobeGroup ||
      !kitchenModulesGroup ||
      !kitchenObstaclesGroup ||
      !worktopsGroup
    ) {
      return;
    }

    GLOBAL_SUPPRESS_EDGES = Boolean(photorealMode && !xrayMode);
    ensureEnvTexRef.current?.(Boolean(photorealMode));
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(photorealMode ? 0xe5e7eb : 0xf1f5f9);
      (sceneRef.current as any).environmentIntensity = photorealMode ? 0.75 : 0;
    }
    if (rendererRef.current) {
      rendererRef.current.toneMappingExposure = photorealMode ? 1.12 : 1.06;
    }

    const matCfg = scene.materials;

    const makeMaterial = (
      hex: string,
      roughness = 0.5,
      metalness = 0.05,
      _isHighlighted = false,
      forceOpacity?: number
    ) => {
      const transparent = xrayMode || (forceOpacity !== undefined && forceOpacity < 1);
      const opacity = forceOpacity !== undefined ? forceOpacity : xrayMode ? 0.22 : 1.0;
      const effectiveRoughness = photorealMode ? Math.max(0.14, roughness * 0.68) : roughness;
      return getPooledStdMaterial({
        color: hex,
        roughness: effectiveRoughness,
        metalness,
        transparent,
        opacity,
        depthWrite: !transparent,
      });
    };

    const chromeMat = getPooledStdMaterial({
      color: 0xd8dee9,
      roughness: 0.16,
      metalness: 0.9,
    });
    const darkMetalMat = getPooledStdMaterial({
      color: 0x1f242b,
      roughness: 0.3,
      metalness: 0.8,
    });
    const glassMat = getPooledStdMaterial({
      color: 0x0b0f19,
      roughness: 0.08,
      metalness: 0.35,
    });
    const mirrorMat = getPooledStdMaterial({
      color: 0xe2e8f0,
      roughness: 0.04,
      metalness: 0.95,
    });

    // Room Floor & Reference Grid (marked ignoreRaycast so OrbitControls works everywhere on floor/walls)
    const roomW =
      scene.mode === 'wardrobe'
        ? Math.max(3000, scene.wardrobe.width + 1000)
        : scene.kitchen.wallCenterLength;
    const roomH =
      scene.mode === 'wardrobe'
        ? Math.max(2650, scene.wardrobe.height + 250)
        : scene.kitchen.roomHeight;
    const leftWallLen =
      scene.mode === 'kitchen' &&
      (scene.kitchen.layoutType === 'l_left' || scene.kitchen.layoutType === 'u_shape')
        ? scene.kitchen.wallLeftLength || 2000
        : 1200;
    const rightWallLen =
      scene.mode === 'kitchen' &&
      (scene.kitchen.layoutType === 'l_right' || scene.kitchen.layoutType === 'u_shape')
        ? scene.kitchen.wallRightLength || 2000
        : 1200;
    const roomD = Math.max(2400, leftWallLen + 400, rightWallLen + 400);
    const backWallZ = 0; // mm
    const startX = -roomW / 2;

    const roomSig = JSON.stringify([
      scene.mode,
      roomW,
      roomH,
      roomD,
      scene.mode === 'kitchen' ? scene.kitchen.layoutType : 'wardrobe',
      leftWallLen,
      rightWallLen,
      Boolean(photorealMode),
      Boolean(xrayMode),
      scene.mode === 'kitchen' ? Boolean(scene.kitchen.hasBacksplash) : false,
      scene.mode === 'kitchen' ? matCfg.backsplashColor : '',
      scene.mode === 'kitchen' ? scene.kitchen.plinthHeight : 0,
      scene.mode === 'kitchen' ? scene.kitchen.worktopThickness : 0,
      scene.mode === 'kitchen' ? scene.kitchen.upperElevation : 0,
    ]);

    if (roomSig !== lastRoomSigRef.current) {
      lastRoomSigRef.current = roomSig;
      disposeObject3D(roomGroup);
      roomGroup.clear();

      const floorGeom = new THREE.PlaneGeometry((roomW + 1000) * MM_TO_M, roomD * MM_TO_M);
      const floorMat = getPooledStdMaterial({
        color: photorealMode ? 0xd6d3d1 : 0xe2e8f0,
        roughness: photorealMode ? 0.45 : 0.85,
        metalness: photorealMode ? 0.06 : 0.02,
      });
      const floorMesh = new THREE.Mesh(floorGeom, floorMat);
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.set(0, -0.001, (roomD * MM_TO_M) / 2);
      floorMesh.receiveShadow = false;
      floorMesh.userData.ignoreRaycast = true;
      floorMesh.userData.noMerge = true;
      roomGroup.add(floorMesh);

      if (!photorealMode) {
        const grid = new THREE.GridHelper(
          Math.max(4, (roomW + 1000) * MM_TO_M),
          Math.round(Math.max(4, (roomW + 1000) * MM_TO_M) * 2),
          0x94a3b8,
          0xcbd5e1
        );
        grid.position.set(0, 0, (roomD * MM_TO_M) / 2);
        grid.userData.ignoreRaycast = true;
        grid.userData.noMerge = true;
        grid.raycast = () => {};
        roomGroup.add(grid);
      }

      const wallMat = getPooledStdMaterial({
        color: 0xf8fafc,
        roughness: 0.9,
        metalness: 0.0,
      });
      const backWall = createBoxWithEdges(roomW + 200, roomH, 40, wallMat, 0x94a3b8, 0.25, true);
      backWall.position.set(0, (roomH / 2) * MM_TO_M, -0.02);
      roomGroup.add(backWall);

      if (
        scene.mode === 'kitchen' &&
        (scene.kitchen.layoutType === 'l_left' || scene.kitchen.layoutType === 'u_shape')
      ) {
        const lLen = scene.kitchen.wallLeftLength || 2000;
        const leftWall = createBoxWithEdges(40, roomH, lLen, wallMat, 0x94a3b8, 0.25, true);
        leftWall.position.set(
          (startX - 20) * MM_TO_M,
          (roomH / 2) * MM_TO_M,
          (backWallZ + lLen / 2) * MM_TO_M
        );
        roomGroup.add(leftWall);
      }

      if (
        scene.mode === 'kitchen' &&
        (scene.kitchen.layoutType === 'l_right' || scene.kitchen.layoutType === 'u_shape')
      ) {
        const rLen = scene.kitchen.wallRightLength || 2000;
        const rightWall = createBoxWithEdges(40, roomH, rLen, wallMat, 0x94a3b8, 0.25, true);
        rightWall.position.set(
          (startX + roomW + 20) * MM_TO_M,
          (roomH / 2) * MM_TO_M,
          (backWallZ + rLen / 2) * MM_TO_M
        );
        roomGroup.add(rightWall);
      }

      if (scene.mode === 'kitchen' && scene.kitchen.hasBacksplash) {
        const k = scene.kitchen;
        const plinthH = k.plinthHeight || 100;
        const wtThick = k.worktopThickness || 38;
        const bsHeight = Math.max(450, k.upperElevation - (plinthH + 720 + wtThick));
        const bsCenterY = plinthH + 720 + wtThick + bsHeight / 2;
        const bsMat = makeMaterial(matCfg.backsplashColor, 0.25, 0.08);

        const bsCenter = createBoxWithEdges(roomW, bsHeight, 8, bsMat, 0x94a3b8, 0.3, true);
        bsCenter.position.set(0, bsCenterY * MM_TO_M, (backWallZ + 4) * MM_TO_M);
        bsCenter.userData = {
          selectableId: 'backsplash',
          selectableKind: 'backsplash',
          ignoreRaycast: true,
        };
        roomGroup.add(bsCenter);

        if (k.layoutType === 'l_left' || k.layoutType === 'u_shape') {
          const lLen = k.wallLeftLength || 2000;
          const bsLeft = createBoxWithEdges(8, bsHeight, lLen, bsMat, 0x94a3b8, 0.3, true);
          bsLeft.position.set(
            (startX + 4) * MM_TO_M,
            bsCenterY * MM_TO_M,
            (backWallZ + lLen / 2) * MM_TO_M
          );
          bsLeft.userData = {
            selectableId: 'backsplash',
            selectableKind: 'backsplash',
            ignoreRaycast: true,
          };
          roomGroup.add(bsLeft);
        }

        if (k.layoutType === 'l_right' || k.layoutType === 'u_shape') {
          const rLen = k.wallRightLength || 2000;
          const bsRight = createBoxWithEdges(8, bsHeight, rLen, bsMat, 0x94a3b8, 0.3, true);
          bsRight.position.set(
            (startX + roomW - 4) * MM_TO_M,
            bsCenterY * MM_TO_M,
            (backWallZ + rLen / 2) * MM_TO_M
          );
          bsRight.userData = {
            selectableId: 'backsplash',
            selectableKind: 'backsplash',
            ignoreRaycast: true,
          };
          roomGroup.add(bsRight);
        }
      }

      mergeStaticGroupChildren(roomGroup);
    }

    if (scene.mode === 'wardrobe') {
      // Clear kitchen caches when in wardrobe mode
      if (moduleCacheRef.current.size > 0 || obstacleCacheRef.current.size > 0) {
        disposeObject3D(kitchenModulesGroup);
        kitchenModulesGroup.clear();
        disposeObject3D(kitchenObstaclesGroup);
        kitchenObstaclesGroup.clear();
        disposeObject3D(worktopsGroup);
        worktopsGroup.clear();
        moduleCacheRef.current.clear();
        obstacleCacheRef.current.clear();
        lastWorktopSigRef.current = '';
      }

      const wardrobeSig = JSON.stringify([
        scene.wardrobe,
        matCfg.carcassColor,
        matCfg.facadeLowerColor,
        Boolean(doorsOpen),
        Boolean(xrayMode),
        Boolean(photorealMode),
      ]);
      if (wardrobeSig === lastWardrobeSigRef.current) {
        requestRenderRef.current?.();
        return;
      }
      lastWardrobeSigRef.current = wardrobeSig;
      disposeObject3D(wardrobeGroup);
      wardrobeGroup.clear();
      const group = wardrobeGroup;
      // ============================================================
      // WARDROBE / DRESSING ROOM 3D BUILDER
      // ============================================================
      const w = scene.wardrobe;
      const t = w.thickness || 16;
      const wStartX = -w.width / 2;
      const wStartZ = backWallZ;

      const carcassMat = makeMaterial(matCfg.carcassColor, 0.5, 0.04, false);
      const facadeMat = makeMaterial(
        matCfg.facadeLowerColor,
        0.42,
        0.05,
        false,
        doorsOpen ? 0.25 : undefined
      );
      const hdfMaterial = makeMaterial('#E5E7EB', 0.8, 0.0);

      // Left outer side
      if (w.hasLeftSide) {
        const leftPanel = createBoxWithEdges(t, w.height, w.depth, carcassMat);
        leftPanel.position.set(
          (wStartX + t / 2) * MM_TO_M,
          (w.height / 2) * MM_TO_M,
          (wStartZ + w.depth / 2) * MM_TO_M
        );
        group.add(leftPanel);
      }

      // Right outer side
      if (w.hasRightSide) {
        const rightPanel = createBoxWithEdges(t, w.height, w.depth, carcassMat);
        rightPanel.position.set(
          (wStartX + w.width - t / 2) * MM_TO_M,
          (w.height / 2) * MM_TO_M,
          (wStartZ + w.depth / 2) * MM_TO_M
        );
        group.add(rightPanel);
      }

      const innerSpanW = w.width - (w.hasLeftSide ? t : 0) - (w.hasRightSide ? t : 0);
      const innerCenterX =
        wStartX + (w.hasLeftSide ? t : 0) + innerSpanW / 2;

      // Roof
      if (w.hasRoof) {
        const roof = createBoxWithEdges(innerSpanW, t, w.depth, carcassMat);
        roof.position.set(
          innerCenterX * MM_TO_M,
          (w.height - t / 2) * MM_TO_M,
          (wStartZ + w.depth / 2) * MM_TO_M
        );
        group.add(roof);
      }

      // Bottom & Plinth
      const bottomY = w.plinthHeight;
      if (w.hasBottom) {
        const bottom = createBoxWithEdges(innerSpanW, t, w.depth, carcassMat);
        bottom.position.set(
          innerCenterX * MM_TO_M,
          (bottomY + t / 2) * MM_TO_M,
          (wStartZ + w.depth / 2) * MM_TO_M
        );
        group.add(bottom);
      }

      if (w.plinthHeight > 0) {
        const plinth = createBoxWithEdges(innerSpanW, w.plinthHeight, t, carcassMat);
        plinth.position.set(
          innerCenterX * MM_TO_M,
          (w.plinthHeight / 2) * MM_TO_M,
          (wStartZ + w.depth - 35) * MM_TO_M
        );
        group.add(plinth);
      }

      // Back HDF
      if (w.hasBackHDF) {
        const hdf = createBoxWithEdges(w.width - 4, w.height - w.plinthHeight - 4, 3, hdfMaterial);
        hdf.position.set(
          0,
          (w.plinthHeight + (w.height - w.plinthHeight) / 2) * MM_TO_M,
          (wStartZ + 2) * MM_TO_M
        );
        group.add(hdf);
      }

      // Sections & Dividers
      let cursorX = wStartX + (w.hasLeftSide ? t : 0);
      const secBottomY = bottomY + (w.hasBottom ? t : 0);
      const secTopY = w.height - (w.hasRoof ? t : 0);
      const secH = Math.max(200, secTopY - secBottomY);
      const internalDepth = w.depth - (w.doorType === 'sliding' ? 95 : 15);

      w.sections.forEach((sec: WardrobeSection, idx: number) => {
        const secMat = makeMaterial(matCfg.carcassColor, 0.5, 0.04, false);
        const secGroup = new THREE.Group();
        secGroup.userData = {
          selectableId: sec.id,
          selectableKind: 'section',
          mergeBoundary: true,
        };

        const secW = sec.width;
        const secCenterX = cursorX + secW / 2;

        // Drawers stack at bottom of section
        const drCount = sec.drawersCount || 0;
        const drH = sec.drawerHeight || 180;
        const totalDrawersHeight = drCount * drH;

        for (let d = 0; d < drCount; d++) {
          const dCenterY = secBottomY + d * drH + drH / 2;
          const pullOutOffset = doorsOpen ? 160 : 0;

          const drBox = createBoxWithEdges(
            secW - 6,
            drH - 6,
            internalDepth - 30,
            makeMaterial(matCfg.facadeLowerColor, 0.45, 0.05, false)
          );
          drBox.position.set(
            secCenterX * MM_TO_M,
            dCenterY * MM_TO_M,
            (wStartZ + (internalDepth - 30) / 2 + 15 + pullOutOffset) * MM_TO_M
          );
          secGroup.add(drBox);

          // Handle on drawer
          const handle = createBoxWithEdges(128, 10, 18, darkMetalMat);
          handle.position.set(
            secCenterX * MM_TO_M,
            dCenterY * MM_TO_M,
            (wStartZ + internalDepth + pullOutOffset) * MM_TO_M
          );
          secGroup.add(handle);
        }

        if (drCount > 0) {
          const coverShelf = createBoxWithEdges(secW, t, internalDepth, secMat);
          coverShelf.position.set(
            secCenterX * MM_TO_M,
            (secBottomY + totalDrawersHeight + t / 2) * MM_TO_M,
            (wStartZ + internalDepth / 2) * MM_TO_M
          );
          secGroup.add(coverShelf);
        }

        // Remaining height for shelves & rods
        const availStartY = secBottomY + totalDrawersHeight + (drCount > 0 ? t : 0);
        const availH = Math.max(100, secTopY - availStartY);

        if (sec.shelvesCount > 0) {
          const step = availH / (sec.shelvesCount + 1);
          for (let s = 1; s <= sec.shelvesCount; s++) {
            const shelfY = availStartY + s * step;
            const shelf = createBoxWithEdges(secW, t, internalDepth, secMat);
            shelf.position.set(
              secCenterX * MM_TO_M,
              shelfY * MM_TO_M,
              (wStartZ + internalDepth / 2) * MM_TO_M
            );
            secGroup.add(shelf);
          }
        }

        // Top Rod / Pantograph
        if (sec.hasRodTop || sec.hasPantograph) {
          const rodY = secTopY - (sec.hasPantograph ? 340 : 280);
          const rodGeom = new THREE.CylinderGeometry(
            0.012,
            0.012,
            (secW - 8) * MM_TO_M,
            16
          );
          rodGeom.rotateZ(Math.PI / 2);
          const rodMesh = new THREE.Mesh(rodGeom, chromeMat);
          rodMesh.position.set(
            secCenterX * MM_TO_M,
            rodY * MM_TO_M,
            (wStartZ + internalDepth * 0.55) * MM_TO_M
          );
          secGroup.add(rodMesh);
        }

        // Mid Rod
        if (sec.hasRodMid) {
          const rodY = availStartY + availH * 0.46;
          const rodGeom = new THREE.CylinderGeometry(
            0.012,
            0.012,
            (secW - 8) * MM_TO_M,
            16
          );
          rodGeom.rotateZ(Math.PI / 2);
          const rodMesh = new THREE.Mesh(rodGeom, chromeMat);
          rodMesh.position.set(
            secCenterX * MM_TO_M,
            rodY * MM_TO_M,
            (wStartZ + internalDepth * 0.55) * MM_TO_M
          );
          secGroup.add(rodMesh);
        }

        // Shoe rack
        if (sec.hasShoeRack) {
          const rackY = availStartY + 140;
          const rack = createBoxWithEdges(secW - 16, 45, internalDepth - 60, chromeMat);
          rack.position.set(
            secCenterX * MM_TO_M,
            rackY * MM_TO_M,
            (wStartZ + internalDepth * 0.5) * MM_TO_M
          );
          rack.rotation.x = 0.18;
          secGroup.add(rack);
        }

        // Invisible clickable proxy for selecting section easily
        const hitMat = getPooledStdMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        const hitMesh = new THREE.Mesh(UNIT_BOX_GEOMETRY, hitMat);
        hitMesh.scale.set(secW * MM_TO_M, secH * MM_TO_M, internalDepth * MM_TO_M);
        hitMesh.position.set(
          secCenterX * MM_TO_M,
          (secBottomY + secH / 2) * MM_TO_M,
          (wStartZ + internalDepth / 2) * MM_TO_M
        );
        hitMesh.userData.noMerge = true;
        secGroup.add(hitMesh);

        mergeStaticGroupChildren(secGroup);
        group.add(secGroup);

        cursorX += secW;

        // Vertical partition after section (except last)
        if (idx < w.sections.length - 1) {
          const divider = createBoxWithEdges(t, secH, internalDepth, carcassMat);
          divider.position.set(
            (cursorX + t / 2) * MM_TO_M,
            (secBottomY + secH / 2) * MM_TO_M,
            (wStartZ + internalDepth / 2) * MM_TO_M
          );
          group.add(divider);
          cursorX += t;
        }
      });

      // Wardrobe Outer Doors (Swing or Sliding)
      if (w.doorType === 'swing' && !xrayMode) {
        let dCursorX = wStartX + (w.hasLeftSide ? t : 0);
        const doorH = w.height - w.plinthHeight - 4;
        const doorCenterY = w.plinthHeight + doorH / 2;

        w.sections.forEach((sec) => {
          const doorCount = sec.width > 620 ? 2 : 1;
          const singleW = (sec.width - 4) / doorCount;
          for (let d = 0; d < doorCount; d++) {
            const pivotGroup = new THREE.Group();
            const isLeftHinge = d === 0;
            const hingeX = isLeftHinge
              ? dCursorX + 2
              : dCursorX + sec.width - 2;
            pivotGroup.position.set(
              hingeX * MM_TO_M,
              doorCenterY * MM_TO_M,
              (wStartZ + w.depth + t / 2) * MM_TO_M
            );

            const doorPanel = createBoxWithEdges(singleW - 2, doorH, t, facadeMat);
            doorPanel.position.set(
              (isLeftHinge ? singleW / 2 : -singleW / 2) * MM_TO_M,
              0,
              0
            );
            pivotGroup.add(doorPanel);

            // Vertical long handle at ergonomic waist height
            const handle = createBoxWithEdges(10, 260, 18, darkMetalMat);
            handle.position.set(
              (isLeftHinge ? singleW - 35 : -singleW + 35) * MM_TO_M,
              -doorH * 0.08 * MM_TO_M,
              (t / 2 + 10) * MM_TO_M
            );
            pivotGroup.add(handle);

            if (doorsOpen) {
              pivotGroup.rotation.y = isLeftHinge ? -Math.PI * 0.42 : Math.PI * 0.42;
            }
            group.add(pivotGroup);
          }
          dCursorX += sec.width + t;
        });
      } else if (w.doorType === 'sliding' && !xrayMode) {
        const doorsCount = Math.max(2, w.slidingDoorsCount || 2);
        const doorW = (innerSpanW + (doorsCount - 1) * 26) / doorsCount;
        const doorH = secH - 16;
        const doorCenterY = secBottomY + secH / 2;

        for (let d = 0; d < doorsCount; d++) {
          const isMirror = Boolean(w.mirrorDoors?.[d]);
          const trackOffsetZ = d % 2 === 0 ? w.depth - 25 : w.depth - 55;
          const basePosX =
            wStartX +
            (w.hasLeftSide ? t : 0) +
            d * ((innerSpanW - doorW) / Math.max(1, doorsCount - 1)) +
            doorW / 2;
          const openShift = doorsOpen && d === 0 ? (innerSpanW / doorsCount) * 0.75 : 0;

          const dMat = isMirror ? mirrorMat : facadeMat;
          const doorGroup = createBoxWithEdges(doorW, doorH, 16, dMat, 0x475569, 0.7);
          doorGroup.position.set(
            (basePosX + openShift) * MM_TO_M,
            doorCenterY * MM_TO_M,
            (wStartZ + trackOffsetZ) * MM_TO_M
          );
          group.add(doorGroup);
        }
      }
      mergeStaticGroupChildren(wardrobeGroup);
    } else {
      if (lastWardrobeSigRef.current) {
        lastWardrobeSigRef.current = '';
        disposeObject3D(wardrobeGroup);
        wardrobeGroup.clear();
      }
      // ============================================================
      // KITCHEN 3D BUILDER (Incremental Cached Modules + Merged Meshes)
      // ============================================================
      const k = scene.kitchen;
      const t = matCfg.carcassThickness || 16;
      const plinthH = k.plinthHeight || 100;
      const wtThick = k.worktopThickness || 38;
      const wallGap = k.wallGapMm ?? 45;        // 45 mm gap from wall to lower HDF
      const hdfThick = k.hdfThicknessMm ?? 3;   // 3 mm HDF
      const worktopDepth = k.worktopDepthMm ?? 600; // 600 mm worktop (gives 40mm overhang over 560mm carcass)
      const plinthSetback = k.plinthSetbackMm ?? 80; // 80 mm setback from front of lower modules

      // Incremental Obstacles sync (rebuilds ONLY when structural params change; drag updates transform only)
      const activeObstacleIds = new Set<string>();
      k.obstacles.forEach((obs: RoomObstacleItem) => {
        activeObstacleIds.add(obs.id);
        const obsSig = JSON.stringify([
          obs.type,
          obs.width,
          obs.height,
          obs.depth,
          obs.elevationY,
          Boolean(xrayMode),
          Boolean(photorealMode),
        ]);
        const cached = obstacleCacheRef.current.get(obs.id);
        const obsWall = obs.wall || 'center';
        if (cached && cached.sig === obsSig) {
          placeGroupOnWall(
            cached.group,
            obsWall,
            obs.positionX,
            obs.width,
            startX,
            backWallZ,
            roomW,
            obs.positionZ || 0
          );
          cached.group.position.y = 0;
          return;
        }
        if (cached) {
          kitchenObstaclesGroup.remove(cached.group);
          disposeObject3D(cached.group);
        }

        const isSelected = false;
        const obsGroup = new THREE.Group();
        obsGroup.userData = { selectableId: obs.id, selectableKind: 'obstacle' };

        const localCenterX = obs.width / 2;
        const centerY = obs.elevationY + obs.height / 2;
        const localCenterZ = obs.depth / 2;

        if (obs.type === 'gas_boiler') {
          const body = createBoxWithEdges(
            obs.width,
            obs.height,
            obs.depth,
            makeMaterial('#F8FAFC', 0.3, 0.1, isSelected)
          );
          body.position.set(
            localCenterX * MM_TO_M,
            centerY * MM_TO_M,
            localCenterZ * MM_TO_M
          );
          obsGroup.add(body);

          const panel = createBoxWithEdges(160, 70, 10, darkMetalMat);
          panel.position.set(
            localCenterX * MM_TO_M,
            (obs.elevationY + 120) * MM_TO_M,
            (obs.depth + 4) * MM_TO_M
          );
          obsGroup.add(panel);

          const pipeGeom = new THREE.CylinderGeometry(0.055, 0.055, 0.45, 16);
          const pipe = new THREE.Mesh(pipeGeom, chromeMat);
          pipe.position.set(
            localCenterX * MM_TO_M,
            (obs.elevationY + obs.height + 220) * MM_TO_M,
            localCenterZ * MM_TO_M
          );
          obsGroup.add(pipe);
        } else if (obs.type === 'window') {
          const frame = createBoxWithEdges(
            obs.width,
            obs.height,
            obs.depth,
            makeMaterial('#FFFFFF', 0.3, 0.05, isSelected)
          );
          frame.position.set(
            localCenterX * MM_TO_M,
            centerY * MM_TO_M,
            (obs.depth / 3) * MM_TO_M
          );
          obsGroup.add(frame);

          const glass = createBoxWithEdges(
            obs.width - 110,
            obs.height - 110,
            20,
            getPooledStdMaterial({
              color: 0xbae6fd,
              roughness: 0.1,
              metalness: 0.2,
              transparent: true,
              opacity: 0.65,
            })
          );
          glass.position.set(
            localCenterX * MM_TO_M,
            centerY * MM_TO_M,
            (obs.depth / 2 + 8) * MM_TO_M
          );
          obsGroup.add(glass);
        } else if (obs.type === 'door') {
          const frame = createBoxWithEdges(
            obs.width,
            obs.height,
            obs.depth,
            makeMaterial('#E2E8F0', 0.5, 0.05, isSelected),
            0x94a3b8,
            0.5
          );
          frame.position.set(localCenterX * MM_TO_M, centerY * MM_TO_M, localCenterZ * MM_TO_M);
          const doorLeaf = createBoxWithEdges(
            obs.width - 80,
            obs.height - 40,
            40,
            makeMaterial('#F8FAFC', 0.4, 0.05, isSelected),
            0x94a3b8,
            0.4
          );
          doorLeaf.position.set(
            localCenterX * MM_TO_M,
            (obs.elevationY + (obs.height - 40) / 2) * MM_TO_M,
            (obs.depth / 2 + 6) * MM_TO_M
          );
          obsGroup.add(frame, doorLeaf);
        } else if (obs.type === 'vent_shaft') {
          const shaft = createBoxWithEdges(
            obs.width,
            obs.height,
            obs.depth,
            makeMaterial('#E2E8F0', 0.8, 0.02, isSelected),
            0x64748b,
            0.45
          );
          shaft.position.set(localCenterX * MM_TO_M, centerY * MM_TO_M, localCenterZ * MM_TO_M);
          const grille = createBoxWithEdges(180, 180, 8, darkMetalMat, 0x334155, 0.6);
          grille.position.set(
            localCenterX * MM_TO_M,
            (obs.elevationY + obs.height - 220) * MM_TO_M,
            (obs.depth / 2 + 4) * MM_TO_M
          );
          obsGroup.add(shaft, grille);
        } else if (obs.type === 'partition_wall') {
          const partWall = createBoxWithEdges(
            obs.width,
            obs.height,
            obs.depth,
            makeMaterial('#F1F5F9', 0.85, 0.02, isSelected),
            0x64748b,
            0.45
          );
          partWall.position.set(localCenterX * MM_TO_M, centerY * MM_TO_M, localCenterZ * MM_TO_M);
          obsGroup.add(partWall);
        } else if (obs.type === 'column') {
          const col = createBoxWithEdges(
            obs.width,
            obs.height,
            obs.depth,
            makeMaterial('#E2E8F0', 0.85, 0.02, isSelected),
            0x475569,
            0.45
          );
          col.position.set(localCenterX * MM_TO_M, centerY * MM_TO_M, localCenterZ * MM_TO_M);
          obsGroup.add(col);
        } else if (obs.type === 'radiator') {
          const rad = createBoxWithEdges(
            obs.width,
            obs.height,
            obs.depth,
            makeMaterial('#F1F5F9', 0.4, 0.2, isSelected)
          );
          rad.position.set(
            localCenterX * MM_TO_M,
            centerY * MM_TO_M,
            localCenterZ * MM_TO_M
          );
          obsGroup.add(rad);
        } else {
          const box = createBoxWithEdges(
            obs.width,
            obs.height,
            obs.depth,
            makeMaterial('#CBD5E1', 0.6, 0.1, isSelected)
          );
          box.position.set(
            localCenterX * MM_TO_M,
            centerY * MM_TO_M,
            localCenterZ * MM_TO_M
          );
          obsGroup.add(box);
        }

        mergeStaticGroupChildren(obsGroup);
        placeGroupOnWall(
          obsGroup,
          obsWall,
          obs.positionX,
          obs.width,
          startX,
          backWallZ,
          roomW,
          obs.positionZ || 0
        );
        kitchenObstaclesGroup.add(obsGroup);
        obstacleCacheRef.current.set(obs.id, {
          sig: obsSig,
          group: obsGroup,
          width: obs.width,
          height: obs.height,
          depth: obs.depth,
          initialElevationY: obs.elevationY,
          positionZ: obs.positionZ || 0,
        });
      });

      // Prune removed obstacles
      for (const [id, entry] of obstacleCacheRef.current.entries()) {
        if (!activeObstacleIds.has(id)) {
          kitchenObstaclesGroup.remove(entry.group);
          disposeObject3D(entry.group);
          obstacleCacheRef.current.delete(id);
        }
      }

      // Incremental Kitchen Modules sync (rebuilds ONLY when module structure/appearance changes)
      const isGlobalGola =
        scene.materials.defaultHandleType === 'gola' || Boolean(k.isGolaProfile);
      const activeModuleIds = new Set<string>();

      const buildSingleKitchenModule = (mod: KitchenModuleItem): THREE.Group => {
        const isSelected = false;
        const modGroup = new THREE.Group();
        modGroup.userData = { selectableId: mod.id, selectableKind: 'module' };

        const modW = mod.width;

        const activeHandleType: HandleKind =
          mod.handleType || scene.materials.defaultHandleType || 'bar';
        const isGola =
          activeHandleType === 'gola' ||
          scene.materials.defaultHandleType === 'gola' ||
          Boolean(k.isGolaProfile);

        // GOLA: lower carcass height is 780 mm (standard is 720 mm)
        const modH =
          isGola && mod.category === 'lower' && (mod.height === 720 || !mod.height)
            ? 780
            : mod.height;
        // Tall columns and deep anthresoles (560mm) become 578mm when GOLA is active
        const modD =
          isGola &&
          (mod.category === 'tall' || (mod.category === 'anthresole' && mod.depth >= 550)) &&
          mod.depth === 560
            ? 578
            : mod.depth;

        const baseElevY =
          mod.category === 'lower' || mod.category === 'tall'
            ? plinthH + mod.elevationY
            : mod.elevationY;

        // GOLA: lower wall gap is 63 mm (standard is 45 mm)
        const rearGapMm = mod.category === 'lower' ? (isGola ? 63 : wallGap) : 0;
        const rearHdfMm =
          mod.category === 'lower'
            ? hdfThick
            : mod.fillingType !== 'sink' && mod.fillingType !== 'dishwasher'
              ? hdfThick
              : 0;

        // Carcass sides start after rearGap + rearHdf for lower modules so total front is rearGap + rearHdf + modD (45+3+512 = 560mm, or 63+3+512 = 578mm for GOLA)
        const carcassStartZ =
          mod.category === 'lower' ? rearGapMm + rearHdfMm : 0;
        const carcassFrontZ = carcassStartZ + modD; // 560mm (or 578mm for GOLA)

        const localCenterX = modW / 2;
        const centerY = baseElevY + modH / 2;
        const carcassCenterZ = carcassStartZ + modD / 2;

        const isUpper = mod.category === 'upper' || mod.category === 'anthresole';
        const activeFacadeHex =
          mod.customFacadeColor ||
          (isUpper ? matCfg.facadeUpperColor : matCfg.facadeLowerColor);

        const carcassMat = makeMaterial(matCfg.carcassColor, 0.5, 0.04, isSelected);
        const facadeMat = makeMaterial(activeFacadeHex, 0.36, 0.06, isSelected);

        const overhangMm =
          activeHandleType === 'overhang' && isUpper
            ? mod.facadeOverhangMm ?? scene.materials.defaultFacadeOverhangMm ?? 20
            : 0;

        const innerW = Math.max(50, modW - 2 * t);

        // SPECIAL CASE: Floor-standing Built-in Dishwasher (ПМ) -> NO carcass walls, NO bottom, NO top rails, NO back HDF, NO furniture legs!
        if (mod.fillingType === 'dishwasher') {
          const dwTotalH = plinthH + modH - 4;
          const dwBodyD = modD - 20;
          const dwStartZ = carcassStartZ + 10;

          // Recessed lower base of dishwasher behind kitchen plinth
          const dwToeKick = createBoxWithEdges(
            modW - 8,
            plinthH,
            dwBodyD - 65,
            darkMetalMat,
            0x334155,
            0.4
          );
          dwToeKick.position.set(
            localCenterX * MM_TO_M,
            (plinthH / 2) * MM_TO_M,
            (dwStartZ + (dwBodyD - 65) / 2) * MM_TO_M
          );
          modGroup.add(dwToeKick);

          // Main metallic dishwasher housing body (standing from plinthH up to worktop)
          const dwHousing = createBoxWithEdges(
            modW - 6,
            modH - 6,
            dwBodyD,
            makeMaterial('#64748B', 0.32, 0.65, isSelected, xrayMode ? 0.45 : 1.0),
            0x334155,
            0.5
          );
          dwHousing.position.set(
            localCenterX * MM_TO_M,
            (baseElevY + (modH - 6) / 2) * MM_TO_M,
            (dwStartZ + dwBodyD / 2) * MM_TO_M
          );
          modGroup.add(dwHousing);

          // Top edge stainless control panel strip with LED indicators
          const ctrlStrip = createBoxWithEdges(
            modW - 8,
            28,
            24,
            darkMetalMat,
            0x0f172a,
            0.5
          );
          ctrlStrip.position.set(
            localCenterX * MM_TO_M,
            (baseElevY + modH - 16) * MM_TO_M,
            (carcassFrontZ - 10) * MM_TO_M
          );
          const ledDot = createBoxWithEdges(
            36,
            8,
            4,
            new THREE.MeshStandardMaterial({
              color: 0x38bdf8,
              emissive: 0x0284c7,
              emissiveIntensity: 0.8,
            })
          );
          ledDot.position.set(
            (localCenterX - modW * 0.28) * MM_TO_M,
            (baseElevY + modH - 14) * MM_TO_M,
            (carcassFrontZ + 2) * MM_TO_M
          );
          modGroup.add(ctrlStrip, ledDot);

          // Front furniture facade mounted on dishwasher door (pivots downwards from bottom when doorsOpen)
          const dwDoorPivot = new THREE.Group();
          const doorH = modH - 4;
          dwDoorPivot.position.set(
            localCenterX * MM_TO_M,
            (baseElevY + 2) * MM_TO_M,
            (carcassFrontZ + t / 2) * MM_TO_M
          );
          const dwFacade = createBoxWithEdges(modW - 4, doorH, t, facadeMat);
          dwFacade.position.set(0, (doorH / 2) * MM_TO_M, 0);
          dwDoorPivot.add(dwFacade);

          // Horizontal handle at the top of the dishwasher facade
          buildFacadeHandle3D({
            targetGroup: dwDoorPivot,
            doorW: modW - 4,
            doorH,
            facadeThickness: t,
            doorCenterX: 0,
            doorCenterY: doorH / 2,
            doorFrontZ: t / 2,
            defaultSide: 'center_top',
            mod: { ...mod, handleOrientation: 'horizontal' },
            scene,
          });

          if (doorsOpen) {
            dwDoorPivot.rotation.x = Math.PI * 0.28;
          }
          modGroup.add(dwDoorPivot);

          // Optional outer side facade cladding on dishwasher if it sits at the end of a run
          if (mod.cladLeftSide || mod.cladRightSide) {
            const cladH = mod.cladSideHeight || modH;
            const cladTopY = baseElevY + modH;
            const cladCenterY = cladTopY - cladH / 2;
            const cladD = mod.category === 'lower' ? carcassFrontZ + t : modD + t;
            if (mod.cladLeftSide) {
              const leftClad = createBoxWithEdges(t, cladH, cladD, facadeMat);
              leftClad.position.set(
                (-t / 2) * MM_TO_M,
                cladCenterY * MM_TO_M,
                (cladD / 2) * MM_TO_M
              );
              modGroup.add(leftClad);
            }
            if (mod.cladRightSide) {
              const rightClad = createBoxWithEdges(t, cladH, cladD, facadeMat);
              rightClad.position.set(
                (modW + t / 2) * MM_TO_M,
                cladCenterY * MM_TO_M,
                (cladD / 2) * MM_TO_M
              );
              modGroup.add(rightClad);
            }
          }

          return modGroup;
        }

        // Back HDF (3 mm)
        if (rearHdfMm > 0 && mod.fillingType !== 'sink' && !mod.hasSink) {
          const hdfMat = makeMaterial('#E2E8F0', 0.75, 0.02, isSelected);
          const hdfPanel = createBoxWithEdges(modW - 4, modH - 4, rearHdfMm, hdfMat);
          hdfPanel.position.set(
            localCenterX * MM_TO_M,
            centerY * MM_TO_M,
            (rearGapMm + rearHdfMm / 2) * MM_TO_M
          );
          modGroup.add(hdfPanel);
        }

        // Left & Right Carcass Sides
        const leftSide = createBoxWithEdges(t, modH, modD, carcassMat);
        leftSide.position.set(
          (t / 2) * MM_TO_M,
          centerY * MM_TO_M,
          carcassCenterZ * MM_TO_M
        );
        modGroup.add(leftSide);

        const rightSide = createBoxWithEdges(t, modH, modD, carcassMat);
        rightSide.position.set(
          (modW - t / 2) * MM_TO_M,
          centerY * MM_TO_M,
          carcassCenterZ * MM_TO_M
        );
        modGroup.add(rightSide);

        // Outer Side Facade Cladding («Облицевать боковину фасадом»)
        if (mod.cladLeftSide || mod.cladRightSide) {
          const cladH = mod.cladSideHeight || modH;
          const cladTopY = baseElevY + modH;
          const cladCenterY = cladTopY - cladH / 2;
          const cladD = mod.category === 'lower' ? carcassFrontZ + t : modD + t;
          if (mod.cladLeftSide) {
            const leftClad = createBoxWithEdges(t, cladH, cladD, facadeMat);
            leftClad.position.set(
              (-t / 2) * MM_TO_M,
              cladCenterY * MM_TO_M,
              (cladD / 2) * MM_TO_M
            );
            modGroup.add(leftClad);
          }
          if (mod.cladRightSide) {
            const rightClad = createBoxWithEdges(t, cladH, cladD, facadeMat);
            rightClad.position.set(
              (modW + t / 2) * MM_TO_M,
              cladCenterY * MM_TO_M,
              (cladD / 2) * MM_TO_M
            );
            modGroup.add(rightClad);
          }
        }

        // Bottom & Top/Ties
        const bottomPanel = createBoxWithEdges(innerW, t, modD, carcassMat);
        bottomPanel.position.set(
          localCenterX * MM_TO_M,
          (baseElevY + t / 2) * MM_TO_M,
          carcassCenterZ * MM_TO_M
        );
        modGroup.add(bottomPanel);

        const topPanel = createBoxWithEdges(
          innerW,
          t,
          mod.category === 'lower' ? 120 : modD,
          carcassMat
        );
        topPanel.position.set(
          localCenterX * MM_TO_M,
          (baseElevY + modH - t / 2) * MM_TO_M,
          (mod.category === 'lower'
            ? carcassFrontZ - 60
            : carcassCenterZ) * MM_TO_M
        );
        modGroup.add(topPanel);

        // Adjustable legs for lower & tall modules (front legs set back at carcassFrontZ - 85 so plinth stands IN FRONT of legs)
        if ((mod.category === 'lower' || mod.category === 'tall') && plinthH > 0) {
          const legGeom = new THREE.CylinderGeometry(0.016, 0.018, plinthH * MM_TO_M, 10);
          const legOffsets = [
            [45, carcassStartZ + 55],
            [modW - 45, carcassStartZ + 55],
            [45, carcassFrontZ - 85],
            [modW - 45, carcassFrontZ - 85],
          ];
          legOffsets.forEach(([lx, lz]) => {
            const leg = new THREE.Mesh(legGeom, darkMetalMat);
            leg.position.set(lx * MM_TO_M, (plinthH / 2) * MM_TO_M, lz * MM_TO_M);
            modGroup.add(leg);
          });
        }

        // GOLA aluminum profile channels under worktop (L-profile), between drawers (C-profile), and vertical on tall columns
        if (isGola && !xrayMode) {
          const golaColorHex = mod.golaProfileColor || '#1E242B';
          const golaMat = getPooledStdMaterial({
            color: golaColorHex,
            roughness: 0.3,
            metalness: 0.78,
          });
          if (mod.category === 'lower') {
            // Upper L-profile: recessed under worktop along top front of carcass
            const golaTop = createBoxWithEdges(modW - 2, 35, 26, golaMat, 0x0f172a, 0.4);
            golaTop.position.set(
              localCenterX * MM_TO_M,
              (baseElevY + modH - 17.5) * MM_TO_M,
              (carcassFrontZ - 13) * MM_TO_M
            );
            modGroup.add(golaTop);

            // Intermediate C-profile if 2 or 3 drawers
            if (mod.drawersCount >= 2) {
              const midY = baseElevY + modH * 0.52;
              const golaMid = createBoxWithEdges(modW - 2, 45, 26, golaMat, 0x0f172a, 0.4);
              golaMid.position.set(
                localCenterX * MM_TO_M,
                midY * MM_TO_M,
                (carcassFrontZ - 13) * MM_TO_M
              );
              modGroup.add(golaMid);
            }
          } else if (
            mod.category === 'tall' &&
            (mod.verticalGolaType === 'end' || mod.verticalGolaType === 'middle')
          ) {
            const isLeftHinge = (mod.hingeSide || 'left') === 'left';
            const vGolaW = mod.verticalGolaType === 'middle' ? 46 : 28;
            const vGolaX = isLeftHinge ? modW - vGolaW / 2 : vGolaW / 2;
            const vGolaBar = createBoxWithEdges(vGolaW, modH - 4, 26, golaMat, 0x0f172a, 0.4);
            vGolaBar.position.set(
              vGolaX * MM_TO_M,
              centerY * MM_TO_M,
              (carcassFrontZ - 10) * MM_TO_M
            );
            modGroup.add(vGolaBar);
          }
        }

        // Photorealistic warm under-cabinet LED strip under upper modules (emissive only, no heavy per-cabinet PointLights)
        if (photorealMode && mod.category === 'upper') {
          const ledStrip = new THREE.Mesh(
            UNIT_BOX_GEOMETRY,
            getPooledStdMaterial({
              color: 0xfffaeb,
              emissive: 0xfef08a,
              emissiveIntensity: 1.8,
            })
          );
          ledStrip.scale.set((modW - 40) * MM_TO_M, 0.004, 0.018);
          ledStrip.position.set(
            localCenterX * MM_TO_M,
            (baseElevY - 2) * MM_TO_M,
            (modD * 0.55) * MM_TO_M
          );
          modGroup.add(ledStrip);
        }

        // Internal Shelves
        if (mod.shelvesCount > 0) {
          const step = modH / (mod.shelvesCount + 1);
          for (let s = 1; s <= mod.shelvesCount; s++) {
            const sh = createBoxWithEdges(innerW - 2, t, modD - 20, carcassMat);
            sh.position.set(
              localCenterX * MM_TO_M,
              (baseElevY + s * step) * MM_TO_M,
              (carcassStartZ + (modD - 20) / 2) * MM_TO_M
            );
            modGroup.add(sh);
          }
        }

        // 1) Dish dryer rack inside upper cabinet
        const hasDishDryer = mod.hasDishDryer || mod.fillingType === 'upper_dryer';
        if (hasDishDryer) {
          // Upper rack for plates (with chrome plate slots)
          const dryerTop = createBoxWithEdges(innerW - 4, 18, modD - 35, chromeMat, 0x64748b, 0.4);
          dryerTop.position.set(
            localCenterX * MM_TO_M,
            (baseElevY + modH * 0.62) * MM_TO_M,
            carcassCenterZ * MM_TO_M
          );
          modGroup.add(dryerTop);

          const plateSlots = Math.min(10, Math.floor(innerW / 36));
          for (let p = 0; p < plateSlots; p++) {
            const px = localCenterX - ((plateSlots - 1) * 26) / 2 + p * 26;
            const plateGeom = new THREE.CylinderGeometry(0.075, 0.075, 0.005, 16);
            const plateMesh = new THREE.Mesh(plateGeom, makeMaterial('#FFFFFF', 0.2, 0.05));
            plateMesh.rotation.z = Math.PI / 2;
            plateMesh.position.set(
              px * MM_TO_M,
              (baseElevY + modH * 0.62 + 85) * MM_TO_M,
              carcassCenterZ * MM_TO_M
            );
            modGroup.add(plateMesh);
          }

          // Lower rack for cups/glasses
          const dryerBot = createBoxWithEdges(innerW - 4, 16, modD - 35, chromeMat, 0x64748b, 0.4);
          dryerBot.position.set(
            localCenterX * MM_TO_M,
            (baseElevY + 110) * MM_TO_M,
            carcassCenterZ * MM_TO_M
          );
          // Removable drip tray (поддон)
          const dripTray = createBoxWithEdges(
            innerW - 8,
            8,
            modD - 30,
            makeMaterial('#F8FAFC', 0.2, 0.05),
            0x94a3b8,
            0.4
          );
          dripTray.position.set(
            localCenterX * MM_TO_M,
            (baseElevY + 85) * MM_TO_M,
            carcassCenterZ * MM_TO_M
          );
          modGroup.add(dryerBot, dripTray);
        }

        // 2) Built-in Range Hood inside upper cabinet
        const hasHood = mod.hasHood || mod.fillingType === 'upper_hood';
        if (hasHood) {
          const hoodBodyH = 140;
          const hoodBodyW = innerW - 6;
          const hoodBodyD = modD - 20;

          const hoodBox = createBoxWithEdges(
            hoodBodyW,
            hoodBodyH,
            hoodBodyD,
            darkMetalMat,
            0x475569,
            0.5
          );
          hoodBox.position.set(
            localCenterX * MM_TO_M,
            (baseElevY + hoodBodyH / 2 + 10) * MM_TO_M,
            carcassCenterZ * MM_TO_M
          );

          const filterPanel = createBoxWithEdges(
            hoodBodyW - 20,
            8,
            hoodBodyD - 20,
            chromeMat,
            0x94a3b8,
            0.6
          );
          filterPanel.position.set(
            localCenterX * MM_TO_M,
            (baseElevY + 4) * MM_TO_M,
            carcassCenterZ * MM_TO_M
          );

          const ductGeom = new THREE.CylinderGeometry(
            0.062,
            0.062,
            Math.max(0.1, (modH - hoodBodyH) * MM_TO_M),
            16
          );
          const duct = new THREE.Mesh(ductGeom, chromeMat);
          duct.position.set(
            localCenterX * MM_TO_M,
            (baseElevY + hoodBodyH + (modH - hoodBodyH) / 2) * MM_TO_M,
            carcassCenterZ * MM_TO_M
          );

          const hoodVisor = createBoxWithEdges(
            modW - 10,
            24,
            modD + 40,
            darkMetalMat,
            0x334155,
            0.6
          );
          hoodVisor.position.set(
            localCenterX * MM_TO_M,
            (baseElevY - 12) * MM_TO_M,
            (carcassStartZ + (modD + 40) / 2) * MM_TO_M
          );
          modGroup.add(hoodBox, filterPanel, duct, hoodVisor);
        }

        // 3) Facades, Hardware (Hinges, Gas Lifts, Slides) & Appliances
        const isLowerOven =
          mod.category === 'lower' && (mod.fillingType === 'oven_cooktop' || Boolean(mod.hasOven));
        const isBottleRack =
          mod.fillingType === 'bottle_rack' ||
          (mod.category === 'lower' && mod.width <= 200 && mod.drawersCount === 0);

        if (isBottleRack) {
          // Narrow Bottle Rack / Cargo mechanism
          const pullOut = doorsOpen ? 280 : 0;
          const basketW = Math.max(70, innerW - 14);
          const basketD = modD - 60;

          // Bottom slide runners
          const slideL = createBoxWithEdges(8, 22, basketD, chromeMat);
          slideL.position.set(
            (t + 10) * MM_TO_M,
            (baseElevY + t + 12) * MM_TO_M,
            (carcassStartZ + basketD / 2 + 25) * MM_TO_M
          );
          const slideR = createBoxWithEdges(8, 22, basketD, chromeMat);
          slideR.position.set(
            (modW - t - 10) * MM_TO_M,
            (baseElevY + t + 12) * MM_TO_M,
            (carcassStartZ + basketD / 2 + 25) * MM_TO_M
          );
          modGroup.add(slideL, slideR);

          // Lower bottle wire basket
          const botBasket = createBoxWithEdges(
            basketW,
            90,
            basketD,
            chromeMat,
            0x64748b,
            0.5
          );
          botBasket.position.set(
            localCenterX * MM_TO_M,
            (baseElevY + t + 65) * MM_TO_M,
            (carcassStartZ + basketD / 2 + 30 + pullOut) * MM_TO_M
          );

          // Upper spices wire basket
          const topBasket = createBoxWithEdges(
            basketW,
            70,
            basketD,
            chromeMat,
            0x64748b,
            0.5
          );
          topBasket.position.set(
            localCenterX * MM_TO_M,
            (baseElevY + modH * 0.58) * MM_TO_M,
            (carcassStartZ + basketD / 2 + 30 + pullOut) * MM_TO_M
          );

          // Front narrow facade panel
          const frontPlate = createBoxWithEdges(modW - 4, modH - 4, t, facadeMat);
          frontPlate.position.set(
            localCenterX * MM_TO_M,
            centerY * MM_TO_M,
            (carcassFrontZ + t / 2 + pullOut) * MM_TO_M
          );
          modGroup.add(botBasket, topBasket, frontPlate);

          buildFacadeHandle3D({
            targetGroup: modGroup,
            doorW: modW - 4,
            doorH: modH - 4,
            facadeThickness: t,
            doorCenterX: localCenterX,
            doorCenterY: centerY,
            doorFrontZ: carcassFrontZ + t + pullOut,
            defaultSide: 'center_top',
            mod,
            scene,
          });
        } else if (isLowerOven) {
          // Lower oven module: reinforced shelf + bottom drawer box & slides
          const ovenShelf = createBoxWithEdges(innerW, t, modD, carcassMat);
          ovenShelf.position.set(
            localCenterX * MM_TO_M,
            (baseElevY + 120 + t / 2) * MM_TO_M,
            carcassCenterZ * MM_TO_M
          );
          modGroup.add(ovenShelf);

          const bottomFacadeH = 116;
          const dY = baseElevY + 2 + bottomFacadeH / 2;
          const pullOut = doorsOpen ? 140 : 0;
          const facadeZCenter = carcassFrontZ + t / 2 + pullOut;
          const drawerBoxD = modD - 60;
          const drawerBoxW = innerW - 14;

          // Slide rails
          const slideL = createBoxWithEdges(8, 20, drawerBoxD, chromeMat, 0x64748b, 0.4);
          slideL.position.set(
            (t + 5) * MM_TO_M,
            (dY - 10) * MM_TO_M,
            (carcassStartZ + drawerBoxD / 2 + 25) * MM_TO_M
          );
          const slideR = createBoxWithEdges(8, 20, drawerBoxD, chromeMat, 0x64748b, 0.4);
          slideR.position.set(
            (modW - t - 5) * MM_TO_M,
            (dY - 10) * MM_TO_M,
            (carcassStartZ + drawerBoxD / 2 + 25) * MM_TO_M
          );
          modGroup.add(slideL, slideR);

          // Drawer box
          const boxMat = makeMaterial('#CBD5E1', 0.45, 0.1, false, 1.0);
          const boxLeft = createBoxWithEdges(12, 75, drawerBoxD, boxMat, 0x475569, 0.65);
          boxLeft.position.set(
            (localCenterX - drawerBoxW / 2 + 6) * MM_TO_M,
            (dY - 5) * MM_TO_M,
            (carcassFrontZ - drawerBoxD / 2 + pullOut) * MM_TO_M
          );
          const boxRight = createBoxWithEdges(12, 75, drawerBoxD, boxMat, 0x475569, 0.65);
          boxRight.position.set(
            (localCenterX + drawerBoxW / 2 - 6) * MM_TO_M,
            (dY - 5) * MM_TO_M,
            (carcassFrontZ - drawerBoxD / 2 + pullOut) * MM_TO_M
          );
          const boxBack = createBoxWithEdges(drawerBoxW - 24, 75, 12, boxMat, 0x475569, 0.65);
          boxBack.position.set(
            localCenterX * MM_TO_M,
            (dY - 5) * MM_TO_M,
            (carcassFrontZ - drawerBoxD + 6 + pullOut) * MM_TO_M
          );
          const boxBottom = createBoxWithEdges(drawerBoxW, 6, drawerBoxD, boxMat, 0x475569, 0.65);
          boxBottom.position.set(
            localCenterX * MM_TO_M,
            (dY - 38) * MM_TO_M,
            (carcassFrontZ - drawerBoxD / 2 + pullOut) * MM_TO_M
          );
          modGroup.add(boxLeft, boxRight, boxBack, boxBottom);

          const bottomFacade = createBoxWithEdges(modW - 4, bottomFacadeH, t, facadeMat);
          bottomFacade.position.set(
            localCenterX * MM_TO_M,
            dY * MM_TO_M,
            facadeZCenter * MM_TO_M
          );
          modGroup.add(bottomFacade);

          buildFacadeHandle3D({
            targetGroup: modGroup,
            doorW: modW - 4,
            doorH: bottomFacadeH,
            facadeThickness: t,
            doorCenterX: localCenterX,
            doorCenterY: dY,
            doorFrontZ: carcassFrontZ + t + pullOut,
            defaultSide: 'center',
            mod,
            scene,
          });
        } else if (mod.drawersCount > 0) {
          // Standard Drawers: Slide rails on carcass + full 3D Drawer Boxes with auto-clamped depth + optional Inner Hidden Drawer
          const drCount = mod.drawersCount;
          const availH = modH - 4;
          const singleH = (availH - (drCount - 1) * 3) / drCount;
          const effectiveDrDepth = resolveEffectiveDrawerDepth(modD, mod.drawerDepth, 500);
          const drawerBoxD = Math.min(modD - 25, effectiveDrDepth);
          const drawerBoxW = innerW - 14;
          const hasInnerTopDrawer =
            Boolean(mod.hasInnerDrawer) || mod.fillingType === 'drawers_2_inner';

          const sysType = mod.drawerSystemType || 'concealed';
          const sideBoxColor =
            sysType === 'tandembox'
              ? '#475569'
              : sysType === 'metabox'
                ? '#94A3B8'
                : '#CBD5E1';

          for (let d = 0; d < drCount; d++) {
            const isTopDrawerWithInner = d === drCount - 1 && hasInnerTopDrawer;
            let currentSingleH = singleH;
            let dY = baseElevY + 2 + d * (singleH + 3) + singleH / 2;
            if (drCount === 3) {
              if (d === 0) {
                currentSingleH = 356;
                dY = baseElevY + 2 + 356 / 2;
              } else if (d === 1) {
                currentSingleH = 176;
                dY = baseElevY + 2 + 356 + 3 + 176 / 2;
              } else {
                currentSingleH = 176;
                dY = baseElevY + 2 + 356 + 3 + 176 + 3 + 176 / 2;
              }
            }
            const pullOut = doorsOpen ? 210 - d * 25 : 0;
            const facadeZCenter = carcassFrontZ + t / 2 + pullOut;

            // Slide runner rails on inner carcass walls
            const slideRailL = createBoxWithEdges(8, 22, drawerBoxD, chromeMat, 0x475569, 0.65);
            slideRailL.position.set(
              (t + 5) * MM_TO_M,
              (dY - currentSingleH * 0.28) * MM_TO_M,
              (carcassFrontZ - drawerBoxD / 2) * MM_TO_M
            );
            const slideRailR = createBoxWithEdges(8, 22, drawerBoxD, chromeMat, 0x475569, 0.65);
            slideRailR.position.set(
              (modW - t - 5) * MM_TO_M,
              (dY - currentSingleH * 0.28) * MM_TO_M,
              (carcassFrontZ - drawerBoxD / 2) * MM_TO_M
            );
            modGroup.add(slideRailL, slideRailR);

            // Outer Drawer Box (if top drawer has an inner hidden drawer, the outer box is lower so the inner drawer fits above it)
            const boxSideH = isTopDrawerWithInner
              ? Math.min(95, currentSingleH * 0.36)
              : Math.min(145, Math.max(70, currentSingleH * 0.62));
            const boxMat = makeMaterial(sideBoxColor, 0.4, 0.18, false, 1.0);

            const boxLeft = createBoxWithEdges(12, boxSideH, drawerBoxD, boxMat, 0x475569, 0.65);
            boxLeft.position.set(
              (localCenterX - drawerBoxW / 2 + 6) * MM_TO_M,
              (dY - currentSingleH / 2 + boxSideH / 2 + 8) * MM_TO_M,
              (carcassFrontZ - drawerBoxD / 2 + pullOut) * MM_TO_M
            );
            const boxRight = createBoxWithEdges(12, boxSideH, drawerBoxD, boxMat, 0x475569, 0.65);
            boxRight.position.set(
              (localCenterX + drawerBoxW / 2 - 6) * MM_TO_M,
              (dY - currentSingleH / 2 + boxSideH / 2 + 8) * MM_TO_M,
              (carcassFrontZ - drawerBoxD / 2 + pullOut) * MM_TO_M
            );
            const boxBack = createBoxWithEdges(
              drawerBoxW - 24,
              boxSideH,
              12,
              boxMat,
              0x475569,
              0.65
            );
            boxBack.position.set(
              localCenterX * MM_TO_M,
              (dY - currentSingleH / 2 + boxSideH / 2 + 8) * MM_TO_M,
              (carcassFrontZ - drawerBoxD + 6 + pullOut) * MM_TO_M
            );
            const boxBottom = createBoxWithEdges(
              drawerBoxW,
              6,
              drawerBoxD,
              makeMaterial('#94A3B8', 0.6, 0.05, false, 1.0),
              0x475569,
              0.65
            );
            boxBottom.position.set(
              localCenterX * MM_TO_M,
              (dY - currentSingleH / 2 + 8) * MM_TO_M,
              (carcassFrontZ - drawerBoxD / 2 + pullOut) * MM_TO_M
            );
            modGroup.add(boxLeft, boxRight, boxBack, boxBottom);

            // Inner Hidden Drawer behind the top facade («Внутренний ящик за верхним фасадом», default depth 450 mm)
            if (isTopDrawerWithInner) {
              const innerDrDepth = resolveEffectiveDrawerDepth(
                modD,
                mod.innerDrawerDepth,
                450
              );
              const inBoxD = Math.min(modD - 35, innerDrDepth);
              const inPullOut = doorsOpen ? 105 : 0;
              const inBoxH = 82;
              const inY = dY + currentSingleH * 0.18;

              const inRailL = createBoxWithEdges(8, 18, inBoxD, chromeMat, 0x475569, 0.65);
              inRailL.position.set(
                (t + 5) * MM_TO_M,
                (inY - 18) * MM_TO_M,
                (carcassFrontZ - inBoxD / 2 - 18) * MM_TO_M
              );
              const inRailR = createBoxWithEdges(8, 18, inBoxD, chromeMat, 0x475569, 0.65);
              inRailR.position.set(
                (modW - t - 5) * MM_TO_M,
                (inY - 18) * MM_TO_M,
                (carcassFrontZ - inBoxD / 2 - 18) * MM_TO_M
              );
              modGroup.add(inRailL, inRailR);

              const inLeft = createBoxWithEdges(12, inBoxH, inBoxD, boxMat, 0x0284c7, 0.65);
              inLeft.position.set(
                (localCenterX - drawerBoxW / 2 + 6) * MM_TO_M,
                inY * MM_TO_M,
                (carcassFrontZ - inBoxD / 2 - 18 + inPullOut) * MM_TO_M
              );
              const inRight = createBoxWithEdges(12, inBoxH, inBoxD, boxMat, 0x0284c7, 0.65);
              inRight.position.set(
                (localCenterX + drawerBoxW / 2 - 6) * MM_TO_M,
                inY * MM_TO_M,
                (carcassFrontZ - inBoxD / 2 - 18 + inPullOut) * MM_TO_M
              );
              const inBack = createBoxWithEdges(
                drawerBoxW - 24,
                inBoxH,
                12,
                boxMat,
                0x0284c7,
                0.65
              );
              inBack.position.set(
                localCenterX * MM_TO_M,
                inY * MM_TO_M,
                (carcassFrontZ - inBoxD - 12 + inPullOut) * MM_TO_M
              );
              const inFront = createBoxWithEdges(
                drawerBoxW,
                inBoxH + 10,
                16,
                carcassMat,
                0x0284c7,
                0.75
              );
              inFront.position.set(
                localCenterX * MM_TO_M,
                inY * MM_TO_M,
                (carcassFrontZ - 18 + inPullOut) * MM_TO_M
              );
              const inBot = createBoxWithEdges(
                drawerBoxW,
                6,
                inBoxD,
                makeMaterial('#94A3B8', 0.6, 0.05, false, 1.0),
                0x0284c7,
                0.65
              );
              inBot.position.set(
                localCenterX * MM_TO_M,
                (inY - inBoxH / 2 + 3) * MM_TO_M,
                (carcassFrontZ - inBoxD / 2 - 18 + inPullOut) * MM_TO_M
              );
              modGroup.add(inLeft, inRight, inBack, inFront, inBot);
            }

            // Front Facade
            const drFacade = createBoxWithEdges(modW - 4, currentSingleH, t, facadeMat);
            drFacade.position.set(
              localCenterX * MM_TO_M,
              dY * MM_TO_M,
              facadeZCenter * MM_TO_M
            );
            modGroup.add(drFacade);

            buildFacadeHandle3D({
              targetGroup: modGroup,
              doorW: modW - 4,
              doorH: currentSingleH,
              facadeThickness: t,
              doorCenterX: localCenterX,
              doorCenterY: dY,
              doorFrontZ: carcassFrontZ + t + pullOut,
              defaultSide: 'center_top',
              mod,
              scene,
            });
          }
        } else if (mod.fillingType === 'upper_lift_2' || mod.category === 'anthresole') {
          // Lift cabinets & Anthresoles: Facades with Gas Lift Struts
          const liftCount = mod.fillingType === 'upper_lift_2' ? 2 : 1;
          const singleH = (modH - 4 - (liftCount - 1) * 3) / liftCount;

          for (let l = 0; l < liftCount; l++) {
            const extraOverhang = l === 0 ? overhangMm : 0;
            const effectiveDoorH = singleH + extraOverhang;
            const topPivotY = baseElevY + 2 + l * (singleH + 3) + singleH;

            const liftPivot = new THREE.Group();
            liftPivot.position.set(
              localCenterX * MM_TO_M,
              topPivotY * MM_TO_M,
              (carcassFrontZ + t / 2) * MM_TO_M
            );
            const doorPanel = createBoxWithEdges(modW - 4, effectiveDoorH, t, facadeMat);
            doorPanel.position.set(0, (-effectiveDoorH / 2) * MM_TO_M, 0);
            liftPivot.add(doorPanel);

            buildFacadeHandle3D({
              targetGroup: liftPivot,
              doorW: modW - 4,
              doorH: effectiveDoorH,
              facadeThickness: t,
              doorCenterX: 0,
              doorCenterY: -effectiveDoorH / 2,
              doorFrontZ: t / 2,
              defaultSide: 'center_bottom',
              mod,
              scene,
            });

            if (doorsOpen) {
              liftPivot.rotation.x = -Math.PI * 0.35;
            }
            modGroup.add(liftPivot);

            // Gas lift struts on left & right sides
            buildGasLifts3D(
              modGroup,
              innerW,
              localCenterX,
              topPivotY - effectiveDoorH,
              effectiveDoorH,
              carcassCenterZ,
              doorsOpen,
              chromeMat,
              darkMetalMat
            );
          }
        } else if (mod.fillingType === 'tall_fridge') {
          // Built-in Refrigerator Column with 3D Refrigerator unit inside
          const fridgeH = Math.min(1820, Math.max(1680, modH - 240));
          const fridgeW = innerW - 10;
          const fridgeD = modD - 35;
          const hingeOnLeft = (mod.hingeSide || 'right') === 'left';
          const handleSide = hingeOnLeft ? 'right' : 'left';

          // 1) Intermediate shelf above the refrigerator
          const fridgeTopShelf = createBoxWithEdges(innerW, t, modD - 10, carcassMat);
          fridgeTopShelf.position.set(
            localCenterX * MM_TO_M,
            (baseElevY + t + fridgeH + 6 + t / 2) * MM_TO_M,
            carcassCenterZ * MM_TO_M
          );
          modGroup.add(fridgeTopShelf);

          // 2) 3D Refrigerator Appliance Body (semi-transparent so internal compartments are visible)
          const fridgeBody = createBoxWithEdges(
            fridgeW,
            fridgeH,
            fridgeD,
            makeMaterial('#F8FAFC', 0.25, 0.08, false, 0.35),
            0x64748b,
            0.55
          );
          fridgeBody.position.set(
            localCenterX * MM_TO_M,
            (baseElevY + t + fridgeH / 2) * MM_TO_M,
            (carcassStartZ + fridgeD / 2 + 10) * MM_TO_M
          );
          modGroup.add(fridgeBody);

          // 3) Lower Freezer Compartment (height ~700mm) with 3 Drawer Bins
          const freezerH = 700;
          const binH = 185;
          for (let b = 0; b < 3; b++) {
            const binY = baseElevY + t + 25 + b * (binH + 20) + binH / 2;
            const binBox = createBoxWithEdges(
              fridgeW - 24,
              binH,
              fridgeD - 40,
              makeMaterial('#E0F2FE', 0.2, 0.1, false, 0.85),
              0x38bdf8,
              0.55
            );
            binBox.position.set(
              localCenterX * MM_TO_M,
              binY * MM_TO_M,
              (carcassStartZ + fridgeD / 2 + 18) * MM_TO_M
            );
            modGroup.add(binBox);
          }

          // 4) Upper Fresh Cooling Compartment: Glass Shelves, Crisper & LED Light
          const coolingZoneH = fridgeH - freezerH - 20;
          const glassShelfStep = coolingZoneH / 4;
          for (let gs = 1; gs <= 3; gs++) {
            const gy = baseElevY + t + freezerH + gs * glassShelfStep;
            const gShelf = createBoxWithEdges(
              fridgeW - 20,
              6,
              fridgeD - 45,
              makeMaterial('#E0F2FE', 0.1, 0.2, false, 0.65),
              0x0284c7,
              0.5
            );
            gShelf.position.set(
              localCenterX * MM_TO_M,
              gy * MM_TO_M,
              (carcassStartZ + fridgeD / 2 + 15) * MM_TO_M
            );
            const gTrim = createBoxWithEdges(fridgeW - 20, 10, 8, chromeMat);
            gTrim.position.set(
              localCenterX * MM_TO_M,
              gy * MM_TO_M,
              (carcassStartZ + fridgeD - 12) * MM_TO_M
            );
            modGroup.add(gShelf, gTrim);
          }

          // Bottom vegetable crisper drawer
          const crisperH = 130;
          const crisper = createBoxWithEdges(
            fridgeW - 22,
            crisperH,
            fridgeD - 40,
            makeMaterial('#E0F2FE', 0.2, 0.1, false, 0.8),
            0x38bdf8,
            0.5
          );
          crisper.position.set(
            localCenterX * MM_TO_M,
            (baseElevY + t + freezerH + crisperH / 2) * MM_TO_M,
            (carcassStartZ + fridgeD / 2 + 18) * MM_TO_M
          );
          modGroup.add(crisper);

          // Top interior LED light bar
          const ledBar = createBoxWithEdges(fridgeW * 0.45, 12, 40, makeMaterial('#FEF9C3', 0.2, 0.05));
          ledBar.position.set(
            localCenterX * MM_TO_M,
            (baseElevY + t + fridgeH - 15) * MM_TO_M,
            (carcassStartZ + fridgeD / 2 + 10) * MM_TO_M
          );
          modGroup.add(ledBar);

          // 5) Facades: Lower Freezer Facade (716mm) + Upper Cooling Facade + Top Storage Facade
          const freezerDoorH = 716; // Perfectly aligns with adjacent lower kitchen modules!
          const coolingDoorH = Math.min(1080, fridgeH - freezerDoorH);
          const topCompartmentH = modH - freezerDoorH - coolingDoorH - 8;

          // Freezer Door
          const frzPivot = new THREE.Group();
          const frzHingeX = hingeOnLeft ? 2 : modW - 2;
          frzPivot.position.set(
            frzHingeX * MM_TO_M,
            (baseElevY + freezerDoorH / 2 + 2) * MM_TO_M,
            (carcassFrontZ + t / 2) * MM_TO_M
          );
          const frzLocalX = hingeOnLeft ? (modW - 4) / 2 : -(modW - 4) / 2;
          const frzPanel = createBoxWithEdges(modW - 4, freezerDoorH, t, facadeMat);
          frzPanel.position.set(frzLocalX * MM_TO_M, 0, 0);
          frzPivot.add(frzPanel);

          buildFacadeHandle3D({
            targetGroup: frzPivot,
            doorW: modW - 4,
            doorH: freezerDoorH,
            facadeThickness: t,
            doorCenterX: frzLocalX,
            doorCenterY: 0,
            doorFrontZ: t / 2,
            defaultSide: handleSide,
            mod,
            scene,
            doorVerticalZone: 'lower_tall',
          });

          if (doorsOpen) {
            frzPivot.rotation.y = hingeOnLeft ? -Math.PI * 0.45 : Math.PI * 0.45;
          }
          modGroup.add(frzPivot);

          buildHinges3D(
            modGroup,
            t,
            modW,
            freezerDoorH,
            baseElevY + 2,
            carcassFrontZ,
            hingeOnLeft ? 'left' : 'right',
            chromeMat,
            darkMetalMat
          );

          // Single Unified Upper Refrigerator Door (covers cooling compartment AND top storage compartment with 1 handle)
          const upperDoorH = modH - freezerDoorH - 6;
          const coolPivot = new THREE.Group();
          coolPivot.position.set(
            frzHingeX * MM_TO_M,
            (baseElevY + freezerDoorH + 4 + upperDoorH / 2) * MM_TO_M,
            (carcassFrontZ + t / 2) * MM_TO_M
          );
          const coolPanel = createBoxWithEdges(modW - 4, upperDoorH, t, facadeMat);
          coolPanel.position.set(frzLocalX * MM_TO_M, 0, 0);
          coolPivot.add(coolPanel);

          buildFacadeHandle3D({
            targetGroup: coolPivot,
            doorW: modW - 4,
            doorH: upperDoorH,
            facadeThickness: t,
            doorCenterX: frzLocalX,
            doorCenterY: 0,
            doorFrontZ: t / 2,
            defaultSide: handleSide,
            mod,
            scene,
            doorVerticalZone: 'full_tall',
          });

          if (doorsOpen) {
            coolPivot.rotation.y = hingeOnLeft ? -Math.PI * 0.45 : Math.PI * 0.45;
          }
          modGroup.add(coolPivot);

          buildHinges3D(
            modGroup,
            t,
            modW,
            upperDoorH,
            baseElevY + freezerDoorH + 4,
            carcassFrontZ,
            hingeOnLeft ? 'left' : 'right',
            chromeMat,
            darkMetalMat
          );
        } else if (mod.fillingType === 'tall_oven_micro') {
          // Tall column with Oven & Microwave in middle, doors at bottom & top
          const bottomDoorH = 680;
          const topDoorH = Math.max(300, modH - 680 - 980 - 8);
          const hingeOnLeft = (mod.hingeSide || 'right') === 'left';
          const handleSide = hingeOnLeft ? 'right' : 'left';
          const hingeX = hingeOnLeft ? 2 : modW - 2;
          const localDoorX = hingeOnLeft ? (modW - 4) / 2 : -(modW - 4) / 2;

          const botDoorCenterY = baseElevY + bottomDoorH / 2 + 2;
          const botPivot = new THREE.Group();
          botPivot.position.set(
            hingeX * MM_TO_M,
            botDoorCenterY * MM_TO_M,
            (carcassFrontZ + t / 2) * MM_TO_M
          );
          const botDoor = createBoxWithEdges(modW - 4, bottomDoorH, t, facadeMat);
          botDoor.position.set(localDoorX * MM_TO_M, 0, 0);
          botPivot.add(botDoor);

          buildFacadeHandle3D({
            targetGroup: botPivot,
            doorW: modW - 4,
            doorH: bottomDoorH,
            facadeThickness: t,
            doorCenterX: localDoorX,
            doorCenterY: 0,
            doorFrontZ: t / 2,
            defaultSide: handleSide,
            mod,
            scene,
            doorVerticalZone: 'lower_tall',
          });

          if (doorsOpen) {
            botPivot.rotation.y = hingeOnLeft ? -Math.PI * 0.42 : Math.PI * 0.42;
          }
          modGroup.add(botPivot);

          buildHinges3D(
            modGroup,
            t,
            modW,
            bottomDoorH,
            baseElevY + 2,
            carcassFrontZ,
            hingeOnLeft ? 'left' : 'right',
            chromeMat,
            darkMetalMat
          );

          const topDoorCenterY = baseElevY + modH - topDoorH / 2 - 2;
          const topPivot = new THREE.Group();
          topPivot.position.set(
            hingeX * MM_TO_M,
            topDoorCenterY * MM_TO_M,
            (carcassFrontZ + t / 2) * MM_TO_M
          );
          const topDoor = createBoxWithEdges(modW - 4, topDoorH, t, facadeMat);
          topDoor.position.set(localDoorX * MM_TO_M, 0, 0);
          topPivot.add(topDoor);

          buildFacadeHandle3D({
            targetGroup: topPivot,
            doorW: modW - 4,
            doorH: topDoorH,
            facadeThickness: t,
            doorCenterX: localDoorX,
            doorCenterY: 0,
            doorFrontZ: t / 2,
            defaultSide: handleSide,
            mod,
            scene,
            doorVerticalZone: 'upper_tall',
          });

          if (doorsOpen) {
            topPivot.rotation.y = hingeOnLeft ? -Math.PI * 0.42 : Math.PI * 0.42;
          }
          modGroup.add(topPivot);

          buildHinges3D(
            modGroup,
            t,
            modW,
            topDoorH,
            baseElevY + modH - topDoorH - 2,
            carcassFrontZ,
            hingeOnLeft ? 'left' : 'right',
            chromeMat,
            darkMetalMat
          );
        } else if (
          mod.fillingType === 'freestanding_dw'
        ) {
          const freeDwH = mod.height || 850;
          const freeDwW = mod.width;
          const freeDwD = modD - 10;
          const freeDwStartZ = carcassStartZ + 10;

          // Toe-kick
          const toeKick = createBoxWithEdges(freeDwW - 8, plinthH, freeDwD - 65, darkMetalMat, 0x334155, 0.4);
          toeKick.position.set(localCenterX * MM_TO_M, (plinthH / 2) * MM_TO_M, (freeDwStartZ + (freeDwD - 65) / 2) * MM_TO_M);
          modGroup.add(toeKick);

          // Stainless steel body
          const stainlessMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.8 });
          const body = createBoxWithEdges(freeDwW - 4, freeDwH - plinthH, freeDwD, stainlessMat, 0x475569, 0.5);
          body.position.set(localCenterX * MM_TO_M, (plinthH + (freeDwH - plinthH) / 2) * MM_TO_M, (freeDwStartZ + freeDwD / 2) * MM_TO_M);
          modGroup.add(body);

          // Control panel
          const ctrlPanel = createBoxWithEdges(freeDwW - 10, 50, 12, darkMetalMat, 0x0f172a, 0.6);
          ctrlPanel.position.set(localCenterX * MM_TO_M, (freeDwH - 30) * MM_TO_M, (carcassFrontZ + 2) * MM_TO_M);
          const displayLed = createBoxWithEdges(40, 14, 4, new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.9 }));
          displayLed.position.set((localCenterX - freeDwW * 0.25) * MM_TO_M, (freeDwH - 30) * MM_TO_M, (carcassFrontZ + 8) * MM_TO_M);
          modGroup.add(ctrlPanel, displayLed);

          const handleGrip = createBoxWithEdges(Math.min(180, freeDwW * 0.4), 12, 18, darkMetalMat);
          handleGrip.position.set(localCenterX * MM_TO_M, (freeDwH - 70) * MM_TO_M, (carcassFrontZ + 10) * MM_TO_M);
          modGroup.add(handleGrip);

          const modWall = mod.wall || 'center';
          placeGroupOnWall(modGroup, modWall, mod.positionX, modW, startX, backWallZ, roomW, mod.positionZ || 0);
          if (mod.rotationY) modGroup.rotation.y += (mod.rotationY * Math.PI) / 180;
          kitchenModulesGroup.add(modGroup);
          return;
        } else if (
          mod.fillingType === 'freestanding_washer'
        ) {
          const washerH = mod.height || 850;
          const appWidth = 600; // 600mm washer centered in 650mm opening (leaving 25mm gaps on left & right)
          const appD = 540;
          const appStartZ = carcassStartZ + 15;

          const washerMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.15 });
          const body = createBoxWithEdges(appWidth, washerH - 10, appD, washerMat, 0x64748b, 0.45);
          body.position.set(localCenterX * MM_TO_M, ((washerH - 10) / 2) * MM_TO_M, (appStartZ + appD / 2) * MM_TO_M);
          modGroup.add(body);

          // Circular Drum Glass Window
          const drumGeom = new THREE.CylinderGeometry(0.17, 0.17, 0.025, 32);
          drumGeom.rotateX(Math.PI / 2);
          const drumBezel = new THREE.Mesh(drumGeom, darkMetalMat);
          drumBezel.position.set(localCenterX * MM_TO_M, (washerH * 0.45) * MM_TO_M, (appStartZ + appD + 10) * MM_TO_M);

          const glassInnerGeom = new THREE.CylinderGeometry(0.14, 0.14, 0.02, 32);
          glassInnerGeom.rotateX(Math.PI / 2);
          const drumGlass = new THREE.Mesh(
            glassInnerGeom,
            new THREE.MeshStandardMaterial({
              color: 0x0f172a,
              roughness: 0.1,
              metalness: 0.5,
              transparent: true,
              opacity: 0.75,
            })
          );
          drumGlass.position.set(localCenterX * MM_TO_M, (washerH * 0.45) * MM_TO_M, (appStartZ + appD + 12) * MM_TO_M);
          modGroup.add(drumBezel, drumGlass);

          // Detergent Drawer
          const detergentDrawer = createBoxWithEdges(140, 75, 12, makeMaterial('#E2E8F0', 0.4, 0.1), 0x475569, 0.5);
          detergentDrawer.position.set((localCenterX - 180) * MM_TO_M, (washerH - 65) * MM_TO_M, (appStartZ + appD + 5) * MM_TO_M);

          // Rotary Program Dial
          const dialGeom = new THREE.CylinderGeometry(0.025, 0.025, 0.018, 24);
          dialGeom.rotateX(Math.PI / 2);
          const dialMesh = new THREE.Mesh(dialGeom, darkMetalMat);
          dialMesh.position.set((localCenterX + 110) * MM_TO_M, (washerH - 60) * MM_TO_M, (appStartZ + appD + 9) * MM_TO_M);

          // LED Display
          const ledDisplay = createBoxWithEdges(70, 28, 6, new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x0284c7, emissiveIntensity: 0.8 }));
          ledDisplay.position.set((localCenterX + 200) * MM_TO_M, (washerH - 60) * MM_TO_M, (appStartZ + appD + 4) * MM_TO_M);
          modGroup.add(detergentDrawer, dialMesh, ledDisplay);

          // Lower Filter Door
          const filterDoor = createBoxWithEdges(80, 50, 8, darkMetalMat, 0x475569, 0.5);
          filterDoor.position.set((localCenterX + 180) * MM_TO_M, 40 * MM_TO_M, (appStartZ + appD + 4) * MM_TO_M);
          modGroup.add(filterDoor);

          const modWall = mod.wall || 'center';
          placeGroupOnWall(modGroup, modWall, mod.positionX, modW, startX, backWallZ, roomW, mod.positionZ || 0);
          if (mod.rotationY) modGroup.rotation.y += (mod.rotationY * Math.PI) / 180;
          kitchenModulesGroup.add(modGroup);
          return;
        } else if (
          mod.fillingType === 'corner_lower' ||
          mod.fillingType === 'upper_corner' ||
          mod.isCorner
        ) {
          // PRO100 Corner module with recessed carcass blind wall + configurable L-shaped corner transition strip (default 50mm = 16 + 34mm) + working door
          const inferredBlindRight = (() => {
            if (mod.hingeSide === 'left') return false;
            if (mod.hingeSide === 'right') return true;
            const modWall = mod.wall || 'center';
            if (modWall === 'left') return true;
            if (modWall === 'right') return false;
            if (k.layoutType === 'l_left') return false;
            if (k.layoutType === 'l_right') return true;
            // For u_shape on center wall, face blind panel toward the nearest corner wall
            const modCenterX = mod.positionX + modW / 2;
            return modCenterX >= roomW / 2;
          })();
          const blindOnRight = inferredBlindRight;
          const defaultBlindW = mod.category === 'upper' ? 350 : (isGola ? 578 : 560);
          const blindCarcassW = Math.max(
            180,
            Math.min(modW - 220, mod.cornerBlindWidth || defaultBlindW)
          );
          const fillerW = Math.max(16, Math.min(180, mod.cornerFillerWidth || 50));
          const totalBlindZoneW = blindCarcassW + fillerW;
          const doorW = Math.max(150, modW - totalBlindZoneW - 4);
          const doorH = modH - 4 + overhangMm;
          const doorCenterY = centerY - overhangMm / 2;

          // 1) Recessed Carcass Blind Panel (Глухая стенка 16 мм) flush with carcass front
          const blindCenterX = blindOnRight
            ? modW - blindCarcassW / 2 - 2
            : blindCarcassW / 2 + 2;
          const blindPanel = createBoxWithEdges(
            blindCarcassW,
            modH - 4,
            t,
            carcassMat
          );
          blindPanel.position.set(
            blindCenterX * MM_TO_M,
            centerY * MM_TO_M,
            (carcassFrontZ - t / 2) * MM_TO_M
          );
          modGroup.add(blindPanel);

          // Vertical spacer strip on the outer edge of the blind panel (matching PRO100.jpg)
          const outerEdgeSpacer = createBoxWithEdges(
            t,
            modH - 4,
            34,
            carcassMat
          );
          outerEdgeSpacer.position.set(
            (blindOnRight ? modW - t / 2 - 4 : t / 2 + 4) * MM_TO_M,
            centerY * MM_TO_M,
            (carcassFrontZ + 17) * MM_TO_M
          );
          modGroup.add(outerEdgeSpacer);

          // 2) L-shaped Corner Transition Strip (50 mm = 16 mm переходное ЛДСП/фасад + 34 мм торцевая планка)
          const fillerCenterX = blindOnRight
            ? modW - blindCarcassW - fillerW / 2
            : blindCarcassW + fillerW / 2;
          const fillerFrontStrip = createBoxWithEdges(fillerW, doorH, t, facadeMat);
          fillerFrontStrip.position.set(
            fillerCenterX * MM_TO_M,
            doorCenterY * MM_TO_M,
            (carcassFrontZ + t / 2) * MM_TO_M
          );
          modGroup.add(fillerFrontStrip);

          // Perpendicular return plank (34 mm) forming the 90-degree corner stop
          const returnPlankX = blindOnRight
            ? modW - blindCarcassW - t / 2
            : blindCarcassW + t / 2;
          const returnPlank = createBoxWithEdges(t, doorH, 34, carcassMat);
          returnPlank.position.set(
            returnPlankX * MM_TO_M,
            doorCenterY * MM_TO_M,
            (carcassFrontZ + 17) * MM_TO_M
          );
          modGroup.add(returnPlank);

          // 3) Working Door (hinged next to the corner transition strip, handle on the outer edge, matching PRO100.jpg)
          const doorPivot = new THREE.Group();
          const hingeX = blindOnRight
            ? modW - totalBlindZoneW - 2
            : totalBlindZoneW + 2;
          doorPivot.position.set(
            hingeX * MM_TO_M,
            doorCenterY * MM_TO_M,
            (carcassFrontZ + t / 2) * MM_TO_M
          );
          const doorPanel = createBoxWithEdges(doorW, doorH, t, facadeMat);
          const doorLocalCenterX = blindOnRight ? -doorW / 2 : doorW / 2;
          doorPanel.position.set(doorLocalCenterX * MM_TO_M, 0, 0);
          doorPivot.add(doorPanel);

          buildFacadeHandle3D({
            targetGroup: doorPivot,
            doorW,
            doorH,
            facadeThickness: t,
            doorCenterX: doorLocalCenterX,
            doorCenterY: 0,
            doorFrontZ: t / 2,
            defaultSide: blindOnRight ? 'left' : 'right',
            mod,
            scene,
          });

          if (doorsOpen) {
            doorPivot.rotation.y = blindOnRight ? Math.PI * 0.42 : -Math.PI * 0.42;
          }
          modGroup.add(doorPivot);

          // Concealed hinges mounted strictly on the BACK of the door at the filler/corner edge
          const hingeCount = doorH > 1600 ? 4 : doorH > 900 ? 3 : 2;
          const hingeOffsets =
            hingeCount === 4
              ? [90, doorH * 0.38, doorH * 0.65, doorH - 90]
              : hingeCount === 3
                ? [90, doorH / 2, doorH - 90]
                : [90, doorH - 90];
          const hingeBackSign = blindOnRight ? -1 : 1;
          hingeOffsets.forEach((off) => {
            const hy = -doorH / 2 + off;
            const cup = new THREE.Mesh(
              new THREE.CylinderGeometry(0.015, 0.015, 0.008, 12),
              darkMetalMat
            );
            cup.rotation.x = Math.PI / 2;
            cup.position.set(
              (hingeBackSign * 20) * MM_TO_M,
              hy * MM_TO_M,
              (-t / 2 - 4) * MM_TO_M
            );
            const arm = createBoxWithEdges(8, 16, 22, chromeMat, 0x475569, 0.4);
            arm.position.set(
              (hingeBackSign * 12) * MM_TO_M,
              hy * MM_TO_M,
              (-t / 2 - 14) * MM_TO_M
            );
            doorPivot.add(cup, arm);
          });
        } else if (mod.fillingType === 'upper_open') {
          // Open cubby shelf module (no doors); add center vertical divider for wide cubbies
          if (modW >= 600) {
            const innerH = Math.max(50, modH - 2 * t);
            const divider = createBoxWithEdges(t, innerH, modD - t, carcassMat);
            divider.position.set(
              localCenterX * MM_TO_M,
              centerY * MM_TO_M,
              (carcassCenterZ + t / 2) * MM_TO_M
            );
            modGroup.add(divider);
          }
        } else {
          // Standard 1 or 2 swing doors
          const doorsCount =
            mod.fillingType === 'doors_2' ||
            mod.fillingType === 'upper_doors_2' ||
            mod.fillingType === 'upper_dryer' ||
            mod.fillingType === 'upper_hood' ||
            mod.width >= 600
              ? 2
              : 1;
          const singleW = (modW - 4 - (doorsCount - 1) * 3) / doorsCount;
          const doorH = modH - 4 + overhangMm;
          const doorCenterY = centerY - overhangMm / 2;

          for (let d = 0; d < doorsCount; d++) {
            const isLeftHinge =
              doorsCount === 1 ? (mod.hingeSide || 'left') === 'left' : d === 0;
            const pivot = new THREE.Group();
            const hingeX = isLeftHinge ? 2 : modW - 2;
            pivot.position.set(
              hingeX * MM_TO_M,
              doorCenterY * MM_TO_M,
              (carcassFrontZ + t / 2) * MM_TO_M
            );

            const doorLocalCenterX = isLeftHinge ? singleW / 2 : -singleW / 2;
            const doorPanel = createBoxWithEdges(singleW, doorH, t, facadeMat);
            doorPanel.position.set(doorLocalCenterX * MM_TO_M, 0, 0);
            pivot.add(doorPanel);

            buildFacadeHandle3D({
              targetGroup: pivot,
              doorW: singleW,
              doorH,
              facadeThickness: t,
              doorCenterX: doorLocalCenterX,
              doorCenterY: 0,
              doorFrontZ: t / 2,
              defaultSide: isLeftHinge ? 'right' : 'left',
              mod,
              scene,
              doorVerticalZone: mod.category === 'tall' ? 'full_tall' : 'standard',
            });

            if (doorsOpen) {
              pivot.rotation.y = isLeftHinge ? -Math.PI * 0.42 : Math.PI * 0.42;
            }
            modGroup.add(pivot);

            buildHinges3D(
              modGroup,
              t,
              modW,
              doorH,
              baseElevY + 2,
              carcassFrontZ,
              isLeftHinge ? 'left' : 'right',
              chromeMat,
              darkMetalMat
            );
          }
        }

        // Built-in Appliances on Module
        // 1) Realistic 3D Built-In Oven (Духовой шкаф)
        if (mod.hasOven) {
          const ovenY =
            mod.category === 'tall' ? baseElevY + 690 + 295 : baseElevY + 122 + 297;
          const ovenW = modW - 8;
          const ovenH = 592;
          const ovenGroup = new THREE.Group();
          ovenGroup.position.set(
            localCenterX * MM_TO_M,
            ovenY * MM_TO_M,
            (carcassFrontZ + 10) * MM_TO_M
          );

          // Outer stainless/dark bevel trim frame
          const ovenFrame = createBoxWithEdges(ovenW, ovenH, 18, darkMetalMat, 0x334155, 0.5);
          ovenGroup.add(ovenFrame);

          // Top control fascia panel (height 96mm)
          const fasciaY = ovenH / 2 - 48;
          const fascia = createBoxWithEdges(ovenW - 8, 92, 22, glassMat, 0x475569, 0.4);
          fascia.position.set(0, fasciaY * MM_TO_M, 0.002);
          ovenGroup.add(fascia);

          // Glowing digital clock & temperature LED display on fascia
          const ledScreen = createBoxWithEdges(
            110,
            34,
            24,
            new THREE.MeshStandardMaterial({
              color: 0x0f172a,
              emissive: 0x38bdf8,
              emissiveIntensity: 0.45,
            })
          );
          ledScreen.position.set(0, fasciaY * MM_TO_M, 0.003);
          ovenGroup.add(ledScreen);

          // Two retractable rotary knobs on left and right of display
          [-115, 115].forEach((kx) => {
            const knob = new THREE.Mesh(
              new THREE.CylinderGeometry(0.016, 0.016, 0.018, 20),
              chromeMat
            );
            knob.rotation.x = Math.PI / 2;
            knob.position.set(kx * MM_TO_M, fasciaY * MM_TO_M, 0.016);
            ovenGroup.add(knob);
          });

          // Main oven door with triple-glazed dark window & visible warm interior cavity + baking rack
          const doorH = ovenH - 104;
          const doorY = -50;
          const ovenDoorOuter = createBoxWithEdges(ovenW - 8, doorH, 22, glassMat, 0x334155, 0.4);
          ovenDoorOuter.position.set(0, doorY * MM_TO_M, 0.002);
          ovenGroup.add(ovenDoorOuter);

          // Warm lit interior window cavity
          const innerWindow = createBoxWithEdges(
            ovenW - 110,
            doorH - 110,
            24,
            new THREE.MeshStandardMaterial({
              color: 0x27272a,
              emissive: 0xf59e0b,
              emissiveIntensity: 0.22,
              roughness: 0.1,
              metalness: 0.4,
            }),
            0x78350f,
            0.4
          );
          innerWindow.position.set(0, (doorY - 8) * MM_TO_M, 0.003);
          ovenGroup.add(innerWindow);

          // Chrome wire baking rack visible inside window
          const ovenRack = createBoxWithEdges(ovenW - 130, 6, 12, chromeMat);
          ovenRack.position.set(0, (doorY - 25) * MM_TO_M, 0.006);
          ovenGroup.add(ovenRack);

          // Sleek stainless steel oven handle on stands
          const handleLen = ovenW - 90;
          const handleBar = createBoxWithEdges(handleLen, 14, 14, chromeMat);
          handleBar.position.set(0, (doorY + doorH / 2 - 28) * MM_TO_M, 0.032);
          const standL = createBoxWithEdges(14, 14, 24, darkMetalMat);
          standL.position.set(
            (-handleLen / 2 + 24) * MM_TO_M,
            (doorY + doorH / 2 - 28) * MM_TO_M,
            0.018
          );
          const standR = createBoxWithEdges(14, 14, 24, darkMetalMat);
          standR.position.set(
            (handleLen / 2 - 24) * MM_TO_M,
            (doorY + doorH / 2 - 28) * MM_TO_M,
            0.018
          );
          ovenGroup.add(handleBar, standL, standR);

          modGroup.add(ovenGroup);
        }

        // 2) Realistic 3D Built-In Microwave (СВЧ в пенале)
        if (mod.hasMicrowave) {
          const mwY = baseElevY + 690 + 595 + 190;
          const mwW = modW - 8;
          const mwH = 380;
          const mwGroup = new THREE.Group();
          mwGroup.position.set(
            localCenterX * MM_TO_M,
            mwY * MM_TO_M,
            (carcassFrontZ + 10) * MM_TO_M
          );

          // Outer stainless/dark frame
          const mwFrame = createBoxWithEdges(mwW, mwH, 18, darkMetalMat, 0x334155, 0.5);
          mwGroup.add(mwFrame);

          // Left viewing door + right touch control column
          const ctrlW = 105;
          const doorW = mwW - ctrlW - 10;
          const mwDoor = createBoxWithEdges(doorW, mwH - 12, 22, glassMat, 0x475569, 0.4);
          mwDoor.position.set((-ctrlW / 2 - 2) * MM_TO_M, 0, 0.002);
          mwGroup.add(mwDoor);

          // Inner microwave window
          const mwWin = createBoxWithEdges(
            doorW - 70,
            mwH - 90,
            24,
            new THREE.MeshStandardMaterial({
              color: 0x1e293b,
              emissive: 0x38bdf8,
              emissiveIntensity: 0.14,
              roughness: 0.12,
            })
          );
          mwWin.position.set((-ctrlW / 2 - 2) * MM_TO_M, 0, 0.003);
          mwGroup.add(mwWin);

          // Right control panel with digital timer & rotary dial
          const mwCtrl = createBoxWithEdges(ctrlW, mwH - 12, 22, glassMat, 0x475569, 0.4);
          mwCtrl.position.set((mwW / 2 - ctrlW / 2 - 4) * MM_TO_M, 0, 0.002);
          mwGroup.add(mwCtrl);

          const mwLed = createBoxWithEdges(
            68,
            24,
            24,
            new THREE.MeshStandardMaterial({
              color: 0x0f172a,
              emissive: 0x38bdf8,
              emissiveIntensity: 0.5,
            })
          );
          mwLed.position.set((mwW / 2 - ctrlW / 2 - 4) * MM_TO_M, 95 * MM_TO_M, 0.003);
          mwGroup.add(mwLed);

          const mwDial = new THREE.Mesh(
            new THREE.CylinderGeometry(0.015, 0.015, 0.016, 18),
            chromeMat
          );
          mwDial.rotation.x = Math.PI / 2;
          mwDial.position.set((mwW / 2 - ctrlW / 2 - 4) * MM_TO_M, -45 * MM_TO_M, 0.015);
          mwGroup.add(mwDial);

          modGroup.add(mwGroup);
        }

        // 3) Cooktop (on top of worktop above module)
        if (mod.hasCooktop) {
          const ctY = plinthH + modH + wtThick + 5;
          const cooktop = createBoxWithEdges(560, 8, 490, glassMat);
          cooktop.position.set(
            localCenterX * MM_TO_M,
            ctY * MM_TO_M,
            (worktopDepth / 2 + 10) * MM_TO_M
          );
          modGroup.add(cooktop);

          const burnerPositions = [
            [-135, -105],
            [135, -105],
            [-135, 115],
            [135, 115],
          ];
          burnerPositions.forEach(([bx, bz]) => {
            const ringGeom = new THREE.CylinderGeometry(0.068, 0.068, 0.006, 20);
            const ring = new THREE.Mesh(
              ringGeom,
              new THREE.MeshStandardMaterial({
                color: 0xef4444,
                emissive: 0x991b1b,
                emissiveIntensity: 0.35,
              })
            );
            ring.position.set(
              (localCenterX + bx) * MM_TO_M,
              (ctY + 5) * MM_TO_M,
              (worktopDepth / 2 + 10 + bz) * MM_TO_M
            );
            modGroup.add(ring);
          });
        }

        // 4) Deep 3D Recessed Sink Bowl & High-Arch Faucet (on top of worktop)
        if (mod.hasSink) {
          const sinkTopY = plinthH + modH + wtThick;
          const sinkCenterZ = worktopDepth / 2 + 10;
          const sinkOuterW = Math.min(540, modW - 50);
          const sinkOuterD = 470;
          const bowlW = sinkOuterW - 70;
          const bowlD = 380;
          const bowlDepth = 185; // 185 mm deep recessed bowl!
          const rimW = (sinkOuterW - bowlW) / 2;
          const rimD = (sinkOuterD - bowlD) / 2;

          const sinkSteelMat = new THREE.MeshStandardMaterial({
            color: 0xcbd5e1,
            roughness: 0.24,
            metalness: 0.82,
          });
          const sinkInnerWallMat = new THREE.MeshStandardMaterial({
            color: 0x94a3b8,
            roughness: 0.32,
            metalness: 0.78,
          });
          const sinkBottomMat = new THREE.MeshStandardMaterial({
            color: 0x64748b,
            roughness: 0.38,
            metalness: 0.72,
          });

          // Top perimeter rim (4 strips around the open bowl)
          const frontRim = createBoxWithEdges(sinkOuterW, 5, rimD, sinkSteelMat);
          frontRim.position.set(
            localCenterX * MM_TO_M,
            (sinkTopY + 2.5) * MM_TO_M,
            (sinkCenterZ + bowlD / 2 + rimD / 2) * MM_TO_M
          );
          const backRim = createBoxWithEdges(sinkOuterW, 5, rimD, sinkSteelMat);
          backRim.position.set(
            localCenterX * MM_TO_M,
            (sinkTopY + 2.5) * MM_TO_M,
            (sinkCenterZ - bowlD / 2 - rimD / 2) * MM_TO_M
          );
          const leftRim = createBoxWithEdges(rimW, 5, bowlD, sinkSteelMat);
          leftRim.position.set(
            (localCenterX - bowlW / 2 - rimW / 2) * MM_TO_M,
            (sinkTopY + 2.5) * MM_TO_M,
            sinkCenterZ * MM_TO_M
          );
          const rightRim = createBoxWithEdges(rimW, 5, bowlD, sinkSteelMat);
          rightRim.position.set(
            (localCenterX + bowlW / 2 + rimW / 2) * MM_TO_M,
            (sinkTopY + 2.5) * MM_TO_M,
            sinkCenterZ * MM_TO_M
          );
          modGroup.add(frontRim, backRim, leftRim, rightRim);

          // 4 Deep Vertical Bowl Walls descending 185mm into the cabinet
          const bowlWallCenterY = sinkTopY - bowlDepth / 2;
          const wallFront = createBoxWithEdges(bowlW, bowlDepth, 6, sinkInnerWallMat);
          wallFront.position.set(
            localCenterX * MM_TO_M,
            bowlWallCenterY * MM_TO_M,
            (sinkCenterZ + bowlD / 2 - 3) * MM_TO_M
          );
          const wallBack = createBoxWithEdges(bowlW, bowlDepth, 6, sinkInnerWallMat);
          wallBack.position.set(
            localCenterX * MM_TO_M,
            bowlWallCenterY * MM_TO_M,
            (sinkCenterZ - bowlD / 2 + 3) * MM_TO_M
          );
          const wallLeft = createBoxWithEdges(6, bowlDepth, bowlD - 12, sinkInnerWallMat);
          wallLeft.position.set(
            (localCenterX - bowlW / 2 + 3) * MM_TO_M,
            bowlWallCenterY * MM_TO_M,
            sinkCenterZ * MM_TO_M
          );
          const wallRight = createBoxWithEdges(6, bowlDepth, bowlD - 12, sinkInnerWallMat);
          wallRight.position.set(
            (localCenterX + bowlW / 2 - 3) * MM_TO_M,
            bowlWallCenterY * MM_TO_M,
            sinkCenterZ * MM_TO_M
          );
          modGroup.add(wallFront, wallBack, wallLeft, wallRight);

          // Recessed Bowl Bottom Plate + Chrome Drain Strainer Ring
          const bowlBottom = createBoxWithEdges(bowlW, 6, bowlD, sinkBottomMat);
          bowlBottom.position.set(
            localCenterX * MM_TO_M,
            (sinkTopY - bowlDepth) * MM_TO_M,
            sinkCenterZ * MM_TO_M
          );
          modGroup.add(bowlBottom);

          const drainRing = new THREE.Mesh(
            new THREE.CylinderGeometry(0.045, 0.045, 0.008, 20),
            chromeMat
          );
          drainRing.position.set(
            localCenterX * MM_TO_M,
            (sinkTopY - bowlDepth + 5) * MM_TO_M,
            (sinkCenterZ - 35) * MM_TO_M
          );
          const drainHole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.022, 0.022, 0.01, 16),
            darkMetalMat
          );
          drainHole.position.set(
            localCenterX * MM_TO_M,
            (sinkTopY - bowlDepth + 6) * MM_TO_M,
            (sinkCenterZ - 35) * MM_TO_M
          );
          modGroup.add(drainRing, drainHole);

          if (mod.hasFaucet !== false) {
            const faucetZ = sinkCenterZ - bowlD / 2 - rimD / 2;
            const stemGeom = new THREE.CylinderGeometry(0.014, 0.018, 0.25, 16);
            const stem = new THREE.Mesh(stemGeom, chromeMat);
            stem.position.set(
              localCenterX * MM_TO_M,
              (sinkTopY + 125) * MM_TO_M,
              faucetZ * MM_TO_M
            );
            const spoutGeom = new THREE.BoxGeometry(0.018, 0.018, 0.17);
            const spout = new THREE.Mesh(spoutGeom, chromeMat);
            spout.position.set(
              localCenterX * MM_TO_M,
              (sinkTopY + 240) * MM_TO_M,
              (faucetZ + 75) * MM_TO_M
            );
            const nozzleGeom = new THREE.CylinderGeometry(0.011, 0.011, 0.035, 12);
            const nozzle = new THREE.Mesh(nozzleGeom, chromeMat);
            nozzle.position.set(
              localCenterX * MM_TO_M,
              (sinkTopY + 225) * MM_TO_M,
              (faucetZ + 150) * MM_TO_M
            );
            modGroup.add(stem, spout, nozzle);
          }
        }

        // 5) Built-in Hood under upper cabinet
        if (mod.hasHood) {
          const hoodVisor = createBoxWithEdges(modW - 10, 36, modD + 110, chromeMat);
          hoodVisor.position.set(
            localCenterX * MM_TO_M,
            (baseElevY - 18) * MM_TO_M,
            (carcassStartZ + (modD + 110) / 2) * MM_TO_M
          );
          modGroup.add(hoodVisor);
        }

        return modGroup;
      };

      k.modules.forEach((mod: KitchenModuleItem) => {
        activeModuleIds.add(mod.id);
        const modWall = mod.wall || 'center';
        const modW = mod.width;
        const activeHandleType: HandleKind =
          mod.handleType || scene.materials.defaultHandleType || 'bar';
        const isGola =
          activeHandleType === 'gola' ||
          scene.materials.defaultHandleType === 'gola' ||
          Boolean(k.isGolaProfile);
        const modH =
          isGola && mod.category === 'lower' && (mod.height === 720 || !mod.height)
            ? 780
            : mod.height;
        const modD =
          isGola &&
          (mod.category === 'tall' || (mod.category === 'anthresole' && mod.depth >= 550)) &&
          mod.depth === 560
            ? 578
            : mod.depth;
        const baseElevY =
          mod.category === 'lower' || mod.category === 'tall'
            ? plinthH + mod.elevationY
            : mod.elevationY;

        const modStructSig = JSON.stringify([
          { ...mod, positionX: 0, positionZ: 0, wall: '' },
          mod.isCorner || mod.fillingType === 'corner_lower' || mod.fillingType === 'upper_corner'
            ? [k.layoutType, modWall, Math.round(mod.positionX), roomW]
            : null,
          t,
          plinthH,
          wallGap,
          hdfThick,
          matCfg.carcassColor,
          matCfg.facadeLowerColor,
          matCfg.facadeUpperColor,
          matCfg.defaultHandleType,
          matCfg.defaultHandleColor,
          matCfg.defaultHandleOrientation,
          matCfg.defaultHandlePlacement,
          matCfg.defaultFacadeOverhangMm,
          isGlobalGola,
          Boolean(doorsOpen),
          Boolean(xrayMode),
          Boolean(photorealMode),
        ]);

        const cached = moduleCacheRef.current.get(mod.id);
        if (cached && cached.sig === modStructSig) {
          cached.positionZ = mod.positionZ || 0;
          placeGroupOnWall(
            cached.group,
            modWall,
            mod.positionX,
            modW,
            startX,
            backWallZ,
            roomW,
            mod.positionZ || 0
          );
          return;
        }
        if (cached) {
          kitchenModulesGroup.remove(cached.group);
          disposeObject3D(cached.group);
        }

        const builtGroup = buildSingleKitchenModule(mod);
        mergeStaticGroupChildren(builtGroup);
        placeGroupOnWall(
          builtGroup,
          modWall,
          mod.positionX,
          modW,
          startX,
          backWallZ,
          roomW,
          mod.positionZ || 0
        );
        kitchenModulesGroup.add(builtGroup);
        moduleCacheRef.current.set(mod.id, {
          sig: modStructSig,
          group: builtGroup,
          width: modW,
          height: modH,
          depth: modD,
          elevY: baseElevY,
          positionZ: mod.positionZ || 0,
        });
      });

      // Prune deleted modules
      for (const [id, entry] of moduleCacheRef.current.entries()) {
        if (!activeModuleIds.has(id)) {
          kitchenModulesGroup.remove(entry.group);
          disposeObject3D(entry.group);
          moduleCacheRef.current.delete(id);
        }
      }

      // Unified Worktop & Plinth across Center, Left, and Right walls
      const wtCutting = computeKitchenWorktopCut(scene);
      const lowerSinkKey = k.modules
        .filter((m) => m.category === 'lower' && m.hasSink)
        .map((m) => `${m.id}:${m.wall || 'center'}:${m.positionX}:${m.width}`)
        .join('|');
      const worktopSig = JSON.stringify([
        wtCutting.segments,
        lowerSinkKey,
        t,
        plinthH,
        wtThick,
        wallGap,
        hdfThick,
        worktopDepth,
        plinthSetback,
        isGlobalGola,
        matCfg.worktopColor,
        matCfg.facadeLowerColor,
        roomW,
        Boolean(xrayMode),
        Boolean(photorealMode),
      ]);

      if (worktopSig !== lastWorktopSigRef.current) {
        lastWorktopSigRef.current = worktopSig;
        disposeObject3D(worktopsGroup);
        worktopsGroup.clear();

        const wtMat = makeMaterial(matCfg.worktopColor, 0.3, 0.08);
        const plinthMat = makeMaterial(matCfg.facadeLowerColor, 0.42, 0.05);
        const lowerBodyH = isGlobalGola ? 780 : 720;
        const lowerWallGap = isGlobalGola ? 63 : wallGap;
        const wtCenterY = plinthH + lowerBodyH + wtThick / 2;
        const lowerFrontFromWallMm = lowerWallGap + hdfThick + 512;
        const plinthZFromWallMm = lowerFrontFromWallMm - Math.min(35, plinthSetback);

        wtCutting.segments.forEach((seg) => {
          const wallGroup = new THREE.Group();
          wallGroup.userData.ignoreRaycast = true;

          const sinkModsOnWall = k.modules
            .filter(
              (m) =>
                m.category === 'lower' &&
                m.hasSink &&
                (m.wall || 'center') === seg.wall &&
                m.positionX + m.width > seg.startMm &&
                m.positionX < seg.endMm
            )
            .sort((a, b) => a.positionX - b.positionX);

          let cursorMm = seg.startMm;
          sinkModsOnWall.forEach((sinkMod) => {
            const sinkOuterW = Math.min(540, sinkMod.width - 50);
            const bowlW = sinkOuterW - 70;
            const bowlD = 380;
            const holeStartMm = Math.max(
              seg.startMm,
              sinkMod.positionX + sinkMod.width / 2 - bowlW / 2
            );
            const holeEndMm = Math.min(
              seg.endMm,
              sinkMod.positionX + sinkMod.width / 2 + bowlW / 2
            );

            if (holeStartMm > cursorMm + 5) {
              const leftPieceLen = holeStartMm - cursorMm;
              const piece = createBoxWithEdges(
                leftPieceLen,
                wtThick,
                worktopDepth,
                wtMat,
                0x1e242b,
                0,
                true
              );
              piece.position.set(
                (cursorMm - seg.startMm + leftPieceLen / 2) * MM_TO_M,
                wtCenterY * MM_TO_M,
                (worktopDepth / 2) * MM_TO_M
              );
              wallGroup.add(piece);
            }

            const holeW = Math.max(50, holeEndMm - holeStartMm);
            const sinkCenterZ = worktopDepth / 2 + 10;
            const backBridgeD = Math.max(30, sinkCenterZ - bowlD / 2);
            const frontBridgeD = Math.max(30, worktopDepth - (sinkCenterZ + bowlD / 2));

            const backBridge = createBoxWithEdges(
              holeW,
              wtThick,
              backBridgeD,
              wtMat,
              0x1e242b,
              0,
              true
            );
            backBridge.position.set(
              (holeStartMm - seg.startMm + holeW / 2) * MM_TO_M,
              wtCenterY * MM_TO_M,
              (backBridgeD / 2) * MM_TO_M
            );
            const frontBridge = createBoxWithEdges(
              holeW,
              wtThick,
              frontBridgeD,
              wtMat,
              0x1e242b,
              0,
              true
            );
            frontBridge.position.set(
              (holeStartMm - seg.startMm + holeW / 2) * MM_TO_M,
              wtCenterY * MM_TO_M,
              (worktopDepth - frontBridgeD / 2) * MM_TO_M
            );
            wallGroup.add(backBridge, frontBridge);

            cursorMm = holeEndMm;
          });

          if (seg.endMm > cursorMm + 5) {
            const tailLen = seg.endMm - cursorMm;
            const tailPiece = createBoxWithEdges(
              tailLen,
              wtThick,
              worktopDepth,
              wtMat,
              0x1e242b,
              0,
              true
            );
            tailPiece.position.set(
              (cursorMm - seg.startMm + tailLen / 2) * MM_TO_M,
              wtCenterY * MM_TO_M,
              (worktopDepth / 2) * MM_TO_M
            );
            wallGroup.add(tailPiece);
          }

          if (!photorealMode) {
            const outerWtEdges = createEdgeLines(UNIT_BOX_GEOMETRY, 0x1e242b, 0.28);
            outerWtEdges.scale.set(
              seg.netLengthMm * MM_TO_M,
              wtThick * MM_TO_M,
              worktopDepth * MM_TO_M
            );
            outerWtEdges.position.set(
              (seg.netLengthMm / 2) * MM_TO_M,
              wtCenterY * MM_TO_M,
              (worktopDepth / 2) * MM_TO_M
            );
            wallGroup.add(outerWtEdges);
          }

          if (plinthH > 0) {
            const plinthBar = createBoxWithEdges(
              seg.netLengthMm,
              plinthH,
              t,
              plinthMat,
              0x1e242b,
              0.25,
              true
            );
            plinthBar.position.set(
              (seg.netLengthMm / 2) * MM_TO_M,
              (plinthH / 2) * MM_TO_M,
              plinthZFromWallMm * MM_TO_M
            );
            wallGroup.add(plinthBar);
          }

          mergeStaticGroupChildren(wallGroup);
          placeGroupOnWall(
            wallGroup,
            seg.wall,
            seg.startMm,
            seg.netLengthMm,
            startX,
            backWallZ,
            roomW
          );
          worktopsGroup.add(wallGroup);
        });
      }
    }
    requestRenderRef.current?.();
  }, [scene, doorsOpen, xrayMode, photorealMode]);

  // Lightweight Selection Highlight Effect (<0.1ms, zero mesh/geometry rebuilds)
  useEffect(() => {
    const syncHighlights = (override?: {
      id: string;
      wall: 'center' | 'left' | 'right';
      positionX: number;
      elevationY?: number;
    }) => {
      const selGroup = selectionGroupRef.current;
      if (!selGroup) return;
      disposeObject3D(selGroup);
      selGroup.clear();

      if (photorealMode) {
        requestRenderRef.current?.();
        return;
      }

      if (scene.mode === 'wardrobe') {
        if (!selectedId) {
          requestRenderRef.current?.();
          return;
        }
        const w = scene.wardrobe;
        const t = w.thickness || 16;
        const wStartX = -w.width / 2;
        let cursorX = wStartX + (w.hasLeftSide ? t : 0);
        const secBottomY = w.plinthHeight + (w.hasBottom ? t : 0);
        const secTopY = w.height - (w.hasRoof ? t : 0);
        const secH = Math.max(200, secTopY - secBottomY);
        const internalDepth = w.depth - (w.doorType === 'sliding' ? 95 : 15);
        for (let idx = 0; idx < w.sections.length; idx++) {
          const sec = w.sections[idx];
          const secCenterX = cursorX + sec.width / 2;
          if (sec.id === selectedId) {
            const hl = createEdgeLines(UNIT_BOX_GEOMETRY, 0x2563eb, 0.98);
            hl.scale.set(
              (sec.width + 6) * MM_TO_M,
              (secH + 6) * MM_TO_M,
              (internalDepth + 6) * MM_TO_M
            );
            hl.position.set(
              secCenterX * MM_TO_M,
              (secBottomY + secH / 2) * MM_TO_M,
              (internalDepth / 2) * MM_TO_M
            );
            selGroup.add(hl);
            break;
          }
          cursorX += sec.width + t;
        }
        requestRenderRef.current?.();
        return;
      }

      const k = scene.kitchen;
      const roomW = k.wallCenterLength;
      const startX = -roomW / 2;
      const backWallZ = 0;
      const idsToHighlight = new Set<string>();
      if (selectedId) idsToHighlight.add(selectedId);
      multiSelectedIds.forEach((id) => idsToHighlight.add(id));

      idsToHighlight.forEach((id) => {
        const isPrimary = id === selectedId;
        const color = isPrimary ? 0x2563eb : 0x0284c7;
        const modEntry = moduleCacheRef.current.get(id);
        const modData = k.modules.find((m) => m.id === id);
        if (modEntry && modData) {
          const wall = override && override.id === id ? override.wall : modData.wall || 'center';
          const posX = override && override.id === id ? override.positionX : modData.positionX;
          const isGlobalGola =
            scene.materials.defaultHandleType === 'gola' || Boolean(k.isGolaProfile);
          const activeHandleType = modData.handleType || scene.materials.defaultHandleType || 'bar';
          const isGola = activeHandleType === 'gola' || isGlobalGola;
          const rearGap = modData.category === 'lower' ? (isGola ? 63 : k.wallGapMm ?? 45) : 0;
          const rearHdf =
            modData.category === 'lower'
              ? k.hdfThicknessMm ?? 3
              : modData.fillingType !== 'sink' && modData.fillingType !== 'dishwasher'
                ? k.hdfThicknessMm ?? 3
                : 0;
          const carcassStartZ = modData.category === 'lower' ? rearGap + rearHdf : 0;

          const boxHolder = new THREE.Group();
          const hl = createEdgeLines(UNIT_BOX_GEOMETRY, color, 0.98);
          hl.scale.set(
            (modEntry.width + 10) * MM_TO_M,
            (modEntry.height + 10) * MM_TO_M,
            (modEntry.depth + 24) * MM_TO_M
          );
          hl.position.set(
            (modEntry.width / 2) * MM_TO_M,
            (modEntry.elevY + modEntry.height / 2) * MM_TO_M,
            (carcassStartZ + modEntry.depth / 2) * MM_TO_M
          );
          boxHolder.add(hl);
          placeGroupOnWall(
            boxHolder,
            wall,
            posX,
            modEntry.width,
            startX,
            backWallZ,
            roomW,
            modEntry.positionZ
          );
          selGroup.add(boxHolder);
          return;
        }

        const obsEntry = obstacleCacheRef.current.get(id);
        const obsData = k.obstacles.find((o) => o.id === id);
        if (obsEntry && obsData) {
          const wall = override && override.id === id ? override.wall : obsData.wall || 'center';
          const posX = override && override.id === id ? override.positionX : obsData.positionX;
          const elevY =
            override && override.id === id && override.elevationY !== undefined
              ? override.elevationY
              : obsData.elevationY;
          const boxHolder = new THREE.Group();
          const hl = createEdgeLines(UNIT_BOX_GEOMETRY, color, 0.98);
          hl.scale.set(
            (obsEntry.width + 10) * MM_TO_M,
            (obsEntry.height + 10) * MM_TO_M,
            (obsEntry.depth + 10) * MM_TO_M
          );
          hl.position.set(
            (obsEntry.width / 2) * MM_TO_M,
            (elevY + obsEntry.height / 2) * MM_TO_M,
            (obsEntry.depth / 2) * MM_TO_M
          );
          boxHolder.add(hl);
          placeGroupOnWall(
            boxHolder,
            wall,
            posX,
            obsEntry.width,
            startX,
            backWallZ,
            roomW,
            obsEntry.positionZ
          );
          selGroup.add(boxHolder);
        }
      });

      requestRenderRef.current?.();
    };

    syncSelectionHighlightsRef.current = syncHighlights;
    syncHighlights();
  }, [selectedId, multiSelectedIds, scene, photorealMode, doorsOpen, xrayMode]);

  /**
   * Computes which active wall ('center', 'left', 'right') and positionX (mm)
   * corresponds to a pointer coordinate (clientX, clientY), with collision clamping
   * against neighbor modules (unless Shift key is held) and flush snapping.
   */
  const computeWallPlacementFromPointer = (
    clientX: number,
    clientY: number,
    itemWidthMm: number,
    itemHeightMm: number,
    itemCategory?: 'lower' | 'upper' | 'tall' | 'anthresole',
    grabOffsetAlongWallMm?: number,
    excludeId?: string,
    currentPosX?: number,
    currentWall?: 'center' | 'left' | 'right',
    shiftKey?: boolean
  ): {
    wall: 'center' | 'left' | 'right';
    positionX: number;
    elevationY: number;
  } | null => {
    const renderer = rendererRef.current;
    const camera = cameraRef.current;
    const s = sceneDataRef.current;
    if (!renderer || !camera) return null;

    const rect = renderer.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    raycasterRef.current.setFromCamera(mouse, camera);

    const k = s.kitchen;
    const roomW = k.wallCenterLength;
    const startX = -roomW / 2;
    const backWallZ = 0;

    // Intersect with wall planes or floor plane
    const centerWallPlane = new THREE.Plane(
      new THREE.Vector3(0, 0, 1),
      -(backWallZ + 280) * MM_TO_M
    );
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.45);

    const hitPt = new THREE.Vector3();
    let hasHit = raycasterRef.current.ray.intersectPlane(centerWallPlane, hitPt);
    if (!hasHit || Math.abs(hitPt.x) > 12 || Math.abs(hitPt.z) > 12) {
      hasHit = raycasterRef.current.ray.intersectPlane(floorPlane, hitPt);
    }
    if (!hasHit) return null;

    const worldXMm = hitPt.x / MM_TO_M;
    const worldZMm = hitPt.z / MM_TO_M;

    // Determine which active wall ('center', 'left', 'right') the pointer is closest to
    let chosenWall: 'center' | 'left' | 'right' = 'center';
    const hasLeftWall = k.layoutType === 'l_left' || k.layoutType === 'u_shape';
    const hasRightWall = k.layoutType === 'l_right' || k.layoutType === 'u_shape';

    const distToCenter = Math.abs(worldZMm - (backWallZ + 280));
    const distToLeft = hasLeftWall ? Math.abs(worldXMm - (startX + 280)) : Infinity;
    const distToRight = hasRightWall ? Math.abs(worldXMm - (startX + roomW - 280)) : Infinity;

    if (
      hasLeftWall &&
      worldZMm > backWallZ + 480 &&
      distToLeft < distToCenter &&
      distToLeft <= distToRight
    ) {
      chosenWall = 'left';
    } else if (
      hasRightWall &&
      worldZMm > backWallZ + 480 &&
      distToRight < distToCenter &&
      distToRight < distToLeft
    ) {
      chosenWall = 'right';
    }

    const wallLen =
      chosenWall === 'left'
        ? k.wallLeftLength || 2000
        : chosenWall === 'right'
          ? k.wallRightLength || 2000
          : k.wallCenterLength;

    const rawCoordAlongWall =
      chosenWall === 'center' ? worldXMm - startX : worldZMm - backWallZ;

    const offset = grabOffsetAlongWallMm !== undefined ? grabOffsetAlongWallMm : itemWidthMm / 2;
    let rawPosX = Math.round((rawCoordAlongWall - offset) / 5) * 5;
    rawPosX = Math.max(0, Math.min(Math.max(0, wallLen - itemWidthMm), rawPosX));

    // Snap to left/right room corners within 30mm
    if (rawPosX <= 30) rawPosX = 0;
    if (Math.abs(rawPosX - (wallLen - itemWidthMm)) <= 30) {
      rawPosX = Math.max(0, wallLen - itemWidthMm);
    }

    // Check tier overlap helper
    const tiersOverlap = (
      catA?: 'lower' | 'upper' | 'tall' | 'anthresole',
      catB?: 'lower' | 'upper' | 'tall' | 'anthresole'
    ) => {
      if (!catA || !catB) return false;
      if (catA === 'tall' || catB === 'tall') return true;
      return catA === catB;
    };

    const SNAP_THRESHOLD = 28;

    if (itemCategory) {
      // Gather all other modules on the same wall that share vertical space
      const otherMods = s.kitchen.modules.filter(
        (m) =>
          m.id !== excludeId &&
          (m.wall || 'center') === chosenWall &&
          tiersOverlap(itemCategory, m.category)
      );

      // 1) Magnetic snapping to neighbor edges
      otherMods.forEach((m) => {
        const rightEdge = m.positionX + m.width;
        const leftEdge = m.positionX - itemWidthMm;
        if (Math.abs(rawPosX - rightEdge) <= SNAP_THRESHOLD) {
          rawPosX = rightEdge;
        } else if (Math.abs(rawPosX - leftEdge) <= SNAP_THRESHOLD) {
          rawPosX = leftEdge;
        }
      });

      // 2) Collision barrier physics (unless Shift key is pressed)
      if (!shiftKey) {
        if (currentPosX !== undefined && (currentWall || 'center') === chosenWall) {
          let minAllowedX = 0;
          let maxAllowedX = Math.max(0, wallLen - itemWidthMm);

          otherMods.forEach((m) => {
            const mLeft = m.positionX;
            const mRight = m.positionX + m.width;
            // If neighbor was to the left of current module position, cannot pass left of mRight
            if (mRight <= currentPosX + 15) {
              minAllowedX = Math.max(minAllowedX, mRight);
            }
            // If neighbor was to the right of current module position, cannot pass right of mLeft - itemWidthMm
            if (mLeft >= currentPosX + itemWidthMm - 15) {
              maxAllowedX = Math.min(maxAllowedX, mLeft - itemWidthMm);
            }
          });

          if (minAllowedX <= maxAllowedX) {
            rawPosX = Math.max(minAllowedX, Math.min(maxAllowedX, rawPosX));
          }
        } else {
          // Dropping from library or switching wall: push out of any direct overlap if possible
          otherMods.forEach((m) => {
            const mLeft = m.positionX;
            const mRight = m.positionX + m.width;
            const overlaps = rawPosX < mRight && rawPosX + itemWidthMm > mLeft;
            if (overlaps) {
              const distToLeftSide = Math.abs(rawPosX + itemWidthMm - mLeft);
              const distToRightSide = Math.abs(mRight - rawPosX);
              if (distToLeftSide <= distToRightSide && mLeft - itemWidthMm >= 0) {
                rawPosX = mLeft - itemWidthMm;
              } else if (mRight + itemWidthMm <= wallLen) {
                rawPosX = mRight;
              }
            }
          });
        }
      }
    } else {
      // Obstacle magnetic snapping to room corners & other obstacles
      s.kitchen.obstacles.forEach((o) => {
        if (o.id === excludeId || (o.wall || 'center') !== chosenWall) return;
        const rightEdge = o.positionX + o.width;
        const leftEdge = o.positionX - itemWidthMm;
        if (Math.abs(rawPosX - rightEdge) <= SNAP_THRESHOLD) rawPosX = rightEdge;
        if (Math.abs(rawPosX - leftEdge) <= SNAP_THRESHOLD) rawPosX = leftEdge;
      });
    }

    rawPosX = Math.max(0, Math.min(Math.max(0, wallLen - itemWidthMm), rawPosX));

    let elevY = 0;
    if (itemCategory === 'upper') {
      elevY = k.upperElevation || 1460;
    } else if (itemCategory === 'anthresole') {
      elevY = (k.upperElevation || 1460) + 720;
    } else if (!itemCategory) {
      // Obstacle vertical elevation Y from raycast hit on wall plane
      const rawWorldY = hitPt.y / MM_TO_M - itemHeightMm / 2;
      let worldYMm = Math.max(0, Math.round(rawWorldY / 20) * 20);
      if (worldYMm <= 40) worldYMm = 0;
      if (Math.abs(worldYMm - (k.roomHeight - itemHeightMm)) <= 40) {
        worldYMm = Math.max(0, k.roomHeight - itemHeightMm);
      }
      elevY = Math.min(Math.max(0, k.roomHeight - itemHeightMm), worldYMm);
    }

    return { wall: chosenWall, positionX: rawPosX, elevationY: elevY };
  };

  /**
   * Raycasts ONLY against visible THREE.Mesh objects that belong to selectable modules/sections/obstacles.
   * Explicitly skips LineSegments, floor, walls, and worktops so empty-space dragging NEVER grabs a module!
   */
  const findSelectableFromPointer = (
    clientX: number,
    clientY: number
  ): {
    id: string;
    kind: 'module' | 'section' | 'obstacle';
    point: THREE.Vector3;
  } | null => {
    const renderer = rendererRef.current;
    const camera = cameraRef.current;
    const group = contentGroupRef.current;
    if (!renderer || !camera || !group) return null;

    const rect = renderer.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );

    raycasterRef.current.setFromCamera(mouse, camera);
    const intersects = raycasterRef.current.intersectObjects(group.children, true);

    for (const hit of intersects) {
      // CRITICAL: Only consider visible THREE.Mesh objects that are not marked ignoreRaycast
      if (
        !(hit.object instanceof THREE.Mesh) ||
        !hit.object.visible ||
        hit.object.userData?.ignoreRaycast
      ) {
        continue;
      }
      // Skip completely invisible section selection proxies if in kitchen mode
      const mat = hit.object.material as THREE.MeshBasicMaterial;
      if (mat && mat.opacity === 0 && sceneDataRef.current.mode === 'kitchen') {
        continue;
      }

      let curr: THREE.Object3D | null = hit.object;
      while (curr) {
        if (curr.userData?.ignoreRaycast) break;
        if (curr.userData && curr.userData.selectableId) {
          return {
            id: curr.userData.selectableId,
            kind: curr.userData.selectableKind,
            point: hit.point.clone(),
          };
        }
        curr = curr.parent;
      }
    }
    return null;
  };

  // Pointer down: only intercept if user presses directly on a selectable Kitchen Module/Obstacle mesh
  // AND dragModulesEnabled is true. Otherwise let OrbitControls handle camera rotation freely!
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    if (e.button !== 0) return;

    const s = sceneDataRef.current;
    if (s.mode !== 'kitchen' || !onMoveItemRef.current || !dragModulesEnabled) return;

    const found = findSelectableFromPointer(e.clientX, e.clientY);
    if (!found) {
      // Clicked on empty space, floor, walls, or worktop -> let OrbitControls rotate smoothly!
      return;
    }

    const hitId = found.id;
    const hitKind = found.kind;
    if (hitKind !== 'module' && hitKind !== 'obstacle') return;

    const roomW = s.kitchen.wallCenterLength;
    const startX = -roomW / 2;
    const backWallZ = 0;

    if (hitKind === 'module') {
      const mod = s.kitchen.modules.find((m) => m.id === hitId);
      if (!mod) return;
      const wall = mod.wall || 'center';
      const hitCoordAlongWall =
        wall === 'center'
          ? found.point.x / MM_TO_M - startX
          : found.point.z / MM_TO_M - backWallZ;

      dragStateRef.current = {
        active: true,
        hasMoved: false,
        id: hitId,
        kind: 'module',
        category: mod.category,
        itemWidth: mod.width,
        itemHeight: mod.height,
        wall,
        grabOffsetAlongWallMm: Math.max(0, Math.min(mod.width, hitCoordAlongWall - mod.positionX)),
        currentPositionX: mod.positionX,
        currentElevationY: mod.elevationY,
        initialElevationY: mod.elevationY,
      };
    } else {
      const obs = s.kitchen.obstacles.find((o) => o.id === hitId);
      if (!obs) return;
      const wall = obs.wall || 'center';
      const hitCoordAlongWall =
        wall === 'center'
          ? found.point.x / MM_TO_M - startX
          : found.point.z / MM_TO_M - backWallZ;

      dragStateRef.current = {
        active: true,
        hasMoved: false,
        id: hitId,
        kind: 'obstacle',
        itemWidth: obs.width,
        itemHeight: obs.height,
        wall,
        grabOffsetAlongWallMm: Math.max(0, Math.min(obs.width, hitCoordAlongWall - obs.positionX)),
        currentPositionX: obs.positionX,
        currentElevationY: obs.elevationY,
        initialElevationY: obs.elevationY,
      };
    }

    if (controlsRef.current) {
      controlsRef.current.enabled = false;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || !drag.active) return;

    const dx = Math.abs(e.clientX - pointerDownPosRef.current.x);
    const dy = Math.abs(e.clientY - pointerDownPosRef.current.y);
    if (!drag.hasMoved && dx < 5 && dy < 5) return;

    if (!drag.hasMoved) {
      drag.hasMoved = true;
      setIsDraggingItem(true);
      onSelectRef.current(drag.id, drag.kind);
    }

    const pos = computeWallPlacementFromPointer(
      e.clientX,
      e.clientY,
      drag.itemWidth,
      drag.itemHeight,
      drag.category,
      drag.grabOffsetAlongWallMm,
      drag.id,
      drag.currentPositionX,
      drag.wall,
      e.shiftKey
    );
    if (!pos) return;

    if (
      pos.positionX !== drag.currentPositionX ||
      pos.wall !== drag.wall ||
      (drag.kind === 'obstacle' && pos.elevationY !== drag.currentElevationY)
    ) {
      drag.currentPositionX = pos.positionX;
      drag.currentElevationY = pos.elevationY;
      drag.wall = pos.wall;

      // Update Three.js transform directly at 60 FPS with zero React re-renders during drag
      const s = sceneDataRef.current;
      const roomW = s.kitchen.wallCenterLength;
      const startX = -roomW / 2;
      if (drag.kind === 'module') {
        const entry = moduleCacheRef.current.get(drag.id);
        if (entry) {
          placeGroupOnWall(
            entry.group,
            pos.wall,
            pos.positionX,
            drag.itemWidth,
            startX,
            0,
            roomW,
            entry.positionZ
          );
        }
      } else {
        const entry = obstacleCacheRef.current.get(drag.id);
        if (entry) {
          placeGroupOnWall(
            entry.group,
            pos.wall,
            pos.positionX,
            drag.itemWidth,
            startX,
            0,
            roomW,
            entry.positionZ
          );
          entry.group.position.y = (pos.elevationY - entry.initialElevationY) * MM_TO_M;
        }
      }
      syncSelectionHighlightsRef.current?.({
        id: drag.id,
        wall: pos.wall,
        positionX: pos.positionX,
        elevationY: drag.kind === 'obstacle' ? pos.elevationY : undefined,
      });
      requestRenderRef.current?.();
    }
  };

  const finishDragOrClick = (e: React.PointerEvent<HTMLDivElement>) => {
    if (controlsRef.current) {
      controlsRef.current.enabled = true;
    }

    const drag = dragStateRef.current;
    if (drag && drag.active) {
      const wasMoved = drag.hasMoved;
      const clickedId = drag.id;
      const clickedKind = drag.kind;
      const finalPosX = drag.currentPositionX;
      const finalElevY = drag.currentElevationY;
      const finalWall = drag.wall;
      dragStateRef.current = null;
      setIsDraggingItem(false);
      if (wasMoved) {
        onMoveItemRef.current?.(
          clickedId,
          clickedKind,
          finalPosX,
          clickedKind === 'obstacle' ? finalElevY : undefined,
          finalWall
        );
      } else {
        const now = Date.now();
        const isDouble =
          clickedId === clickTrackerRef.current.id && now - clickTrackerRef.current.time < 350;
        clickTrackerRef.current = { id: clickedId, time: now };
        if (isDouble) {
          onDoubleClickItemRef.current?.(clickedId, clickedKind);
        } else {
          onSelectRef.current(
            clickedId,
            clickedKind,
            { x: e.clientX, y: e.clientY },
            e.ctrlKey || e.metaKey
          );
        }
      }
      return;
    }

    // Standard click selection if pointer didn't move > 6px
    const dx = Math.abs(e.clientX - pointerDownPosRef.current.x);
    const dy = Math.abs(e.clientY - pointerDownPosRef.current.y);
    if (dx > 6 || dy > 6) return;

    const found = findSelectableFromPointer(e.clientX, e.clientY);
    if (found) {
      const now = Date.now();
      const isDouble =
        found.id === clickTrackerRef.current.id && now - clickTrackerRef.current.time < 350;
      clickTrackerRef.current = { id: found.id, time: now };
      if (isDouble) {
        onDoubleClickItemRef.current?.(found.id, found.kind);
      } else {
        onSelectRef.current(
          found.id,
          found.kind,
          { x: e.clientX, y: e.clientY },
          e.ctrlKey || e.metaKey
        );
      }
    } else {
      clickTrackerRef.current = { id: '', time: 0 };
      onSelectRef.current(null, null);
    }
  };

  // HTML5 Drag & Drop from Left Sidebar Library onto 3D Canvas
  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!draggedLibraryItem || scene.mode !== 'kitchen') return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';

    const pos = computeWallPlacementFromPointer(
      e.clientX,
      e.clientY,
      draggedLibraryItem.width,
      draggedLibraryItem.height,
      draggedLibraryItem.category,
      undefined,
      undefined,
      undefined,
      undefined,
      e.shiftKey
    );
    const previewGroup = dragPreviewGroupRef.current;
    if (!previewGroup || !pos) return;

    const roomW = scene.kitchen.wallCenterLength;
    const startX = -roomW / 2;
    const backWallZ = 0;
    const plinthH = scene.kitchen.plinthHeight || 100;
    const wallGap = scene.kitchen.wallGapMm ?? 45;

    disposeObject3D(previewGroup);
    previewGroup.clear();
    const w = draggedLibraryItem.width;
    const h = draggedLibraryItem.height;
    const d = draggedLibraryItem.depth;
    const baseElevY =
      draggedLibraryItem.category === 'lower' || draggedLibraryItem.category === 'tall'
        ? plinthH + pos.elevationY
        : pos.elevationY;
    const zOffset = draggedLibraryItem.category === 'lower' ? wallGap + 3 : 0;

    const ghostMat = getPooledStdMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.42,
      roughness: 0.3,
    });
    const ghostMesh = new THREE.Mesh(UNIT_BOX_GEOMETRY, ghostMat);
    ghostMesh.scale.set(w * MM_TO_M, h * MM_TO_M, d * MM_TO_M);
    ghostMesh.position.set(
      (w / 2) * MM_TO_M,
      (baseElevY + h / 2) * MM_TO_M,
      (zOffset + d / 2) * MM_TO_M
    );
    previewGroup.add(ghostMesh);

    const ghostEdges = createEdgeLines(UNIT_BOX_GEOMETRY, 0xd97706, 0.95);
    ghostEdges.scale.copy(ghostMesh.scale);
    ghostEdges.position.copy(ghostMesh.position);
    previewGroup.add(ghostEdges);

    placeGroupOnWall(previewGroup, pos.wall, pos.positionX, w, startX, backWallZ, roomW);
    previewGroup.visible = true;
    requestRenderRef.current?.();
  };

  const handleDragLeave = () => {
    if (dragPreviewGroupRef.current) {
      disposeObject3D(dragPreviewGroupRef.current);
      dragPreviewGroupRef.current.clear();
      dragPreviewGroupRef.current.visible = false;
      requestRenderRef.current?.();
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!draggedLibraryItem || scene.mode !== 'kitchen') return;
    e.preventDefault();
    if (dragPreviewGroupRef.current) {
      disposeObject3D(dragPreviewGroupRef.current);
      dragPreviewGroupRef.current.clear();
      dragPreviewGroupRef.current.visible = false;
      requestRenderRef.current?.();
    }
    const pos = computeWallPlacementFromPointer(
      e.clientX,
      e.clientY,
      draggedLibraryItem.width,
      draggedLibraryItem.height,
      draggedLibraryItem.category,
      undefined,
      undefined,
      undefined,
      undefined,
      e.shiftKey
    );
    if (pos && onDropLibraryItem) {
      onDropLibraryItem(pos.positionX, pos.elevationY, pos.wall);
    }
  };

  const handleDownloadPhotorealPng = () => {
    const renderer = rendererRef.current;
    const threeScene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !threeScene || !camera) return;
    renderer.render(threeScene, camera);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `Визуализация_${scene.projectName || '3D'}.png`;
    a.click();
  };

  return (
    <div className="relative w-full h-full min-h-[520px] select-none overflow-hidden rounded-xl bg-slate-100">
      {/* Top-Right 3D Interaction Mode Bar (no backdrop-blur over WebGL) */}
      {scene.mode === 'kitchen' && !photorealMode && (
        <div className="absolute top-14 right-3 z-20 flex items-center gap-2 bg-white/95 px-3 py-1.5 rounded-xl border border-slate-200 shadow-sm text-xs">
          <button
            type="button"
            onClick={() => setDragModulesEnabled((v) => !v)}
            className={`px-2.5 py-1 rounded-lg font-semibold transition-all ${
              dragModulesEnabled
                ? 'bg-amber-500 text-slate-950 shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
            title="Включите, чтобы перетаскивать модули мышкой прямо в 3D сцене, или отключите для свободного вращения камеры по всей области"
          >
            {dragModulesEnabled ? 'Перемещение модулей: ВКЛ' : 'Перемещение модулей: ВЫКЛ'}
          </button>
          <span className="text-[11px] text-slate-500 hidden xl:inline">
            Ctrl+Клик — выделить несколько для выравнивания
          </span>
        </div>
      )}

      {/* Photorealistic Render Download Bar */}
      {photorealMode && (
        <div className="absolute bottom-4 right-4 z-20 flex items-center gap-2 bg-slate-900/95 text-white px-3.5 py-2 rounded-xl border border-amber-400/50 shadow-xl text-xs">
          <span className="text-amber-300 font-semibold">Студийный Фотореализм (PBR)</span>
          <button
            type="button"
            onClick={handleDownloadPhotorealPng}
            className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold transition-colors"
          >
            Скачать фото (PNG)
          </button>
        </div>
      )}

      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDragOrClick}
        onPointerCancel={finishDragOrClick}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`w-full h-full min-h-[520px] ${
          isDraggingItem ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      />
    </div>
  );
};

export const SceneViewport3D = React.memo(SceneViewport3DComponent);
