import * as THREE from '../vendor/three.module.min.js';

const COMPONENT_ARRAYS = {
  5120: Int8Array,
  5121: Uint8Array,
  5122: Int16Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array,
};

const TYPE_SIZE = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

function readAccessorTypedArray(gltf, binBuffer, accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const Ctor = COMPONENT_ARRAYS[acc.componentType];
  if (!Ctor) {
    throw new Error(`Unsupported glTF componentType: ${acc.componentType}`);
  }
  const itemSize = TYPE_SIZE[acc.type] || 1;
  const count = acc.count;
  const totalElems = count * itemSize;
  const compBytes = Ctor.BYTES_PER_ELEMENT;
  const baseOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const stride = bv.byteStride || 0;

  if (stride && stride !== itemSize * compBytes) {
    const out = new Ctor(totalElems);
    const view = new DataView(binBuffer);
    for (let i = 0; i < count; i++) {
      const elemOff = baseOffset + i * stride;
      for (let k = 0; k < itemSize; k++) {
        const p = elemOff + k * compBytes;
        if (acc.componentType === 5126) out[i * itemSize + k] = view.getFloat32(p, true);
        else if (acc.componentType === 5123) out[i * itemSize + k] = view.getUint16(p, true);
        else if (acc.componentType === 5125) out[i * itemSize + k] = view.getUint32(p, true);
        else if (acc.componentType === 5121) out[i * itemSize + k] = view.getUint8(p);
        else if (acc.componentType === 5122) out[i * itemSize + k] = view.getInt16(p, true);
        else out[i * itemSize + k] = view.getInt8(p);
      }
    }
    return { array: out, itemSize, count, normalized: Boolean(acc.normalized) };
  }

  const byteLen = totalElems * compBytes;
  if (baseOffset % compBytes === 0) {
    return {
      array: new Ctor(binBuffer, baseOffset, totalElems),
      itemSize,
      count,
      normalized: Boolean(acc.normalized),
    };
  }
  const sliced = binBuffer.slice(baseOffset, baseOffset + byteLen);
  return {
    array: new Ctor(sliced),
    itemSize,
    count,
    normalized: Boolean(acc.normalized),
  };
}

function getWrapMode(mode) {
  if (mode === 33071) return THREE.ClampToEdgeWrapping;
  if (mode === 33648) return THREE.MirroredRepeatWrapping;
  return THREE.RepeatWrapping;
}

function createTexturesCache(gltf, binBuffer) {
  const imageUrls = new Map();
  const texturesCache = new Map();

  function getImageSrc(imgIdx) {
    if (imageUrls.has(imgIdx)) return imageUrls.get(imgIdx);
    const imgDef = gltf.images?.[imgIdx];
    if (!imgDef) return null;
    if (imgDef.uri) {
      imageUrls.set(imgIdx, imgDef.uri);
      return imgDef.uri;
    }
    if (imgDef.bufferView !== undefined) {
      const bv = gltf.bufferViews[imgDef.bufferView];
      const off = bv.byteOffset || 0;
      const bytes = new Uint8Array(binBuffer, off, bv.byteLength);
      const blob = new Blob([bytes], { type: imgDef.mimeType || 'image/png' });
      const url = URL.createObjectURL(blob);
      imageUrls.set(imgIdx, url);
      return url;
    }
    return null;
  }

  return function getTexture(texInfo, isSRGB) {
    if (!texInfo || texInfo.index === undefined) return null;
    const texDef = gltf.textures?.[texInfo.index];
    if (!texDef) return null;
    const transform = texInfo.extensions?.KHR_texture_transform;
    const scale = transform?.scale || [1, 1];
    const offset = transform?.offset || [0, 0];
    const rotation = transform?.rotation || 0;
    const key = `${texInfo.index}_${isSRGB ? 'srgb' : 'lin'}_${scale[0]}_${scale[1]}_${offset[0]}_${offset[1]}_${rotation}`;
    if (texturesCache.has(key)) return texturesCache.get(key);

    const src = getImageSrc(texDef.source);
    if (!src) return null;

    const img = new Image();
    const tex = new THREE.Texture(img);
    const sampler = gltf.samplers?.[texDef.sampler] || {};
    tex.flipY = false;
    tex.wrapS = getWrapMode(sampler.wrapS);
    tex.wrapT = getWrapMode(sampler.wrapT);
    tex.magFilter = sampler.magFilter === 9728 ? THREE.NearestFilter : THREE.LinearFilter;
    tex.minFilter = sampler.minFilter === 9728 ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
    tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.repeat.set(scale[0], scale[1]);
    tex.offset.set(offset[0], offset[1]);
    tex.rotation = rotation;
    img.onload = () => {
      tex.needsUpdate = true;
    };
    img.src = src;
    if (img.complete) {
      tex.needsUpdate = true;
    }
    texturesCache.set(key, tex);
    return tex;
  };
}

