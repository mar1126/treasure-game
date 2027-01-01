// 全10ステージ・王道ファンタジー100種＆属性・配合法則 (monsters.js)
const ELEMENTS = {
  fire:  { id: 'fire',  name: '火', color: '#e53935', bg: '#ffebee', weakTo: 'water', resistTo: 'fire' },
  water: { id: 'water', name: '水', color: '#1e88e5', bg: '#e3f2fd', weakTo: 'earth', resistTo: 'water' },
  earth: { id: 'earth', name: '地', color: '#8d6e63', bg: '#efebe9', weakTo: 'sky',   resistTo: 'earth' },
  sky:   { id: 'sky',   name: '空', color: '#00acc1', bg: '#e0f7fa', weakTo: 'fire',  resistTo: 'sky' },
  dark:  { id: 'dark',  name: '闇', color: '#6a1b9a', bg: '#f3e5f5', weakTo: 'light', resistTo: 'dark' },
  light: { id: 'light', name: '光', color: '#f9a825', bg: '#fffde7', weakTo: 'dark',  resistTo: 'light' },
  none:  { id: 'none',  name: '無', color: '#546e7a', bg: '#eceff1', weakTo: null,    resistTo: null }
};

function getElementInfo(elemId) {
  return ELEMENTS[elemId] || ELEMENTS.none;
}

function getElementMultiplier(atkElem, defElem) {
  if (!atkElem || atkElem === 'none' || !defElem || defElem === 'none') return 1.0;
  const defInfo = ELEMENTS[defElem];
  if (!defInfo) return 1.0;
  if (defInfo.weakTo === atkElem) return 1.5;
  if (defInfo.resistTo === atkElem) return 0.6;
  return 1.0;
}

const LEGACY_SPECIES_NAME_MAP = {
  'ゴブリン弓兵': 'キラービー',
  '見習い剣士': 'ピクシー',
  'エルフの弓使い': 'キラーマンティス',
  '森の魔術師': 'インプ',
  'オーク戦士': 'ロックゴーレム',
  '荒野の盗賊': 'ミミック',
  'フレイムメイジ': 'ゲイザー',
  '重装歩兵': 'リビングアーマー',
  'マーマン兵士': 'スワンプサーペント',
  'セイレーン': 'ハーピー',
  '海賊剣士': 'フレイムハウンド',
  'クラブナイト': 'マッドクラブ',
  '海賊砲撃手': 'フレイムインプ',
  'コーラルゴーレム': 'マグマゴーレム',
  'ウンディーネ': '氷の精霊',
  '人魚の巫女': 'オーロラウィスプ',
  'アビスシャーク': 'アイスウルフ',
  '水棲の聖騎士': 'クリスタルゴーレム',
  '深海の魔導士': 'ボッグウィスプ',
  '遺跡の探索者': 'スケルトン',
  'スペルキャスター': 'ゲイザー',
  '雪原の狩人': 'スノウファルコン',
  '白銀の剣士': 'オーロラウィスプ',
  '氷結の魔女': '氷の精霊',
  'ファイアスピリット': 'フレイムインプ',
  '砂漠の踊り子': 'セレスティアルバード',
  'マミー': 'バンシー',
  'アヌビス戦士': 'ファントムホース',
  '炎の剣闘士': 'フレイムドラゴン',
  '太陽の巫女': 'セラフィム',
  '風読みの賢者': 'サンダーバード',
  'ヴァルキリー': 'エンジェル',
  'シャドウナイト': 'ファントムホース',
  '竜騎士': 'フレイムドラゴン',
  'テンプルナイト': 'ユニコーン',
  'アークメイジ': 'セラフィム',
  '神殿の聖女': 'セラフィム',
  '近衛騎士団長': 'アークグリフォン',
  'シャドウラット': 'ケイブラット',
  'フォレストピクシー': 'ピクシー',
  'フォレストマンティス': 'キラーマンティス',
  'フォレストインプ': 'インプ',
  'アラクネ': 'ブラックパンサー',
  'フォレストベア': 'グリズリー',
  'デススコーピオン': 'ポイズンスコーピオン',
  'イビルアイ': 'ゲイザー',
  'ヘルハウンド': 'フレイムハウンド',
  'アッシュバード': 'フレイムホーク',
  'マグマスコーピオン': 'マグマビートル',
  'ブリザードバード': 'スノウファルコン',
  'ストームバード': 'ストームイーグル',
  'ディープクラゲ': 'ミストジェリー',
  'ダークスクイド': 'ボッグリーチ',
  'クラーケン': 'スワンプトータス',
  'シャドウワイバーン': 'バジリスク',
  'ダークインプ': 'グレムリン',
  'ヘルガーゴイル': 'ミノタウロス',
  'ナイトメア': 'ファントムホース'
};

