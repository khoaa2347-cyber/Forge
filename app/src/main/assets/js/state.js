import {
  DEBT_MILESTONES,
  ENHANCE_TABLE,
  GEAR_TEMPLATES,
  MINE_TIERS,
  ORES,
  ORE_MAP,
  UPGRADE_DEFS,
} from './data.js';

const STORAGE_KEY = 'tho_ren_ham_mo_3d_save_v1';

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
    heldTool: 'pickaxe', // 'pickaxe' | 'hammer' | 'weapon'
    settings: {
      fov: 75,
      sensitivity: 1.0,
      fullscreen: true,
      soundEnabled: true,
      alwaysShowTouch: true,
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
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const def = createDefaultState();
      this.state = {
        ...def,
        ...parsed,
        stats: { ...def.stats, ...(parsed.stats || {}) },
        ores: { ...def.ores, ...(parsed.ores || {}) },
        settings: { ...def.settings, ...(parsed.settings || {}) },
        lifetimeStats: { ...def.lifetimeStats, ...(parsed.lifetimeStats || {}) },
        inventory: Array.isArray(parsed.inventory) ? parsed.inventory : [],
        wallRacks:
          Array.isArray(parsed.wallRacks) && parsed.wallRacks.length === 6
            ? parsed.wallRacks
            : [null, null, null, null, null, null],
      };
    } catch (_e) {
      this.state = createDefaultState();
    }
  }

  save() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (_e) {
      // Ignore storage quota errors
    }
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

  rollOreDrops(tierNum) {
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
      let r = Math.random() * totalW;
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
      this.state.ores[chosen.id] = (this.state.ores[chosen.id] || 0) + 1;
      results.push(chosen);
    }

    this.state.lifetimeStats.rocksBroken += 1;
    this.save();
    this.emit();
    return results;
  }

  determineTemplateFromMold(moldType, chambers) {
    // moldType: 'weapon' | 'armor'
    // chambers: { top, mid, bot } each 0..100
    const { top, mid, bot } = chambers;
    const total = Math.max(1, top + mid + bot);
    const rTop = top / total;
    const rMid = mid / total;
    const rBot = bot / total;

    if (moldType === 'weapon') {
      if (rTop >= 0.48 && total >= 165) return GEAR_TEMPLATES.bua_chien;
      if (rTop + rMid >= 0.72 && total >= 150) return GEAR_TEMPLATES.dai_dao;
      if (total <= 120 || rBot >= 0.38) return GEAR_TEMPLATES.dao_gam;
      return GEAR_TEMPLATES.kiem;
    } else {
      if (rTop >= 0.45 && rMid < 0.4) return GEAR_TEMPLATES.mu;
      if (rMid >= 0.42) return GEAR_TEMPLATES.giap_nguc;
      if (rBot >= 0.42 && total >= 130) return GEAR_TEMPLATES.ung;
      return GEAR_TEMPLATES.gang;
    }
  }

  createForgedItem({ selectedOres, template, shapePoints, perfectionScore }) {
    // Deduct ores (1 unit of each selected ore slot — user selects up to 3 ores)
    const usedIds = [];
    for (const oreId of selectedOres) {
      if (oreId && (this.state.ores[oreId] || 0) > 0) {
        this.state.ores[oreId] -= 1;
        usedIds.push(oreId);
      }
    }
    if (usedIds.length === 0) return null;

    const oreObjs = usedIds.map((id) => ORE_MAP[id]).filter(Boolean);
    const avgPower = oreObjs.reduce((acc, o) => acc + o.power, 0) / oreObjs.length;
    const sumOreVal = oreObjs.reduce((acc, o) => acc + o.baseValue, 0);

    // 4-hit shaping calculation:
    // Upper hits (low y) elongate/sharpen -> boost speed & precision;
    // Center/heavy hits (high x/center) thicken -> boost raw attack/defense!
    let sumY = 0;
    let spread = 0;
    shapePoints.forEach((p, idx) => {
      sumY += p.y;
      if (idx > 0) {
        const prev = shapePoints[idx - 1];
        spread += Math.hypot(p.x - prev.x, p.y - prev.y);
      }
    });
    const avgY = sumY / Math.max(1, shapePoints.length);
    const powerBias = 0.88 + avgY * 0.32; // 0.88..1.20
    const speedBias = 1.18 - avgY * 0.28; // 0.90..1.18
    const craftBalance = Math.min(1.15, 0.92 + spread * 0.14);

    const strMul = 1 + (this.state.stats.strength || 0) * 0.05;
    const perfMul = 0.6 + (perfectionScore / 100) * 0.75; // 60%..135%

    const baseStat = Math.round(template.basePower * avgPower * powerBias * perfMul * strMul * craftBalance);
    const speedStat = Number((template.baseSpeed * speedBias * (0.9 + perfectionScore / 450)).toFixed(2));
    const baseSell = Math.round((template.baseValue + sumOreVal * 2.1) * avgPower * perfMul * craftBalance);

    const primaryOre = oreObjs.slice().sort((a, b) => b.power - a.power)[0];
    const item = {
      id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      templateId: template.id,
      name: `${template.name} ${primaryOre.name}`,
      category: template.category,
      oreIds: usedIds,
      primaryColor: primaryOre.color,
      secondaryColor: oreObjs[1]?.color || primaryOre.color,
      emissiveColor: primaryOre.emissive,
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
        hits: shapePoints,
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
    const rate = Math.min(98, Number((row.rate + luckBonus).toFixed(1)));
    const nextSell = Math.round(item.baseSellValue * row.mul);
    const nextStat = Math.round(item.baseStat * (1 + (row.mul - 1) * 0.65));
    return {
      nextLv,
      rate,
      mul: row.mul,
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
    // +1..+4 (trying for 1..4): safe from shatter -> downgrade by 1 level
    // +5..+10 (trying for 5..10): 55% shatter into Phế Liệu, 45% downgrade by 1 level
    if (info.riskShatter && Math.random() < 0.55) {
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

  equipItem(itemId) {
    const item = this.state.inventory.find((i) => i.id === itemId);
    if (!item || item.isScrap) return false;
    this.state.equippedItemId = item.id;
    this.state.heldTool = 'weapon';
    this.save();
    this.emit();
    return true;
  }

  cycleHeldTool() {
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
