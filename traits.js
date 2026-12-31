// 王道ファンタジー戦闘特性マスター (traits.js) - 複数所持で重複適用（上限キャップあり）
const MONSTER_TRAITS = [
  // === 基本ステータス・攻撃・クリティカル系 ===
  { id: 'valor',                name: '戦士の心得',       desc: '攻撃力が15%上昇する',                                   stat: 'atk',            val: 0.15, cat: 'offense' },
  { id: 'vitality',             name: '生命の息吹',       desc: '最大HPが18%上昇する',                                   stat: 'hp',             val: 0.18, cat: 'defense' },
  { id: 'iron_guard',           name: '鉄壁の構え',       desc: '防御力が20%上昇する',                                   stat: 'def',            val: 0.20, cat: 'defense' },
  { id: 'agility',              name: '疾風の身のこなし', desc: '行動間隔（CT）が10%短縮される',                         stat: 'ct',             val: 0.10, cat: 'speed' },
  { id: 'focus',                name: '急所見切り',       desc: 'スキル発動率が8%上昇する',                              stat: 'rate',           val: 0.08, cat: 'skill' },
  { id: 'skill_mastery',        name: '技の熟練',         desc: 'スキル威力が18%上昇する',                               stat: 'skillMult',      val: 0.18, cat: 'skill' },
  { id: 'first_edge',           name: '先制の構え',       desc: '戦闘開始時のCTゲージが40%溜まる',                       stat: 'initCt',         val: 0.40, cat: 'speed' },
  { id: 'guts',                 name: '逆境の底力',       desc: 'HP50%以下で攻撃力が28%上昇する',                        stat: 'lowHpAtk',       val: 0.28, cat: 'offense' },
  { id: 'drain_soul',           name: '生命吸収',         desc: '攻撃時に与ダメージの10%HP回復',                         stat: 'heal',           val: 0.10, cat: 'sustain' },
  { id: 'mighty_blow',          name: '剛力無双',         desc: '攻撃力が22%上昇するが行動間隔が5%延びる',               stat: 'atk_heavy',      val: 0.22, penalty: { stat: 'ct', val: -0.05 }, cat: 'offense' },
  { id: 'crit_edge',            name: '急所狙い',         desc: 'クリティカル率が15%上昇する',                           stat: 'critRate',       val: 0.15, cat: 'offense' },
  { id: 'crit_master',          name: '会心の極意',       desc: 'クリティカルダメージが35%上昇する',                     stat: 'critDmg',        val: 0.35, cat: 'offense' },
  { id: 'executioner',          name: '処刑人',           desc: 'HP40%以下の敵への与ダメージが25%上昇する',              stat: 'execDmg',        val: 0.25, cat: 'offense' },
  { id: 'giant_killer',         name: '強敵討伐',         desc: 'ボス（強敵）への与ダメージが22%上昇する',              stat: 'bossDmg',        val: 0.22, cat: 'offense' },
  { id: 'full_hp_power',        name: '渾身の一撃',       desc: '自身のHP80%以上で攻撃力が24%上昇する',                  stat: 'highHpAtk',      val: 0.24, cat: 'offense' },
  { id: 'berserk_blood',        name: '狂戦士の血',       desc: '失ったHP割合に応じて攻撃力が最大35%上昇する',           stat: 'missingHpAtk',   val: 0.35, cat: 'offense' },
  { id: 'double_chance',        name: '追撃の構え',       desc: '攻撃後15%の確率で追加の通常攻撃を行う',                 stat: 'extraAtk',       val: 0.15, cat: 'offense' },
  { id: 'armor_pierce',         name: '装甲貫通',         desc: '敵の防御力を25%無視してダメージを与える',               stat: 'penetration',    val: 0.25, cat: 'offense' },

  // === 耐久・回復・反撃・防御系 ===
  { id: 'fortress',             name: '金剛不壊',         desc: '最大HPが12%、防御力が15%上昇する',                      stat: 'hp_def',         val: 0.12, sub: { stat: 'def', val: 0.15 }, cat: 'defense' },
  { id: 'endure',               name: '不屈の闘志',       desc: '戦闘中1度だけ致死ダメージをHP1で耐える',                stat: 'endure',         val: 1,    cat: 'defense' },
  { id: 'regeneration',         name: '自己再生',         desc: '自身の行動ごとに最大HPの6%回復する',                    stat: 'regen',          val: 0.06, cat: 'sustain' },
  { id: 'thorns',               name: '棘の鎧',           desc: '受けたダメージの20%を攻撃者に反射する',                 stat: 'reflect',        val: 0.20, cat: 'defense' },
  { id: 'evasion_step',         name: '見切り',           desc: '12%の確率で敵の攻撃を回避する',                         stat: 'evasion',        val: 0.12, cat: 'defense' },
  { id: 'damage_cut',           name: '堅牢の守り',       desc: '受けるすべてのダメージを10%軽減する',                   stat: 'dmgCut',         val: 0.10, cat: 'defense' },
  { id: 'start_barrier',        name: '守護障壁',         desc: '戦闘開始時に最大HPの18%分のシールドを獲得する',         stat: 'startShield',    val: 0.18, cat: 'defense' },
  { id: 'last_stand',           name: '窮地の粘り',       desc: 'HP35%以下の時、受けるダメージを25%軽減する',            stat: 'lowHpCut',       val: 0.25, cat: 'defense' },
  { id: 'heal_boost',           name: '慈愛の心',         desc: '自身が行う回復スキルの回復量が25%上昇する',             stat: 'healPower',      val: 0.25, cat: 'sustain' },

  // === 速度・CT・スキル連鎖系 ===
  { id: 'lightning_reflex',     name: '神速の反応',       desc: '行動間隔（CT）が15%短縮され、開幕CTが15%溜まる',       stat: 'ct_init',        val: 0.15, sub: { stat: 'initCt', val: 0.15 }, cat: 'speed' },
  { id: 'chain_caster',         name: '魔導連鎖',         desc: 'スキルの発動率が12%上昇する',                           stat: 'rate',           val: 0.12, cat: 'skill' },
  { id: 'arcane_surge',         name: '魔力増幅',         desc: 'スキル威力が24%上昇するが行動間隔が6%延びる',           stat: 'skillMultHeavy', val: 0.24, penalty: { stat: 'ct', val: -0.06 }, cat: 'skill' },
  { id: 'tempo_up',             name: '加速する闘気',     desc: '行動するたびにCT速度が4%上昇する（最大5回まで重複）',   stat: 'rampSpd',        val: 0.04, maxStack: 5, cat: 'speed' },

  // === 属性強化・属性耐性系 ===
  { id: 'fire_soul',            name: '火の加護',         desc: '火属性スキルの威力が22%上昇する',                       stat: 'elem_fire',      val: 0.22, cat: 'element' },
  { id: 'water_soul',           name: '水の加護',         desc: '水属性スキルの威力が22%上昇する',                       stat: 'elem_water',     val: 0.22, cat: 'element' },
  { id: 'earth_soul',           name: '地の加護',         desc: '地属性スキルの威力が22%上昇する',                       stat: 'elem_earth',     val: 0.22, cat: 'element' },
  { id: 'sky_soul',             name: '空の加護',         desc: '空属性スキルの威力が22%上昇する',                       stat: 'elem_sky',       val: 0.22, cat: 'element' },
  { id: 'dark_soul',            name: '闇の加護',         desc: '闇属性スキルの威力が22%上昇する',                       stat: 'elem_dark',      val: 0.22, cat: 'element' },
  { id: 'light_soul',           name: '光の加護',         desc: '光属性スキルの威力が22%上昇する',                       stat: 'elem_light',     val: 0.22, cat: 'element' },
  { id: 'elem_harmony',         name: '精霊の調和',       desc: '全属性スキルの威力が14%上昇する',                       stat: 'elem_all',       val: 0.14, cat: 'element' },
  { id: 'fire_guard',           name: '耐火の鱗',         desc: '受ける火属性ダメージを25%軽減する',                     stat: 'res_fire',       val: 0.25, cat: 'element' },
  { id: 'water_guard',          name: '耐水の膜',         desc: '受ける水属性ダメージを25%軽減する',                     stat: 'res_water',      val: 0.25, cat: 'element' },
  { id: 'earth_guard',          name: '耐地の殻',         desc: '受ける地属性ダメージを25%軽減する',                     stat: 'res_earth',      val: 0.25, cat: 'element' },
  { id: 'sky_guard',            name: '耐風の翼',         desc: '受ける空属性ダメージを25%軽減する',                     stat: 'res_sky',        val: 0.25, cat: 'element' },
  { id: 'dark_guard',           name: '耐闇の聖印',       desc: '受ける闇属性ダメージを25%軽減する',                     stat: 'res_dark',       val: 0.25, cat: 'element' },
  { id: 'light_guard',          name: '耐光のベール',     desc: '受ける光属性ダメージを25%軽減する',                     stat: 'res_light',      val: 0.25, cat: 'element' },
  { id: 'elem_ward',            name: '万象の護り',       desc: '受けるすべての属性ダメージを12%軽減する',               stat: 'res_all',        val: 0.12, cat: 'element' },

  // === 味方全体バフオーラ・開幕バフ系 ===
  { id: 'aura_atk',             name: '鼓舞の咆哮',       desc: 'バトル中、味方全体の攻撃力を8%上昇させる',              stat: 'aura_atk',       val: 0.08, cat: 'buff' },
  { id: 'aura_def',             name: '守護の陣形',       desc: 'バトル中、味方全体の防御力を10%上昇させる',             stat: 'aura_def',       val: 0.10, cat: 'buff' },
  { id: 'aura_hp',              name: '祝福の波動',       desc: 'バトル中、味方全体の最大HPを10%上昇させる',             stat: 'aura_hp',        val: 0.10, cat: 'buff' },
  { id: 'aura_spd',             name: '疾風の旗印',       desc: 'バトル中、味方全体のCTを6%短縮させる',                  stat: 'aura_ct',        val: 0.06, cat: 'buff' },
  { id: 'aura_heal',            name: '癒しの光輪',       desc: '自身の行動時、HPが最も低い味方を最大HPの4%回復する',    stat: 'aura_heal',      val: 0.04, cat: 'buff' },
  { id: 'opening_atk_buff',     name: '開戦の雄叫び',     desc: '戦闘開始時、3ターン味方全体の攻撃力を15%上昇させる',    stat: 'open_buff_atk',  val: 0.15, duration: 3, cat: 'buff' },
  { id: 'opening_def_buff',     name: '開戦の防陣',       desc: '戦闘開始時、3ターン味方全体の防御力を18%上昇させる',    stat: 'open_buff_def',  val: 0.18, duration: 3, cat: 'buff' },
  { id: 'buff_extend',          name: '祝福の残響',       desc: '味方に付与するバフ効果の持続時間を1ターン延長する',     stat: 'buffExtend',     val: 1,    cat: 'buff' },

  // === 敵妨害デバフオーラ・攻撃時デバフ付与系 ===
  { id: 'debuff_aura_atk',      name: '威圧のオーラ',     desc: 'バトル中、敵全体の攻撃力を8%低下させる',                stat: 'debuff_atk',     val: 0.08, cat: 'debuff' },
  { id: 'debuff_aura_def',      name: '破甲の瘴気',       desc: 'バトル中、敵全体の防御力を10%低下させる',               stat: 'debuff_def',     val: 0.10, cat: 'debuff' },
  { id: 'debuff_aura_spd',      name: '重圧の空間',       desc: 'バトル中、敵全体の行動間隔を8%遅延させる',              stat: 'debuff_ct',      val: 0.08, cat: 'debuff' },
  { id: 'atk_break_touch',      name: '脱力の呪い',       desc: '攻撃時20%の確率で敵の攻撃力を2ターン12%低下させる',   stat: 'touch_debuff_atk', val: 0.20, effectVal: 0.12, duration: 2, cat: 'debuff' },
  { id: 'def_break_touch',      name: '鎧砕き',           desc: '攻撃時20%の確率で敵の防御力を2ターン15%低下させる',   stat: 'touch_debuff_def', val: 0.20, effectVal: 0.15, duration: 2, cat: 'debuff' },
  { id: 'debuff_extend',        name: '怨嗟の残響',       desc: '敵に付与するデバフ・状態異常の持続を1ターン延長する',   stat: 'debuffExtend',   val: 1,    cat: 'debuff' },

  // === 状態異常付与・耐性・特効系 ===
  { id: 'status_master',        name: '異常の達人',       desc: '状態異常を付与する確率が15%上昇する',                   stat: 'statusRate',     val: 0.15, cat: 'status' },
  { id: 'status_resist',        name: '不動の精神',       desc: 'すべての状態異常にかかる確率を50%軽減する',             stat: 'statusResist',   val: 0.50, cat: 'status' },
  { id: 'status_immune_poison', name: '毒無効',           desc: '毒および猛毒の状態異常を完全に無効化する',              stat: 'immune_poison',  val: 1,    cat: 'status' },
  { id: 'status_immune_burn',   name: '火傷無効',         desc: '火傷の状態異常を完全に無効化する',                      stat: 'immune_burn',    val: 1,    cat: 'status' },
  { id: 'status_immune_para',   name: '麻痺無効',         desc: '麻痺の状態異常を完全に無効化する',                      stat: 'immune_para',    val: 1,    cat: 'status' },
  { id: 'status_immune_freeze', name: '凍結無効',         desc: '凍結の状態異常を完全に無効化する',                      stat: 'immune_freeze',  val: 1,    cat: 'status' },
  { id: 'poison_touch',         name: '毒の爪牙',         desc: '通常攻撃時20%の確率で敵を毒状態（3ターン）にする',      stat: 'touch_poison',   val: 0.20, duration: 3, cat: 'status' },
  { id: 'burn_touch',           name: '灼熱の爪牙',       desc: '通常攻撃時20%の確率で敵を火傷状態（3ターン）にする',    stat: 'touch_burn',     val: 0.20, duration: 3, cat: 'status' },
  { id: 'para_touch',           name: '帯電の体表',       desc: '通常攻撃時15%の確率で敵を麻痺状態（2ターン）にする',    stat: 'touch_para',     val: 0.15, duration: 2, cat: 'status' },
  { id: 'bleed_touch',          name: '裂傷の刃',         desc: '通常攻撃時20%の確率で敵を出血状態（3ターン）にする',    stat: 'touch_bleed',    val: 0.20, duration: 3, cat: 'status' },
  { id: 'status_hunter',        name: '弱体狩り',         desc: '状態異常にかかっている敵への与ダメージが25%上昇する',   stat: 'statusDmg',      val: 0.25, cat: 'status' },
  { id: 'poison_detonate',      name: '毒爆破',           desc: '毒・猛毒状態の敵への与ダメージが30%上昇する',           stat: 'poisonDmg',      val: 0.30, cat: 'status' },
  { id: 'burn_detonate',        name: '業火追撃',         desc: '火傷状態の敵への与ダメージが30%上昇する',               stat: 'burnDmg',        val: 0.30, cat: 'status' },

  // === 冒険・育成・報酬補助系 ===
  { id: 'wisdom',               name: '早熟の知恵',       desc: '獲得経験値が18%増加する',                               stat: 'exp',            val: 0.18, cat: 'utility' },
  { id: 'fortune',              name: 'トレジャーハント', desc: '獲得ゴールドが18%増加する',                             stat: 'gold',           val: 0.18, cat: 'utility' },
  { id: 'lucky_drop',           name: '強運の星',         desc: 'バトル時の素材ドロップ率が15%上昇する',                 stat: 'dropRate',       val: 0.15, cat: 'utility' },
  { id: 'beast_charmer',        name: '魔物の友愛',       desc: 'バトル後のモンスター仲間加入率が10%上昇する',           stat: 'catchRate',      val: 0.10, cat: 'utility' },

  // === 拡張パッシブスキル（No.077〜No.100・ステージ格差なし同格性能） ===
  { id: 'valor_plus',           name: '炎獣の闘志',       desc: '攻撃力が15%上昇する',                                   stat: 'atk',            val: 0.15, cat: 'offense' },
  { id: 'vitality_plus',        name: '巨獣の生命',       desc: '最大HPが18%上昇する',                                   stat: 'hp',             val: 0.18, cat: 'defense' },
  { id: 'iron_guard_plus',      name: '岩鱗の守り',       desc: '防御力が20%上昇する',                                   stat: 'def',            val: 0.20, cat: 'defense' },
  { id: 'agility_plus',         name: '紅蓮の疾駆',       desc: '行動間隔（CT）が10%短縮される',                         stat: 'ct',             val: 0.10, cat: 'speed' },
  { id: 'focus_plus',           name: '夜目の観察',       desc: 'スキル発動率が8%上昇する',                              stat: 'rate',           val: 0.08, cat: 'skill' },
  { id: 'skill_mastery_plus',   name: '剛腕の極み',       desc: 'スキル威力が18%上昇する',                               stat: 'skillMult',      val: 0.18, cat: 'skill' },
  { id: 'first_edge_plus',      name: '首なき先制',       desc: '戦闘開始時のCTゲージが40%溜まる',                       stat: 'initCt',         val: 0.40, cat: 'speed' },
  { id: 'guts_plus',            name: '亡霊の逆襲',       desc: 'HP50%以下で攻撃力が28%上昇する',                        stat: 'lowHpAtk',       val: 0.28, cat: 'offense' },
  { id: 'drain_soul_plus',      name: '魂の吸収',         desc: '攻撃時に与ダメージの10%HP回復',                         stat: 'heal',           val: 0.10, cat: 'sustain' },
  { id: 'crit_edge_plus',       name: '三頭の眼光',       desc: 'クリティカル率が15%上昇する',                           stat: 'critRate',       val: 0.15, cat: 'offense' },
  { id: 'crit_master_plus',     name: '猛毒の会心',       desc: 'クリティカルダメージが35%上昇する',                     stat: 'critDmg',        val: 0.35, cat: 'offense' },
  { id: 'executioner_plus',     name: '死霊の刈り',       desc: 'HP40%以下の敵への与ダメージが25%上昇する',              stat: 'execDmg',        val: 0.25, cat: 'offense' },
  { id: 'giant_killer_plus',    name: '魔界の誓い',       desc: 'ボス（強敵）への与ダメージが22%上昇する',              stat: 'bossDmg',        val: 0.22, cat: 'offense' },
  { id: 'armor_pierce_plus',    name: '覇王の破甲',       desc: '敵の防御力を25%無視してダメージを与える',               stat: 'penetration',    val: 0.25, cat: 'offense' },
  { id: 'regeneration_plus',    name: '聖光の再生',       desc: '自身の行動ごとに最大HPの6%回復する',                    stat: 'regen',          val: 0.06, cat: 'sustain' },
  { id: 'thorns_plus',          name: '蒼空の反撃',       desc: '受けたダメージの20%を攻撃者に反射する',                 stat: 'reflect',        val: 0.20, cat: 'defense' },
  { id: 'evasion_step_plus',    name: '幻惑の歩法',       desc: '12%の確率で敵の攻撃を回避する',                         stat: 'evasion',        val: 0.12, cat: 'defense' },
  { id: 'damage_cut_plus',      name: '神金属の壁',       desc: '受けるすべてのダメージを10%軽減する',                   stat: 'dmgCut',         val: 0.10, cat: 'defense' },
  { id: 'start_barrier_plus',   name: '聖角の障壁',       desc: '戦闘開始時に最大HPの18%分のシールドを獲得する',         stat: 'startShield',    val: 0.18, cat: 'defense' },
  { id: 'heal_boost_plus',      name: '天空の慈愛',       desc: '自身が行う回復スキルの回復量が25%上昇する',             stat: 'healPower',      val: 0.25, cat: 'sustain' },
  { id: 'status_resist_plus',   name: '深海の静寂',       desc: 'すべての状態異常にかかる確率を50%軽減する',             stat: 'statusResist',   val: 0.50, cat: 'status' },
  { id: 'wisdom_plus',          name: '不死の知恵',       desc: '獲得経験値が18%増加する',                               stat: 'exp',            val: 0.18, cat: 'utility' },
  { id: 'fortune_plus',         name: '天界の祝福',       desc: '獲得ゴールドが18%増加する',                             stat: 'gold',           val: 0.18, cat: 'utility' },
  { id: 'legend_aura',          name: '創世の光環',       desc: 'バトル中、味方全体の攻撃力を8%上昇させる',              stat: 'aura_atk',       val: 0.08, cat: 'buff' }
];

