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
      { name: 'スライム', elem: 'water', ct: 1.8, hp: 58, atk: 10, def: 3, inherit: 14, trait: 'wisdom', skill: 'tackle', img: '/images/mon_slime.png' },
      { name: 'プチバット', elem: 'sky', ct: 1.5, hp: 52, atk: 11, def: 2, inherit: 13, trait: 'agility', skill: 'wind_slash' },
      { name: 'マンドラゴラ', elem: 'earth', ct: 1.9, hp: 62, atk: 11, def: 4, inherit: 14, trait: 'vitality', skill: 'earth_spike' },
      { name: 'フォレストウルフ', elem: 'earth', ct: 1.7, hp: 66, atk: 13, def: 4, inherit: 15, trait: 'valor', skill: 'double_strike', img: '/images/mon_fox.png' },
      { name: 'ゴブリン', elem: 'earth', ct: 1.9, hp: 68, atk: 13, def: 4, inherit: 15, trait: 'fortune', skill: 'heavy_blow' },
      { name: 'コボルト', elem: 'fire', ct: 1.8, hp: 65, atk: 14, def: 4, inherit: 15, trait: 'first_edge', skill: 'fire_fang' },
      { name: 'ウィスプ', elem: 'light', ct: 1.6, hp: 56, atk: 14, def: 3, inherit: 14, trait: 'focus', skill: 'light_ray' },
      { name: 'ケイブラット', elem: 'dark', ct: 1.6, hp: 60, atk: 13, def: 3, inherit: 14, trait: 'drain_soul', skill: 'shadow_bite' },
      { name: 'キラービー', elem: 'sky', ct: 1.7, hp: 62, atk: 15, def: 3, inherit: 16, trait: 'skill_mastery', skill: 'gale_arrow' },
      { name: 'ホブゴブリン', elem: 'fire', ct: 2.0, hp: 82, atk: 16, def: 6, inherit: 17, trait: 'valor', skill: 'flame_slash' }
    ]
  },
  {
    stage: 2, name: '深緑の森',
    monsters: [
      { name: 'ポイズンマッシュ', elem: 'dark', ct: 2.2, hp: 84, atk: 13, def: 8, inherit: 15, trait: 'iron_guard', skill: 'toxic_cloud' },
      { name: 'シルフ', elem: 'sky', ct: 1.5, hp: 68, atk: 16, def: 4, inherit: 16, trait: 'agility', skill: 'aero_cutter' },
      { name: 'リザードマン', elem: 'water', ct: 1.9, hp: 82, atk: 17, def: 6, inherit: 16, trait: 'valor', skill: 'aqua_thrust', img: '/images/mon_lizard.png' },
      { name: 'ピクシー', elem: 'light', ct: 1.6, hp: 76, atk: 18, def: 5, inherit: 18, trait: 'first_edge', skill: 'light_ray' },
      { name: 'キラーマンティス', elem: 'sky', ct: 1.6, hp: 80, atk: 20, def: 5, inherit: 18, trait: 'focus', skill: 'aero_cutter' },
      { name: 'インプ', elem: 'fire', ct: 1.9, hp: 74, atk: 21, def: 4, inherit: 17, trait: 'skill_mastery', skill: 'fire_ball' },
      { name: 'ブラックパンサー', elem: 'dark', ct: 1.8, hp: 80, atk: 19, def: 6, inherit: 16, trait: 'drain_soul', skill: 'shadow_fang' },
      { name: 'トレント', elem: 'earth', ct: 2.5, hp: 112, atk: 16, def: 11, inherit: 19, trait: 'iron_guard', skill: 'rock_crush' },
      { name: 'ワーウルフ', elem: 'dark', ct: 1.7, hp: 92, atk: 22, def: 6, inherit: 18, trait: 'guts', skill: 'double_strike' },
      { name: 'グリズリー', elem: 'earth', ct: 2.3, hp: 110, atk: 23, def: 8, inherit: 19, trait: 'vitality', skill: 'earth_quake', img: '/images/mon_grizzly.png' }
    ]
  },
  {
    stage: 3, name: '古代遺跡',
    monsters: [
      { name: 'スケルトン', elem: 'dark', ct: 1.8, hp: 92, atk: 23, def: 6, inherit: 17, trait: 'first_edge', skill: 'cross_slash' },
      { name: 'ロックゴーレム', elem: 'earth', ct: 2.5, hp: 128, atk: 20, def: 14, inherit: 18, trait: 'iron_guard', skill: 'rock_crush' },
      { name: 'ガーゴイル', elem: 'earth', ct: 2.1, hp: 116, atk: 24, def: 11, inherit: 18, trait: 'iron_guard', skill: 'heavy_blow' },
      { name: 'ゴースト', elem: 'dark', ct: 1.7, hp: 88, atk: 25, def: 5, inherit: 17, trait: 'agility', skill: 'dark_mist' },
      { name: 'ミミック', elem: 'dark', ct: 1.9, hp: 102, atk: 26, def: 8, inherit: 18, trait: 'fortune', skill: 'shadow_bite' },
      { name: 'リビングアーマー', elem: 'earth', ct: 2.3, hp: 130, atk: 24, def: 13, inherit: 19, trait: 'iron_guard', skill: 'shield_bash' },
      { name: 'ポイズンスコーピオン', elem: 'dark', ct: 1.8, hp: 96, atk: 26, def: 7, inherit: 17, trait: 'focus', skill: 'deadly_venom' },
      { name: 'グリフォン', elem: 'sky', ct: 1.6, hp: 108, atk: 28, def: 8, inherit: 20, trait: 'first_edge', skill: 'sky_dive' },
      { name: 'ゲイザー', elem: 'dark', ct: 2.0, hp: 92, atk: 29, def: 6, inherit: 19, trait: 'skill_mastery', skill: 'nightmare_gaze' },
      { name: '古代の守護巨像', elem: 'light', ct: 2.4, hp: 136, atk: 29, def: 14, inherit: 21, trait: 'vitality', skill: 'holy_beam' }
    ]
  },
  {
    stage: 4, name: '灼熱の火山',
    monsters: [
      { name: 'マグマスライム', elem: 'fire', ct: 1.8, hp: 108, atk: 24, def: 7, inherit: 17, trait: 'vitality', skill: 'fire_ball' },
      { name: 'ファイアバット', elem: 'fire', ct: 1.5, hp: 98, atk: 27, def: 6, inherit: 17, trait: 'agility', skill: 'ember_spark' },
      { name: 'サラマンダー', elem: 'fire', ct: 1.8, hp: 114, atk: 28, def: 8, inherit: 18, trait: 'fire_soul', skill: 'flame_breath' },
      { name: 'マグマゴーレム', elem: 'earth', ct: 2.4, hp: 144, atk: 26, def: 15, inherit: 19, trait: 'iron_guard', skill: 'rock_crush' },
      { name: 'フレイムハウンド', elem: 'fire', ct: 1.7, hp: 116, atk: 30, def: 8, inherit: 18, trait: 'valor', skill: 'fire_fang' },
      { name: 'フレイムインプ', elem: 'fire', ct: 1.9, hp: 106, atk: 31, def: 7, inherit: 18, trait: 'skill_mastery', skill: 'fire_ball' },
      { name: 'フレイムホーク', elem: 'sky', ct: 1.6, hp: 104, atk: 30, def: 7, inherit: 18, trait: 'agility', skill: 'gale_storm' },
      { name: 'ラヴァワーム', elem: 'earth', ct: 2.2, hp: 138, atk: 29, def: 12, inherit: 19, trait: 'guts', skill: 'earth_quake' },
      { name: 'マグマビートル', elem: 'fire', ct: 1.8, hp: 118, atk: 31, def: 9, inherit: 19, trait: 'focus', skill: 'burn_claw' },
      { name: 'イフリート', elem: 'fire', ct: 2.0, hp: 148, atk: 34, def: 10, inherit: 21, trait: 'fire_soul', skill: 'blaze_nova' }
    ]
  },
  {
    stage: 5, name: '氷結の雪原',
    monsters: [
      { name: 'フロストスライム', elem: 'water', ct: 1.8, hp: 124, atk: 32, def: 9, inherit: 19, trait: 'vitality', skill: 'water_pulse' },
      { name: 'アイスウルフ', elem: 'water', ct: 1.6, hp: 126, atk: 35, def: 8, inherit: 20, trait: 'agility', skill: 'frost_bite' },
      { name: 'スノウファルコン', elem: 'sky', ct: 1.6, hp: 120, atk: 36, def: 8, inherit: 20, trait: 'focus', skill: 'gale_storm' },
      { name: 'イエティ', elem: 'earth', ct: 2.3, hp: 162, atk: 36, def: 13, inherit: 21, trait: 'guts', skill: 'heavy_blow' },
      { name: '氷の精霊', elem: 'water', ct: 1.8, hp: 122, atk: 38, def: 8, inherit: 20, trait: 'water_soul', skill: 'blizzard_breath' },
      { name: 'クリスタルゴーレム', elem: 'earth', ct: 2.5, hp: 168, atk: 34, def: 16, inherit: 21, trait: 'iron_guard', skill: 'earth_quake' },
      { name: 'オーロラウィスプ', elem: 'light', ct: 1.7, hp: 124, atk: 39, def: 9, inherit: 21, trait: 'light_soul', skill: 'holy_beam' },
      { name: 'フロストワイバーン', elem: 'sky', ct: 1.9, hp: 146, atk: 40, def: 10, inherit: 22, trait: 'sky_soul', skill: 'gale_storm' },
      { name: 'フェンリル', elem: 'dark', ct: 1.6, hp: 144, atk: 42, def: 10, inherit: 22, trait: 'first_edge', skill: 'shadow_fang' },
      { name: 'フロストドラゴン', elem: 'water', ct: 2.2, hp: 185, atk: 43, def: 14, inherit: 23, trait: 'water_soul', skill: 'absolute_zero' }
    ]
  }
];
STAGE_DATA.push(
  {
    stage: 6, name: '天空の浮島',
    monsters: [
      { name: 'クラウドスライム', elem: 'sky', ct: 1.7, hp: 136, atk: 37, def: 9, inherit: 19, trait: 'vitality', skill: 'wind_slash' },
      { name: 'ストームイーグル', elem: 'sky', ct: 1.5, hp: 128, atk: 40, def: 8, inherit: 19, trait: 'agility', skill: 'gale_storm' },
      { name: 'ハーピー', elem: 'sky', ct: 1.6, hp: 132, atk: 41, def: 9, inherit: 20, trait: 'fortune', skill: 'aero_cutter' },
      { name: 'スカイオウル', elem: 'sky', ct: 1.6, hp: 134, atk: 42, def: 9, inherit: 20, trait: 'focus', skill: 'sky_dive', img: '/images/mon_owl.png' },
      { name: 'テンペストレイ', elem: 'sky', ct: 1.7, hp: 142, atk: 43, def: 10, inherit: 20, trait: 'sky_soul', skill: 'gale_storm' },
      { name: 'ペガサス', elem: 'light', ct: 1.6, hp: 150, atk: 43, def: 12, inherit: 21, trait: 'first_edge', skill: 'holy_beam' },
      { name: 'サンダーバード', elem: 'sky', ct: 1.5, hp: 144, atk: 46, def: 10, inherit: 21, trait: 'agility', skill: 'heaven_thunder' },
      { name: 'スカイゴーレム', elem: 'earth', ct: 2.4, hp: 192, atk: 40, def: 18, inherit: 21, trait: 'iron_guard', skill: 'rock_crush' },
      { name: 'エンジェル', elem: 'light', ct: 1.8, hp: 158, atk: 47, def: 13, inherit: 22, trait: 'light_soul', skill: 'angelic_ray' },
      { name: 'ストームドラゴン', elem: 'sky', ct: 2.0, hp: 210, atk: 49, def: 16, inherit: 23, trait: 'sky_soul', skill: 'tempest_wing' }
    ]
  },
  {
    stage: 7, name: '幽玄の沼地',
    monsters: [
      { name: 'アクアスライム', elem: 'water', ct: 1.8, hp: 155, atk: 43, def: 12, inherit: 19, trait: 'vitality', skill: 'water_pulse' },
      { name: 'ポイズントード', elem: 'dark', ct: 2.0, hp: 168, atk: 45, def: 13, inherit: 20, trait: 'iron_guard', skill: 'toxic_cloud' },
      { name: 'マッドクラブ', elem: 'earth', ct: 2.3, hp: 194, atk: 44, def: 17, inherit: 20, trait: 'iron_guard', skill: 'rock_crush', img: '/images/mon_crab.png' },
      { name: 'スワンプサーペント', elem: 'water', ct: 1.8, hp: 162, atk: 49, def: 12, inherit: 21, trait: 'water_soul', skill: 'aqua_thrust' },
      { name: 'ミストジェリー', elem: 'dark', ct: 1.9, hp: 156, atk: 51, def: 11, inherit: 21, trait: 'skill_mastery', skill: 'dark_mist' },
      { name: 'ボッグウィスプ', elem: 'dark', ct: 1.7, hp: 152, atk: 53, def: 10, inherit: 21, trait: 'drain_soul', skill: 'shadow_wave' },
      { name: 'ボッグトレント', elem: 'earth', ct: 2.4, hp: 206, atk: 48, def: 18, inherit: 22, trait: 'vitality', skill: 'earth_quake' },
      { name: 'ボッグリーチ', elem: 'dark', ct: 1.9, hp: 174, atk: 55, def: 12, inherit: 22, trait: 'dark_soul', skill: 'shadow_wave' },
      { name: 'スワンプトータス', elem: 'water', ct: 2.1, hp: 198, atk: 56, def: 14, inherit: 23, trait: 'water_soul', skill: 'tidal_wave' },
      { name: 'ヒュドラ', elem: 'water', ct: 2.1, hp: 226, atk: 59, def: 16, inherit: 24, trait: 'drain_soul', skill: 'grand_deluge' }
    ]
  },
  {
    stage: 8, name: '竜の渓谷',
    monsters: [
      { name: 'プチドラゴン', elem: 'fire', ct: 1.7, hp: 174, atk: 58, def: 13, inherit: 21, trait: 'valor', skill: 'fire_fang' },
      { name: 'ロックドレイク', elem: 'earth', ct: 2.1, hp: 204, atk: 56, def: 17, inherit: 21, trait: 'iron_guard', skill: 'rock_crush' },
      { name: 'ワイバーン', elem: 'sky', ct: 1.7, hp: 186, atk: 62, def: 14, inherit: 22, trait: 'sky_soul', skill: 'sky_dive', img: '/images/mon_wyvern.png' },
      { name: 'サンドワーム', elem: 'earth', ct: 2.2, hp: 210, atk: 60, def: 16, inherit: 21, trait: 'earth_soul', skill: 'earth_quake' },
      { name: 'シードラゴン', elem: 'water', ct: 1.9, hp: 196, atk: 64, def: 14, inherit: 22, trait: 'water_soul', skill: 'tidal_wave' },
      { name: 'バジリスク', elem: 'dark', ct: 1.8, hp: 192, atk: 66, def: 14, inherit: 23, trait: 'dark_soul', skill: 'shadow_fang' },
      { name: 'キマイラ', elem: 'fire', ct: 1.9, hp: 205, atk: 68, def: 15, inherit: 23, trait: 'guts', skill: 'blaze_nova' },
      { name: 'ベヒーモス', elem: 'earth', ct: 2.4, hp: 238, atk: 66, def: 19, inherit: 24, trait: 'vitality', skill: 'earth_quake' },
      { name: 'アースドラゴン', elem: 'earth', ct: 2.2, hp: 234, atk: 70, def: 18, inherit: 24, trait: 'earth_soul', skill: 'earth_quake' },
      { name: 'フレイムドラゴン', elem: 'fire', ct: 2.0, hp: 248, atk: 74, def: 18, inherit: 25, trait: 'fire_soul', skill: 'meteor_flame' }
    ]
  },
  {
    stage: 9, name: '魔王城前',
    monsters: [
      { name: 'グレムリン', elem: 'dark', ct: 1.6, hp: 196, atk: 75, def: 15, inherit: 22, trait: 'agility', skill: 'dark_mist' },
      { name: 'ミノタウロス', elem: 'earth', ct: 2.1, hp: 236, atk: 74, def: 20, inherit: 23, trait: 'iron_guard', skill: 'rock_crush' },
      { name: 'デュラハン', elem: 'dark', ct: 1.9, hp: 228, atk: 78, def: 19, inherit: 23, trait: 'iron_guard', skill: 'shadow_wave' },
      { name: 'ファントムホース', elem: 'dark', ct: 1.6, hp: 214, atk: 82, def: 16, inherit: 24, trait: 'first_edge', skill: 'nightmare_gaze' },
      { name: 'バンシー', elem: 'dark', ct: 1.8, hp: 204, atk: 81, def: 15, inherit: 24, trait: 'drain_soul', skill: 'shadow_wave' },
      { name: 'ケルベロス', elem: 'fire', ct: 1.6, hp: 226, atk: 86, def: 17, inherit: 24, trait: 'fire_soul', skill: 'blaze_nova' },
      { name: 'マンティコア', elem: 'fire', ct: 1.8, hp: 232, atk: 85, def: 17, inherit: 24, trait: 'guts', skill: 'crimson_burst' },
      { name: 'リッチ', elem: 'dark', ct: 1.9, hp: 212, atk: 89, def: 16, inherit: 25, trait: 'skill_mastery', skill: 'abyss_orb' },
      { name: 'アークデーモン', elem: 'dark', ct: 1.8, hp: 254, atk: 90, def: 19, inherit: 25, trait: 'dark_soul', skill: 'abyss_orb' },
      { name: 'デーモンロード', elem: 'dark', ct: 1.9, hp: 285, atk: 94, def: 22, inherit: 26, trait: 'dark_soul', skill: 'abyss_orb' }
    ]
  },
  {
    stage: 10, name: '創世の神殿',
    monsters: [
      { name: 'ホーリーウィスプ', elem: 'light', ct: 1.6, hp: 224, atk: 93, def: 18, inherit: 24, trait: 'focus', skill: 'light_ray' },
      { name: 'セレスティアルバード', elem: 'sky', ct: 1.5, hp: 232, atk: 96, def: 18, inherit: 25, trait: 'agility', skill: 'tempest_wing' },
      { name: 'スフィンクス', elem: 'light', ct: 2.0, hp: 268, atk: 98, def: 22, inherit: 25, trait: 'wisdom', skill: 'radiant_burst' },
      { name: 'オリハルコンゴーレム', elem: 'earth', ct: 2.4, hp: 312, atk: 96, def: 27, inherit: 26, trait: 'iron_guard', skill: 'earth_quake' },
      { name: 'ユニコーン', elem: 'light', ct: 1.6, hp: 248, atk: 101, def: 20, inherit: 26, trait: 'first_edge', skill: 'divine_purge' },
      { name: 'アークグリフォン', elem: 'sky', ct: 1.6, hp: 256, atk: 104, def: 21, inherit: 26, trait: 'sky_soul', skill: 'tempest_wing' },
      { name: 'リヴァイアサン', elem: 'water', ct: 2.1, hp: 294, atk: 103, def: 23, inherit: 27, trait: 'water_soul', skill: 'grand_deluge', img: '/images/mon_whale.png' },
      { name: 'フェニックス', elem: 'fire', ct: 1.6, hp: 258, atk: 109, def: 20, inherit: 27, trait: 'guts', skill: 'phoenix_flare' },
      { name: 'セラフィム', elem: 'light', ct: 1.7, hp: 276, atk: 112, def: 23, inherit: 28, trait: 'light_soul', skill: 'radiant_burst' },
      { name: 'エンシェントドラゴン', elem: 'light', ct: 2.0, hp: 340, atk: 118, def: 28, inherit: 30, trait: 'light_soul', skill: 'radiant_burst' }
    ]
  }
);

