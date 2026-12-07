export const RARITIES = {
  common: {
    id: 'common',
    label: 'Phổ Thông',
    color: '#D1D5DB',
    bg: 'rgba(209, 213, 219, 0.16)',
    border: 'rgba(209, 213, 219, 0.45)',
    powerMul: 1.0,
  },
  uncommon: {
    id: 'uncommon',
    label: 'Khá',
    color: '#34D399',
    bg: 'rgba(52, 211, 153, 0.16)',
    border: 'rgba(52, 211, 153, 0.5)',
    powerMul: 1.65,
  },
  rare: {
    id: 'rare',
    label: 'Hiếm',
    color: '#60A5FA',
    bg: 'rgba(96, 165, 250, 0.18)',
    border: 'rgba(96, 165, 250, 0.55)',
    powerMul: 2.8,
  },
  mythic: {
    id: 'mythic',
    label: 'Thần Thoại',
    color: '#E879F9',
    bg: 'rgba(232, 121, 249, 0.2)',
    border: 'rgba(232, 121, 249, 0.65)',
    powerMul: 5.2,
  },
};

export const ORES = [
  // Phổ Thông (50-60%)
  { id: 'than_da', name: 'Than đá', rarity: 'common', color: '#2E2E34', emissive: '#000000', power: 1.0, baseValue: 8, minTier: 1 },
  { id: 'dong', name: 'Đồng', rarity: 'common', color: '#D97742', emissive: '#3B1808', power: 1.15, baseValue: 12, minTier: 1 },
  { id: 'thiec', name: 'Thiếc', rarity: 'common', color: '#9CA3AF', emissive: '#111827', power: 1.1, baseValue: 11, minTier: 1 },
  { id: 'sat_non', name: 'Sắt non', rarity: 'common', color: '#71717A', emissive: '#18181B', power: 1.25, baseValue: 15, minTier: 1 },
  { id: 'da_voi', name: 'Đá vôi', rarity: 'common', color: '#D6D3C9', emissive: '#1C1917', power: 0.95, baseValue: 9, minTier: 1 },

  // Khá (25-30%)
  { id: 'hematit', name: 'Sắt Hematit', rarity: 'uncommon', color: '#993D3D', emissive: '#3D0F0F', power: 1.55, baseValue: 28, minTier: 1 },
  { id: 'bac', name: 'Bạc', rarity: 'uncommon', color: '#E2E8F0', emissive: '#334155', power: 1.7, baseValue: 36, minTier: 1 },
  { id: 'niken', name: 'Niken', rarity: 'uncommon', color: '#94A3B8', emissive: '#1E293B', power: 1.65, baseValue: 32, minTier: 2 },
  { id: 'thach_anh', name: 'Thạch anh', rarity: 'uncommon', color: '#FDE68A', emissive: '#78350F', power: 1.8, baseValue: 40, minTier: 1 },
  { id: 'titan', name: 'Titan', rarity: 'uncommon', color: '#6EE7B7', emissive: '#064E3B', power: 1.95, baseValue: 48, minTier: 2 },

  // Hiếm (10-15%)
  { id: 'vang', name: 'Vàng', rarity: 'rare', color: '#FBBF24', emissive: '#92400E', power: 2.35, baseValue: 85, minTier: 1 },
  { id: 'vonfram', name: 'Vonfram', rarity: 'rare', color: '#475569', emissive: '#1E3A8A', power: 2.6, baseValue: 105, minTier: 2 },
  { id: 'ngoc_luc_bao', name: 'Ngọc Lục Bảo', rarity: 'rare', color: '#10B981', emissive: '#047857', power: 2.8, baseValue: 130, minTier: 2 },
  { id: 'hong_ngoc', name: 'Hồng Ngọc', rarity: 'rare', color: '#F43F5E', emissive: '#9F1239', power: 3.0, baseValue: 150, minTier: 3 },
  { id: 'bach_kim', name: 'Bạch Kim', rarity: 'rare', color: '#93C5FD', emissive: '#1D4ED8', power: 3.25, baseValue: 180, minTier: 3 },

  // Cực Hiếm / Thần Thoại (1-5%)
  { id: 'kim_cuong', name: 'Kim Cương', rarity: 'mythic', color: '#67E8F9', emissive: '#0E7490', power: 4.2, baseValue: 350, minTier: 1 },
  { id: 'obsidian', name: 'Đá Obsidian', rarity: 'mythic', color: '#4C1D95', emissive: '#2E1065', power: 4.5, baseValue: 420, minTier: 2 },
  { id: 'mithril', name: 'Mithril', rarity: 'mythic', color: '#38BDF8', emissive: '#0369A1', power: 5.0, baseValue: 560, minTier: 3 },
  { id: 'adamantite', name: 'Adamantite', rarity: 'mythic', color: '#EF4444', emissive: '#7F1D1D', power: 5.8, baseValue: 760, minTier: 4 },
  { id: 'orichalcum', name: 'Orichalcum', rarity: 'mythic', color: '#FB923C', emissive: '#9A3412', power: 6.5, baseValue: 980, minTier: 4 },
  { id: 'tinh_the_loi', name: 'Tinh Thể Lõi Trái Đất', rarity: 'mythic', color: '#E879F9', emissive: '#A21CAF', power: 8.0, baseValue: 1500, minTier: 5 },

  // Khoáng Sản Độc Quyền — 4 Tầng Đặc Biệt (chu kỳ 5 ngày)
  { id: 'tinh_the_vang_vong', name: 'Tinh Thể Vang Vọng', rarity: 'rare', color: '#06B6D4', emissive: '#0E7490', power: 3.35, baseValue: 210, minTier: 1, specialTier: 'deep_dark' },
  { id: 'quang_hac_am', name: 'Quặng Hắc Ám', rarity: 'mythic', color: '#1E293B', emissive: '#0891B2', power: 5.4, baseValue: 640, minTier: 1, specialTier: 'deep_dark' },
  { id: 'thach_nhu_dong_co', name: 'Thạch Nhũ Đồng Cổ', rarity: 'uncommon', color: '#B45309', emissive: '#451A03', power: 2.05, baseValue: 68, minTier: 1, specialTier: 'dripstone' },
  { id: 'ngoc_thach_nhu', name: 'Ngọc Thạch Nhũ', rarity: 'rare', color: '#34D399', emissive: '#065F46', power: 3.15, baseValue: 175, minTier: 1, specialTier: 'dripstone' },
  { id: 'bang_tinh_vinh_cuu', name: 'Băng Tinh Vĩnh Cửu', rarity: 'mythic', color: '#7DD3FC', emissive: '#0284C7', power: 5.25, baseValue: 600, minTier: 1, specialTier: 'frozen' },
  { id: 'bac_han_bang', name: 'Bạc Hàn Băng', rarity: 'rare', color: '#E0F2FE', emissive: '#38BDF8', power: 3.1, baseValue: 165, minTier: 1, specialTier: 'frozen' },
  { id: 'tinh_the_luu_huynh', name: 'Tinh Thể Lưu Huỳnh Ròng', rarity: 'rare', color: '#FACC15', emissive: '#854D0E', power: 3.2, baseValue: 185, minTier: 1, specialTier: 'sulfur' },
  { id: 'quang_nhiet_hach', name: 'Quặng Nhiệt Hạch', rarity: 'mythic', color: '#A3E635', emissive: '#4D7C0F', power: 5.6, baseValue: 690, minTier: 1, specialTier: 'sulfur' },
];

