import {
  ARMOR_BRANCH,
  DAY_NIGHT_CONFIG,
  DEBT_MILESTONES,
  ENHANCE_TABLE,
  EXPLORATION_SHOP,
  GEAR_TEMPLATES,
  MINE_TIERS,
  ORES,
  ORE_MAP,
  SPECIAL_TIERS,
  SPECIAL_TIER_MAP,
  UPGRADE_DEFS,
  WEAPON_BRANCH,
  computeAlloyProfile,
  getTierConfig,
} from './data.js';

const STORAGE_KEY = 'tho_ren_ham_mo_3d_save_v1';
const TEST_SAVE_STORAGE_KEY = 'tho_ren_ham_mo_3d_test_save_v1';
const SETTINGS_STORAGE_KEY = 'tho_ren_ham_mo_3d_settings_v1';

export function generateRandomWorldSeed() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function createDefaultSettings() {
  return {
    fov: 75,
    brightness: 1.0,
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
  };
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
    debtMilestoneTotal: DEBT_MILESTONES[0].amount,
    debtRemaining: DEBT_MILESTONES[0].amount,
    debtDeadlineDay: DEBT_MILESTONES[0].daysLimit || 3,
    debtExtendedOnce: false,
    isBankruptGameOver: false,
    totalDebtPaid: 0,
    dayNumber: 1,
    timeOfDaySec: 0,
    activeSpecialTier: null,
    specialTierDay: 0,
    lastSpecialTier: null,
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
    tools: {
      hasPickaxe: true,
      hasHammer: true,
    },
    hp: 100,
    hotbar: [{ kind: 'pickaxe' }, { kind: 'hammer' }, null, null], // 4-slot hotbar
    activeSlot: 0,
    equippedItemId: null, // Item currently held in FPS viewmodel if player equips it
    heldTool: 'pickaxe', // 'pickaxe' | 'hammer' | 'weapon' | 'ore' | 'consumable' | 'none'
    heldOreId: null, // Raw ore id currently carried in right hand
    heldConsumableId: null, // 'lantern' | 'flashlight' | 'compass' | 'glowstick' | 'oil_bottle' | 'medkit'
    settings: createDefaultSettings(),
    worldSeed: generateRandomWorldSeed(),
    exploredMap: { 1: [], 2: [], 3: [], 4: [], 5: [] },
    openedChests: {},
    exploration: {
      hasLantern: false,
      lanternFuelSec: 0,
      hasCompass: false,
      hasFlashlight: false,
      flashlightEnergy: 0,
      flashlightOn: false,
      oilBottles: 0,
      oilRefillCount: 0,
      glowsticks: 0,
      glowstickBuyCount: 0,
      medkits: 0,
      bandages: 0,
      oxygenLevel: 0,
      leftHandItem: 'lantern', // 'lantern' | 'flashlight' | 'compass' | 'glowstick' | 'none'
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
    this.isTestMode = false;
    this._mainHasSaveFile = false;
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

  _sanitizeSettings(raw) {
    const def = createDefaultSettings();
    const src = raw && typeof raw === 'object' ? raw : {};
    const rawHud = src.hudLayout && typeof src.hudLayout === 'object' ? src.hudLayout : {};
    const clamp = (v, min, max, fb) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
    };
    const quality = ['low', 'medium', 'high'].includes(src.graphicsQuality)
      ? src.graphicsQuality
      : def.graphicsQuality;

    return {
      fov: Math.round(clamp(src.fov, 60, 110, def.fov)),
      brightness: Number(clamp(src.brightness, 0.5, 2.0, def.brightness).toFixed(2)),
      sensitivity: Number(clamp(src.sensitivity, 0.3, 3.0, def.sensitivity).toFixed(2)),
      fullscreen: typeof src.fullscreen === 'boolean' ? src.fullscreen : def.fullscreen,
      soundEnabled: typeof src.soundEnabled === 'boolean' ? src.soundEnabled : def.soundEnabled,
      sfxVolume: Number(clamp(src.sfxVolume, 0, 1, def.sfxVolume).toFixed(2)),
      graphicsQuality: quality,
      alwaysShowTouch: typeof src.alwaysShowTouch === 'boolean' ? src.alwaysShowTouch : def.alwaysShowTouch,
      playerName:
        typeof src.playerName === 'string' && src.playerName.trim()
          ? src.playerName.trim().slice(0, 18)
          : def.playerName,
      hudLayout: {
        globalScale: clamp(rawHud.globalScale, 0.5, 1.5, 1.0),
        opacity: clamp(rawHud.opacity, 0.2, 1.0, 0.95),
        items:
          rawHud.items && typeof rawHud.items === 'object'
            ? JSON.parse(JSON.stringify(rawHud.items))
            : {},
      },
    };
  }

  _readPersistentSettings() {
    let webSettings = null;
    let nativeSettings = null;
    try {
      const rawWeb = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (rawWeb) webSettings = JSON.parse(rawWeb);
    } catch (_e) {
      webSettings = null;
    }
    try {
      const rawNative = window.AndroidBridge?.loadSettingsJson?.();
      if (rawNative && typeof rawNative === 'string' && rawNative.trim()) {
        nativeSettings = JSON.parse(rawNative);
      }
    } catch (_e) {
      nativeSettings = null;
    }
    if (webSettings && nativeSettings) {
      return { ...nativeSettings, ...webSettings };
    }
    return webSettings || nativeSettings || null;
  }

  saveSettings() {
    this.state.settings = this._sanitizeSettings(this.state.settings);
    const json = JSON.stringify(this.state.settings);
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, json);
    } catch (_e) {
      // Ignore storage quota errors
    }
    try {
      window.AndroidBridge?.saveSettingsJson?.(json);
    } catch (_e) {
      // Ignore bridge errors on desktop browser
    }
  }

  _getActiveStorageKey() {
    return this.isTestMode ? TEST_SAVE_STORAGE_KEY : STORAGE_KEY;
  }

  _hydrateStateFromRaw(raw, persistentSettings) {
    const def = createDefaultState();
    const parsed = JSON.parse(raw);
    const mergedSettings = this._sanitizeSettings(persistentSettings || parsed.settings || {});
    this.state = {
      ...def,
      ...parsed,
      worldSeed: parsed.worldSeed ? String(parsed.worldSeed) : def.worldSeed,
      exploredMap: { ...def.exploredMap, ...(parsed.exploredMap || {}) },
      openedChests: parsed.openedChests && typeof parsed.openedChests === 'object' ? parsed.openedChests : {},
      exploration: { ...def.exploration, ...(parsed.exploration || {}) },
      stats: { ...def.stats, ...(parsed.stats || {}) },
      ores: { ...def.ores, ...(parsed.ores || {}) },
      settings: mergedSettings,
      lifetimeStats: { ...def.lifetimeStats, ...(parsed.lifetimeStats || {}) },
      inventory: Array.isArray(parsed.inventory) ? parsed.inventory : [],
      wallRacks:
        Array.isArray(parsed.wallRacks) && parsed.wallRacks.length === 6
          ? parsed.wallRacks
          : [null, null, null, null, null, null],
      tools: {
        hasPickaxe: parsed.tools && typeof parsed.tools.hasPickaxe === 'boolean' ? parsed.tools.hasPickaxe : true,
        hasHammer: parsed.tools && typeof parsed.tools.hasHammer === 'boolean' ? parsed.tools.hasHammer : true,
      },
      activeSlot: Number.isInteger(parsed.activeSlot) ? Math.max(0, Math.min(3, parsed.activeSlot)) : 0,
      hp: typeof parsed.hp === 'number' ? Math.max(0, Math.min(100, parsed.hp)) : 100,
      dayNumber: Math.max(1, Math.floor(Number(parsed.dayNumber) || 1)),
      timeOfDaySec: Math.max(0, Math.min(DAY_NIGHT_CONFIG.TOTAL_SEC - 0.01, Number(parsed.timeOfDaySec) || 0)),
      debtMilestoneTotal: Number(parsed.debtMilestoneTotal) || DEBT_MILESTONES[Math.min(Number(parsed.debtMilestoneIndex) || 0, DEBT_MILESTONES.length - 1)].amount,
      debtDeadlineDay: Number(parsed.debtDeadlineDay) || (DEBT_MILESTONES[Math.min(Number(parsed.debtMilestoneIndex) || 0, DEBT_MILESTONES.length - 1)].daysLimit || 3),
      debtExtendedOnce: Boolean(parsed.debtExtendedOnce),
      isBankruptGameOver: Boolean(parsed.isBankruptGameOver),
      activeSpecialTier: parsed.activeSpecialTier && SPECIAL_TIER_MAP[parsed.activeSpecialTier] ? parsed.activeSpecialTier : null,
      specialTierDay: Number(parsed.specialTierDay) || 0,
      lastSpecialTier: parsed.lastSpecialTier && SPECIAL_TIER_MAP[parsed.lastSpecialTier] ? parsed.lastSpecialTier : null,
    };
    this.state.exploration.lanternFuelSec = Math.max(
      0,
      Math.min(EXPLORATION_SHOP.LANTERN_MAX_SEC, Number(this.state.exploration.lanternFuelSec) || 0)
    );
    this.state.exploration.hasCompass = Boolean(this.state.exploration.hasCompass);
    this.state.exploration.hasFlashlight = Boolean(this.state.exploration.hasFlashlight);
    this.state.exploration.flashlightEnergy = Math.max(
      0,
      Math.min(EXPLORATION_SHOP.FLASHLIGHT_MAX_ENERGY, Number(this.state.exploration.flashlightEnergy) || 0)
    );
    this.state.exploration.flashlightOn =
      Boolean(this.state.exploration.flashlightOn) && this.state.exploration.flashlightEnergy > 0;
    this.state.exploration.bandages = Math.max(0, Math.floor(Number(this.state.exploration.bandages) || 0));
    if (!this.isTestMode) {
      if (this.state.dayNumber >= DAY_NIGHT_CONFIG.SPECIAL_INTERVAL_DAYS && this.state.dayNumber % DAY_NIGHT_CONFIG.SPECIAL_INTERVAL_DAYS === 0) {
        if (!this.state.activeSpecialTier || this.state.specialTierDay !== this.state.dayNumber) {
          this.rollSpecialTierForDay(this.state.dayNumber);
        }
      } else {
        this.state.activeSpecialTier = null;
        if (typeof this.state.activeMineTier === 'string') {
          this.state.activeMineTier = 1;
        }
      }
    }
    this._migrateAndSanitizeHotbar(parsed.hotbar);
    this._syncActiveHandFromHotbar();
  }

  load() {
    const persistentSettings = this._readPersistentSettings();
    try {
      const raw = window.localStorage.getItem(this._getActiveStorageKey());
      if (!raw) {
        this.state = createDefaultState();
        if (persistentSettings) {
          this.state.settings = this._sanitizeSettings(persistentSettings);
        }
        if (!this.isTestMode) {
          this.hasSaveFile = false;
          this._mainHasSaveFile = false;
        }
        return;
      }
      if (!this.isTestMode) {
        this.hasSaveFile = true;
        this._mainHasSaveFile = true;
      }
      this._hydrateStateFromRaw(raw, persistentSettings);
      this.saveSettings();
    } catch (_e) {
      this.state = createDefaultState();
      if (persistentSettings) {
        this.state.settings = this._sanitizeSettings(persistentSettings);
      }
      if (!this.isTestMode) {
        this.hasSaveFile = false;
        this._mainHasSaveFile = false;
      }
    }
  }

  save() {
    this.saveSettings();
    try {
      window.localStorage.setItem(this._getActiveStorageKey(), JSON.stringify(this.state));
      if (!this.isTestMode) {
        this.hasSaveFile = true;
        this._mainHasSaveFile = true;
      }
    } catch (_e) {
      // Ignore storage quota errors
    }
  }

  enterTestMode() {
    if (!this.isTestMode) {
      // Persist current main state only if a main save already exists
      if (this._mainHasSaveFile) {
        this.save();
      } else {
        this.saveSettings();
      }
    }
    this.isTestMode = true;
    const persistentSettings = this._readPersistentSettings();
    try {
      const rawTest = window.localStorage.getItem(TEST_SAVE_STORAGE_KEY);
      if (rawTest) {
        this._hydrateStateFromRaw(rawTest, persistentSettings || this.state.settings);
      } else {
        const fresh = createDefaultState();
        fresh.settings = this._sanitizeSettings(persistentSettings || this.state.settings);
        fresh.gold = 50000;
        this.state = fresh;
      }
    } catch (_e) {
      const fresh = createDefaultState();
      fresh.settings = this._sanitizeSettings(persistentSettings || this.state.settings);
      fresh.gold = 50000;
      this.state = fresh;
    }
    this.sessionMinedOres = {};
    this.save();
    this.emit();
    return this.state;
  }

  exitTestMode() {
    if (!this.isTestMode) return;
    this.save();
    this.isTestMode = false;
    this.sessionMinedOres = {};
    this.load();
    this.emit();
  }

  startNewGame({ seed = null, difficulty = 'normal', playerName = null } = {}) {
    const prevSettings = this._sanitizeSettings(this.state.settings);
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
      fresh.debtMilestoneTotal = 15000;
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
    const keptSettings = this._sanitizeSettings(this.state.settings);
    this.state = createDefaultState();
    this.state.settings = keptSettings;
    this.sessionMinedOres = {};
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
        daysLimit: milestone.daysLimit || 10,
      };
    }
    return milestone;
  }

  isNight() {
    return (this.state.timeOfDaySec || 0) >= DAY_NIGHT_CONFIG.DAY_SEC;
  }

  isSpecialTierOpenToday() {
    const day = this.state.dayNumber || 1;
    return (
      day >= DAY_NIGHT_CONFIG.SPECIAL_INTERVAL_DAYS &&
      day % DAY_NIGHT_CONFIG.SPECIAL_INTERVAL_DAYS === 0 &&
      Boolean(this.state.activeSpecialTier && SPECIAL_TIER_MAP[this.state.activeSpecialTier])
    );
  }

  getSpecialTierConfig() {
    if (!this.isSpecialTierOpenToday()) return null;
    return SPECIAL_TIER_MAP[this.state.activeSpecialTier] || null;
  }

  rollSpecialTierForDay(dayNum) {
    if (dayNum >= DAY_NIGHT_CONFIG.SPECIAL_INTERVAL_DAYS && dayNum % DAY_NIGHT_CONFIG.SPECIAL_INTERVAL_DAYS === 0) {
      const candidates = SPECIAL_TIERS.filter((t) => t.tier !== this.state.lastSpecialTier);
      const pool = candidates.length > 0 ? candidates : SPECIAL_TIERS;
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      this.state.activeSpecialTier = chosen.tier;
      this.state.specialTierDay = dayNum;
      this.state.lastSpecialTier = chosen.tier;
      if (!this.state.exploredMap) this.state.exploredMap = {};
      this.state.exploredMap[chosen.tier] = [];
      return chosen.tier;
    }
    this.state.activeSpecialTier = null;
    this.state.specialTierDay = 0;
    return null;
  }

  getTimePhaseInfo() {
    const t = Math.max(0, Math.min(DAY_NIGHT_CONFIG.TOTAL_SEC - 0.01, this.state.timeOfDaySec || 0));
    const isNight = t >= DAY_NIGHT_CONFIG.DAY_SEC;
    const remSec = isNight
      ? Math.max(0, Math.ceil(DAY_NIGHT_CONFIG.TOTAL_SEC - t))
      : Math.max(0, Math.ceil(DAY_NIGHT_CONFIG.DAY_SEC - t));
    const mins = Math.floor(remSec / 60);
    const secs = remSec % 60;
    const countdownText = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    // Map Day (0..600s) -> 06:00..18:00; Night (600..900s) -> 18:00..06:00
    let gameMinutes = 360;
    if (!isNight) {
      gameMinutes = Math.floor(360 + (t / DAY_NIGHT_CONFIG.DAY_SEC) * 720);
    } else {
      gameMinutes = Math.floor(1080 + ((t - DAY_NIGHT_CONFIG.DAY_SEC) / DAY_NIGHT_CONFIG.NIGHT_SEC) * 720) % 1440;
    }
    const hh = String(Math.floor(gameMinutes / 60)).padStart(2, '0');
    const mm = String(gameMinutes % 60).padStart(2, '0');

    return {
      dayNumber: this.state.dayNumber || 1,
      timeOfDaySec: t,
      isNight,
      phaseRemainingSec: remSec,
      countdownText,
      clockText: `${hh}:${mm}`,
      debtDeadlineDay: this.state.debtDeadlineDay || 3,
      debtExtendedOnce: Boolean(this.state.debtExtendedOnce),
      specialOpen: this.isSpecialTierOpenToday(),
      specialTier: this.getSpecialTierConfig(),
    };
  }

  _processDayChange(events) {
    const prevSpecial = this.state.activeSpecialTier;
    const newDay = this.state.dayNumber;

    // Debt deadline check (only while debt remains > 0)
    if (this.state.debtRemaining > 0 && newDay > (this.state.debtDeadlineDay || 3)) {
      const ms = this.getCurrentDebtMilestone();
      const target = Math.max(1, Number(this.state.debtMilestoneTotal) || ms.amount);
      const paidRatio = (target - this.state.debtRemaining) / target;
      if (paidRatio >= 0.5 && !this.state.debtExtendedOnce) {
        this.state.debtDeadlineDay += 1;
        this.state.debtExtendedOnce = true;
        events.debtExtended = true;
        events.newDeadlineDay = this.state.debtDeadlineDay;
      } else {
        this.state.isBankruptGameOver = true;
        events.gameOver = true;
      }
    }

    // Rotate / close Special Tier on day change
    const openedTier = this.rollSpecialTierForDay(newDay);
    if (prevSpecial && !openedTier) {
      events.specialClosed = prevSpecial;
    }
    if (openedTier) {
      events.specialOpened = SPECIAL_TIER_MAP[openedTier];
    }
  }

  advanceTimeOfDay(dt) {
    if (this.state.isBankruptGameOver) return null;
    const events = {
      turnedNight: false,
      newDay: false,
      debtExtended: false,
      gameOver: false,
      specialOpened: null,
      specialClosed: null,
    };
    const prevNight = this.isNight();
    let nextT = (this.state.timeOfDaySec || 0) + Math.max(0, dt || 0);

    if (nextT >= DAY_NIGHT_CONFIG.TOTAL_SEC) {
      nextT -= DAY_NIGHT_CONFIG.TOTAL_SEC;
      this.state.dayNumber = (this.state.dayNumber || 1) + 1;
      this.state.timeOfDaySec = nextT;
      events.newDay = true;
      this._processDayChange(events);
      this.save();
      this.emit();
      return events;
    }

    this.state.timeOfDaySec = nextT;
    const nowNight = this.isNight();
    if (!prevNight && nowNight) {
      events.turnedNight = true;
      this.save();
      this.emit();
      return events;
    }
    return null;
  }

  sleepInBed() {
    if (this.state.isBankruptGameOver) return { ok: false };
    const prevHp = Number(this.state.hp) || 0;
    const nextHp = Math.min(100, prevHp + DAY_NIGHT_CONFIG.BED_HEAL_HP);
    const healed = Math.max(0, nextHp - prevHp);
    this.state.hp = nextHp;
    this.state.dayNumber = (this.state.dayNumber || 1) + 1;
    this.state.timeOfDaySec = 0;

    const events = {
      ok: true,
      healed,
      newHp: nextHp,
      newDay: true,
      debtExtended: false,
      gameOver: false,
      specialOpened: null,
      specialClosed: null,
    };
    this._processDayChange(events);
    this.save();
    this.emit();
    return events;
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

  setActiveMineTier(tierKey, forceBypass = false) {
    if (typeof tierKey === 'string' && SPECIAL_TIER_MAP[tierKey]) {
      if (!forceBypass && (!this.isSpecialTierOpenToday() || this.state.activeSpecialTier !== tierKey)) {
        return false;
      }
      this.state.activeMineTier = tierKey;
      this.save();
      this.emit();
      return true;
    }
    const tierNum = Number(tierKey);
    if (tierNum >= 1 && tierNum <= 5 && (forceBypass || tierNum <= this.state.unlockedMineTier)) {
      if (forceBypass && tierNum > this.state.unlockedMineTier) {
        this.state.unlockedMineTier = tierNum;
      }
      this.state.activeMineTier = tierNum;
      this.save();
      this.emit();
      return true;
    }
    return false;
  }

  addAllOresCheat(amount = 99) {
    const qty = Math.max(1, Math.floor(Number(amount) || 99));
    if (!this.state.ores) this.state.ores = {};
    for (const o of ORES) {
      this.state.ores[o.id] = (Number(this.state.ores[o.id]) || 0) + qty;
    }
    this.save();
    this.emit();
    return ORES.length;
  }

  addGoldCheat(amount = 1000000) {
    const add = Math.max(0, Math.floor(Number(amount) || 0));
    this.state.gold = (Number(this.state.gold) || 0) + add;
    this.save();
    this.emit();
    return this.state.gold;
  }

  grantFullExplorationGear() {
    if (!this.state.exploration) this.state.exploration = {};
    const ex = this.state.exploration;
    ex.hasLantern = true;
    ex.lanternFuelSec = EXPLORATION_SHOP.LANTERN_MAX_SEC;
    ex.hasCompass = true;
    ex.hasFlashlight = true;
    ex.flashlightEnergy = EXPLORATION_SHOP.FLASHLIGHT_MAX_ENERGY;
    ex.flashlightOn = true;
    ex.oilBottles = (Number(ex.oilBottles) || 0) + 99;
    ex.glowsticks = (Number(ex.glowsticks) || 0) + 99;
    ex.medkits = Math.max(10, Number(ex.medkits) || 0);
    ex.bandages = Math.max(10, Number(ex.bandages) || 0);
    ex.oxygenLevel = 4;
    if (!ex.leftHandItem || ex.leftHandItem === 'none') {
      ex.leftHandItem = this.isUniqueConsumableInHotbar('lantern') ? 'flashlight' : 'lantern';
    }
    this.save();
    this.emit();
    return ex;
  }

  fastForwardDays(days = 1) {
    const count = Math.max(1, Math.floor(Number(days) || 1));
    const events = {
      newDay: true,
      daysAdded: count,
      debtExtended: false,
      gameOver: false,
      newDeadlineDay: this.state.debtDeadlineDay,
      specialOpened: null,
      specialClosed: null,
    };
    for (let i = 0; i < count; i++) {
      this.state.dayNumber = (this.state.dayNumber || 1) + 1;
      this.state.timeOfDaySec = 0;
      const stepEv = {
        newDay: true,
        debtExtended: false,
        gameOver: false,
        specialOpened: null,
        specialClosed: null,
      };
      this._processDayChange(stepEv);
      if (stepEv.debtExtended) {
        events.debtExtended = true;
        events.newDeadlineDay = stepEv.newDeadlineDay;
      }
      if (stepEv.gameOver) events.gameOver = true;
      if (stepEv.specialOpened) events.specialOpened = stepEv.specialOpened;
      if (stepEv.specialClosed) events.specialClosed = stepEv.specialClosed;
    }
    this.save();
    this.emit();
    return events;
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

  rollOreDrops(tierKey, addToBag = false) {
    const tier = getTierConfig(tierKey);
    const isSpecial = Boolean(tier.isSpecial);
    const tierNum = isSpecial ? 4 : Number(tier.tier) || 1;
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

    const specialPool = isSpecial ? ORES.filter((o) => o.specialTier === tier.tier) : [];
    const specialShare = isSpecial ? Math.min(0.24, 0.11 + luckLv * 0.005) : 0;

    const results = [];
    for (let i = 0; i < totalCount; i++) {
      let chosen = null;

      if (isSpecial && specialPool.length > 0 && Math.random() < specialShare) {
        // Weighted pick among this Special Tier's 2 exclusive ores
        const w0 = specialPool[0].rarity === 'mythic' ? 1 : 3;
        const w1 = specialPool[1] ? (specialPool[1].rarity === 'mythic' ? 1 : 3) : 0;
        const pick = Math.random() * (w0 + w1);
        chosen = pick < w0 ? specialPool[0] : specialPool[1] || specialPool[0];
      } else {
        const r = Math.random() * totalW;
        let rarity = 'common';
        if (r < wCommon) rarity = 'common';
        else if (r < wCommon + wUncommon) rarity = 'uncommon';
        else if (r < wCommon + wUncommon + wRare) rarity = 'rare';
        else rarity = 'mythic';

        // Filter normal (non-special) ores available at or below this tier
        let pool = ORES.filter((o) => !o.specialTier && o.rarity === rarity && o.minTier <= tierNum);
        if (pool.length === 0) {
          pool = ORES.filter((o) => !o.specialTier && o.rarity === rarity);
        }
        const weightedPool = [];
        for (const ore of pool) {
          const w = ore.minTier === tierNum ? 3 : 2;
          for (let k = 0; k < w; k++) weightedPool.push(ore);
        }
        chosen = weightedPool[Math.floor(Math.random() * weightedPool.length)];
      }

      if (addToBag && chosen) {
        this.state.ores[chosen.id] = (this.state.ores[chosen.id] || 0) + 1;
        this.sessionMinedOres[chosen.id] = (this.sessionMinedOres[chosen.id] || 0) + 1;
      }
      if (chosen) results.push(chosen);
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
    this._syncActiveHandFromHotbar();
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
    this._removeUniqueConsumableFromHotbar('lantern');
    ex.leftHandItem = 'lantern';
    this._syncActiveHandFromHotbar();
    this.save();
    this.emit();
    return { ok: true };
  }

  buyCompass() {
    const ex = this.state.exploration;
    if (ex.hasCompass) return { ok: false, reason: 'Bạn đã sở hữu La Bàn rồi!' };
    if (this.state.gold < EXPLORATION_SHOP.COMPASS_COST) {
      return { ok: false, reason: `Cần ${EXPLORATION_SHOP.COMPASS_COST.toLocaleString()} Vàng!` };
    }
    this.state.gold -= EXPLORATION_SHOP.COMPASS_COST;
    ex.hasCompass = true;
    this._removeUniqueConsumableFromHotbar('compass');
    ex.leftHandItem = 'compass';
    this._syncActiveHandFromHotbar();
    this.save();
    this.emit();
    return { ok: true };
  }

  buyFlashlight() {
    const ex = this.state.exploration;
    if (ex.hasFlashlight) return { ok: false, reason: 'Bạn đã sở hữu Đèn Pin Quay Tay rồi!' };
    if (this.state.gold < EXPLORATION_SHOP.FLASHLIGHT_COST) {
      return { ok: false, reason: `Cần ${EXPLORATION_SHOP.FLASHLIGHT_COST.toLocaleString()} Vàng!` };
    }
    this.state.gold -= EXPLORATION_SHOP.FLASHLIGHT_COST;
    ex.hasFlashlight = true;
    ex.flashlightEnergy = EXPLORATION_SHOP.FLASHLIGHT_MAX_ENERGY;
    ex.flashlightOn = true;
    this._removeUniqueConsumableFromHotbar('flashlight');
    ex.leftHandItem = 'flashlight';
    this._syncActiveHandFromHotbar();
    this.save();
    this.emit();
    return { ok: true };
  }

  toggleFlashlight(forceState = null) {
    const ex = this.state.exploration;
    if (!ex.hasFlashlight) return { ok: false, reason: 'Bạn chưa có Đèn Pin Quay Tay!' };
    const next = typeof forceState === 'boolean' ? forceState : !ex.flashlightOn;
    if (next && (ex.flashlightEnergy || 0) <= 0.1) {
      ex.flashlightOn = false;
      this.save();
      this.emit();
      return { ok: false, noEnergy: true, reason: 'Đèn pin hết năng lượng! Hãy giữ nút Dùng Đồ để quay tay nạp điện.' };
    }
    ex.flashlightOn = next;
    this.save();
    this.emit();
    return { ok: true, on: ex.flashlightOn };
  }

  buyOilRefill() {
    const ex = this.state.exploration;
    if (!ex.hasLantern) return { ok: false, reason: 'Hãy mua Đèn Dầu trước!' };
    if (ex.lanternFuelSec >= EXPLORATION_SHOP.LANTERN_MAX_SEC - 1) {
      return { ok: false, reason: 'Đèn Dầu đã đầy bình (2 phút 30 giây)!' };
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
      this.state.hotbar[this.state.activeSlot] = null;
      this._syncActiveHandFromHotbar();
    } else {
      if ((ex.oilBottles || 0) <= 0) return { ok: false, reason: 'Không có chai dầu trong balo!' };
      ex.oilBottles -= 1;
    }
    ex.lanternFuelSec = Math.min(EXPLORATION_SHOP.LANTERN_MAX_SEC, ex.lanternFuelSec + EXPLORATION_SHOP.OIL_REFILL_ADD_SEC);
    this.save();
    this.emit();
    return { ok: true, fuel: ex.lanternFuelSec };
  }

  setHp(nextHp, shouldSave = false) {
    const clamped = Math.max(0, Math.min(100, Number(nextHp) || 0));
    this.state.hp = clamped;
    if (shouldSave) this.save();
  }

  buyMedkit() {
    const ex = this.state.exploration;
    const cost = EXPLORATION_SHOP.MEDKIT_COST;
    if (this.state.gold < cost) return { ok: false, reason: `Cần ${cost.toLocaleString()} Vàng!` };
    this.state.gold -= cost;
    ex.medkits = (ex.medkits || 0) + 1;
    this.save();
    this.emit();
    return { ok: true, count: ex.medkits };
  }

  consumeMedkit(fromHand = false) {
    const ex = this.state.exploration;
    if (fromHand) {
      if (this.state.heldTool !== 'consumable' || this.state.heldConsumableId !== 'medkit') {
        return { ok: false, reason: 'Không cầm Bộ Sơ Cứu trên tay!' };
      }
      this.state.hotbar[this.state.activeSlot] = null;
      this._syncActiveHandFromHotbar();
    } else {
      if ((ex.medkits || 0) <= 0) return { ok: false, reason: 'Hết Bộ Sơ Cứu trong Balo!' };
      ex.medkits -= 1;
    }
    this.save();
    this.emit();
    return { ok: true, healAmount: EXPLORATION_SHOP.MEDKIT_HEAL_AMOUNT };
  }

  buyBandage() {
    const ex = this.state.exploration;
    const cost = EXPLORATION_SHOP.BANDAGE_COST;
    if (this.state.gold < cost) return { ok: false, reason: `Cần ${cost.toLocaleString()} Vàng!` };
    this.state.gold -= cost;
    ex.bandages = (ex.bandages || 0) + 1;
    this.save();
    this.emit();
    return { ok: true, count: ex.bandages };
  }

  consumeBandage() {
    const ex = this.state.exploration;
    if ((ex.bandages || 0) <= 0) return { ok: false, reason: 'Hết Băng Gạc trong Balo!' };
    ex.bandages -= 1;
    this.save();
    this.emit();
    return { ok: true, healAmount: EXPLORATION_SHOP.BANDAGE_HEAL_AMOUNT, remaining: ex.bandages };
  }

  buyGlowstick() {
    const ex = this.state.exploration;
    const cost = this.getGlowstickCost();
    if (this.state.gold < cost) return { ok: false, reason: `Cần ${cost.toLocaleString()} Vàng!` };
    this.state.gold -= cost;
    ex.glowsticks += 1;
    ex.glowstickBuyCount += 1;
    if ((!ex.hasLantern && !ex.hasFlashlight && !ex.hasCompass) || ex.leftHandItem === 'none') {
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

  _pickDefaultLeftHandItem() {
    const ex = this.state.exploration;
    if (ex.hasLantern && !this.isUniqueConsumableInHotbar('lantern')) return 'lantern';
    if (ex.hasFlashlight && !this.isUniqueConsumableInHotbar('flashlight')) return 'flashlight';
    if (ex.hasCompass && !this.isUniqueConsumableInHotbar('compass')) return 'compass';
    if ((ex.glowsticks || 0) > 0) return 'glowstick';
    return 'none';
  }

  equipLanternLeftHand() {
    const ex = this.state.exploration;
    if (!ex.hasLantern) return false;
    this._removeUniqueConsumableFromHotbar('lantern');
    ex.leftHandItem = 'lantern';
    this._syncActiveHandFromHotbar();
    this.save();
    this.emit();
    return true;
  }

  equipFlashlightLeftHand() {
    const ex = this.state.exploration;
    if (!ex.hasFlashlight) return false;
    this._removeUniqueConsumableFromHotbar('flashlight');
    ex.leftHandItem = 'flashlight';
    this._syncActiveHandFromHotbar();
    this.save();
    this.emit();
    return true;
  }

  equipCompassLeftHand() {
    const ex = this.state.exploration;
    if (!ex.hasCompass) return false;
    this._removeUniqueConsumableFromHotbar('compass');
    ex.leftHandItem = 'compass';
    this._syncActiveHandFromHotbar();
    this.save();
    this.emit();
    return true;
  }

  cycleLeftHandItem() {
    const ex = this.state.exploration;
    const opts = [];
    if (ex.hasLantern) opts.push('lantern');
    if (ex.hasFlashlight) opts.push('flashlight');
    if (ex.hasCompass) opts.push('compass');
    if (ex.glowsticks > 0) opts.push('glowstick');
    if (opts.length === 0) {
      ex.leftHandItem = 'none';
      this.save();
      this.emit();
      return 'none';
    }
    const idx = opts.indexOf(ex.leftHandItem);
    const next = idx === -1 ? opts[0] : opts[(idx + 1) % opts.length];
    if (next === 'lantern' || next === 'flashlight' || next === 'compass') {
      // Unique exploration items move out of Right-Hand Hotbar when moved to Left Hand
      this._removeUniqueConsumableFromHotbar(next);
    }
    ex.leftHandItem = next;
    this._syncActiveHandFromHotbar();
    this.save();
    this.emit();
    return ex.leftHandItem;
  }

  consumeActiveRightGlowstick() {
    const slot = this.state.hotbar?.[this.state.activeSlot];
    if (!slot || slot.kind !== 'consumable' || slot.consumableId !== 'glowstick') return false;
    this.state.hotbar[this.state.activeSlot] = null;
    this._syncActiveHandFromHotbar();
    this.save();
    this.emit();
    return true;
  }

  consumeGlowstick() {
    const ex = this.state.exploration;
    if (ex.glowsticks <= 0) return false;
    ex.glowsticks -= 1;
    if (ex.glowsticks <= 0 && ex.leftHandItem === 'glowstick') {
      ex.leftHandItem = this._pickDefaultLeftHandItem();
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
      this._removeWeaponFromHotbar(item.id);
      if (this.state.equippedItemId === item.id) {
        this.state.equippedItemId = null;
      }
      this._syncActiveHandFromHotbar();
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
    this._removeWeaponFromHotbar(item.id);
    if (this.state.equippedItemId === item.id) {
      this.state.equippedItemId = null;
    }
    this._syncActiveHandFromHotbar();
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
        const nextMs = this.getCurrentDebtMilestone();
        this.state.debtRemaining = nextMs.amount;
        this.state.debtMilestoneTotal = nextMs.amount;
        this.state.debtDeadlineDay = (this.state.dayNumber || 1) + (nextMs.daysLimit || 10);
        this.state.debtExtendedOnce = false;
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
    this._removeWeaponFromHotbar(picked.id);
    if (this.state.equippedItemId === picked.id) {
      this.state.equippedItemId = null;
    }
    this._syncActiveHandFromHotbar();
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

  // ============ 4-SLOT HOTBAR & HAND EXCLUSIVITY ============
  _migrateAndSanitizeHotbar(rawHotbar) {
    const ex = this.state.exploration || {};
    const tools = this.state.tools || { hasPickaxe: true, hasHammer: true };
    const clean = [null, null, null, null];

    if (Array.isArray(rawHotbar) && rawHotbar.length === 4) {
      const seenUnique = new Set();
      let seenPickaxe = false;
      let seenHammer = false;
      for (let i = 0; i < 4; i++) {
        const s = rawHotbar[i];
        if (!s || typeof s !== 'object') continue;
        if (s.kind === 'pickaxe' && tools.hasPickaxe && !seenPickaxe) {
          clean[i] = { kind: 'pickaxe' };
          seenPickaxe = true;
        } else if (s.kind === 'hammer' && tools.hasHammer && !seenHammer) {
          clean[i] = { kind: 'hammer' };
          seenHammer = true;
        } else if (s.kind === 'weapon' && s.itemId) {
          const exists = this.state.inventory.some((it) => it.id === s.itemId && !it.isScrap);
          if (exists) clean[i] = { kind: 'weapon', itemId: s.itemId };
        } else if (s.kind === 'ore' && s.oreId && ORE_MAP[s.oreId]) {
          clean[i] = { kind: 'ore', oreId: s.oreId };
        } else if (s.kind === 'consumable' && s.consumableId) {
          if (s.consumableId === 'lantern' && ex.hasLantern && !seenUnique.has('lantern')) {
            clean[i] = { kind: 'consumable', consumableId: 'lantern' };
            seenUnique.add('lantern');
          } else if (s.consumableId === 'flashlight' && ex.hasFlashlight && !seenUnique.has('flashlight')) {
            clean[i] = { kind: 'consumable', consumableId: 'flashlight' };
            seenUnique.add('flashlight');
          } else if (s.consumableId === 'compass' && ex.hasCompass && !seenUnique.has('compass')) {
            clean[i] = { kind: 'consumable', consumableId: 'compass' };
            seenUnique.add('compass');
          } else if (s.consumableId === 'glowstick' || s.consumableId === 'oil_bottle' || s.consumableId === 'medkit') {
            clean[i] = { kind: 'consumable', consumableId: s.consumableId };
          }
        }
      }
    } else {
      if (tools.hasPickaxe) clean[0] = { kind: 'pickaxe' };
      if (tools.hasHammer) clean[1] = { kind: 'hammer' };
      if (this.state.equippedItemId && this.state.inventory.some((it) => it.id === this.state.equippedItemId && !it.isScrap)) {
        clean[2] = { kind: 'weapon', itemId: this.state.equippedItemId };
      }
      if (this.state.heldTool === 'ore' && this.state.heldOreId && ORE_MAP[this.state.heldOreId]) {
        clean[3] = { kind: 'ore', oreId: this.state.heldOreId };
        this.state.activeSlot = 3;
      } else if (this.state.heldTool === 'consumable' && this.state.heldConsumableId) {
        clean[3] = { kind: 'consumable', consumableId: this.state.heldConsumableId };
        this.state.activeSlot = 3;
      } else if (this.state.heldTool === 'hammer' && clean[1]) {
        this.state.activeSlot = 1;
      } else if (this.state.heldTool === 'weapon' && clean[2]) {
        this.state.activeSlot = 2;
      }
    }

    this.state.hotbar = clean;
    if (
      (ex.leftHandItem === 'lantern' && (!ex.hasLantern || this.isUniqueConsumableInHotbar('lantern'))) ||
      (ex.leftHandItem === 'flashlight' && (!ex.hasFlashlight || this.isUniqueConsumableInHotbar('flashlight'))) ||
      (ex.leftHandItem === 'compass' && (!ex.hasCompass || this.isUniqueConsumableInHotbar('compass'))) ||
      (ex.leftHandItem === 'glowstick' && (ex.glowsticks || 0) <= 0)
    ) {
      ex.leftHandItem = this._pickDefaultLeftHandItem();
    }
  }

  isUniqueConsumableInHotbar(consumableId) {
    return Array.isArray(this.state.hotbar) && this.state.hotbar.some((s) => s && s.kind === 'consumable' && s.consumableId === consumableId);
  }

  isLanternInHotbar() {
    return this.isUniqueConsumableInHotbar('lantern');
  }

  isToolInHotbar(kind) {
    return Array.isArray(this.state.hotbar) && this.state.hotbar.some((s) => s && s.kind === kind);
  }

  _removeUniqueConsumableFromHotbar(consumableId) {
    if (!Array.isArray(this.state.hotbar)) return;
    for (let i = 0; i < 4; i++) {
      const s = this.state.hotbar[i];
      if (s && s.kind === 'consumable' && s.consumableId === consumableId) {
        this.state.hotbar[i] = null;
      }
    }
  }

  _removeLanternFromHotbar() {
    this._removeUniqueConsumableFromHotbar('lantern');
  }

  _removeWeaponFromHotbar(itemId) {
    if (!Array.isArray(this.state.hotbar) || !itemId) return;
    for (let i = 0; i < 4; i++) {
      const s = this.state.hotbar[i];
      if (s && s.kind === 'weapon' && s.itemId === itemId) {
        this.state.hotbar[i] = null;
      }
    }
  }

  _syncActiveHandFromHotbar() {
    if (!Array.isArray(this.state.hotbar) || this.state.hotbar.length !== 4) {
      this.state.hotbar = [null, null, null, null];
    }
    const idx = Math.max(0, Math.min(3, Number(this.state.activeSlot) || 0));
    this.state.activeSlot = idx;
    const slot = this.state.hotbar[idx] || null;
    this.state.heldOreId = null;
    this.state.heldConsumableId = null;

    if (!slot) {
      this.state.heldTool = 'none';
      return;
    }
    if (slot.kind === 'pickaxe') {
      this.state.heldTool = 'pickaxe';
    } else if (slot.kind === 'hammer') {
      this.state.heldTool = 'hammer';
    } else if (slot.kind === 'weapon') {
      const item = this.state.inventory.find((i) => i.id === slot.itemId && !i.isScrap);
      if (!item) {
        this.state.hotbar[idx] = null;
        this.state.heldTool = 'none';
      } else {
        this.state.equippedItemId = item.id;
        this.state.heldTool = 'weapon';
      }
    } else if (slot.kind === 'ore') {
      if (!ORE_MAP[slot.oreId]) {
        this.state.hotbar[idx] = null;
        this.state.heldTool = 'none';
      } else {
        this.state.heldTool = 'ore';
        this.state.heldOreId = slot.oreId;
      }
    } else if (slot.kind === 'consumable') {
      if (
        (slot.consumableId === 'lantern' && !this.state.exploration.hasLantern) ||
        (slot.consumableId === 'flashlight' && !this.state.exploration.hasFlashlight) ||
        (slot.consumableId === 'compass' && !this.state.exploration.hasCompass)
      ) {
        this.state.hotbar[idx] = null;
        this.state.heldTool = 'none';
      } else {
        this.state.heldTool = 'consumable';
        this.state.heldConsumableId = slot.consumableId;
      }
    } else {
      this.state.heldTool = 'none';
    }
  }

  selectHotbarSlot(index) {
    const idx = Math.max(0, Math.min(3, Math.floor(Number(index) || 0)));
    this.state.activeSlot = idx;
    this._syncActiveHandFromHotbar();
    this.save();
    this.emit();
    return this.state.hotbar[idx];
  }

  cycleHotbarSlot(dir = 1) {
    const next = ((this.state.activeSlot || 0) + (dir >= 0 ? 1 : -1) + 4) % 4;
    return this.selectHotbarSlot(next);
  }

  _stowSlotSilently(slotIdx) {
    const slot = this.state.hotbar?.[slotIdx];
    if (!slot) return null;
    this.state.hotbar[slotIdx] = null;
    if (slot.kind === 'pickaxe') {
      this.state.tools.hasPickaxe = true;
      return { kind: 'pickaxe', label: 'Cuốc Đào' };
    }
    if (slot.kind === 'hammer') {
      this.state.tools.hasHammer = true;
      return { kind: 'hammer', label: 'Búa Rèn' };
    }
    if (slot.kind === 'ore' && slot.oreId) {
      this.state.ores[slot.oreId] = (this.state.ores[slot.oreId] || 0) + 1;
      this.sessionMinedOres[slot.oreId] = (this.sessionMinedOres[slot.oreId] || 0) + 1;
      return { kind: 'ore', oreId: slot.oreId, label: ORE_MAP[slot.oreId]?.name || slot.oreId };
    }
    if (slot.kind === 'consumable' && slot.consumableId) {
      const cId = slot.consumableId;
      const labels = {
        lantern: 'Đèn Dầu',
        flashlight: 'Đèn Pin Quay Tay',
        compass: 'La Bàn',
        glowstick: 'Gậy Sáng',
        oil_bottle: 'Chai Dầu Lửa',
        medkit: 'Bộ Sơ Cứu',
      };
      if (cId === 'glowstick') {
        this.state.exploration.glowsticks = (this.state.exploration.glowsticks || 0) + 1;
      } else if (cId === 'oil_bottle') {
        this.state.exploration.oilBottles = (this.state.exploration.oilBottles || 0) + 1;
      } else if (cId === 'medkit') {
        this.state.exploration.medkits = (this.state.exploration.medkits || 0) + 1;
      } else if (cId === 'lantern') {
        this.state.exploration.hasLantern = true;
      } else if (cId === 'flashlight') {
        this.state.exploration.hasFlashlight = true;
      } else if (cId === 'compass') {
        this.state.exploration.hasCompass = true;
      }
      return { kind: 'consumable', consumableId: cId, label: labels[cId] || 'Vật phẩm' };
    }
    if (slot.kind === 'weapon' && slot.itemId) {
      const item = this.state.inventory.find((i) => i.id === slot.itemId);
      return { kind: 'weapon', itemId: slot.itemId, label: item?.name || 'Trang bị' };
    }
    return null;
  }

  _placeEntryIntoHotbar(entry, preferredSlot = this.state.activeSlot) {
    if (!entry) return this.state.activeSlot;
    const ex = this.state.exploration;

    // Enforce uniqueness for unique tools, weapons (by id), and unique exploration tools
    if (entry.kind === 'pickaxe' || entry.kind === 'hammer') {
      for (let i = 0; i < 4; i++) {
        if (this.state.hotbar[i]?.kind === entry.kind) {
          this.state.hotbar[i] = null;
        }
      }
    } else if (entry.kind === 'weapon' && entry.itemId) {
      this._removeWeaponFromHotbar(entry.itemId);
    } else if (
      entry.kind === 'consumable' &&
      (entry.consumableId === 'lantern' || entry.consumableId === 'flashlight' || entry.consumableId === 'compass')
    ) {
      this._removeUniqueConsumableFromHotbar(entry.consumableId);
      if (ex.leftHandItem === entry.consumableId) {
        ex.leftHandItem = this._pickDefaultLeftHandItem();
        if (ex.leftHandItem === entry.consumableId) ex.leftHandItem = 'none';
      }
    }

    const pref = Math.max(0, Math.min(3, Number(preferredSlot) || 0));
    let targetIdx = -1;
    if (!this.state.hotbar[pref]) {
      targetIdx = pref;
    } else {
      targetIdx = this.state.hotbar.findIndex((s) => s === null);
    }
    if (targetIdx === -1) {
      this._stowSlotSilently(pref);
      targetIdx = pref;
    }

    this.state.hotbar[targetIdx] = entry;
    this.state.activeSlot = targetIdx;
    this._syncActiveHandFromHotbar();
    return targetIdx;
  }

  isHoldingStowableItem() {
    return Boolean(this.state.hotbar?.[this.state.activeSlot]);
  }

  isHoldingThrowableItem() {
    return Boolean(this.state.hotbar?.[this.state.activeSlot]);
  }

  storeHeldToBag() {
    const stowed = this._stowSlotSilently(this.state.activeSlot);
    if (!stowed) return { ok: false };
    this._syncActiveHandFromHotbar();
    this.save();
    this.emit();
    return { ok: true, ...stowed };
  }

  pickUpWorldDrop(drop) {
    if (!drop) return { ok: false };
    const pref = this.state.activeSlot;
    const willAutoStow = Boolean(this.state.hotbar[pref]) && this.state.hotbar.every((s) => s !== null);
    const autoStowedPreview = willAutoStow ? this.state.hotbar[pref] : null;

    if (drop.kind === 'pickaxe') {
      this.state.tools.hasPickaxe = true;
      this._placeEntryIntoHotbar({ kind: 'pickaxe' }, pref);
      this.save();
      this.emit();
      return { ok: true, kind: 'pickaxe', label: 'Cuốc Đào', autoStowed: autoStowedPreview };
    }
    if (drop.kind === 'hammer') {
      this.state.tools.hasHammer = true;
      this._placeEntryIntoHotbar({ kind: 'hammer' }, pref);
      this.save();
      this.emit();
      return { ok: true, kind: 'hammer', label: 'Búa Rèn', autoStowed: autoStowedPreview };
    }
    if (drop.kind === 'ore' && drop.oreId && ORE_MAP[drop.oreId]) {
      this._placeEntryIntoHotbar({ kind: 'ore', oreId: drop.oreId }, pref);
      this.save();
      this.emit();
      return { ok: true, kind: 'ore', label: ORE_MAP[drop.oreId].name, ore: ORE_MAP[drop.oreId], autoStowed: autoStowedPreview };
    }
    if (drop.kind === 'consumable' && drop.consumableId) {
      if (drop.consumableId === 'lantern') {
        this.state.exploration.hasLantern = true;
      } else if (drop.consumableId === 'flashlight') {
        this.state.exploration.hasFlashlight = true;
      } else if (drop.consumableId === 'compass') {
        this.state.exploration.hasCompass = true;
      }
      this._placeEntryIntoHotbar({ kind: 'consumable', consumableId: drop.consumableId }, pref);
      this.save();
      this.emit();
      const labels = {
        lantern: 'Đèn Dầu',
        flashlight: 'Đèn Pin Quay Tay',
        compass: 'La Bàn',
        glowstick: 'Gậy Sáng',
        oil_bottle: 'Chai Dầu Lửa',
        medkit: 'Bộ Sơ Cứu',
      };
      return { ok: true, kind: 'consumable', label: labels[drop.consumableId] || 'Vật phẩm', autoStowed: autoStowedPreview };
    }
    if (drop.kind === 'weapon' && drop.itemData) {
      const item = drop.itemData;
      if (!this.state.inventory.some((i) => i.id === item.id)) {
        this.state.inventory.unshift(item);
      }
      this._placeEntryIntoHotbar({ kind: 'weapon', itemId: item.id }, pref);
      this.save();
      this.emit();
      return { ok: true, kind: 'weapon', label: item.name, autoStowed: autoStowedPreview };
    }
    return { ok: false };
  }

  equipToolFromBag(toolKind) {
    if (toolKind === 'pickaxe') {
      if (!this.state.tools.hasPickaxe) return { ok: false, reason: 'Cuốc Đào đang rơi ngoài đất!' };
      this._placeEntryIntoHotbar({ kind: 'pickaxe' }, this.state.activeSlot);
      this.save();
      this.emit();
      return { ok: true, label: 'Cuốc Đào' };
    }
    if (toolKind === 'hammer') {
      if (!this.state.tools.hasHammer) return { ok: false, reason: 'Búa Rèn đang rơi ngoài đất!' };
      this._placeEntryIntoHotbar({ kind: 'hammer' }, this.state.activeSlot);
      this.save();
      this.emit();
      return { ok: true, label: 'Búa Rèn' };
    }
    return { ok: false, reason: 'Công cụ không hợp lệ!' };
  }

  reclaimMissingTool(toolKind) {
    if (toolKind === 'pickaxe') {
      this.state.tools.hasPickaxe = true;
      this._placeEntryIntoHotbar({ kind: 'pickaxe' }, this.state.activeSlot);
      this.save();
      this.emit();
      return { ok: true, label: 'Cuốc Đào' };
    }
    if (toolKind === 'hammer') {
      this.state.tools.hasHammer = true;
      this._placeEntryIntoHotbar({ kind: 'hammer' }, this.state.activeSlot);
      this.save();
      this.emit();
      return { ok: true, label: 'Búa Rèn' };
    }
    return { ok: false };
  }

  equipOreFromBag(oreId) {
    if ((this.state.ores[oreId] || 0) <= 0) {
      return { ok: false, reason: 'Không còn quặng này trong Balo!' };
    }
    this.state.ores[oreId] -= 1;
    this._placeEntryIntoHotbar({ kind: 'ore', oreId }, this.state.activeSlot);
    this.save();
    this.emit();
    const ore = ORE_MAP[oreId] || { id: oreId, name: oreId };
    return { ok: true, ore, label: ore.name };
  }

  equipConsumableFromBag(consumableId) {
    const ex = this.state.exploration;
    const labels = {
      lantern: 'Đèn Dầu',
      flashlight: 'Đèn Pin Quay Tay',
      compass: 'La Bàn',
      glowstick: 'Gậy Sáng',
      oil_bottle: 'Chai Dầu Lửa',
      medkit: 'Bộ Sơ Cứu',
    };
    if (consumableId === 'lantern') {
      if (!ex.hasLantern) return { ok: false, reason: 'Bạn chưa sở hữu Đèn Dầu!' };
      this._placeEntryIntoHotbar({ kind: 'consumable', consumableId: 'lantern' }, this.state.activeSlot);
    } else if (consumableId === 'flashlight') {
      if (!ex.hasFlashlight) return { ok: false, reason: 'Bạn chưa sở hữu Đèn Pin Quay Tay!' };
      this._placeEntryIntoHotbar({ kind: 'consumable', consumableId: 'flashlight' }, this.state.activeSlot);
    } else if (consumableId === 'compass') {
      if (!ex.hasCompass) return { ok: false, reason: 'Bạn chưa sở hữu La Bàn!' };
      this._placeEntryIntoHotbar({ kind: 'consumable', consumableId: 'compass' }, this.state.activeSlot);
    } else if (consumableId === 'glowstick') {
      if ((ex.glowsticks || 0) <= 0) return { ok: false, reason: 'Hết Gậy Phát Sáng!' };
      ex.glowsticks -= 1;
      if (ex.glowsticks <= 0 && ex.leftHandItem === 'glowstick') {
        ex.leftHandItem = this._pickDefaultLeftHandItem();
      }
      this._placeEntryIntoHotbar({ kind: 'consumable', consumableId: 'glowstick' }, this.state.activeSlot);
    } else if (consumableId === 'oil_bottle') {
      if ((ex.oilBottles || 0) <= 0) return { ok: false, reason: 'Hết Chai Dầu Lửa!' };
      ex.oilBottles -= 1;
      this._placeEntryIntoHotbar({ kind: 'consumable', consumableId: 'oil_bottle' }, this.state.activeSlot);
    } else if (consumableId === 'medkit') {
      if ((ex.medkits || 0) <= 0) return { ok: false, reason: 'Hết Bộ Sơ Cứu!' };
      ex.medkits -= 1;
      this._placeEntryIntoHotbar({ kind: 'consumable', consumableId: 'medkit' }, this.state.activeSlot);
    } else {
      return { ok: false, reason: 'Vật phẩm không hợp lệ!' };
    }
    this.save();
    this.emit();
    return { ok: true, consumableId, label: labels[consumableId] || 'Vật phẩm' };
  }

  consumeHeldForThrow() {
    const idx = this.state.activeSlot;
    const slot = this.state.hotbar?.[idx];
    if (!slot) return null;
    this.state.hotbar[idx] = null;

    if (slot.kind === 'pickaxe') {
      this.state.tools.hasPickaxe = false;
      this._syncActiveHandFromHotbar();
      this.save();
      this.emit();
      return { kind: 'pickaxe', label: 'Cuốc Đào' };
    }
    if (slot.kind === 'hammer') {
      this.state.tools.hasHammer = false;
      this._syncActiveHandFromHotbar();
      this.save();
      this.emit();
      return { kind: 'hammer', label: 'Búa Rèn' };
    }
    if (slot.kind === 'ore' && slot.oreId) {
      this._syncActiveHandFromHotbar();
      this.save();
      this.emit();
      return { kind: 'ore', oreId: slot.oreId, label: ORE_MAP[slot.oreId]?.name || slot.oreId };
    }
    if (slot.kind === 'consumable' && slot.consumableId) {
      const cId = slot.consumableId;
      if (cId === 'lantern') {
        this.state.exploration.hasLantern = false;
        if (this.state.exploration.leftHandItem === 'lantern') {
          this.state.exploration.leftHandItem = this._pickDefaultLeftHandItem();
        }
      } else if (cId === 'flashlight') {
        this.state.exploration.hasFlashlight = false;
        this.state.exploration.flashlightOn = false;
        if (this.state.exploration.leftHandItem === 'flashlight') {
          this.state.exploration.leftHandItem = this._pickDefaultLeftHandItem();
        }
      } else if (cId === 'compass') {
        this.state.exploration.hasCompass = false;
        if (this.state.exploration.leftHandItem === 'compass') {
          this.state.exploration.leftHandItem = this._pickDefaultLeftHandItem();
        }
      }
      this._syncActiveHandFromHotbar();
      this.save();
      this.emit();
      const labels = {
        lantern: 'Đèn Dầu',
        flashlight: 'Đèn Pin Quay Tay',
        compass: 'La Bàn',
        glowstick: 'Gậy Sáng',
        oil_bottle: 'Chai Dầu Lửa',
        medkit: 'Bộ Sơ Cứu',
      };
      return { kind: 'consumable', consumableId: cId, label: labels[cId] || 'Vật phẩm' };
    }
    if (slot.kind === 'weapon' && slot.itemId) {
      const wIdx = this.state.inventory.findIndex((i) => i.id === slot.itemId);
      if (wIdx !== -1) {
        const [itemData] = this.state.inventory.splice(wIdx, 1);
        this.state.equippedItemId = this.state.inventory.find((i) => !i.isScrap)?.id || null;
        this._syncActiveHandFromHotbar();
        this.save();
        this.emit();
        return { kind: 'weapon', itemData, label: itemData.name };
      }
    }
    this._syncActiveHandFromHotbar();
    this.save();
    this.emit();
    return null;
  }

  equipItem(itemId) {
    const item = this.state.inventory.find((i) => i.id === itemId);
    if (!item || item.isScrap) return false;
    this._placeEntryIntoHotbar({ kind: 'weapon', itemId: item.id }, this.state.activeSlot);
    this.save();
    this.emit();
    return true;
  }

  cycleHeldTool() {
    this.cycleHotbarSlot(1);
    return this.state.heldTool;
  }

  applyDeathOrePenalty(ratio = 0.5) {
    const entries = Object.entries(this.state.ores || {})
      .filter(([, count]) => (Number(count) || 0) > 0)
      .map(([id, count]) => ({ id, count: Number(count) || 0 }));

    const totalBefore = entries.reduce((sum, e) => sum + e.count, 0);
    if (totalBefore <= 0) {
      return { lost: [], totalLost: 0, totalBefore: 0 };
    }

    const targetLoss = Math.floor(totalBefore * Math.max(0, Math.min(1, ratio)));
    const lostMap = new Map();
    let lostCount = 0;

    for (const e of entries) {
      const baseCut = Math.min(e.count, Math.floor(e.count * ratio));
      if (baseCut > 0) {
        this.state.ores[e.id] = e.count - baseCut;
        lostMap.set(e.id, baseCut);
        lostCount += baseCut;
      }
    }

    if (lostCount < targetLoss) {
      const remainders = entries
        .map((e) => ({ id: e.id, rem: this.state.ores[e.id] || 0 }))
        .filter((e) => e.rem > 0)
        .sort((a, b) => b.rem - a.rem);
      for (const r of remainders) {
        if (lostCount >= targetLoss) break;
        this.state.ores[r.id] -= 1;
        lostMap.set(r.id, (lostMap.get(r.id) || 0) + 1);
        lostCount += 1;
      }
    }

    const lost = Array.from(lostMap.entries()).map(([oreId, count]) => ({
      oreId,
      count,
      ore: ORE_MAP[oreId] || { id: oreId, name: oreId },
    }));

    this.sessionMinedOres = {};
    this.save();
    this.emit();
    return { lost, totalLost: lostCount, totalBefore };
  }
}

export const gameState = new GameStateManager();