// 初期名を保持しない純粋な上書き方式（固定通し番号 no を付与）
MONSTER_TRAITS.forEach((t, idx) => {
  if (typeof t.no !== 'number') t.no = idx + 1;
});

var traitOverrides = {};

function applyTraitOverridesFromJson(raw) {
  if (!raw) return false;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    traitOverrides = parsed;
    let changed = false;
    MONSTER_TRAITS.forEach(t => {
      const nextName = traitOverrides[t.id];
      if (typeof nextName === 'string' && nextName.trim() && t.name !== nextName.trim()) {
        t.name = nextName.trim();
        changed = true;
      }
    });
    return changed;
  } catch (e) {
    return false;
  }
}

function setTraitNameOverride(traitId, newName) {
  const tr = MONSTER_TRAITS.find(t => t.id === traitId);
  const trimmed = String(newName || '').trim();
  if (!tr || !trimmed) return false;
  tr.name = trimmed;
  if (typeof traitOverrides !== 'object' || !traitOverrides) traitOverrides = {};
  traitOverrides[traitId] = trimmed;
  return true;
}

function getTraitOverridesJson() {
  return JSON.stringify(traitOverrides && typeof traitOverrides === 'object' ? traitOverrides : {});
}

function getMonsterTrait(traitId) {
  return MONSTER_TRAITS.find(t => t.id === traitId) || MONSTER_TRAITS[0];
}

function getTraitsByCategory(cat) {
  if (!cat) return MONSTER_TRAITS;
  return MONSTER_TRAITS.filter(t => t.cat === cat);
}

function getSpeciesInnateTraitId(speciesName) {
  const sp = typeof getSpeciesData === 'function' ? getSpeciesData(speciesName) : null;
  if (sp && sp.innateTrait) return sp.innateTrait;
  return 'valor';
}