export const ORE_MAP = Object.fromEntries(ORES.map((o) => [o.id, o]));

export const MINE_TIERS = [
  {
    tier: 1,
    name: 'Tầng 1: Tầng Đá Thường',
    subtitle: 'Đá Thường & Đá Cuội • Ánh sáng tự nhiên, Không khí sạch',
    unlockCost: 0,
    rockHp: 35,
    dropRange: [1, 2],
    rockColor: '#6E6862',
    crystalColor: '#34D399',
    ambientColor: '#11141B',
    lightColor: '#94A3B8',
    ambientIntensity: 0.22,
    hemiIntensity: 0.24,
    caveLightIntensity: 6.0,
    fogDensity: 0.022,
    needsOxygen: false,
    rarityWeights: { common: 60, uncommon: 28, rare: 10.5, mythic: 1.5 },
  },
  {
    tier: 2,
    name: 'Tầng 2: Tầng Đá Khoáng Vật',
    subtitle: 'Granite, Diorite, Andesite & Nhũ Đá • U ám (Nên mang Đèn Dầu) & Cần Oxy',
    unlockCost: 500,
    rockHp: 75,
    dropRange: [1, 3],
    rockColor: '#6E5E58',
    crystalColor: '#10B981',
    ambientColor: '#0A0E0E',
    lightColor: '#6EE7B7',
    ambientIntensity: 0.048,
    hemiIntensity: 0.058,
    caveLightIntensity: 1.5,
    fogDensity: 0.048,
    needsOxygen: true,
    rarityWeights: { common: 56, uncommon: 29, rare: 12.5, mythic: 2.5 },
  },
  {
    tier: 3,
    name: 'Tầng 3: Tầng Chuyển Giao',
    subtitle: 'Deepslate đen sẫm • Bóng tối dày đặc (Cần Đèn Dầu / Gậy Sáng)',
    unlockCost: 2500,
    rockHp: 145,
    dropRange: [2, 3],
    rockColor: '#435066',
    crystalColor: '#60A5FA',
    ambientColor: '#05080D',
    lightColor: '#60A5FA',
    ambientIntensity: 0.022,
    hemiIntensity: 0.028,
    caveLightIntensity: 0.65,
    fogDensity: 0.06,
    needsOxygen: true,
    rarityWeights: { common: 53, uncommon: 29, rare: 14.5, mythic: 3.5 },
  },
  {
    tier: 4,
    name: 'Tầng 4: Tầng Đá Tảng Sâu',
    subtitle: 'Deepslate đen tuyền • TỐI ĐEN NHƯ MỰC (Cần Đèn Dầu / Gậy Sáng)',
    unlockCost: 8000,
    rockHp: 260,
    dropRange: [2, 4],
    rockColor: '#3E3B47',
    crystalColor: '#F97316',
    ambientColor: '#040407',
    lightColor: '#FDBA74',
    ambientIntensity: 0.022,
    hemiIntensity: 0.028,
    caveLightIntensity: 0.55,
    fogDensity: 0.068,
    needsOxygen: true,
    rarityWeights: { common: 51, uncommon: 29.5, rare: 15, mythic: 4.5 },
  },
  {
    tier: 5,
    name: 'Tầng 5: Tầng Lõi Dung Nham',
    subtitle: 'Hồ Dung Nham & Obsidian • TỐI ĐEN NHƯ MỰC, bỏng khi chạm Lava',
    unlockCost: 25000,
    rockHp: 440,
    dropRange: [3, 5],
    rockColor: '#482D66',
    crystalColor: '#E879F9',
    ambientColor: '#060204',
    lightColor: '#FB923C',
    ambientIntensity: 0.022,
    hemiIntensity: 0.028,
    caveLightIntensity: 0.7,
    fogDensity: 0.064,
    needsOxygen: true,
    rarityWeights: { common: 50, uncommon: 30, rare: 15, mythic: 5 },
  },
];