function normalizeSpeciesName(name) {
  const clean = String(name || '').replace(/^\[強敵\]\s*/, '').trim();
  return LEGACY_SPECIES_NAME_MAP[clean] || clean;
}

const STAGE_DATA = [
  {
    stage: 1, name: '街周辺',
    monsters: [
      { name: 'スライム', elem: 'water', ct: 1.8, hp: 58, atk: 10, def: 3, inherit: 14, trait: 'valor', skill: 'tackle', img: '/images/mon_slime.png' },
      { name: 'プチバット', elem: 'sky', ct: 1.5, hp: 52, atk: 11, def: 2, inherit: 13, trait: 'vitality', skill: 'double_strike' },
      { name: 'マンドラゴラ', elem: 'earth', ct: 1.9, hp: 62, atk: 11, def: 4, inherit: 14, trait: 'iron_guard', skill: 'heavy_blow' },
      { name: 'フォレストウルフ', elem: 'earth', ct: 1.7, hp: 66, atk: 13, def: 4, inherit: 15, trait: 'agility', skill: 'cross_slash', img: '/images/mon_fox.png' },
      { name: 'ゴブリン', elem: 'earth', ct: 1.9, hp: 68, atk: 13, def: 4, inherit: 15, trait: 'focus', skill: 'howl_slash' },
      { name: 'コボルト', elem: 'fire', ct: 1.8, hp: 65, atk: 14, def: 4, inherit: 15, trait: 'skill_mastery', skill: 'pierce_thrust' },
      { name: 'ウィスプ', elem: 'light', ct: 1.6, hp: 56, atk: 14, def: 3, inherit: 14, trait: 'first_edge', skill: 'wild_flurry' },
      { name: 'ケイブラット', elem: 'dark', ct: 1.6, hp: 60, atk: 13, def: 3, inherit: 14, trait: 'guts', skill: 'reckless_charge' },
      { name: 'キラービー', elem: 'sky', ct: 1.7, hp: 62, atk: 15, def: 3, inherit: 16, trait: 'drain_soul', skill: 'crush_armor' },
      { name: 'ホブゴブリン', elem: 'fire', ct: 2.0, hp: 82, atk: 16, def: 6, inherit: 17, trait: 'mighty_blow', skill: 'power_break' }
    ]
  },
  {
    stage: 2, name: '深緑の森',
    monsters: [
      { name: 'ポイズンマッシュ', elem: 'dark', ct: 2.2, hp: 84, atk: 13, def: 8, inherit: 15, trait: 'crit_edge', skill: 'shield_bash' },
      { name: 'シルフ', elem: 'sky', ct: 1.5, hp: 68, atk: 16, def: 4, inherit: 16, trait: 'crit_master', skill: 'bleed_slash' },
      { name: 'リザードマン', elem: 'water', ct: 1.9, hp: 82, atk: 17, def: 6, inherit: 16, trait: 'executioner', skill: 'assassinate', img: '/images/mon_lizard.png' },
      { name: 'ピクシー', elem: 'light', ct: 1.6, hp: 76, atk: 18, def: 5, inherit: 18, trait: 'giant_killer', skill: 'execute_strike' },
      { name: 'キラーマンティス', elem: 'sky', ct: 1.6, hp: 80, atk: 20, def: 5, inherit: 18, trait: 'full_hp_power', skill: 'whirlwind_slash' },
      { name: 'インプ', elem: 'fire', ct: 1.9, hp: 74, atk: 21, def: 4, inherit: 17, trait: 'berserk_blood', skill: 'sonic_combo' },
      { name: 'ブラックパンサー', elem: 'dark', ct: 1.8, hp: 80, atk: 19, def: 6, inherit: 16, trait: 'double_chance', skill: 'fire_fang' },
      { name: 'トレント', elem: 'earth', ct: 2.5, hp: 112, atk: 16, def: 11, inherit: 19, trait: 'armor_pierce', skill: 'fire_ball' },
      { name: 'ワーウルフ', elem: 'dark', ct: 1.7, hp: 92, atk: 22, def: 6, inherit: 18, trait: 'fortress', skill: 'flame_slash' },
      { name: 'グリズリー', elem: 'earth', ct: 2.3, hp: 110, atk: 23, def: 8, inherit: 19, trait: 'endure', skill: 'flame_breath', img: '/images/mon_grizzly.png' }
    ]
  },
  {
    stage: 3, name: '古代遺跡',
    monsters: [
      { name: 'スケルトン', elem: 'dark', ct: 1.8, hp: 92, atk: 23, def: 6, inherit: 17, trait: 'regeneration', skill: 'blaze_nova' },
      { name: 'ロックゴーレム', elem: 'earth', ct: 2.5, hp: 128, atk: 20, def: 14, inherit: 18, trait: 'thorns', skill: 'meteor_flame' },
      { name: 'ガーゴイル', elem: 'earth', ct: 2.1, hp: 116, atk: 24, def: 11, inherit: 18, trait: 'evasion_step', skill: 'ember_spark' },
      { name: 'ゴースト', elem: 'dark', ct: 1.7, hp: 88, atk: 25, def: 5, inherit: 17, trait: 'damage_cut', skill: 'burn_claw' },
      { name: 'ミミック', elem: 'dark', ct: 1.9, hp: 102, atk: 26, def: 8, inherit: 18, trait: 'start_barrier', skill: 'magma_crush' },
      { name: 'リビングアーマー', elem: 'earth', ct: 2.3, hp: 130, atk: 24, def: 13, inherit: 19, trait: 'last_stand', skill: 'crimson_burst' },
      { name: 'ポイズンスコーピオン', elem: 'dark', ct: 1.8, hp: 96, atk: 26, def: 7, inherit: 17, trait: 'heal_boost', skill: 'inferno_wave' },
      { name: 'グリフォン', elem: 'sky', ct: 1.6, hp: 108, atk: 28, def: 8, inherit: 20, trait: 'lightning_reflex', skill: 'hellfire_rain' },
      { name: 'ゲイザー', elem: 'dark', ct: 2.0, hp: 92, atk: 29, def: 6, inherit: 19, trait: 'chain_caster', skill: 'phoenix_flare' },
      { name: '古代の守護巨像', elem: 'light', ct: 2.4, hp: 136, atk: 29, def: 14, inherit: 21, trait: 'arcane_surge', skill: 'water_pulse' }
    ]
  },
  {
    stage: 4, name: '灼熱の火山',
    monsters: [
      { name: 'マグマスライム', elem: 'fire', ct: 1.8, hp: 108, atk: 24, def: 7, inherit: 17, trait: 'tempo_up', skill: 'aqua_thrust' },
      { name: 'ファイアバット', elem: 'fire', ct: 1.5, hp: 98, atk: 27, def: 6, inherit: 17, trait: 'fire_soul', skill: 'trident_wave' },
      { name: 'サラマンダー', elem: 'fire', ct: 1.8, hp: 114, atk: 28, def: 8, inherit: 18, trait: 'water_soul', skill: 'tidal_wave' },
      { name: 'マグマゴーレム', elem: 'earth', ct: 2.4, hp: 144, atk: 26, def: 15, inherit: 19, trait: 'earth_soul', skill: 'grand_deluge' },
      { name: 'フレイムハウンド', elem: 'fire', ct: 1.7, hp: 116, atk: 30, def: 8, inherit: 18, trait: 'sky_soul', skill: 'frost_bite' },
      { name: 'フレイムインプ', elem: 'fire', ct: 1.9, hp: 106, atk: 31, def: 7, inherit: 18, trait: 'dark_soul', skill: 'icicle_lance' },
      { name: 'フレイムホーク', elem: 'sky', ct: 1.6, hp: 104, atk: 30, def: 7, inherit: 18, trait: 'light_soul', skill: 'blizzard_breath' },
      { name: 'ラヴァワーム', elem: 'earth', ct: 2.2, hp: 138, atk: 29, def: 12, inherit: 19, trait: 'elem_harmony', skill: 'absolute_zero' },
      { name: 'マグマビートル', elem: 'fire', ct: 1.8, hp: 118, atk: 31, def: 9, inherit: 19, trait: 'fire_guard', skill: 'hydro_break' },
      { name: 'イフリート', elem: 'fire', ct: 2.0, hp: 148, atk: 34, def: 10, inherit: 21, trait: 'water_guard', skill: 'healing_rain_atk' }
    ]
  },
  {
    stage: 5, name: '氷結の雪原',
    monsters: [
      { name: 'フロストスライム', elem: 'water', ct: 1.8, hp: 124, atk: 32, def: 9, inherit: 19, trait: 'earth_guard', skill: 'earth_spike' },
      { name: 'アイスウルフ', elem: 'water', ct: 1.6, hp: 126, atk: 35, def: 8, inherit: 20, trait: 'sky_guard', skill: 'rock_crush' },
      { name: 'スノウファルコン', elem: 'sky', ct: 1.6, hp: 120, atk: 36, def: 8, inherit: 20, trait: 'dark_guard', skill: 'earth_quake' },
      { name: 'イエティ', elem: 'earth', ct: 2.3, hp: 162, atk: 36, def: 13, inherit: 21, trait: 'light_guard', skill: 'sand_blast' },
      { name: '氷の精霊', elem: 'water', ct: 1.8, hp: 122, atk: 38, def: 8, inherit: 20, trait: 'elem_ward', skill: 'stone_slam' },
      { name: 'クリスタルゴーレム', elem: 'earth', ct: 2.5, hp: 168, atk: 34, def: 16, inherit: 21, trait: 'aura_atk', skill: 'gravity_press' },
      { name: 'オーロラウィスプ', elem: 'light', ct: 1.7, hp: 124, atk: 39, def: 9, inherit: 21, trait: 'aura_def', skill: 'terra_guard_strike' },
      { name: 'フロストワイバーン', elem: 'sky', ct: 1.9, hp: 146, atk: 40, def: 10, inherit: 22, trait: 'aura_hp', skill: 'tectonic_rift' },
      { name: 'フェンリル', elem: 'dark', ct: 1.6, hp: 144, atk: 42, def: 10, inherit: 22, trait: 'aura_spd', skill: 'wind_slash' },
      { name: 'フロストドラゴン', elem: 'water', ct: 2.2, hp: 185, atk: 43, def: 14, inherit: 23, trait: 'aura_heal', skill: 'gale_arrow' }
    ]
  }
];
STAGE_DATA.push(
  {
    stage: 6, name: '天空の浮島',
    monsters: [
      { name: 'クラウドスライム', elem: 'sky', ct: 1.7, hp: 136, atk: 37, def: 9, inherit: 19, trait: 'opening_atk_buff', skill: 'aero_cutter' },
      { name: 'ストームイーグル', elem: 'sky', ct: 1.5, hp: 128, atk: 40, def: 8, inherit: 19, trait: 'opening_def_buff', skill: 'sky_dive' },
      { name: 'ハーピー', elem: 'sky', ct: 1.6, hp: 132, atk: 41, def: 9, inherit: 20, trait: 'buff_extend', skill: 'sky_volley' },
      { name: 'スカイオウル', elem: 'sky', ct: 1.6, hp: 134, atk: 42, def: 9, inherit: 20, trait: 'debuff_aura_atk', skill: 'gale_storm', img: '/images/mon_owl.png' },
      { name: 'テンペストレイ', elem: 'sky', ct: 1.7, hp: 142, atk: 43, def: 10, inherit: 20, trait: 'debuff_aura_def', skill: 'tempest_wing' },
      { name: 'ペガサス', elem: 'light', ct: 1.6, hp: 150, atk: 43, def: 12, inherit: 21, trait: 'debuff_aura_spd', skill: 'thunder_claw' },
      { name: 'サンダーバード', elem: 'sky', ct: 1.5, hp: 144, atk: 46, def: 10, inherit: 21, trait: 'atk_break_touch', skill: 'spark_chain' },
      { name: 'スカイゴーレム', elem: 'earth', ct: 2.4, hp: 192, atk: 40, def: 18, inherit: 21, trait: 'def_break_touch', skill: 'lightning_spear' },
      { name: 'エンジェル', elem: 'light', ct: 1.8, hp: 158, atk: 47, def: 13, inherit: 22, trait: 'debuff_extend', skill: 'tailwind_strike' },
      { name: 'ストームドラゴン', elem: 'sky', ct: 2.0, hp: 210, atk: 49, def: 16, inherit: 23, trait: 'status_master', skill: 'gale_blind' }
    ]
  },
  {
    stage: 7, name: '幽玄の沼地',
    monsters: [
      { name: 'アクアスライム', elem: 'water', ct: 1.8, hp: 155, atk: 43, def: 12, inherit: 19, trait: 'status_resist', skill: 'heaven_thunder' },
      { name: 'ポイズントード', elem: 'dark', ct: 2.0, hp: 168, atk: 45, def: 13, inherit: 20, trait: 'status_immune_poison', skill: 'shadow_bite' },
      { name: 'マッドクラブ', elem: 'earth', ct: 2.3, hp: 194, atk: 44, def: 17, inherit: 20, trait: 'status_immune_burn', skill: 'shadow_fang', img: '/images/mon_crab.png' },
      { name: 'スワンプサーペント', elem: 'water', ct: 1.8, hp: 162, atk: 49, def: 12, inherit: 21, trait: 'status_immune_para', skill: 'dark_mist' },
      { name: 'ミストジェリー', elem: 'dark', ct: 1.9, hp: 156, atk: 51, def: 11, inherit: 21, trait: 'status_immune_freeze', skill: 'shadow_wave' },
      { name: 'ボッグウィスプ', elem: 'dark', ct: 1.7, hp: 152, atk: 53, def: 10, inherit: 21, trait: 'poison_touch', skill: 'abyss_orb' },
      { name: 'ボッグトレント', elem: 'earth', ct: 2.4, hp: 206, atk: 48, def: 18, inherit: 22, trait: 'burn_touch', skill: 'venom_fang' },
      { name: 'ボッグリーチ', elem: 'dark', ct: 1.9, hp: 174, atk: 55, def: 12, inherit: 22, trait: 'para_touch', skill: 'deadly_venom' },
      { name: 'スワンプトータス', elem: 'water', ct: 2.1, hp: 198, atk: 56, def: 14, inherit: 23, trait: 'bleed_touch', skill: 'toxic_cloud' },
      { name: 'ヒュドラ', elem: 'water', ct: 2.1, hp: 226, atk: 59, def: 16, inherit: 24, trait: 'status_hunter', skill: 'blood_drain' }
    ]
  },
  {
    stage: 8, name: '竜の渓谷',
    monsters: [
      { name: 'プチドラゴン', elem: 'fire', ct: 1.7, hp: 174, atk: 58, def: 13, inherit: 21, trait: 'poison_detonate', skill: 'soul_harvest' },
      { name: 'ロックドレイク', elem: 'earth', ct: 2.1, hp: 204, atk: 56, def: 17, inherit: 21, trait: 'burn_detonate', skill: 'curse_bolt' },
      { name: 'ワイバーン', elem: 'sky', ct: 1.7, hp: 186, atk: 62, def: 14, inherit: 22, trait: 'wisdom', skill: 'nightmare_gaze', img: '/images/mon_wyvern.png' },
      { name: 'サンドワーム', elem: 'earth', ct: 2.2, hp: 210, atk: 60, def: 16, inherit: 21, trait: 'fortune', skill: 'abyssal_doom' },
      { name: 'シードラゴン', elem: 'water', ct: 1.9, hp: 196, atk: 64, def: 14, inherit: 22, trait: 'lucky_drop', skill: 'light_ray' },
      { name: 'バジリスク', elem: 'dark', ct: 1.8, hp: 192, atk: 66, def: 14, inherit: 23, trait: 'beast_charmer', skill: 'holy_shield_bash' },
      { name: 'キマイラ', elem: 'fire', ct: 1.9, hp: 205, atk: 68, def: 15, inherit: 23, trait: 'valor_plus', skill: 'light_slash' },
      { name: 'ベヒーモス', elem: 'earth', ct: 2.4, hp: 238, atk: 66, def: 19, inherit: 24, trait: 'vitality_plus', skill: 'holy_beam' },
      { name: 'アースドラゴン', elem: 'earth', ct: 2.2, hp: 234, atk: 70, def: 18, inherit: 24, trait: 'iron_guard_plus', skill: 'radiant_burst' },
      { name: 'フレイムドラゴン', elem: 'fire', ct: 2.0, hp: 248, atk: 74, def: 18, inherit: 25, trait: 'agility_plus', skill: 'flash_flare' }
    ]
  },
  {
    stage: 9, name: '魔王城前',
    monsters: [
      { name: 'グレムリン', elem: 'dark', ct: 1.6, hp: 196, atk: 75, def: 15, inherit: 22, trait: 'focus_plus', skill: 'sacred_smite' },
      { name: 'ミノタウロス', elem: 'earth', ct: 2.1, hp: 236, atk: 74, def: 20, inherit: 23, trait: 'skill_mastery_plus', skill: 'divine_purge' },
      { name: 'デュラハン', elem: 'dark', ct: 1.9, hp: 228, atk: 78, def: 19, inherit: 23, trait: 'first_edge_plus', skill: 'solar_strike' },
      { name: 'ファントムホース', elem: 'dark', ct: 1.6, hp: 214, atk: 82, def: 16, inherit: 24, trait: 'guts_plus', skill: 'angelic_ray' },
      { name: 'バンシー', elem: 'dark', ct: 1.8, hp: 204, atk: 81, def: 15, inherit: 24, trait: 'drain_soul_plus', skill: 'minor_heal' },
      { name: 'ケルベロス', elem: 'fire', ct: 1.6, hp: 226, atk: 86, def: 17, inherit: 24, trait: 'crit_edge_plus', skill: 'party_heal' },
      { name: 'マンティコア', elem: 'fire', ct: 1.8, hp: 232, atk: 85, def: 17, inherit: 24, trait: 'crit_master_plus', skill: 'grand_heal' },
      { name: 'リッチ', elem: 'dark', ct: 1.9, hp: 212, atk: 89, def: 16, inherit: 25, trait: 'executioner_plus', skill: 'regen_breeze' },
      { name: 'アークデーモン', elem: 'dark', ct: 1.8, hp: 254, atk: 90, def: 19, inherit: 25, trait: 'giant_killer_plus', skill: 'aqua_cure' },
      { name: 'デーモンロード', elem: 'dark', ct: 1.9, hp: 285, atk: 94, def: 22, inherit: 26, trait: 'armor_pierce_plus', skill: 'holy_barrier' }
    ]
  },
  {
    stage: 10, name: '創世の神殿',
    monsters: [
      { name: 'ホーリーウィスプ', elem: 'light', ct: 1.6, hp: 224, atk: 93, def: 18, inherit: 24, trait: 'regeneration_plus', skill: 'earth_aegis' },
      { name: 'セレスティアルバード', elem: 'sky', ct: 1.5, hp: 232, atk: 96, def: 18, inherit: 25, trait: 'thorns_plus', skill: 'war_cry' },
      { name: 'スフィンクス', elem: 'light', ct: 2.0, hp: 268, atk: 98, def: 22, inherit: 25, trait: 'evasion_step_plus', skill: 'iron_formation' },
      { name: 'オリハルコンゴーレム', elem: 'earth', ct: 2.4, hp: 312, atk: 96, def: 27, inherit: 26, trait: 'damage_cut_plus', skill: 'haste_wind' },
      { name: 'ユニコーン', elem: 'light', ct: 1.6, hp: 248, atk: 101, def: 20, inherit: 26, trait: 'start_barrier_plus', skill: 'hero_anthem' },
      { name: 'アークグリフォン', elem: 'sky', ct: 1.6, hp: 256, atk: 104, def: 21, inherit: 26, trait: 'heal_boost_plus', skill: 'berserk_rage' },
      { name: 'リヴァイアサン', elem: 'water', ct: 2.1, hp: 294, atk: 103, def: 23, inherit: 27, trait: 'status_resist_plus', skill: 'focus_mind', img: '/images/mon_whale.png' },
      { name: 'フェニックス', elem: 'fire', ct: 1.6, hp: 258, atk: 109, def: 20, inherit: 27, trait: 'wisdom_plus', skill: 'mirror_stance' },
      { name: 'セラフィム', elem: 'light', ct: 1.7, hp: 276, atk: 112, def: 23, inherit: 28, trait: 'fortune_plus', skill: 'dragon_aura' },
      { name: 'エンシェントドラゴン', elem: 'light', ct: 2.0, hp: 340, atk: 118, def: 28, inherit: 30, trait: 'legend_aura', skill: 'intimidate_roar' }
    ]
  }
);

