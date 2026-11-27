/**
 * =====================================================================
 * 07_edit.js：入力欄（結果カード）の表示・保存・リセット
 * =====================================================================
 * 新規（スキャン直後）と、登録済みの名刺の編集は、同じ画面を使う。違いは currentCardId（新規は空）と、
 * 画像まわりの表示だけ。
 *   ・新規　　　：画像を必ず保存する。「AI自動トリミング済」と回転ボタンを表示する
 *   ・登録済み　：画像は変えない（finalBase64 が空）。回転ボタンは表示しない
 * 【依存】01_config.js（CARD_FIELD_INPUT_IDS）、02_state.js、03_utils.js、04_api_auth.js、05_search.js
 */

/** 結果カードを表示する（isNew: スキャン直後か） */
function showResultCard(isNew) {
  document.getElementById("uploadCard").style.display = "none";
  document.getElementById("resultCard").style.display = "block";
  document.getElementById("previewContainer").style.display = "flex";
  document.getElementById("previewNote").style.display = isNew ? "block" : "none";
  document.getElementById("rotateBtn").style.display = isNew ? "inline-flex" : "none";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/** 名刺の内容を、入力欄へ反映する。項目が無いものは空にする（前の内容を残さない） */
function fillCardForm(card) {
  Object.keys(CARD_FIELD_INPUT_IDS).forEach(name => setValue(CARD_FIELD_INPUT_IDS[name], card[name]));
}

/** 入力欄の内容を、{ 項目名: 値 } の形で集める */
function collectCardForm() {
  const values = {};
  Object.keys(CARD_FIELD_INPUT_IDS).forEach(name => { values[name] = getValue(CARD_FIELD_INPUT_IDS[name]); });
  return values;
}

window.save = async function() {
  if (isSaving) return;
  const saveBtn = document.getElementById("saveBtn");
  isSaving = true;
  saveBtn.disabled = true;
  saveBtn.textContent = "保存中...";

  const fData = Object.assign(collectCardForm(), { cardId: currentCardId });
  if (finalBase64) fData.base64 = finalBase64; // 登録済みの名刺で、画像を変えないときは送らない

  // 【保存】失敗した場合は、入力内容を残したまま、もう一度押せる状態に戻す
  try {
    const result = await apiCall("saveCard", { fData: fData });
    if (result.contactSync === "failed") {
      showToast("名刺情報を保存しました（Google連絡先への同期に失敗しました）");
    } else {
      showToast("名刺情報を保存しました");
    }
  } catch (err) {
    showErrorDialog(err, "保存エラー");
    isSaving = false;
    saveBtn.disabled = false;
    saveBtn.textContent = "名刺情報を保存";
    return;
  }

  // 【一覧の更新】保存は完了している。ここで失敗しても、保存し直させないよう、画面は戻す
  try {
    await refreshCards();
    if (isSearchPanelOpen()) executeSearch(); // 表示中の検索結果も、最新にする
  } catch (err) {
    console.error("一覧の更新に失敗しました:", err);
    showToast("保存しました。一覧の更新に失敗したため、画面を再読み込みしてください。");
  }

  isSaving = false;
  saveBtn.disabled = false;
  saveBtn.textContent = "名刺情報を保存";
  setTimeout(resetUI, 1200);
};

/** 最初の画面（スキャン・検索）に戻す。入力内容・画像は破棄する */
window.resetUI = function() {
  currentCardId = "";
  finalBase64 = "";
  fillCardForm({});
  document.getElementById("preview").removeAttribute("src");
  document.getElementById("resultCard").style.display = "none";
  document.getElementById("uploadCard").style.display = "block";
};
