/**
 * =====================================================================
 * 07_edit.js：入力欄（結果カード）の表示・保存・リセット
 * =====================================================================
 * 新規（スキャン直後）と、登録済みの名刺の編集は、同じ画面を使う。違いは currentCardId（新規は空）と、
 * 画像まわりの表示だけ。
 *   ・新規　　　：画像を必ず保存する。「AI自動トリミング済」と回転ボタンを表示する
 *   ・登録済み　：画像は変えない（finalBase64 が空）。回転ボタンは表示しない
 *
 * 【保存の流れ】保存前の確認（氏名が空・重複）→ 保存 → 一覧の更新 → 完了ダイアログ（続けて撮影／ファイル選択／閉じる）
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

/**
 * 名刺の内容を、入力欄へ反映する。項目が無いものは空にする（前の内容を残さない）。
 * 反映した時点の内容を記録する（あとで「変更があるか」を判定するため）。
 */
function fillCardForm(card) {
  Object.keys(CARD_FIELD_INPUT_IDS).forEach(name => setValue(CARD_FIELD_INPUT_IDS[name], card[name]));
  formSnapshot = JSON.stringify(collectCardForm());
  refreshQuickActions();
}

/** 入力欄の内容を、{ 項目名: 値 } の形で集める */
function collectCardForm() {
  const values = {};
  Object.keys(CARD_FIELD_INPUT_IDS).forEach(name => { values[name] = getValue(CARD_FIELD_INPUT_IDS[name]); });
  return values;
}

/** 入力欄の内容が、反映した時点から変わっているか */
function isFormChanged() {
  return JSON.stringify(collectCardForm()) !== formSnapshot;
}

// =================================================================
// 名刺画像の拡大表示
// =================================================================
window.openImageViewer = function() {
  const img = document.getElementById("preview");
  if (!img.getAttribute("src")) return;
  Swal.fire({ imageUrl: img.src, imageAlt: "名刺画像", showConfirmButton: false, showCloseButton: true, width: "auto" });
};

// =================================================================
// 電話・メール・地図・URL のワンタップ操作
// =================================================================

/** URLとして開けるかを確認して、開くURLを返す（「http(s)://」で始まるもの、または「www.…」「example.co.jp」形式のみ。それ以外は空文字） */
function toOpenableUrl(text) {
  if (/^https?:\/\//i.test(text)) return text;
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text)) return "https://" + text;
  return "";
}

