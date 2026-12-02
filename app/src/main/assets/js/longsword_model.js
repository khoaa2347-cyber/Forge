import { LONGSWORD_GLTF_DATA } from './longsword_asset.js';
import { createGltfWeaponGroup } from './gltf_weapon_builder.js';

export function createDamascusLongswordGroup({ item, auraColor, lScale = 1, wScale = 1, tScale = 1 }) {
  // Normalize GLTF height (0..2.687) to match in-game kiem proportions (-0.11..+0.965, grip at y~0.04)
  return createGltfWeaponGroup({
    gltfData: LONGSWORD_GLTF_DATA,
    item,
    auraColor,
    baseScale: 0.4,
    offsetY: -0.11,
    lScale,
    wScale,
    tScale,
  });
}