export const SPECIAL_TIERS = [
  {
    tier: 'deep_dark',
    isSpecial: true,
    name: 'Tầng Đặc Biệt: Kẻ Lang Thang',
    shortName: 'Kẻ Lang Thang',
    subtitle: 'Tối đen tuyệt đối • Bước chân phát sóng xanh ngọc soi skulk',
    unlockCost: 0,
    rockHp: 185,
    dropRange: [2, 4],
    rockColor: '#171C28',
    crystalColor: '#06B6D4',
    ambientColor: '#020306',
    lightColor: '#22D3EE',
    ambientIntensity: 0.008,
    hemiIntensity: 0.01,
    caveLightIntensity: 0.14,
    fogDensity: 0.076,
    needsOxygen: true,
    exclusiveOres: ['tinh_the_vang_vong', 'quang_hac_am'],
    rarityWeights: { common: 44, uncommon: 30, rare: 18, mythic: 8 },
  },
  {
    tier: 'dripstone',
    isSpecial: true,
    name: 'Tầng Đặc Biệt: Thạch Nhũ',
    shortName: 'Thạch Nhũ',
    subtitle: 'Vàng nâu mù sương • Dày đặc nhũ đá & măng đá cản đường',
    unlockCost: 0,
    rockHp: 175,
    dropRange: [2, 4],
    rockColor: '#785639',
    crystalColor: '#34D399',
    ambientColor: '#160F08',
    lightColor: '#F59E0B',
    ambientIntensity: 0.03,
    hemiIntensity: 0.038,
    caveLightIntensity: 1.0,
    fogDensity: 0.056,
    needsOxygen: true,
    exclusiveOres: ['thach_nhu_dong_co', 'ngoc_thach_nhu'],
    rarityWeights: { common: 46, uncommon: 30, rare: 17, mythic: 7 },
  },
  {
    tier: 'frozen',
    isSpecial: true,
    name: 'Tầng Đặc Biệt: Băng Giá',
    shortName: 'Băng Giá',
    subtitle: 'Mặt băng trơn trượt • Hơi nóng Đèn Dầu làm rơi cọc băng (-20 HP)',
    unlockCost: 0,
    rockHp: 190,
    dropRange: [2, 4],
    rockColor: '#74A9CD',
    crystalColor: '#7DD3FC',
    ambientColor: '#071420',
    lightColor: '#BAE6FD',
    ambientIntensity: 0.055,
    hemiIntensity: 0.068,
    caveLightIntensity: 1.6,
    fogDensity: 0.048,
    needsOxygen: true,
    exclusiveOres: ['bang_tinh_vinh_cuu', 'bac_han_bang'],
    rarityWeights: { common: 45, uncommon: 30, rare: 17.5, mythic: 7.5 },
  },
  {
    tier: 'sulfur',
    isSpecial: true,
    name: 'Tầng Đặc Biệt: Sulfur',
    shortName: 'Sulfur',
    subtitle: 'Khói lưu huỳnh vàng mờ • Đứng hồ axit 3s gây Chóng Mặt 5s',
    unlockCost: 0,
    rockHp: 210,
    dropRange: [2, 4],
    rockColor: '#6D6427',
    crystalColor: '#FACC15',
    ambientColor: '#171606',
    lightColor: '#FACC15',
    ambientIntensity: 0.042,
    hemiIntensity: 0.05,
    caveLightIntensity: 1.3,
    fogDensity: 0.058,
    needsOxygen: true,
    exclusiveOres: ['tinh_the_luu_huynh', 'quang_nhiet_hach'],
    rarityWeights: { common: 44, uncommon: 30, rare: 18, mythic: 8 },
  },
];