const ALL_MONSTER_SPECIES = [];
const STAGE_MONSTERS = {};

STAGE_DATA.forEach(stObj => {
  const count = stObj.monsters.length || 1;
  const avgHp = stObj.monsters.reduce((sum, x) => sum + (Number(x.hp) || 100), 0) / count;
  const avgAtk = stObj.monsters.reduce((sum, x) => sum + (Number(x.atk) || 18), 0) / count;
  const avgDef = stObj.monsters.reduce((sum, x) => sum + (Number(x.def) || 8), 0) / count;
  const avgCt = stObj.monsters.reduce((sum, x) => sum + (Number(x.ct) || 1.9), 0) / count;
  const list = stObj.monsters.map((m, idx) => {
    const rawHp = (Number(m.hp) || avgHp) / avgHp;
    const rawAtk = (Number(m.atk) || avgAtk) / avgAtk;
    const rawDef = (Number(m.def) || avgDef) / avgDef;
    const rawCt = Number(m.ct) || avgCt;
    const ctRatio = rawCt / avgCt;

    // 特徴（速攻・耐久・重火力）を残しつつ、行動速度とのトレードオフで合計予算を調整
    const ctBudgetAdjust = Math.max(-0.18, Math.min(0.22, (ctRatio - 1.0) * 0.65));
    const targetSum = 3.0 + ctBudgetAdjust;
    const rawSum = rawHp + rawAtk + rawDef || 3.0;
    const scale = targetSum / rawSum;

    const hpRatio = Math.max(0.82, Math.min(1.24, rawHp * scale));
    const atkRatio = Math.max(0.82, Math.min(1.24, rawAtk * scale));
    const defRatio = Math.max(0.75, Math.min(1.38, rawDef * scale));
    const ctVal = Math.max(2.45, Math.min(3.45, Number((2.9 + (rawCt - avgCt) * 0.75).toFixed(2))));

    return {
      id: `s${stObj.stage}_${idx}`,
      no: (stObj.stage - 1) * 10 + idx + 1,
      stage: stObj.stage,
      idx,
      name: m.name,
      elem: m.elem || 'none',
      ct: ctVal,
      baseHp: Math.round(100 * hpRatio),
      baseAtk: Math.round(18 * atkRatio),
      baseDef: Math.round(8 * defRatio),
      inheritRate: 20,
      innateTrait: m.trait,
      innateSkill: m.skill,
      imgFile: m.img || null
    };
  });
  STAGE_MONSTERS[stObj.stage] = list;
  ALL_MONSTER_SPECIES.push(...list);
});
function getSpeciesData(name) {
  const clean = normalizeSpeciesName(name);
  return ALL_MONSTER_SPECIES.find(x => x.name === clean) || ALL_MONSTER_SPECIES[0];
}

