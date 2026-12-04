import {
  ARMOR_BRANCH,
  DEBT_MILESTONES,
  ENHANCE_TABLE,
  EXPLORATION_SHOP,
  GEAR_TEMPLATES,
  MINE_TIERS,
  ORES,
  ORE_MAP,
  UPGRADE_DEFS,
  WEAPON_BRANCH,
  computeAlloyProfile,
} from './data.js';

const STORAGE_KEY = 'tho_ren_ham_mo_3d_save_v1';

export function generateRandomWorldSeed() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function createDefaultState() {
  const ores = {};
  ORES.forEach((o) => {
    ores[o.id] = 0;
  });
  // Small starter ore pouch so players can experiment right away or mine immediately
  ores.dong = 3;
  ores.sat_non = 2;

  return {
    gold: 150,
    debtMilestoneIndex: 0,
    debtRemaining: DEBT_MILESTONES[0].amount,
    totalDebtPaid: 0,
    unlockedMineTier: 1,
    activeMineTier: 1,
    stats: {
      miningSpeed: 0,
      strength: 0,
      luck: 0,
      moveSpeed: 0,
    },
    ores,
    inventory: [], // Array of forged gear items
    wallRacks: [null, null, null, null, null, null], // 6 slots storing item objects
    equippedItemId: null, // Item currently held in FPS viewmodel if player equips it
    heldTool: 'pickaxe', // 'pickaxe' | 'hammer' | 'weapon' | 'ore' | 'consumable'
    heldOreId: null, // Raw ore id currently carried in right hand
    heldConsumableId: null, // 'lantern' | 'glowstick' | 'oil_bottle' currently carried in right hand
    settings: {
      fov: 75,
      sensitivity: 1.0,
      fullscreen: true,
      soundEnabled: true,
      sfxVolume: 1.0,
      graphicsQuality: 'high',
      alwaysShowTouch: true,
      playerName: 'Thợ Rèn',
      hudLayout: {
        globalScale: 1.0,
        opacity: 0.95,
        items: {},
      },
    },
    worldSeed: generateRandomWorldSeed(),
    exploredMap: { 1: [], 2: [], 3: [], 4: [], 5: [] },
    openedChests: {},
    exploration: {
      hasLantern: false,
      lanternFuelSec: 0,
      oilBottles: 0,
      oilRefillCount: 0,
      glowsticks: 0,
      glowstickBuyCount: 0,
      oxygenLevel: 0,
      leftHandItem: 'lantern', // 'lantern' | 'glowstick' | 'none'
    },
    lifetimeStats: {
      rocksBroken: 0,
      itemsForged: 0,
      maxEnhance: 0,
    },
  };
}