const ALL_MONSTER_SPECIES = [];
const STAGE_MONSTERS = {};

STAGE_DATA.forEach(stObj => {
  const st = stObj.stage;
  const hpComp = 1 / (1 + (st - 1) * 0.115);
  const atkComp = 1 / (1 + (st - 1) * 0.28);
  const defComp = 1 / (1 + (st - 1) * 0.12);
  const list = stObj.monsters.map((m, idx) => ({
    id: `s${stObj.stage}_${idx}`,
    stage: stObj.stage,
    idx,
    name: m.name,
    elem: m.elem || 'none',
    ct: Number(((Number(m.ct) || 2.0) + 1.0).toFixed(2)),
    baseHp: Math.max(40, Math.round(m.hp * hpComp)),
    baseAtk: Math.max(8, Math.round(m.atk * atkComp)),
    baseDef: Math.max(2, Math.round(m.def * defComp)),
    inheritRate: m.inherit,
    innateTrait: m.trait,
    innateSkill: m.skill,
    imgFile: m.img || null
  }));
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

  const stageScale = Math.pow(1.26, stg - 1);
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

    const maxHp = Math.floor(sp.baseHp * 1.30 * totalMult);
    enemies.push({
      slot: i,
      name: (wave === 5 && i === 0) ? `[強敵] ${sp.name}` : sp.name,
      rawName: sp.name,
      elem: sp.elem,
      maxHp,
      hp: maxHp,
      atk: Math.floor(sp.baseAtk * 0.95 * totalMult),
      def: Math.floor(sp.baseDef * 0.65 * totalMult),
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

function resetGriffonsToDefault() {
  try {
    delete speciesOverrides['グリフォン'];
    delete speciesOverrides['アークグリフォン'];
    const raw = localStorage.getItem('ff_species_overrides');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        delete parsed['グリフォン'];
        delete parsed['アークグリフォン'];
        localStorage.setItem('ff_species_overrides', JSON.stringify(parsed));
      }
    }
  } catch (e) {}

  const g = ALL_MONSTER_SPECIES.find(x => x.id === 's3_7');
  if (g) {
    g.name = 'グリフォン';
    g.elem = 'sky';
    g.innateSkill = 'sky_dive';
    g.innateTrait = 'first_edge';
  }
  const ag = ALL_MONSTER_SPECIES.find(x => x.id === 's10_5');
  if (ag) {
    ag.name = 'アークグリフォン';
    ag.elem = 'sky';
    ag.innateSkill = 'tempest_wing';
    ag.innateTrait = 'sky_soul';
  }
}
window.resetGriffonsToDefault = resetGriffonsToDefault;

function loadAndApplyOverrides() {
  resetGriffonsToDefault();
  if (!speciesOverrides || typeof speciesOverrides !== 'object') {
    speciesOverrides = {};
    return;
  }
  Object.keys(speciesOverrides).forEach(origName => {
    if (origName === 'グリフォン' || origName === 'アークグリフォン') return;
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