function getStageInfo(stg) {
  return STAGE_DATA.find(s => s.stage === stg) || STAGE_DATA[0];
}

function getFixedWaveEnemies(stg, floor, wave) {
  const curPool = STAGE_MONSTERS[stg] || STAGE_MONSTERS[1];
  const prevPool = stg > 1 ? STAGE_MONSTERS[stg - 1] : null;
  const seed = stg * 10000 + floor * 17 + wave * 7;

  let count = 1;
  if (wave === 5) count = (floor % 2 === 0) ? 3 : 2;
  else if (wave >= 3) count = 2 + (seed % 2);
  else count = 1 + ((floor + wave) % 2);

  const sameSpeciesWave = ((floor * 3 + wave) % 3 === 0) && count >= 2;
  const mainIdx = (floor + wave * 2) % 10;

  const stageScale = Math.pow(1.36, stg - 1);
  const floorScale = 1 + (floor - 1) * 0.08;
  const waveScale = (wave === 5) ? 1.35 : (1 + (wave - 1) * 0.04);
  const totalMult = stageScale * floorScale * waveScale;

  const enemies = [];
  for (let i = 0; i < count; i++) {
    let sp;
    if (prevPool && i > 0 && ((floor + wave + i) % 3 === 0)) {
      sp = prevPool[(floor + i * 2) % 10];
    } else {
      let pickIdx = sameSpeciesWave ? mainIdx : (mainIdx + i * 3) % 10;
      if (wave === 5 && i === 0) pickIdx = 9;
      sp = curPool[pickIdx];
    }

    const maxHp = Math.floor(sp.baseHp * 0.85 * totalMult);
    enemies.push({
      slot: i,
      name: (wave === 5 && i === 0) ? `[強敵] ${sp.name}` : sp.name,
      rawName: sp.name,
      elem: sp.elem,
      maxHp,
      hp: maxHp,
      atk: Math.floor(sp.baseAtk * 0.68 * totalMult),
      def: Math.floor(sp.baseDef * 0.35 * totalMult),
      ct: 0,
      ctMax: Number(sp.ct) || 2.5,
      curCt: 0,
      expReward: Math.floor((14 + stg * 16 + floor * 3) * (wave === 5 ? 1.5 : 1.0) / count),
      goldReward: Math.floor((16 + stg * 20 + floor * 4) * (wave === 5 ? 1.5 : 1.0) / count)
    });
  }
  return enemies;
}