export const SPECIAL_TIER_MAP = Object.fromEntries(SPECIAL_TIERS.map((t) => [t.tier, t]));

export function getTierConfig(tierKey) {
  if (typeof tierKey === 'string' && SPECIAL_TIER_MAP[tierKey]) {
    return SPECIAL_TIER_MAP[tierKey];
  }
  const num = Math.max(1, Math.min(MINE_TIERS.length, Number(tierKey) || 1));
  return MINE_TIERS[num - 1];
}

export const DAY_NIGHT_CONFIG = {
  DAY_SEC: 600,   // 10 phút Ban Ngày
  NIGHT_SEC: 300, // 5 phút Ban Đêm
  TOTAL_SEC: 900, // 15 phút / Ngày
  BED_HEAL_HP: 15,
  SPECIAL_INTERVAL_DAYS: 5,
};

export const EXPLORATION_SHOP = {
  LANTERN_COST: 6000,
  LANTERN_MAX_SEC: 150, // 2 phút 30 giây
  OIL_REFILL_BASE_COST: 500,
  OIL_REFILL_STEP: 300,
  OIL_REFILL_ADD_SEC: 150, // Đổ đầy +2 phút 30 giây
  GLOWSTICK_BASE_COST: 500,
  GLOWSTICK_STEP: 200,
  COMPASS_COST: 15000,
  FLASHLIGHT_COST: 30000,
  FLASHLIGHT_MAX_ENERGY: 115,
  FLASHLIGHT_DURATION_SEC: 12,
  FLASHLIGHT_CRANK_RATE: 25,
  MEDKIT_COST: 10000,
  MEDKIT_HEAL_AMOUNT: 50,
  MEDKIT_USE_SEC: 8.0,
  BANDAGE_COST: 800,
  BANDAGE_HEAL_AMOUNT: 35,
  BANDAGE_USE_SEC: 1.5,
  DEFAULT_OXYGEN_SEC: 120, // 2 phút
  OXYGEN_LEVELS: [
    { level: 1, durationSec: 300, cost: 3000, label: 'Bình Oxy Cấp 1 (5 phút)' },
    { level: 2, durationSec: 600, cost: 45000, label: 'Bình Oxy Cấp 2 (10 phút)' },
    { level: 3, durationSec: 900, cost: 150000, label: 'Bình Oxy Cấp 3 (15 phút)' },
    { level: 4, durationSec: 1200, cost: 500000, label: 'Bình Oxy Cấp 4 (20 phút)' },
  ],
};