function createMaterials(gltf, getTexture) {
  const defs = gltf.materials || [];
  return defs.map((def) => {
    const pbr = def.pbrMetallicRoughness || {};
    const ext = def.extensions || {};
    const factor = pbr.baseColorFactor;
    const baseColor = factor ? new THREE.Color(factor[0], factor[1], factor[2]) : new THREE.Color(1, 1, 1);
    const baseOpacity = factor && factor.length >= 4 ? factor[3] : 1;
    const baseMap = getTexture(pbr.baseColorTexture, true);

    const common = {
      color: baseColor,
      side: def.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    };
    if (baseMap) common.map = baseMap;

    if (def.alphaMode === 'BLEND') {
      common.transparent = true;
      common.opacity = baseOpacity;
      common.depthWrite = false;
    } else if (def.alphaMode === 'MASK') {
      common.alphaTest = def.alphaCutoff ?? 0.5;
    } else if (baseOpacity < 1) {
      common.transparent = true;
      common.opacity = baseOpacity;
    }

    if (ext.KHR_materials_unlit) {
      return new THREE.MeshBasicMaterial(common);
    }

    common.metalness = pbr.metallicFactor ?? 1.0;
    common.roughness = pbr.roughnessFactor ?? 1.0;

    const mrMap = getTexture(pbr.metallicRoughnessTexture, false);
    if (mrMap) {
      common.metalnessMap = mrMap;
      common.roughnessMap = mrMap;
    }
    if (def.normalTexture) {
      const nMap = getTexture(def.normalTexture, false);
      if (nMap) common.normalMap = nMap;
    }
    if (ext.EXT_materials_bump?.bumpTexture) {
      const bMap = getTexture(ext.EXT_materials_bump.bumpTexture, false);
      if (bMap) {
        common.bumpMap = bMap;
        common.bumpScale = ext.EXT_materials_bump.bumpFactor ?? 0.02;
      }
    }
    if (def.emissiveFactor) {
      common.emissive = new THREE.Color(def.emissiveFactor[0], def.emissiveFactor[1], def.emissiveFactor[2]);
      common.emissiveIntensity = ext.KHR_materials_emissive_strength?.emissiveStrength ?? 1.0;
    }
    if (def.emissiveTexture) {
      const eMap = getTexture(def.emissiveTexture, true);
      if (eMap) common.emissiveMap = eMap;
    }

    return new THREE.MeshStandardMaterial(common);
  });
}

