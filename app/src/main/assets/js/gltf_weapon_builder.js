import * as THREE from '../vendor/three.module.min.js';

const assetCache = new WeakMap();

function getCache(gltfData) {
  let entry = assetCache.get(gltfData);
  if (!entry) {
    entry = {
      buffer: null,
      geometries: [],
      textures: new Map(),
    };
    assetCache.set(gltfData, entry);
  }
  return entry;
}

function getBinaryBuffer(gltfData) {
  const cache = getCache(gltfData);
  if (cache.buffer) return cache.buffer;
  const uri = gltfData.buffers[0].uri;
  const base64 = uri.split(',')[1];
  const binStr = atob(base64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  cache.buffer = bytes.buffer;
  return cache.buffer;
}

function getGeometry(gltfData, meshIdx, primIdx = 0) {
  const cache = getCache(gltfData);
  const cacheKey = `${meshIdx}_${primIdx}`;
  if (cache.geometries[cacheKey]) return cache.geometries[cacheKey];

  const buffer = getBinaryBuffer(gltfData);
  const prim = gltfData.meshes[meshIdx].primitives[primIdx];
  const geo = new THREE.BufferGeometry();

  const makeAttr = (accIdx, itemSize) => {
    const acc = gltfData.accessors[accIdx];
    const bv = gltfData.bufferViews[acc.bufferView];
    const offset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    if (acc.componentType === 5126) {
      return new THREE.BufferAttribute(new Float32Array(buffer, offset, acc.count * itemSize), itemSize);
    }
    if (acc.componentType === 5123) {
      return new THREE.BufferAttribute(new Uint16Array(buffer, offset, acc.count * itemSize), itemSize);
    }
    if (acc.componentType === 5125) {
      return new THREE.BufferAttribute(new Uint32Array(buffer, offset, acc.count * itemSize), itemSize);
    }
    throw new Error(`Unsupported glTF componentType: ${acc.componentType}`);
  };

  if (prim.attributes.POSITION !== undefined) {
    geo.setAttribute('position', makeAttr(prim.attributes.POSITION, 3));
  }
  if (prim.attributes.NORMAL !== undefined) {
    geo.setAttribute('normal', makeAttr(prim.attributes.NORMAL, 3));
  }
  if (prim.attributes.TEXCOORD_0 !== undefined) {
    geo.setAttribute('uv', makeAttr(prim.attributes.TEXCOORD_0, 2));
  }
  if (prim.indices !== undefined) {
    geo.setIndex(makeAttr(prim.indices, 1));
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  cache.geometries[cacheKey] = geo;
  return geo;
}

function getTexture(gltfData, texInfo, isSRGB) {
  if (!texInfo) return null;
  const texDef = gltfData.textures?.[texInfo.index];
  if (!texDef) return null;
  const srcIdx = texDef.source;
  const scale = texInfo.extensions?.KHR_texture_transform?.scale || [1, 1];
  const key = `${srcIdx}_${isSRGB ? 'srgb' : 'lin'}_${scale[0]}_${scale[1]}`;
  const cache = getCache(gltfData);
  if (cache.textures.has(key)) return cache.textures.get(key);

  const imgData = gltfData.images[srcIdx];
  const img = new Image();
  const tex = new THREE.Texture(img);
  tex.flipY = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.repeat.set(scale[0], scale[1]);
  img.onload = () => {
    tex.needsUpdate = true;
  };
  img.src = imgData.uri;
  if (img.complete) {
    tex.needsUpdate = true;
  }
  cache.textures.set(key, tex);
  return tex;
}

function getMaterialRole(def) {
  const pbr = def.pbrMetallicRoughness || {};
  const ext = def.extensions || {};
  const metalness = pbr.metallicFactor ?? 0.5;
  if (pbr.metallicRoughnessTexture || ext.KHR_materials_clearcoat || ext.KHR_materials_anisotropy) {
    return 'blade';
  }
  if (metalness <= 0.25) {
    return 'grip';
  }
  const f = pbr.baseColorFactor;
  if (f && f[0] < 0.08 && f[1] < 0.08 && f[2] < 0.08) {
    return 'dark_metal';
  }
  return 'accent';
}

function createMaterials(gltfData, item, auraColor) {
  const matsDef = gltfData.materials || [];
  const isScrap = Boolean(item?.isScrap);
  const enhance = item?.enhanceLevel || 0;
  const rareBaseEmissive = item?.alloyEmissiveIntensity || 0;
  const bladeEmissive = isScrap
    ? 0
    : Math.min(0.28, Math.max(0.02, rareBaseEmissive * 0.75) + enhance * 0.012);
  const accentEmissive = isScrap
    ? 0
    : Math.min(0.2, Math.max(0.012, rareBaseEmissive * 0.5) + enhance * 0.008);

  return matsDef.map((def) => {
    const pbr = def.pbrMetallicRoughness || {};
    const ext = def.extensions || {};
    const role = getMaterialRole(def);

    const baseTex = getTexture(gltfData, pbr.baseColorTexture, true);
    const mrTex = getTexture(gltfData, pbr.metallicRoughnessTexture, false);
    const bumpInfo = ext.EXT_materials_bump?.bumpTexture;
    const bumpTex = getTexture(gltfData, bumpInfo, false);
    const bumpScale = ext.EXT_materials_bump?.bumpFactor ?? 0.01;
    const clearcoatExt = ext.KHR_materials_clearcoat;
    const anisoExt = ext.KHR_materials_anisotropy;

    if (isScrap) {
      const scrapColor =
        role === 'blade'
          ? '#6B6661'
          : role === 'grip'
            ? '#3B3734'
            : role === 'dark_metal'
              ? '#292524'
              : '#44403C';
      const scrapMat = new THREE.MeshStandardMaterial({
        color: scrapColor,
        map: baseTex,
        bumpMap: bumpTex,
        bumpScale: bumpScale * 1.4,
        metalness: role === 'grip' ? 0.05 : 0.25,
        roughness: 0.88,
      });
      scrapMat.userData.materialRole = role;
      return scrapMat;
    }

    const factor = pbr.baseColorFactor;
    const baseColor = factor ? new THREE.Color(factor[0], factor[1], factor[2]) : new THREE.Color(1, 1, 1);

    if (role === 'blade' && item?.primaryColor) {
      baseColor.lerp(new THREE.Color(item.primaryColor), 0.44);
    } else if (role === 'accent' && item?.secondaryColor) {
      baseColor.lerp(new THREE.Color(item.secondaryColor), 0.28);
    }

    let metalness = pbr.metallicFactor ?? 0.5;
    let roughness = pbr.roughnessFactor ?? 0.5;
    if (role === 'blade') {
      if (typeof item?.alloyMetalness === 'number') {
        metalness = THREE.MathUtils.lerp(metalness, item.alloyMetalness, 0.55);
      }
      if (typeof item?.alloyRoughness === 'number') {
        roughness = THREE.MathUtils.lerp(roughness, item.alloyRoughness, 0.5);
      }
    }

    const params = {
      color: baseColor,
      metalness,
      roughness,
      envMapIntensity: role === 'grip' ? 0.6 : 1.4,
    };

    if (baseTex) params.map = baseTex;
    if (mrTex) {
      params.metalnessMap = mrTex;
      params.roughnessMap = mrTex;
    }
    if (bumpTex) {
      params.bumpMap = bumpTex;
      params.bumpScale = bumpScale;
    }

    if (role === 'blade') {
      const bladeGlowHex = item?.emissiveColor || '#000000';
      params.emissive = new THREE.Color(bladeGlowHex);
      params.emissiveIntensity = bladeEmissive;
    } else if (role === 'accent') {
      params.emissive = new THREE.Color(item?.emissiveColor || auraColor || '#000000');
      params.emissiveIntensity = accentEmissive;
    } else if (role === 'dark_metal') {
      params.emissive = new THREE.Color(item?.emissiveColor || auraColor || '#000000');
      params.emissiveIntensity = accentEmissive * 0.7;
    }

    let mat;
    if (clearcoatExt || anisoExt) {
      if (clearcoatExt) {
        params.clearcoat = clearcoatExt.clearcoatFactor ?? 0;
        params.clearcoatRoughness = clearcoatExt.clearcoatRoughnessFactor ?? 0;
      }
      if (anisoExt) {
        params.anisotropy = anisoExt.anisotropyStrength ?? 0;
        params.anisotropyRotation = anisoExt.anisotropyRotation ?? 0;
      }
      mat = new THREE.MeshPhysicalMaterial(params);
    } else {
      mat = new THREE.MeshStandardMaterial(params);
    }
    mat.userData.materialRole = role;
    return mat;
  });
}

function buildNode(gltfData, nodeIdx, materials) {
  const nodeDef = gltfData.nodes[nodeIdx];
  const meshDef = nodeDef.mesh !== undefined ? gltfData.meshes[nodeDef.mesh] : null;
  let obj;

  if (meshDef && meshDef.primitives.length === 1 && !nodeDef.children?.length) {
    const prim = meshDef.primitives[0];
    obj = new THREE.Mesh(getGeometry(gltfData, nodeDef.mesh, 0), materials[prim.material]);
  } else {
    obj = new THREE.Group();
    if (meshDef) {
      meshDef.primitives.forEach((prim, pIdx) => {
        obj.add(new THREE.Mesh(getGeometry(gltfData, nodeDef.mesh, pIdx), materials[prim.material]));
      });
    }
    if (nodeDef.children) {
      for (const childIdx of nodeDef.children) {
        obj.add(buildNode(gltfData, childIdx, materials));
      }
    }
  }

  if (nodeDef.name) {
    obj.name = nodeDef.name;
  }
  if (nodeDef.matrix) {
    const mat = new THREE.Matrix4().fromArray(nodeDef.matrix);
    mat.decompose(obj.position, obj.quaternion, obj.scale);
  } else {
    if (nodeDef.translation) obj.position.fromArray(nodeDef.translation);
    if (nodeDef.rotation) obj.quaternion.fromArray(nodeDef.rotation);
    if (nodeDef.scale) obj.scale.fromArray(nodeDef.scale);
  }
  return obj;
}

export function createGltfWeaponGroup({
  gltfData,
  item,
  auraColor,
  baseScale = 0.4,
  offsetX = 0,
  offsetY = 0,
  offsetZ = 0,
  lScale = 1,
  wScale = 1,
  tScale = 1,
  onlyNodeName = null,
  resetNodeTransform = false,
}) {
  const materials = createMaterials(gltfData, item, auraColor);
  let targetNodeIdx = gltfData.scenes?.[gltfData.scene ?? 0]?.nodes?.[0] ?? 0;
  if (onlyNodeName && Array.isArray(gltfData.nodes)) {
    const foundIdx = gltfData.nodes.findIndex((n) => n && n.name === onlyNodeName);
    if (foundIdx >= 0) targetNodeIdx = foundIdx;
  }
  const root = buildNode(gltfData, targetNodeIdx, materials);
  if (resetNodeTransform) {
    root.position.set(0, 0, 0);
    root.quaternion.identity();
    root.scale.set(1, 1, 1);
  }

  root.scale.set(baseScale * wScale, baseScale * lScale, baseScale * tScale);
  root.position.set(offsetX * wScale, offsetY * lScale, offsetZ * tScale);
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return root;
}