export const GEAR_TEMPLATES = {
  // Nhánh Vũ Khí (ít quặng -> nhiều quặng)
  dao_gam: { id: 'dao_gam', name: 'Dao Găm', category: 'weapon', idealOres: 3, basePower: 22, baseSpeed: 1.5, baseValue: 95 },
  kiem: { id: 'kiem', name: 'Kiếm', category: 'weapon', idealOres: 7, basePower: 34, baseSpeed: 1.25, baseValue: 145 },
  katana: { id: 'katana', name: 'Katana', category: 'weapon', idealOres: 12, basePower: 46, baseSpeed: 1.35, baseValue: 210 },
  dai_dao: { id: 'dai_dao', name: 'Đại Đao', category: 'weapon', idealOres: 18, basePower: 64, baseSpeed: 0.92, baseValue: 295 },
  chuy: { id: 'chuy', name: 'Chùy', category: 'weapon', idealOres: 25, basePower: 82, baseSpeed: 0.78, baseValue: 390 },
  luoi_hai: { id: 'luoi_hai', name: 'Lưỡi Hái', category: 'weapon', idealOres: 34, basePower: 105, baseSpeed: 0.96, baseValue: 520 },
  giao: { id: 'giao', name: 'Giáo', category: 'weapon', idealOres: 42, basePower: 128, baseSpeed: 1.15, baseValue: 660 },
  song_kiem: { id: 'song_kiem', name: 'Song Kiếm', category: 'weapon', idealOres: 52, basePower: 148, baseSpeed: 1.42, baseValue: 820 },
  luoi_hai_2_dau: { id: 'luoi_hai_2_dau', name: 'Lưỡi Hái 2 Đầu', category: 'weapon', idealOres: 64, basePower: 185, baseSpeed: 1.02, baseValue: 1080 },
  trong_kiem: { id: 'trong_kiem', name: 'Trọng Kiếm', category: 'weapon', idealOres: 80, basePower: 235, baseSpeed: 0.68, baseValue: 1450 },

  // Nhánh Giáp (ít quặng -> nhiều quặng)
  mu: { id: 'mu', name: 'Mũ Giáp', category: 'armor', idealOres: 3, basePower: 26, baseSpeed: 1.25, baseValue: 115 },
  giay: { id: 'giay', name: 'Giày Giáp', category: 'armor', idealOres: 8, basePower: 38, baseSpeed: 1.35, baseValue: 170 },
  quan: { id: 'quan', name: 'Quần Giáp', category: 'armor', idealOres: 15, basePower: 54, baseSpeed: 1.05, baseValue: 260 },
  giap_nguc: { id: 'giap_nguc', name: 'Giáp Ngực', category: 'armor', idealOres: 24, basePower: 78, baseSpeed: 0.88, baseValue: 380 },

  // Legacy aliases for backwards save compatibility
  bua_chien: { id: 'bua_chien', name: 'Búa Chiến', category: 'weapon', idealOres: 20, basePower: 68, baseSpeed: 0.72, baseValue: 240 },
  gang: { id: 'gang', name: 'Găng Thép', category: 'armor', idealOres: 5, basePower: 24, baseSpeed: 1.35, baseValue: 105 },
  ung: { id: 'ung', name: 'Ủng Chiến', category: 'armor', idealOres: 8, basePower: 30, baseSpeed: 1.3, baseValue: 125 },
};

export const WEAPON_BRANCH = [
  'dao_gam',
  'kiem',
  'katana',
  'dai_dao',
  'chuy',
  'luoi_hai',
  'giao',
  'song_kiem',
  'luoi_hai_2_dau',
  'trong_kiem',
];
export const ARMOR_BRANCH = ['mu', 'giay', 'quan', 'giap_nguc'];