function getBreedResultSpecies(monA, monB) {
  const spA = getSpeciesData(monA.name);
  const spB = getSpeciesData(monB.name);

  let targetStage = Math.min(spA.stage, spB.stage);
  const nextPlus = Math.max(monA.plus || 0, monB.plus || 0) + 1;

  if (spA.stage === spB.stage && nextPlus >= 2 && spA.stage < 10) {
    targetStage = spA.stage + 1;
  } else if (spA.stage !== spB.stage) {
    targetStage = Math.floor((spA.stage + spB.stage) / 2);
  }

  const pool = STAGE_MONSTERS[targetStage];
  let resIdx = (spA.idx + spB.idx + 1) % pool.length;
  if (pool[resIdx].name === spA.name || pool[resIdx].name === spB.name) {
    resIdx = (resIdx + 2) % pool.length;
  }
  return pool[resIdx];
}

const validDefaultMonsterImages = {};
function initDefaultMonsterImages() {
  ALL_MONSTER_SPECIES.forEach(m => {
    if (!m.imgFile || validDefaultMonsterImages[m.name]) return;
    const img = new Image();
    img.onload = () => { validDefaultMonsterImages[m.name] = m.imgFile; };
    img.src = m.imgFile;
  });
}

function getDefaultMonsterVisual(name) {
  const cleanName = String(name || '').replace(/^\[強敵\]\s*/, '');
  if (typeof officialAssets === 'object' && officialAssets && officialAssets[`mon:${cleanName}`]) {
    return officialAssets[`mon:${cleanName}`];
  }
  const sp = getSpeciesData(cleanName);
  if (sp && sp.imgFile) return sp.imgFile;
  if (validDefaultMonsterImages[cleanName]) return validDefaultMonsterImages[cleanName];
  if (sp && validDefaultMonsterImages[sp.name]) return validDefaultMonsterImages[sp.name];
  return '/images/mon_slime.png';
}

