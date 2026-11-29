<<<REASON>>>素材の追加やレシピ解放などのインベントリ関連の変動が発生した際、即時強制的にオートセーブが走るようにするため。<<<END_PATCH>>>
<<<SEARCH>>>
function addMaterial(itemId, count = 1) {
  if (!ITEM_MASTER[itemId] || count <= 0) return;
  if (!materials || typeof materials !== 'object') materials = {};
  materials[itemId] = (Number(materials[itemId]) || 0) + Number(count);
}

function unlockRecipe(recipeId) {
  if (!Array.isArray(unlockedRecipes)) unlockedRecipes = [];
  if (!unlockedRecipes.includes(recipeId)) {
    unlockedRecipes.push(recipeId);
    return true;
  }
  return false;
}
<<<REPLACE>>>
function addMaterial(itemId, count = 1) {
  if (!ITEM_MASTER[itemId] || count <= 0) return;
  if (!materials || typeof materials !== 'object') materials = {};
  materials[itemId] = (Number(materials[itemId]) || 0) + Number(count);
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
}

function unlockRecipe(recipeId) {
  if (!Array.isArray(unlockedRecipes)) unlockedRecipes = [];
  if (!unlockedRecipes.includes(recipeId)) {
    unlockedRecipes.push(recipeId);
    if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
    return true;
  }
  return false;
}
<<<END_PATCH>>>