export const ENHANCE_TABLE = [
  { level: 1, rate: 100, mul: 1.25, shatterRate: 0, riskShatter: false },
  { level: 2, rate: 100, mul: 1.65, shatterRate: 0, riskShatter: false },
  { level: 3, rate: 100, mul: 2.2, shatterRate: 0, riskShatter: false },
  { level: 4, rate: 85, mul: 2.95, shatterRate: 0, riskShatter: false },
  { level: 5, rate: 75, mul: 4.1, shatterRate: 0.1, riskShatter: true },
  { level: 6, rate: 65, mul: 5.7, shatterRate: 0.1, riskShatter: true },
  { level: 7, rate: 50, mul: 8.0, shatterRate: 0.15, riskShatter: true },
  { level: 8, rate: 40, mul: 11.5, shatterRate: 0.15, riskShatter: true },
  { level: 9, rate: 30, mul: 16.5, shatterRate: 0.22, riskShatter: true },
  { level: 10, rate: 20, mul: 25.0, shatterRate: 0.22, riskShatter: true },
];

export const DEBT_MILESTONES = [
  { amount: 10000, title: 'Khế Ước Tân Thủ', daysLimit: 3 },
  { amount: 25000, title: 'Nợ Nâng Cấp Lò Rèn', daysLimit: 4 },
  { amount: 60000, title: 'Giấy Nợ Thợ Cả', daysLimit: 5 },
  { amount: 150000, title: 'Khế Ước Hầm Sâu', daysLimit: 7 },
  { amount: 400000, title: 'Món Nợ Huyền Thoại', daysLimit: 8 },
  { amount: 1000000, title: 'Đế Chế Rèn Đúc', daysLimit: 10 },
];

export const UPGRADE_DEFS = [
  {
    id: 'miningSpeed',
    name: 'Đào Nhanh',
    desc: 'Giảm thời gian vung cuốc và tăng sát thương lên đá.',
    baseCost: 80,
    costScale: 1.55,
    maxLevel: 20,
    formatBonus: (lv) => `+${lv * 15}% tốc độ & +${lv * 6} sát thương đá`,
  },
  {
    id: 'strength',
    name: 'Lực Mạnh Hơn',
    desc: 'Tăng lượng quặng rơi khi vỡ đá và tăng lực rèn.',
    baseCost: 110,
    costScale: 1.6,
    maxLevel: 20,
    formatBonus: (lv) => `+${lv * 12}% sản lượng quặng & +${lv * 5}% chỉ số rèn`,
  },
  {
    id: 'luck',
    name: 'May Mắn',
    desc: 'Tăng tỉ lệ quặng Hiếm/Thần Thoại và +0.5% tỉ lệ Cường Hóa.',
    baseCost: 140,
    costScale: 1.65,
    maxLevel: 20,
    formatBonus: (lv) => `+${lv * 10}% trọng số hiếm & +${(lv * 0.5).toFixed(1)}% cường hóa`,
  },
  {
    id: 'moveSpeed',
    name: 'Chạy Nhanh',
    desc: 'Tăng tốc độ di chuyển trong Xưởng Rèn và Hầm Mỏ.',
    baseCost: 70,
    costScale: 1.5,
    maxLevel: 15,
    formatBonus: (lv) => `+${lv * 8}% tốc độ bước chân`,
  },
];