function buildGeometry(gltf, binBuffer, prim) {
  const geo = new THREE.BufferGeometry();
  const attrs = prim.attributes || {};
  if (attrs.POSITION !== undefined) {
    const a = readAccessorTypedArray(gltf, binBuffer, attrs.POSITION);
    geo.setAttribute('position', new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
  }
  if (attrs.NORMAL !== undefined) {
    const a = readAccessorTypedArray(gltf, binBuffer, attrs.NORMAL);
    geo.setAttribute('normal', new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
  }
  if (attrs.TEXCOORD_0 !== undefined) {
    const a = readAccessorTypedArray(gltf, binBuffer, attrs.TEXCOORD_0);
    geo.setAttribute('uv', new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
  }
  if (attrs.COLOR_0 !== undefined) {
    const a = readAccessorTypedArray(gltf, binBuffer, attrs.COLOR_0);
    geo.setAttribute('color', new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
  }
  if (prim.indices !== undefined) {
    const idx = readAccessorTypedArray(gltf, binBuffer, prim.indices);
    geo.setIndex(new THREE.BufferAttribute(idx.array, 1));
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function parseGLB(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546c67) {
    throw new Error('Invalid GLB header magic');
  }

  let offset = 12;
  let gltf = null;
  let binBuffer = null;

  while (offset < arrayBuffer.byteLength) {
    const chunkLen = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const chunkStart = offset + 8;
    if (chunkType === 0x4e4f534a) {
      const jsonBytes = new Uint8Array(arrayBuffer, chunkStart, chunkLen);
      const decoder = new TextDecoder('utf-8');
      gltf = JSON.parse(decoder.decode(jsonBytes));
    } else if (chunkType === 0x004e4942) {
      binBuffer = arrayBuffer.slice(chunkStart, chunkStart + chunkLen);
    }
    offset = chunkStart + chunkLen;
  }

  if (!gltf || !binBuffer) {
    throw new Error('Missing JSON or BIN chunk in GLB');
  }

  const getTexture = createTexturesCache(gltf, binBuffer);
  const materials = createMaterials(gltf, getTexture);
  const defaultMat = new THREE.MeshStandardMaterial({ color: '#A8A29E', roughness: 0.8 });
  const geoCache = new Map();
  const punctualLights = gltf.extensions?.KHR_lights_punctual?.lights || [];

  function getPrimGeometry(meshIdx, primIdx) {
    const key = `${meshIdx}_${primIdx}`;
    if (geoCache.has(key)) return geoCache.get(key);
    const prim = gltf.meshes[meshIdx].primitives[primIdx];
    const geo = buildGeometry(gltf, binBuffer, prim);
    geoCache.set(key, geo);
    return geo;
  }

  const posTmp = new THREE.Vector3();
  const quatTmp = new THREE.Quaternion();
  const scaleTmp = new THREE.Vector3();
  const matTmp = new THREE.Matrix4();
  const colTmp = new THREE.Color();

  function buildNode(nodeIdx) {
    const def = gltf.nodes[nodeIdx];
    const gpuInst = def.extensions?.EXT_mesh_gpu_instancing;
    const meshDef = def.mesh !== undefined ? gltf.meshes[def.mesh] : null;
    const hasChildren = Boolean(def.children && def.children.length > 0);

    let obj;
    if (gpuInst && meshDef) {
      const transAttr = gpuInst.attributes.TRANSLATION !== undefined
        ? readAccessorTypedArray(gltf, binBuffer, gpuInst.attributes.TRANSLATION)
        : null;
      const rotAttr = gpuInst.attributes.ROTATION !== undefined
        ? readAccessorTypedArray(gltf, binBuffer, gpuInst.attributes.ROTATION)
        : null;
      const scaleAttr = gpuInst.attributes.SCALE !== undefined
        ? readAccessorTypedArray(gltf, binBuffer, gpuInst.attributes.SCALE)
        : null;
      const colorAttr = gpuInst.attributes._COLOR_0 !== undefined
        ? readAccessorTypedArray(gltf, binBuffer, gpuInst.attributes._COLOR_0)
        : gpuInst.attributes.COLOR_0 !== undefined
          ? readAccessorTypedArray(gltf, binBuffer, gpuInst.attributes.COLOR_0)
          : null;

      const count = transAttr?.count || rotAttr?.count || scaleAttr?.count || 0;
      const buildInstMesh = (prim, pIdx) => {
        const geo = getPrimGeometry(def.mesh, pIdx);
        const mat = prim.material !== undefined ? materials[prim.material] : defaultMat;
        const im = new THREE.InstancedMesh(geo, mat, count);
        for (let i = 0; i < count; i++) {
          if (transAttr) posTmp.set(transAttr.array[i * 3], transAttr.array[i * 3 + 1], transAttr.array[i * 3 + 2]);
          else posTmp.set(0, 0, 0);
          if (rotAttr) quatTmp.set(rotAttr.array[i * 4], rotAttr.array[i * 4 + 1], rotAttr.array[i * 4 + 2], rotAttr.array[i * 4 + 3]);
          else quatTmp.set(0, 0, 0, 1);
          if (scaleAttr) scaleTmp.set(scaleAttr.array[i * 3], scaleAttr.array[i * 3 + 1], scaleAttr.array[i * 3 + 2]);
          else scaleTmp.set(1, 1, 1);
          matTmp.compose(posTmp, quatTmp, scaleTmp);
          im.setMatrixAt(i, matTmp);
          if (colorAttr) {
            const stride = colorAttr.itemSize;
            colTmp.setRGB(
              colorAttr.array[i * stride],
              colorAttr.array[i * stride + 1],
              colorAttr.array[i * stride + 2]
            );
            im.setColorAt(i, colTmp);
          }
        }
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        return im;
      };

      if (meshDef.primitives.length === 1 && !hasChildren) {
        obj = buildInstMesh(meshDef.primitives[0], 0);
      } else {
        obj = new THREE.Group();
        meshDef.primitives.forEach((prim, pIdx) => obj.add(buildInstMesh(prim, pIdx)));
      }
    } else if (meshDef && meshDef.primitives.length === 1 && !hasChildren) {
      const prim = meshDef.primitives[0];
      const mat = prim.material !== undefined ? materials[prim.material] : defaultMat;
      obj = new THREE.Mesh(getPrimGeometry(def.mesh, 0), mat);
    } else {
      obj = new THREE.Group();
      if (meshDef) {
        meshDef.primitives.forEach((prim, pIdx) => {
          const mat = prim.material !== undefined ? materials[prim.material] : defaultMat;
          obj.add(new THREE.Mesh(getPrimGeometry(def.mesh, pIdx), mat));
        });
      }
    }

    if (def.name) obj.name = def.name;
    obj.userData.gltfNodeIdx = nodeIdx;

    if (def.matrix) {
      const m = new THREE.Matrix4().fromArray(def.matrix);
      m.decompose(obj.position, obj.quaternion, obj.scale);
    } else {
      if (def.translation) obj.position.fromArray(def.translation);
      if (def.rotation) obj.quaternion.fromArray(def.rotation);
      if (def.scale) obj.scale.fromArray(def.scale);
    }

    const lightRef = def.extensions?.KHR_lights_punctual?.light;
    if (lightRef !== undefined && punctualLights[lightRef]) {
      const lDef = punctualLights[lightRef];
      const col = new THREE.Color().fromArray(lDef.color || [1, 1, 1]);
      const intensity = lDef.intensity ?? 1;
      const range = lDef.range ?? 0;
      let light = null;
      if (lDef.type === 'point') {
        light = new THREE.PointLight(col, intensity, range, 2);
      } else if (lDef.type === 'directional') {
        light = new THREE.DirectionalLight(col, intensity);
      } else if (lDef.type === 'spot') {
        light = new THREE.SpotLight(col, intensity, range, lDef.spot?.outerConeAngle ?? Math.PI / 4, 0.5, 2);
      }
      if (light) {
        light.userData.baseIntensity = intensity;
        obj.add(light);
      }
    }

    if (hasChildren) {
      for (const childIdx of def.children) {
        obj.add(buildNode(childIdx));
      }
    }

    return obj;
  }

  const rootGroup = new THREE.Group();
  const sceneDef = gltf.scenes?.[gltf.scene ?? 0];
  for (const rIdx of sceneDef?.nodes || []) {
    rootGroup.add(buildNode(rIdx));
  }

  return { scene: rootGroup, gltf };
}

export async function loadGLB(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load GLB ${url}: ${res.status}`);
  }
  const buf = await res.arrayBuffer();
  return parseGLB(buf);
}