/** 入力欄の内容から、ワンタップ操作のリンクを作る（値が入っている項目の分だけ） */
function buildQuickActionLinks(values) {
  const links = [];
  const tel = values["電話番号"].replace(/[^\d+]/g, "");
  const mobile = values["携帯番号"].replace(/[^\d+]/g, "");
  if (tel) links.push({ icon: "📞", label: "電話", href: "tel:" + tel });
  if (mobile) links.push({ icon: "📱", label: "携帯", href: "tel:" + mobile });
  if (values["メールアドレス"].includes("@")) links.push({ icon: "✉️", label: "メール", href: "mailto:" + values["メールアドレス"].replace(/[\s<>"]/g, "") });
  if (values["住所"]) {
    links.push({ icon: "🗺️", label: "地図", external: true,
      href: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(values["住所"]) });
  }
  const url = toOpenableUrl(values["会社URL"]);
  if (url) links.push({ icon: "🌐", label: "会社サイト", href: url, external: true });
  return links;
}

/** ワンタップ操作の表示を、入力欄の内容に合わせて更新する */
function refreshQuickActions() {
  const container = document.getElementById("quickActions");
  const links = buildQuickActionLinks(collectCardForm());
  container.style.display = links.length > 0 ? "flex" : "none";
  container.innerHTML = links.map(link =>
    `<a class="quick-action" href="${escapeHtml(link.href)}"${link.external ? ' target="_blank" rel="noopener noreferrer"' : ""}>${link.icon} ${escapeHtml(link.label)}</a>`
  ).join("");
}

// 入力のたびに更新する（結果カード全体で1回だけ登録）
document.getElementById("resultCard").addEventListener("input", refreshQuickActions);

// =================================================================
// 保存前の確認（氏名が空・重複）
// =================================================================

/** 重複の判定用に、文字を揃える（全角・半角、大文字・小文字、空白の違いを無視する） */
function toDuplicateKey(text) {
  return normalizeSearchText(text).replace(/[\s\u3000]/g, "");
}

/** 新規登録しようとしている名刺と、氏名・会社名がどちらも同じ登録済みの名刺を探す（無ければ null） */
function findDuplicateCard(values) {
  if (!values["氏名"] || !values["会社名"]) return null;
  const name = toDuplicateKey(values["氏名"]);
  const company = toDuplicateKey(values["会社名"]);
  return allCardsCache.find(card => card["名刺ID"]
    && toDuplicateKey(card["氏名"]) === name && toDuplicateKey(card["会社名"]) === company) || null;
}

/**
 * 保存前の確認を行う。保存してよければ true。
 *   ① 氏名が空：Google連絡先に同期されないため、確認する
 *   ② 新規登録で、同じ氏名・会社名の名刺が登録済み：「既存を更新」か「別人として登録」を選ぶ
 *      「既存を更新」を選んだときは、保存先を既存の名刺に切り替える（画像は、今回のものに差し替わる）。
 *      タグ・メモが空のときは、既存の内容を引き継ぐ（消えてしまわないため）
 */
async function confirmBeforeSave(values) {
  if (!values["氏名"]) {
    const answer = await Swal.fire({
      icon: 'warning',
      title: '氏名が空です',
      text: '氏名が空のままだと、Google連絡先には同期されません。このまま保存しますか？',
      showCancelButton: true,
      confirmButtonText: 'このまま保存',
      cancelButtonText: '戻って入力'
    });
    if (!answer.isConfirmed) {
      document.getElementById(CARD_FIELD_INPUT_IDS["氏名"]).focus();
      return false;
    }
  }

  if (currentCardId === "") {
    const duplicate = findDuplicateCard(values);
    if (duplicate) {
      const answer = await Swal.fire({
        icon: 'question',
        title: '同じ名刺が登録済みです',
        html: `<b>${escapeHtml(duplicate["会社名"])}</b>　${escapeHtml(duplicate["氏名"])}<br>登録日時：${escapeHtml(duplicate["登録日時"])}` +
              `<br><small>「既存を更新」すると、名刺画像も今回のものに差し替わります。</small>`,
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonText: '既存を更新',
        denyButtonText: '別人として登録',
        cancelButtonText: 'キャンセル'
      });
      if (answer.isConfirmed) {
        currentCardId = duplicate["名刺ID"];
        ["メモ", "タグ"].forEach(name => {
          const inputId = CARD_FIELD_INPUT_IDS[name];
          if (!getValue(inputId)) setValue(inputId, duplicate[name]);
        });
      } else if (!answer.isDenied) {
        return false;
      }
    }
  }
  return true;
}

// =================================================================
// 保存
// =================================================================

/** 保存完了のダイアログ。続けて撮影・ファイル選択ができる（ボタンを押した操作の直後に、カメラ等を開くため） */
async function showSavedDialog(syncFailed, listRefreshFailed) {
  const notes = [];
  if (syncFailed) notes.push("Google連絡先への同期に失敗しました。");
  if (listRefreshFailed) notes.push("一覧の更新に失敗しました。画面を再読み込みしてください。");

  const answer = await Swal.fire({
    icon: notes.length > 0 ? 'warning' : 'success',
    title: '名刺情報を保存しました',
    html: notes.map(escapeHtml).join("<br>"),
    showDenyButton: true,
    showCancelButton: true,
    confirmButtonText: '📸 続けて撮影',
    denyButtonText: '📁 ファイル選択',
    cancelButtonText: '閉じる',
    confirmButtonColor: '#0369a1',
    denyButtonColor: '#16a34a',
    cancelButtonColor: '#64748b'
  });

  resetUI();
  // ブラウザによっては、ここで開けないことがある（その場合は、最初の画面のボタンを押してもらう）
  if (answer.isConfirmed) document.getElementById("cameraInput").click();
  else if (answer.isDenied) document.getElementById("fileInput").click();
}

window.save = async function() {
  if (isSaving) return;
  isSaving = true; // 確認ダイアログの間も、二重に保存しない
  if (!(await confirmBeforeSave(collectCardForm()))) {
    isSaving = false;
    return;
  }

  const saveBtn = document.getElementById("saveBtn");
  saveBtn.disabled = true;
  saveBtn.textContent = "保存中...";

  const fData = Object.assign(collectCardForm(), { cardId: currentCardId });
  if (finalBase64) fData.base64 = finalBase64; // 登録済みの名刺で、画像を変えないときは送らない

  // 【保存】失敗した場合は、入力内容を残したまま、もう一度押せる状態に戻す
  let syncFailed = false;
  try {
    const result = await apiCall("saveCard", { fData: fData });
    syncFailed = result.contactSync === "failed";
  } catch (err) {
    showErrorDialog(err, "保存エラー");
    isSaving = false;
    saveBtn.disabled = false;
    saveBtn.textContent = "名刺情報を保存";
    return;
  }

  // 【一覧の更新】保存は完了している。ここで失敗しても、保存し直させない
  let listRefreshFailed = false;
  try {
    await refreshCards();
    if (isSearchPanelOpen()) runSearch(false); // 表示中の検索結果も、最新にする（自動スクロールはしない）
  } catch (err) {
    console.error("一覧の更新に失敗しました:", err);
    listRefreshFailed = true;
  }

  isSaving = false;
  saveBtn.disabled = false;
  saveBtn.textContent = "名刺情報を保存";
  await showSavedDialog(syncFailed, listRefreshFailed);
};

// =================================================================
// リセット
// =================================================================

/** 最初の画面（スキャン・検索）に戻す。入力内容・画像は破棄する */
window.resetUI = function() {
  currentCardId = "";
  finalBase64 = "";
  fillCardForm({});
  document.getElementById("preview").removeAttribute("src");
  document.getElementById("resultCard").style.display = "none";
  document.getElementById("uploadCard").style.display = "block";
};

/** 「別の名刺をスキャン」。保存していない名刺・変更があるときは、破棄してよいか確認する */
window.confirmReset = async function() {
  if (isSaving) return;
  const isUnsavedNewCard = currentCardId === "";
  if (isUnsavedNewCard || isFormChanged()) {
    const answer = await Swal.fire({
      icon: 'warning',
      title: isUnsavedNewCard ? 'この名刺はまだ保存されていません' : '保存していない変更があります',
      text: '破棄して、最初の画面に戻りますか？',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      confirmButtonText: '破棄して戻る',
      cancelButtonText: 'キャンセル'
    });
    if (!answer.isConfirmed) return;
  }
  resetUI();
};