var speciesOverrides = {};
try {
  const savedOverrides = localStorage.getItem('ff_species_overrides');
  if (savedOverrides) {
    speciesOverrides = JSON.parse(savedOverrides) || {};
  }
} catch (e) {
  speciesOverrides = {};
}

function loadAndApplyOverrides() {
  if (!speciesOverrides || typeof speciesOverrides !== 'object') {
    speciesOverrides = {};
    return;
  }
  Object.keys(speciesOverrides).forEach(origName => {
    const override = speciesOverrides[origName];
    if (!override) return;
    const sp = ALL_MONSTER_SPECIES.find(x => x.name === origName);
    if (sp) {
      if (override.name && override.name.trim()) {
        const newName = override.name.trim();
        sp.name = newName;
        LEGACY_SPECIES_NAME_MAP[origName] = newName;
      }
      if (override.elem) sp.elem = override.elem;
      if (override.innateSkill) sp.innateSkill = override.innateSkill;
      if (override.innateTrait) sp.innateTrait = override.innateTrait;
    }
  });
}

loadAndApplyOverrides();

function applySpeciesMasterOverride(originalSpeciesName, newName, newElem, newSkillId, newTraitId) {
  const sp = ALL_MONSTER_SPECIES.find(x => x.name === originalSpeciesName);
  if (!sp) return;

  const oldName = sp.name;
  const finalName = (newName && newName.trim()) ? newName.trim() : oldName;

  if (finalName !== oldName) {
    sp.name = finalName;
    delete LEGACY_SPECIES_NAME_MAP[oldName];

    // 1. 所持モンスターの整合
    if (Array.isArray(captured)) {
      captured.forEach(m => {
        if (!m) return;
        const mSp = getSpeciesData(m.name);
        if (mSp && mSp.id === sp.id) {
          m.name = finalName;
          if (newElem) m.elem = newElem;
        }
      });
    }

    // 2. スキン管理の整合
    if (typeof speciesSkins === 'object' && speciesSkins && speciesSkins[oldName]) {
      speciesSkins[finalName] = speciesSkins[oldName];
      delete speciesSkins[oldName];
    }

    // 3. アイコン設定の整合
    if (typeof iconConfig === 'object' && iconConfig && iconConfig.species === oldName) {
      iconConfig.species = finalName;
    }

    // 4. 図鑑登録の整合
    if (typeof discoveredSpecies === 'object' && discoveredSpecies && discoveredSpecies[oldName]) {
      discoveredSpecies[finalName] = true;
      delete discoveredSpecies[oldName];
    }

    // 5. 公式画像アセットキーの整合
    if (typeof officialAssets === 'object' && officialAssets && officialAssets[`mon:${oldName}`]) {
      officialAssets[`mon:${finalName}`] = officialAssets[`mon:${oldName}`];
      delete officialAssets[`mon:${oldName}`];
      if (typeof syncOfficialAssetToCloud === 'function') {
        syncOfficialAssetToCloud(`mon:${finalName}`, officialAssets[`mon:${finalName}`]);
      }
    }

    // 6. アセット保護ロックの整合
    try {
      const rawLocks = localStorage.getItem('ff_asset_locks');
      if (rawLocks) {
        const locks = JSON.parse(rawLocks);
        if (locks && typeof locks === 'object') {
          let changed = false;
          Object.keys(locks).forEach(k => {
            if (k.startsWith(`skin:${oldName}:`)) {
              const rest = k.slice(`skin:${oldName}:`.length);
              locks[`skin:${finalName}:${rest}`] = locks[k];
              delete locks[k];
              changed = true;
            }
          });
          if (changed) localStorage.setItem('ff_asset_locks', JSON.stringify(locks));
        }
      }
    } catch (e) {}

    // 7. アトリエ種族セレクトの整合
  if (typeof refreshAiSpeciesSelects === 'function') refreshAiSpeciesSelects();
  if (typeof renderSpeciesGallery === 'function') renderSpeciesGallery();
}

if (newElem) {
  sp.elem = newElem;
}
if (newSkillId) {
  sp.innateSkill = newSkillId;
}
if (newTraitId) {
  sp.innateTrait = newTraitId;
}

const recordKey = originalSpeciesName;
if (!speciesOverrides[recordKey]) speciesOverrides[recordKey] = {};
if (finalName) speciesOverrides[recordKey].name = finalName;
if (newElem) speciesOverrides[recordKey].elem = newElem;
if (newSkillId) speciesOverrides[recordKey].innateSkill = newSkillId;
if (newTraitId) speciesOverrides[recordKey].innateTrait = newTraitId;

if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
}

window.applySpeciesMasterOverride = applySpeciesMasterOverride;
window.addEventListener('DOMContentLoaded', initDefaultMonsterImages);