export function formatAlloyPct(pct) {
  const rounded = Math.round(pct * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c) {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

function hexToRgb(hex) {
  const clean = (hex || '#94A3B8').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((ch) => ch + ch).join('') : clean;
  const num = parseInt(full, 16) || 0;
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

function rgbToHex(r, g, b) {
  const toByte = (v) =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`.toUpperCase();
}

export function blendHexColors(weightedHexList) {
  let totalW = 0;
  let lr = 0;
  let lg = 0;
  let lb = 0;
  for (const entry of weightedHexList) {
    const w = Math.max(0, entry.weight || 0);
    if (w <= 0 || !entry.hex) continue;
    const { r, g, b } = hexToRgb(entry.hex);
    lr += srgbToLinear(r) * w;
    lg += srgbToLinear(g) * w;
    lb += srgbToLinear(b) * w;
    totalW += w;
  }
  if (totalW <= 0) return '#94A3B8';
  return rgbToHex(linearToSrgb(lr / totalW), linearToSrgb(lg / totalW), linearToSrgb(lb / totalW));
}

const ORE_METAL_PROPS = {
  than_da: { metalness: 0.36, roughness: 0.56 },
  da_voi: { metalness: 0.34, roughness: 0.54 },
  thach_anh: { metalness: 0.68, roughness: 0.22 },
  ngoc_luc_bao: { metalness: 0.72, roughness: 0.18 },
  hong_ngoc: { metalness: 0.74, roughness: 0.17 },
  kim_cuong: { metalness: 0.78, roughness: 0.12 },
  obsidian: { metalness: 0.66, roughness: 0.18 },
  tinh_the_loi: { metalness: 0.84, roughness: 0.14 },
  tinh_the_vang_vong: { metalness: 0.76, roughness: 0.14 },
  quang_hac_am: { metalness: 0.68, roughness: 0.22 },
  ngoc_thach_nhu: { metalness: 0.72, roughness: 0.18 },
  bang_tinh_vinh_cuu: { metalness: 0.8, roughness: 0.12 },
  tinh_the_luu_huynh: { metalness: 0.7, roughness: 0.2 },
};

export function computeAlloyProfile(oreBatches) {
  const valid = (oreBatches || [])
    .filter((b) => b && b.count > 0 && ORE_MAP[b.oreId])
    .map((b) => ({ ore: ORE_MAP[b.oreId], count: Math.floor(b.count) }));

  if (valid.length === 0) {
    return {
      totalUnits: 0,
      composition: [],
      compositionText: '',
      primaryColor: '#94A3B8',
      secondaryColor: '#CBD5E1',
      emissiveColor: '#1E293B',
      alloyMetalness: 0.82,
      alloyRoughness: 0.26,
      alloyEmissiveIntensity: 0.08,
    };
  }

  const totalUnits = valid.reduce((sum, v) => sum + v.count, 0);
  const sorted = valid
    .slice()
    .sort((a, b) => b.count - a.count || b.ore.power - a.ore.power);

  const composition = sorted.map((v) => ({
    oreId: v.ore.id,
    name: v.ore.name,
    count: v.count,
    ratio: v.count / totalUnits,
    pct: Math.round((v.count / totalUnits) * 1000) / 10,
    color: v.ore.color,
    emissive: v.ore.emissive,
    rarity: v.ore.rarity,
  }));

  // Normalize 1-decimal sum cleanly to 100.0
  const pctSum = composition.reduce((s, c) => s + c.pct, 0);
  composition[0].pct = Math.max(0, Math.round((composition[0].pct + (100 - pctSum)) * 10) / 10);

  const primaryColor = blendHexColors(composition.map((c) => ({ hex: c.color, weight: c.ratio })));
  const secondaryColor =
    composition.length > 1
      ? blendHexColors([
          ...composition.slice(1).map((c) => ({ hex: c.color, weight: c.ratio * 1.4 })),
          { hex: primaryColor, weight: 0.35 },
        ])
      : blendHexColors([
          { hex: primaryColor, weight: 0.75 },
          { hex: '#F8FAFC', weight: 0.25 },
        ]);

  const emissiveColor = blendHexColors(
    composition.map((c) => {
      const rarityMul = c.rarity === 'mythic' ? 2.6 : c.rarity === 'rare' ? 1.8 : c.rarity === 'uncommon' ? 1.2 : 0.7;
      return {
        hex: c.emissive === '#000000' ? c.color : c.emissive,
        weight: c.ratio * rarityMul,
      };
    })
  );

  let metalSum = 0;
  let roughSum = 0;
  let glowSum = 0;
  for (const c of composition) {
    const props = ORE_METAL_PROPS[c.oreId];
    const m = props ? props.metalness : c.rarity === 'mythic' ? 0.94 : c.rarity === 'rare' ? 0.91 : 0.85;
    const r = props ? props.roughness : c.rarity === 'mythic' ? 0.16 : c.rarity === 'rare' ? 0.21 : 0.29;
    const g = c.rarity === 'mythic' ? 0.36 : c.rarity === 'rare' ? 0.18 : c.rarity === 'uncommon' ? 0.08 : 0.03;
    metalSum += m * c.ratio;
    roughSum += r * c.ratio;
    glowSum += g * c.ratio;
  }

  const compositionText = composition.map((c) => `${c.name} ${formatAlloyPct(c.pct)}`).join(' • ');

  return {
    totalUnits,
    composition,
    compositionText,
    primaryColor,
    secondaryColor,
    emissiveColor,
    alloyMetalness: Number(Math.max(0.45, Math.min(0.96, metalSum)).toFixed(3)),
    alloyRoughness: Number(Math.max(0.14, Math.min(0.52, roughSum)).toFixed(3)),
    alloyEmissiveIntensity: Number(Math.max(0.03, Math.min(0.45, glowSum)).toFixed(3)),
  };
}