class GameStateManager {
  constructor() {
    this.state = createDefaultState();
    this.listeners = new Set();
    this.sessionMinedOres = {}; // Ores gathered during the current underground dive
    this.hasSaveFile = false;
    this.load();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) {
      fn(this.state);
    }
  }

  load() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        this.hasSaveFile = false;
        return;
      }
      this.hasSaveFile = true;
      const parsed = JSON.parse(raw);
      const def = createDefaultState();
      const parsedSettings = parsed.settings || {};
      const parsedHud = parsedSettings.hudLayout || {};
      this.state = {
        ...def,
        ...parsed,
        worldSeed: parsed.worldSeed ? String(parsed.worldSeed) : def.worldSeed,
        exploredMap: { ...def.exploredMap, ...(parsed.exploredMap || {}) },
        openedChests: parsed.openedChests && typeof parsed.openedChests === 'object' ? parsed.openedChests : {},
        exploration: { ...def.exploration, ...(parsed.exploration || {}) },
        stats: { ...def.stats, ...(parsed.stats || {}) },
        ores: { ...def.ores, ...(parsed.ores || {}) },
        settings: {
          ...def.settings,
          ...parsedSettings,
          hudLayout: {
            globalScale: typeof parsedHud.globalScale === 'number' ? parsedHud.globalScale : 1.0,
            opacity: typeof parsedHud.opacity === 'number' ? parsedHud.opacity : 0.95,
            items: parsedHud.items && typeof parsedHud.items === 'object' ? parsedHud.items : {},
          },
        },
        lifetimeStats: { ...def.lifetimeStats, ...(parsed.lifetimeStats || {}) },
        inventory: Array.isArray(parsed.inventory) ? parsed.inventory : [],
        wallRacks:
          Array.isArray(parsed.wallRacks) && parsed.wallRacks.length === 6
            ? parsed.wallRacks
            : [null, null, null, null, null, null],
      };
    } catch (_e) {
      this.state = createDefaultState();
      this.hasSaveFile = false;
    }
  }

  save() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      this.hasSaveFile = true;
    } catch (_e) {
      // Ignore storage quota errors
    }
  }

  startNewGame({ seed = null, difficulty = 'normal', playerName = null } = {}) {
    const prevSettings = this.state.settings ? JSON.parse(JSON.stringify(this.state.settings)) : createDefaultState().settings;
    if (playerName && String(playerName).trim()) {
      prevSettings.playerName = String(playerName).trim().slice(0, 18);
    }
    const fresh = createDefaultState();
    fresh.settings = prevSettings;
    if (seed && String(seed).trim()) {
      fresh.worldSeed = String(seed).trim().slice(0, 16);
    }
    if (difficulty === 'relaxed') {
      fresh.gold = 450;
      fresh.ores.dong = 6;
      fresh.ores.sat_non = 4;
      fresh.exploration.glowsticks = 2;
    } else if (difficulty === 'hardcore') {
      fresh.gold = 60;
      fresh.ores.dong = 1;
      fresh.ores.sat_non = 0;
      fresh.debtRemaining = 15000;
    }
    this.state = fresh;
    this.sessionMinedOres = {};
    this.save();
    this.emit();
    return this.state;
  }

  updateHudLayoutItem(hudId, patch) {
    if (!this.state.settings.hudLayout) {
      this.state.settings.hudLayout = { globalScale: 1.0, opacity: 0.95, items: {} };
    }
    if (!this.state.settings.hudLayout.items) {
      this.state.settings.hudLayout.items = {};
    }
    const prev = this.state.settings.hudLayout.items[hudId] || {};
    this.state.settings.hudLayout.items[hudId] = { ...prev, ...patch };
    this.save();
  }

  resetHudLayout(hudId = null) {
    if (!this.state.settings.hudLayout) {
      this.state.settings.hudLayout = { globalScale: 1.0, opacity: 0.95, items: {} };
    }
    if (hudId) {
      if (this.state.settings.hudLayout.items) {
        delete this.state.settings.hudLayout.items[hudId];
      }
    } else {
      this.state.settings.hudLayout = { globalScale: 1.0, opacity: 0.95, items: {} };
    }
    this.save();
  }

  resetAll() {
    this.state = createDefaultState();
    this.save();
    this.emit();
  }

  getCurrentDebtMilestone() {
    const idx = Math.min(this.state.debtMilestoneIndex, DEBT_MILESTONES.length - 1);
    const milestone = DEBT_MILESTONES[idx];
    if (this.state.debtMilestoneIndex >= DEBT_MILESTONES.length) {
      const extra = this.state.debtMilestoneIndex - DEBT_MILESTONES.length + 1;
      return {
        amount: milestone.amount * Math.pow(2, extra),
        title: `Khế Ước Vô Tận #${extra + 1}`,
      };
    }
    return milestone;
  }

  getUpgradeCost(upgradeId) {
    const def = UPGRADE_DEFS.find((u) => u.id === upgradeId);
    if (!def) return 999999;
    const lv = this.state.stats[upgradeId] || 0;
    return Math.round(def.baseCost * Math.pow(def.costScale, lv));
  }

  buyUpgrade(upgradeId) {
    const def = UPGRADE_DEFS.find((u) => u.id === upgradeId);
    if (!def) return { ok: false, reason: 'Không hợp lệ' };
    const lv = this.state.stats[upgradeId] || 0;
    if (lv >= def.maxLevel) return { ok: false, reason: 'Đã đạt cấp tối đa!' };
    const cost = this.getUpgradeCost(upgradeId);
    if (this.state.gold < cost) return { ok: false, reason: 'Không đủ Vàng!' };
    this.state.gold -= cost;
    this.state.stats[upgradeId] = lv + 1;
    this.save();
    this.emit();
    return { ok: true, newLevel: lv + 1 };
  }

  unlockMineTier(tierNum) {
    const tier = MINE_TIERS.find((t) => t.tier === tierNum);
    if (!tier) return { ok: false, reason: 'Tầng không tồn tại' };
    if (tierNum <= this.state.unlockedMineTier) {
      this.state.activeMineTier = tierNum;
      this.save();
      this.emit();
      return { ok: true, unlocked: false };
    }
    if (tierNum > this.state.unlockedMineTier + 1) {
      return { ok: false, reason: `Hãy mở Tầng ${this.state.unlockedMineTier + 1} trước!` };
    }
    if (this.state.gold < tier.unlockCost) {
      return { ok: false, reason: `Cần ${tier.unlockCost.toLocaleString()} Vàng!` };
    }
    this.state.gold -= tier.unlockCost;
    this.state.unlockedMineTier = tierNum;
    this.state.activeMineTier = tierNum;
    this.save();
    this.emit();
    return { ok: true, unlocked: true };
  }

  setActiveMineTier(tierNum) {
    if (tierNum <= this.state.unlockedMineTier && tierNum >= 1 && tierNum <= 5) {
      this.state.activeMineTier = tierNum;
      this.save();
      this.emit();
      return true;
    }
    return false;
  }

  getPickaxeDamage() {
    return 14 + this.state.stats.miningSpeed * 6 + this.state.stats.strength * 2;
  }

  getSwingCooldownMs() {
    return Math.max(170, Math.round(480 * Math.pow(0.93, this.state.stats.miningSpeed)));
  }

  getMoveSpeed() {
    return 5.6 * (1 + this.state.stats.moveSpeed * 0.08);
  }

  rollOreDrops(tierNum, addToBag = false) {
    const tier = MINE_TIERS[tierNum - 1] || MINE_TIERS[0];
    const luckLv = this.state.stats.luck || 0;
    const strLv = this.state.stats.strength || 0;

    // Base drop count boosted by Strength
    const [minD, maxD] = tier.dropRange;
    const baseDrops = minD + Math.floor(Math.random() * (maxD - minD + 1));
    const bonusChance = (strLv * 0.12) % 1;
    const guaranteedBonus = Math.floor(strLv * 0.12);
    const totalCount = baseDrops + guaranteedBonus + (Math.random() < bonusChance ? 1 : 0);

    // Weighted rarity table boosted by Luck
    const wCommon = Math.max(35, tier.rarityWeights.common - luckLv * 0.6);
    const wUncommon = tier.rarityWeights.uncommon + luckLv * 0.2;
    const wRare = tier.rarityWeights.rare + luckLv * 0.3;
    const wMythic = tier.rarityWeights.mythic + luckLv * 0.25;
    const totalW = wCommon + wUncommon + wRare + wMythic;

    const results = [];
    for (let i = 0; i < totalCount; i++) {
      const r = Math.random() * totalW;
      let rarity = 'common';
      if (r < wCommon) rarity = 'common';
      else if (r < wCommon + wUncommon) rarity = 'uncommon';
      else if (r < wCommon + wUncommon + wRare) rarity = 'rare';
      else rarity = 'mythic';

      // Filter ores available at or below this tier, falling back if needed
      let pool = ORES.filter((o) => o.rarity === rarity && o.minTier <= tierNum);
      if (pool.length === 0) {
        pool = ORES.filter((o) => o.rarity === rarity);
      }
      // Prefer ores closer to current tier slightly
      const weightedPool = [];
      for (const ore of pool) {
        const w = ore.minTier === tierNum ? 3 : 2;
        for (let k = 0; k < w; k++) weightedPool.push(ore);
      }
      const chosen = weightedPool[Math.floor(Math.random() * weightedPool.length)];
      if (addToBag) {
        this.state.ores[chosen.id] = (this.state.ores[chosen.id] || 0) + 1;
        this.sessionMinedOres[chosen.id] = (this.sessionMinedOres[chosen.id] || 0) + 1;
      }
      results.push(chosen);
    }

    this.state.lifetimeStats.rocksBroken += 1;
    this.save();
    this.emit();
    return results;
  }

  addOreToBag(oreId, count = 1) {
    if (!ORE_MAP[oreId] || count <= 0) return false;
    this.state.ores[oreId] = (this.state.ores[oreId] || 0) + count;
    this.sessionMinedOres[oreId] = (this.sessionMinedOres[oreId] || 0) + count;
    this.save();
    this.emit();
    return true;
  }

  // ============ SEED, OXYGEN & EXPLORATION GEAR ============
  setNewWorldSeed(customSeed = null) {
    this.state.worldSeed = customSeed ? String(customSeed) : generateRandomWorldSeed();
    this.state.exploredMap = { 1: [], 2: [], 3: [], 4: [], 5: [] };
    this.state.openedChests = {};
    this.save();
    this.emit();
    return this.state.worldSeed;
  }

  markCellExplored(tier, ix, iz) {
    const key = `${ix},${iz}`;
    if (!this.state.exploredMap) this.state.exploredMap = { 1: [], 2: [], 3: [], 4: [], 5: [] };
    const arr = this.state.exploredMap[tier] || (this.state.exploredMap[tier] = []);
    if (!arr.includes(key)) {
      arr.push(key);
      return true;
    }
    return false;
  }

  isChestOpened(tier, ix, iz) {
    const key = `${this.state.worldSeed}_${tier}_${ix}_${iz}`;
    return Boolean(this.state.openedChests?.[key]);
  }

  claimTreasureChest(tier, ix, iz) {
    const key = `${this.state.worldSeed}_${tier}_${ix}_${iz}`;
    if (!this.state.openedChests) this.state.openedChests = {};
    if (this.state.openedChests[key]) return null;
    this.state.openedChests[key] = true;

    const goldBonus = 180 + tier * 240 + Math.floor(Math.random() * (140 * tier));
    this.state.gold += goldBonus;

    const pool = ORES.filter((o) => (o.rarity === 'rare' || o.rarity === 'mythic' || o.rarity === 'uncommon') && o.minTier <= tier);
    const pickCount = 2 + Math.floor(Math.random() * 2) + (tier >= 4 ? 1 : 0);
    const ores = [];
    for (let i = 0; i < pickCount; i++) {
      const ore = pool[Math.floor(Math.random() * pool.length)] || ORES[10];
      this.state.ores[ore.id] = (this.state.ores[ore.id] || 0) + 1;
      this.sessionMinedOres[ore.id] = (this.sessionMinedOres[ore.id] || 0) + 1;
      ores.push(ore);
    }
    this.save();
    this.emit();
    return { goldBonus, ores };
  }

  clearSessionMined() {
    this.sessionMinedOres = {};
  }

  applySuffocationPenalty() {
    this._stowTemporaryHandSilently();
    this.state.heldTool = 'pickaxe';
    const lost = [];
    const entries = Object.entries(this.sessionMinedOres || {}).filter(([, c]) => c > 0);
    if (entries.length > 0) {
      for (const [oreId, count] of entries) {
        const dropAmt = Math.max(1, Math.ceil(count * 0.45));
        const actual = Math.min(this.state.ores[oreId] || 0, dropAmt);
        if (actual > 0) {
          this.state.ores[oreId] -= actual;
          lost.push({ ore: ORE_MAP[oreId], count: actual });
        }
      }
    } else {
      // Fallback small penalty from non-empty ore bag if player lingered deep without mining first
      for (const ore of ORES) {
        const cur = this.state.ores[ore.id] || 0;
        if (cur >= 2) {
          const take = Math.max(1, Math.floor(cur * 0.15));
          this.state.ores[ore.id] -= take;
          lost.push({ ore, count: take });
          if (lost.length >= 2) break;
        }
      }
    }
    this.sessionMinedOres = {};
    this.save();
    this.emit();
    return lost;
  }

  getMaxOxygenSec() {
    const lv = this.state.exploration?.oxygenLevel || 0;
    if (lv <= 0) return EXPLORATION_SHOP.DEFAULT_OXYGEN_SEC;
    const row = EXPLORATION_SHOP.OXYGEN_LEVELS.find((o) => o.level === lv);
    return row ? row.durationSec : EXPLORATION_SHOP.DEFAULT_OXYGEN_SEC;
  }

  getNextOxygenUpgrade() {
    const curLv = this.state.exploration?.oxygenLevel || 0;
    return EXPLORATION_SHOP.OXYGEN_LEVELS.find((o) => o.level === curLv + 1) || null;
  }

  getOilRefillCost() {
    const n = this.state.exploration?.oilRefillCount || 0;
    return EXPLORATION_SHOP.OIL_REFILL_BASE_COST + n * EXPLORATION_SHOP.OIL_REFILL_STEP;
  }

  getGlowstickCost() {
    const n = this.state.exploration?.glowstickBuyCount || 0;
    return EXPLORATION_SHOP.GLOWSTICK_BASE_COST + n * EXPLORATION_SHOP.GLOWSTICK_STEP;
  }

  buyOilLantern() {
    const ex = this.state.exploration;
    if (ex.hasLantern) return { ok: false, reason: 'Bạn đã sở hữu Đèn Dầu rồi!' };
    if (this.state.gold < EXPLORATION_SHOP.LANTERN_COST) {
      return { ok: false, reason: `Cần ${EXPLORATION_SHOP.LANTERN_COST.toLocaleString()} Vàng!` };
    }
    this.state.gold -= EXPLORATION_SHOP.LANTERN_COST;
    ex.hasLantern = true;
    ex.lanternFuelSec = EXPLORATION_SHOP.LANTERN_MAX_SEC;
    ex.leftHandItem = 'lantern';
    this.save();
    this.emit();
    return { ok: true };
  }

  buyOilRefill() {
    const ex = this.state.exploration;
    if (!ex.hasLantern) return { ok: false, reason: 'Hãy mua Đèn Dầu trước!' };
    if (ex.lanternFuelSec >= EXPLORATION_SHOP.LANTERN_MAX_SEC - 1) {
      return { ok: false, reason: 'Đèn Dầu đã đầy bình (5 phút)!' };
    }
    const cost = this.getOilRefillCost();
    if (this.state.gold < cost) return { ok: false, reason: `Cần ${cost.toLocaleString()} Vàng!` };
    this.state.gold -= cost;
    ex.oilRefillCount += 1;
    ex.lanternFuelSec = Math.min(EXPLORATION_SHOP.LANTERN_MAX_SEC, ex.lanternFuelSec + EXPLORATION_SHOP.OIL_REFILL_ADD_SEC);
    this.save();
    this.emit();
    return { ok: true, fuel: ex.lanternFuelSec };
  }

  buyOilBottle() {
    const ex = this.state.exploration;
    const cost = this.getOilRefillCost();
    if (this.state.gold < cost) return { ok: false, reason: `Cần ${cost.toLocaleString()} Vàng!` };
    this.state.gold -= cost;
    ex.oilRefillCount += 1;
    ex.oilBottles = (ex.oilBottles || 0) + 1;
    this.save();
    this.emit();
    return { ok: true, count: ex.oilBottles };
  }

  useOilBottle(fromHand = false) {
    const ex = this.state.exploration;
    if (!ex.hasLantern) {
      return { ok: false, reason: 'Bạn cần mua Đèn Dầu trước khi đổ dầu!' };
    }
    if (ex.lanternFuelSec >= EXPLORATION_SHOP.LANTERN_MAX_SEC - 1) {
      return { ok: false, reason: 'Đèn Dầu đang đầy bình!' };
    }
    if (fromHand) {
      if (this.state.heldTool !== 'consumable' || this.state.heldConsumableId !== 'oil_bottle') {
        return { ok: false, reason: 'Không cầm chai dầu trên tay!' };
      }
      this.state.heldTool = 'pickaxe';
      this.state.heldConsumableId = null;
    } else {
      if ((ex.oilBottles || 0) <= 0) return { ok: false, reason: 'Không có chai dầu trong balo!' };
      ex.oilBottles -= 1;
    }
    ex.lanternFuelSec = Math.min(EXPLORATION_SHOP.LANTERN_MAX_SEC, ex.lanternFuelSec + EXPLORATION_SHOP.OIL_REFILL_ADD_SEC);
    this.save();
    this.emit();
    return { ok: true, fuel: ex.lanternFuelSec };
  }

  buyGlowstick() {
    const ex = this.state.exploration;
    const cost = this.getGlowstickCost();
    if (this.state.gold < cost) return { ok: false, reason: `Cần ${cost.toLocaleString()} Vàng!` };
    this.state.gold -= cost;
    ex.glowsticks += 1;
    ex.glowstickBuyCount += 1;
    if (!ex.hasLantern || ex.leftHandItem === 'none') {
      ex.leftHandItem = 'glowstick';
    }
    this.save();
    this.emit();
    return { ok: true, count: ex.glowsticks };
  }

  buyOxygenUpgrade() {
    const ex = this.state.exploration;
    const next = this.getNextOxygenUpgrade();
    if (!next) return { ok: false, reason: 'Bình Oxy đã đạt cấp tối đa!' };
    if (this.state.gold < next.cost) return { ok: false, reason: `Cần ${next.cost.toLocaleString()} Vàng!` };
    this.state.gold -= next.cost;
    ex.oxygenLevel = next.level;
    this.save();
    this.emit();
    return { ok: true, upgrade: next };
  }

  cycleLeftHandItem() {
    const ex = this.state.exploration;
    const opts = [];
    if (ex.hasLantern) opts.push('lantern');
    if (ex.glowsticks > 0) opts.push('glowstick');
    if (opts.length === 0) {
      ex.leftHandItem = 'none';
      return 'none';
    }
    const idx = opts.indexOf(ex.leftHandItem);
    ex.leftHandItem = opts[(idx + 1) % opts.length];
    this.save();
    this.emit();
    return ex.leftHandItem;
  }

  consumeGlowstick() {
    const ex = this.state.exploration;
    if (ex.glowsticks <= 0) return false;
    ex.glowsticks -= 1;
    if (ex.glowsticks <= 0 && ex.hasLantern) {
      ex.leftHandItem = 'lantern';
    } else if (ex.glowsticks <= 0) {
      ex.leftHandItem = 'none';
    }
    this.save();
    this.emit();
    return true;
  }

  getMoldProbabilityTable(moldType, totalOreCount) {
    const branchIds = moldType === 'armor' ? ARMOR_BRANCH : WEAPON_BRANCH;
    const qty = Math.max(1, totalOreCount || 1);

    // Smooth bell weights based on idealOres, with bias upward as qty grows
    const rawWeights = branchIds.map((id, idx) => {
      const tmpl = GEAR_TEMPLATES[id];
      const sigma = moldType === 'armor' ? 6.5 : 7.2;
      const diff = (qty - tmpl.idealOres) / sigma;
      let w = Math.exp(-0.5 * diff * diff);
      // Ensure top-tier items gain strong weight when qty exceeds their ideal threshold
      if (idx === branchIds.length - 1 && qty >= tmpl.idealOres) {
        w = Math.max(w, 1.25);
      }
      // Small floor so adjacent items remain possible
      return Math.max(0.015, w);
    });

    const sum = rawWeights.reduce((a, b) => a + b, 0);
    const entries = branchIds.map((id, i) => ({
      template: GEAR_TEMPLATES[id],
      pct: Math.round((rawWeights[i] / sum) * 1000) / 10,
    }));

    // Fix rounding drift so sum displays cleanly as 100.0%
    const pctSum = entries.reduce((a, e) => a + e.pct, 0);
    const maxEntry = entries.reduce((best, cur) => (cur.pct > best.pct ? cur : best), entries[0]);
    maxEntry.pct = Math.max(0, Number((maxEntry.pct + (100 - pctSum)).toFixed(1)));
    return entries;
  }

  rollTemplateFromBranch(moldType, totalOreCount) {
    const table = this.getMoldProbabilityTable(moldType, totalOreCount);
    let r = Math.random() * 100;
    for (const row of table) {
      if (r <= row.pct) return row.template;
      r -= row.pct;
    }
    return table[table.length - 1].template;
  }

  createForgedItem({ oreBatches, selectedOres, template, shapePoints, perfectionScore }) {
    const batches = Array.isArray(oreBatches)
      ? oreBatches
      : (selectedOres || []).map((id) => ({ oreId: id, count: 1 }));

    const usedBatches = [];
    for (const b of batches) {
      const avail = this.state.ores[b.oreId] || 0;
      const take = Math.min(avail, Math.max(0, Math.floor(b.count || 0)));
      if (take > 0) {
        this.state.ores[b.oreId] -= take;
        usedBatches.push({ oreId: b.oreId, count: take });
      }
    }
    if (usedBatches.length === 0) return null;

    let totalUnits = 0;
    let weightedPower = 0;
    let totalOreVal = 0;
    let primaryOre = ORE_MAP[usedBatches[0].oreId];
    let bestScore = -1;

    for (const b of usedBatches) {
      const ore = ORE_MAP[b.oreId];
      if (!ore) continue;
      totalUnits += b.count;
      weightedPower += ore.power * b.count;
      totalOreVal += ore.baseValue * b.count;
      const dominance = ore.power * (1 + Math.log2(1 + b.count) * 0.22);
      if (dominance > bestScore) {
        bestScore = dominance;
        primaryOre = ore;
      }
    }

    const avgPower = weightedPower / Math.max(1, totalUnits);
    const alloy = computeAlloyProfile(usedBatches);

    // 4-hit shaping calculation
    let sumY = 0;
    let spread = 0;
    (shapePoints || []).forEach((p, idx) => {
      sumY += p.y;
      if (idx > 0) {
        const prev = shapePoints[idx - 1];
        spread += Math.hypot(p.x - prev.x, p.y - prev.y);
      }
    });
    const avgY = shapePoints?.length ? sumY / shapePoints.length : 0.5;
    const powerBias = 0.88 + avgY * 0.32;
    const speedBias = 1.18 - avgY * 0.28;
    const craftBalance = Math.min(1.18, 0.94 + spread * 0.14);

    const qtyBonusMul = 1 + Math.log2(Math.max(1, totalUnits)) * 0.22;
    const strMul = 1 + (this.state.stats.strength || 0) * 0.05;
    const perfMul = 0.6 + (perfectionScore / 100) * 0.75;

    const baseStat = Math.round(template.basePower * avgPower * qtyBonusMul * powerBias * perfMul * strMul * craftBalance);
    const speedStat = Number((template.baseSpeed * speedBias * (0.9 + perfectionScore / 450)).toFixed(2));
    const baseSell = Math.round((template.baseValue + totalOreVal * 1.45) * Math.pow(avgPower, 0.72) * perfMul * craftBalance);

    const oreSummary = alloy.compositionText;

    const item = {
      id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      templateId: template.id,
      name: `${template.name} ${primaryOre.name}`,
      category: template.category,
      oreIds: alloy.composition.map((c) => c.oreId),
      oreBatches: usedBatches,
      alloyComposition: alloy.composition,
      oreSummary,
      totalOres: totalUnits,
      primaryColor: alloy.primaryColor,
      secondaryColor: alloy.secondaryColor,
      emissiveColor: alloy.emissiveColor,
      alloyMetalness: alloy.alloyMetalness,
      alloyRoughness: alloy.alloyRoughness,
      alloyEmissiveIntensity: alloy.alloyEmissiveIntensity,
      perfection: Math.round(perfectionScore),
      enhanceLevel: 0,
      isScrap: false,
      baseStat,
      currentStat: baseStat,
      speedStat,
      baseSellValue: baseSell,
      sellValue: baseSell,
      shapeProfile: {
        lengthScale: Number((0.86 + (1 - avgY) * 0.34).toFixed(2)),
        widthScale: Number((0.84 + avgY * 0.38).toFixed(2)),
        thicknessScale: Number((0.85 + Math.min(0.4, spread * 0.18)).toFixed(2)),
        hits: shapePoints || [],
      },
      createdAt: Date.now(),
    };

    this.state.inventory.unshift(item);
    this.state.lifetimeStats.itemsForged += 1;
    if (item.category === 'weapon' && !this.state.equippedItemId) {
      this.state.equippedItemId = item.id;
    }
    this.save();
    this.emit();
    return item;
  }

  getEnhanceInfo(item) {
    if (!item || item.isScrap || item.enhanceLevel >= 10) return null;
    const nextLv = item.enhanceLevel + 1;
    const row = ENHANCE_TABLE[nextLv - 1];
    const luckBonus = (this.state.stats.luck || 0) * 0.5;
    const rate = Math.min(100, Number((row.rate + luckBonus).toFixed(1)));
    const nextSell = Math.round(item.baseSellValue * row.mul);
    const nextStat = Math.round(item.baseStat * (1 + (row.mul - 1) * 0.65));
    return {
      nextLv,
      rate,
      mul: row.mul,
      shatterRate: row.shatterRate || 0,
      riskShatter: row.riskShatter,
      nextSell,
      nextStat,
    };
  }

  attemptEnhance(itemId) {
    const item = this.findItemAnywhere(itemId);
    if (!item || item.isScrap || item.enhanceLevel >= 10) return { ok: false, outcome: 'invalid' };
    const info = this.getEnhanceInfo(item);
    const roll = Math.random() * 100;

    if (roll <= info.rate) {
      item.enhanceLevel = info.nextLv;
      item.sellValue = info.nextSell;
      item.currentStat = info.nextStat;
      if (item.enhanceLevel > this.state.lifetimeStats.maxEnhance) {
        this.state.lifetimeStats.maxEnhance = item.enhanceLevel;
      }
      this.save();
      this.emit();
      return { ok: true, outcome: 'success', item };
    }

    // Tiered failure rule:
    // +1..+4: safe from shatter -> downgrade by 1 level
    // +5..+10: lowered shatter risk (10%-22%), otherwise downgrade by 1 level
    if (info.riskShatter && Math.random() < info.shatterRate) {
      item.isScrap = true;
      item.enhanceLevel = 0;
      item.currentStat = 1;
      item.sellValue = Math.max(12, Math.round(item.baseSellValue * 0.12));
      item.name = `Phế Liệu (${item.name.replace(/^Phế Liệu\s*/, '')})`;
      if (this.state.equippedItemId === item.id) {
        this.state.equippedItemId = null;
        this.state.heldTool = 'pickaxe';
      }
      this.save();
      this.emit();
      return { ok: true, outcome: 'shatter', item };
    } else {
      item.enhanceLevel = Math.max(0, item.enhanceLevel - 1);
      const mul = item.enhanceLevel === 0 ? 1 : ENHANCE_TABLE[item.enhanceLevel - 1].mul;
      item.sellValue = Math.round(item.baseSellValue * mul);
      item.currentStat = Math.round(item.baseStat * (1 + (mul - 1) * 0.65));
      this.save();
      this.emit();
      return { ok: true, outcome: 'downgrade', item };
    }
  }

  findItemAnywhere(itemId) {
    const inv = this.state.inventory.find((i) => i.id === itemId);
    if (inv) return inv;
    return this.state.wallRacks.find((i) => i && i.id === itemId) || null;
  }

  sellItem(itemId, applyToDebt = false) {
    const idx = this.state.inventory.findIndex((i) => i.id === itemId);
    if (idx === -1) return { ok: false };
    const [item] = this.state.inventory.splice(idx, 1);
    if (this.state.equippedItemId === item.id) {
      this.state.equippedItemId = null;
      this.state.heldTool = 'pickaxe';
    }
    const val = item.sellValue;
    let debtCleared = false;
    if (applyToDebt) {
      debtCleared = this._applyGoldToDebt(val);
    } else {
      this.state.gold += val;
    }
    this.save();
    this.emit();
    return { ok: true, value: val, debtCleared };
  }

  payDebtWithGold(amount) {
    const pay = Math.min(this.state.gold, Math.max(0, Math.floor(amount)));
    if (pay <= 0) return { ok: false };
    this.state.gold -= pay;
    const debtCleared = this._applyGoldToDebt(pay);
    this.save();
    this.emit();
    return { ok: true, paid: pay, debtCleared };
  }

  _applyGoldToDebt(amount) {
    let remainingPay = amount;
    let cleared = false;
    this.state.totalDebtPaid += amount;
    while (remainingPay > 0) {
      if (remainingPay >= this.state.debtRemaining) {
        remainingPay -= this.state.debtRemaining;
        this.state.debtMilestoneIndex += 1;
        this.state.debtRemaining = this.getCurrentDebtMilestone().amount;
        cleared = true;
      } else {
        this.state.debtRemaining -= remainingPay;
        remainingPay = 0;
      }
    }
    return cleared;
  }

  mountToRack(rackIndex, itemId) {
    if (rackIndex < 0 || rackIndex >= 6) return false;
    const invIdx = this.state.inventory.findIndex((i) => i.id === itemId);
    if (invIdx === -1) return false;
    const existing = this.state.wallRacks[rackIndex];
    const [picked] = this.state.inventory.splice(invIdx, 1);
    if (this.state.equippedItemId === picked.id) {
      this.state.equippedItemId = null;
      this.state.heldTool = 'pickaxe';
    }
    if (existing) {
      this.state.inventory.unshift(existing);
    }
    this.state.wallRacks[rackIndex] = picked;
    this.save();
    this.emit();
    return true;
  }

  removeFromRack(rackIndex) {
    if (rackIndex < 0 || rackIndex >= 6) return false;
    const existing = this.state.wallRacks[rackIndex];
    if (!existing) return false;
    this.state.wallRacks[rackIndex] = null;
    this.state.inventory.unshift(existing);
    this.save();
    this.emit();
    return true;
  }

  // Internally stow any temporary ore/consumable in right hand before replacing hand contents
  _stowTemporaryHandSilently() {
    if (this.state.heldTool === 'ore' && this.state.heldOreId) {
      const oreId = this.state.heldOreId;
      this.state.ores[oreId] = (this.state.ores[oreId] || 0) + 1;
      this.sessionMinedOres[oreId] = (this.sessionMinedOres[oreId] || 0) + 1;
      this.state.heldOreId = null;
      return { kind: 'ore', oreId };
    }
    if (this.state.heldTool === 'consumable' && this.state.heldConsumableId) {
      const cId = this.state.heldConsumableId;
      if (cId === 'glowstick') {
        this.state.exploration.glowsticks = (this.state.exploration.glowsticks || 0) + 1;
      } else if (cId === 'oil_bottle') {
        this.state.exploration.oilBottles = (this.state.exploration.oilBottles || 0) + 1;
      } else if (cId === 'lantern') {
        this.state.exploration.hasLantern = true;
      }
      this.state.heldConsumableId = null;
      return { kind: 'consumable', consumableId: cId };
    }
    return null;
  }

  isHoldingStowableItem() {
    if (this.state.heldTool === 'ore' && this.state.heldOreId) return true;
    if (this.state.heldTool === 'consumable' && this.state.heldConsumableId) return true;
    if (this.state.heldTool === 'weapon' && this.state.equippedItemId) return true;
    return false;
  }

  isHoldingThrowableItem() {
    return this.isHoldingStowableItem();
  }

  storeHeldToBag() {
    if (this.state.heldTool === 'ore' && this.state.heldOreId) {
      const oreId = this.state.heldOreId;
      this.state.ores[oreId] = (this.state.ores[oreId] || 0) + 1;
      this.sessionMinedOres[oreId] = (this.sessionMinedOres[oreId] || 0) + 1;
      this.state.heldOreId = null;
      this.state.heldTool = 'pickaxe';
      this.save();
      this.emit();
      return { ok: true, kind: 'ore', label: ORE_MAP[oreId]?.name || oreId };
    }
    if (this.state.heldTool === 'consumable' && this.state.heldConsumableId) {
      const cId = this.state.heldConsumableId;
      let label = 'Vật phẩm';
      if (cId === 'glowstick') {
        this.state.exploration.glowsticks = (this.state.exploration.glowsticks || 0) + 1;
        label = 'Gậy Sáng';
      } else if (cId === 'oil_bottle') {
        this.state.exploration.oilBottles = (this.state.exploration.oilBottles || 0) + 1;
        label = 'Chai Dầu Lửa';
      } else if (cId === 'lantern') {
        this.state.exploration.hasLantern = true;
        label = 'Đèn Dầu';
      }
      this.state.heldConsumableId = null;
      this.state.heldTool = 'pickaxe';
      this.save();
      this.emit();
      return { ok: true, kind: 'consumable', label };
    }
    if (this.state.heldTool === 'weapon' && this.state.equippedItemId) {
      const item = this.state.inventory.find((i) => i.id === this.state.equippedItemId);
      this.state.heldTool = 'pickaxe';
      this.save();
      this.emit();
      return { ok: true, kind: 'weapon', label: item?.name || 'Trang bị' };
    }
    return { ok: false };
  }

  pickUpWorldDrop(drop) {
    if (!drop) return { ok: false };
    const autoStowed = this._stowTemporaryHandSilently();
    if (drop.kind === 'ore' && drop.oreId && ORE_MAP[drop.oreId]) {
      this.state.heldTool = 'ore';
      this.state.heldOreId = drop.oreId;
      this.state.heldConsumableId = null;
      this.save();
      this.emit();
      return { ok: true, kind: 'ore', label: ORE_MAP[drop.oreId].name, ore: ORE_MAP[drop.oreId], autoStowed };
    }
    if (drop.kind === 'consumable' && drop.consumableId) {
      if (drop.consumableId === 'lantern') {
        this.state.exploration.hasLantern = true;
      }
      this.state.heldTool = 'consumable';
      this.state.heldConsumableId = drop.consumableId;
      this.state.heldOreId = null;
      this.save();
      this.emit();
      const labels = { lantern: 'Đèn Dầu', glowstick: 'Gậy Sáng', oil_bottle: 'Chai Dầu Lửa' };
      return { ok: true, kind: 'consumable', label: labels[drop.consumableId] || 'Vật phẩm', autoStowed };
    }
    if (drop.kind === 'weapon' && drop.itemData) {
      const item = drop.itemData;
      if (!this.state.inventory.some((i) => i.id === item.id)) {
        this.state.inventory.unshift(item);
      }
      this.state.equippedItemId = item.id;
      this.state.heldTool = 'weapon';
      this.state.heldOreId = null;
      this.state.heldConsumableId = null;
      this.save();
      this.emit();
      return { ok: true, kind: 'weapon', label: item.name, autoStowed };
    }
    return { ok: false };
  }

  equipOreFromBag(oreId) {
    if ((this.state.ores[oreId] || 0) <= 0) {
      return { ok: false, reason: 'Không còn quặng này trong Balo!' };
    }
    this._stowTemporaryHandSilently();
    this.state.ores[oreId] -= 1;
    this.state.heldOreId = oreId;
    this.state.heldConsumableId = null;
    this.state.heldTool = 'ore';
    this.save();
    this.emit();
    const ore = ORE_MAP[oreId] || { id: oreId, name: oreId };
    return { ok: true, ore, label: ore.name };
  }

  equipConsumableFromBag(consumableId) {
    const ex = this.state.exploration;
    const labels = { lantern: 'Đèn Dầu', glowstick: 'Gậy Sáng', oil_bottle: 'Chai Dầu Lửa' };
    if (consumableId === 'lantern') {
      if (!ex.hasLantern) return { ok: false, reason: 'Bạn chưa sở hữu Đèn Dầu!' };
      this._stowTemporaryHandSilently();
      this.state.heldConsumableId = 'lantern';
    } else if (consumableId === 'glowstick') {
      if ((ex.glowsticks || 0) <= 0) return { ok: false, reason: 'Hết Gậy Phát Sáng!' };
      this._stowTemporaryHandSilently();
      ex.glowsticks -= 1;
      this.state.heldConsumableId = 'glowstick';
    } else if (consumableId === 'oil_bottle') {
      if ((ex.oilBottles || 0) <= 0) return { ok: false, reason: 'Hết Chai Dầu Lửa!' };
      this._stowTemporaryHandSilently();
      ex.oilBottles -= 1;
      this.state.heldConsumableId = 'oil_bottle';
    } else {
      return { ok: false, reason: 'Vật phẩm không hợp lệ!' };
    }
    this.state.heldOreId = null;
    this.state.heldTool = 'consumable';
    this.save();
    this.emit();
    return { ok: true, consumableId, label: labels[consumableId] || 'Vật phẩm' };
  }

  consumeHeldForThrow() {
    if (this.state.heldTool === 'ore' && this.state.heldOreId) {
      const oreId = this.state.heldOreId;
      this.state.heldOreId = null;
      this.state.heldTool = 'pickaxe';
      this.save();
      this.emit();
      return { kind: 'ore', oreId, label: ORE_MAP[oreId]?.name || oreId };
    }
    if (this.state.heldTool === 'consumable' && this.state.heldConsumableId) {
      const cId = this.state.heldConsumableId;
      if (cId === 'lantern') {
        this.state.exploration.hasLantern = false;
      }
      this.state.heldConsumableId = null;
      this.state.heldTool = 'pickaxe';
      this.save();
      this.emit();
      const labels = { lantern: 'Đèn Dầu', glowstick: 'Gậy Sáng', oil_bottle: 'Chai Dầu Lửa' };
      return { kind: 'consumable', consumableId: cId, label: labels[cId] || 'Vật phẩm' };
    }
    if (this.state.heldTool === 'weapon' && this.state.equippedItemId) {
      const idx = this.state.inventory.findIndex((i) => i.id === this.state.equippedItemId);
      if (idx !== -1) {
        const [itemData] = this.state.inventory.splice(idx, 1);
        this.state.equippedItemId = this.state.inventory.find((i) => !i.isScrap)?.id || null;
        this.state.heldTool = 'pickaxe';
        this.save();
        this.emit();
        return { kind: 'weapon', itemData, label: itemData.name };
      }
    }
    return null;
  }

  equipItem(itemId) {
    const item = this.state.inventory.find((i) => i.id === itemId);
    if (!item || item.isScrap) return false;
    this._stowTemporaryHandSilently();
    this.state.equippedItemId = item.id;
    this.state.heldTool = 'weapon';
    this.save();
    this.emit();
    return true;
  }

  cycleHeldTool() {
    this._stowTemporaryHandSilently();
    const order = ['pickaxe', 'hammer'];
    if (this.state.equippedItemId && this.state.inventory.some((i) => i.id === this.state.equippedItemId)) {
      order.push('weapon');
    }
    const idx = order.indexOf(this.state.heldTool);
    this.state.heldTool = order[(idx + 1) % order.length];
    this.save();
    this.emit();
    return this.state.heldTool;
  }
}

export const gameState = new GameStateManager();
