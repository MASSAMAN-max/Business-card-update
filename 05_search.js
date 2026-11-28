/**
 * =====================================================================
 * 05_search.js：名刺の検索・最近の名刺・登録済みの名刺の表示
 * =====================================================================
 * 検索は、取得済みの一覧（allCardsCache）を画面側で絞り込む（サーバーには問い合わせない）。
 * 【依存】01_config.js、02_state.js、03_utils.js、04_api_auth.js、07_edit.js（showResultCard・fillCardForm）
 */

/** 会社名のプルダウンを、一覧から作り直す（重複なし・五十音順）。選択中の会社は保つ */
function renderCompanyOptions() {
  const select = document.getElementById("searchCompany");
  const previous = select.value;
  const companies = [...new Set(allCardsCache.map(card => card["会社名"]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ja"));
  select.innerHTML = '<option value="">すべての会社</option>' +
    companies.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  if (companies.includes(previous)) select.value = previous;
}

/** 検索パネルの開閉 */
function isSearchPanelOpen() {
  return document.getElementById("searchPanel").style.display === "block";
}

window.toggleSearchPanel = function() {
  const panel = document.getElementById("searchPanel");
  const btn = document.getElementById("openSearchBtn");
  const willOpen = !isSearchPanelOpen();
  panel.style.display = willOpen ? "block" : "none";
  btn.innerText = willOpen ? "🔼 検索パネルを閉じる" : "🔍 登録済みの名刺を検索";
};

/** 検索の対象文字列（全項目を正規化して連結したもの）。名刺ごとに1回だけ作って使い回す */
function getCardSearchText(card) {
  if (card.__searchText === undefined) {
    card.__searchText = normalizeSearchText(Object.keys(CARD_FIELD_INPUT_IDS).map(name => card[name]).join(" "));
  }
  return card.__searchText;
}

/** 登録日時の新しい順に並べた、新しい配列を返す */
function sortCardsNewestFirst(cards) {
  return [...cards].sort((a, b) => String(b["登録日時"]).localeCompare(String(a["登録日時"])));
}

/** 会社名（完全一致）・キーワード（全項目の部分一致）で絞り込み、登録日時の新しい順に並べる */
function filterCards(cards, company, keyword) {
  const normalizedKeyword = normalizeSearchText(keyword);
  return sortCardsNewestFirst(cards.filter(card =>
    (!company || card["会社名"] === company)
    && (!normalizedKeyword || getCardSearchText(card).includes(normalizedKeyword))));
}

/** 名刺1件の一覧表示用HTML（検索結果・最近の名刺で共通） */
function buildCardItemHtml(card) {
  return `
    <div class="result-item" data-id="${escapeHtml(card["名刺ID"])}">
      <div class="item-name-row">
        <div class="item-name-left">
          <div class="item-name">${escapeHtml(card["氏名"] || "氏名なし")}</div>
          ${card["携帯番号"] ? `<div class="item-mobile">${escapeHtml(card["携帯番号"])}</div>` : ""}
        </div>
        ${card["登録日時"] ? `<div class="item-date">📅 ${escapeHtml(card["登録日時"])}</div>` : ""}
      </div>
      <div class="item-sub">
        <span class="item-company">${escapeHtml(card["会社名"] || "会社名なし")}</span>
        ${card["メールアドレス"] ? " ｜ " + escapeHtml(card["メールアドレス"]) : ""}
      </div>
    </div>`;
}

/**
 * 検索を実行して、結果を表示する。
 * @param {boolean} shouldScroll true のとき、結果の位置まで自動でスクロールする（検索ボタンを押したとき）。
 *   保存後の結果の更新では false にする（画面が切り替わるときに、位置が飛ばないようにするため）
 */
function runSearch(shouldScroll) {
  const company = document.getElementById("searchCompany").value;
  const keyword = document.getElementById("searchKeyword").value;
  renderSearchResults(filterCards(allCardsCache, company, keyword));
  if (shouldScroll) {
    document.getElementById("searchResultsWrapper").scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

window.executeSearch = function() { runSearch(true); };

/** 検索条件（会社名・キーワード）の位置まで、スクロールして戻る */
window.scrollToSearchConditions = function() {
  document.getElementById("searchPanel").scrollIntoView({ behavior: "smooth", block: "start" });
};

function renderSearchResults(cards) {
  const wrapper = document.getElementById("searchResultsWrapper");
  const countEl = document.getElementById("searchCount");
  const resultsDiv = document.getElementById("searchResults");
  wrapper.style.display = "block";

  if (cards.length === 0) {
    countEl.textContent = "該当 0 件";
    resultsDiv.innerHTML = '<div class="search-empty">該当する名刺が見つかりませんでした</div>';
    return;
  }

  countEl.textContent = cards.length > SEARCH_MAX_RESULTS
    ? `該当 ${cards.length} 件（先頭${SEARCH_MAX_RESULTS}件を表示）`
    : `該当 ${cards.length} 件`;
  resultsDiv.innerHTML = cards.slice(0, SEARCH_MAX_RESULTS).map(buildCardItemHtml).join("");
}

/** 最初の画面に、最近登録した名刺を表示する（すぐに開けるように。1件も無ければ非表示） */
function renderRecentCards() {
  const section = document.getElementById("recentSection");
  const recent = sortCardsNewestFirst(allCardsCache.filter(card => card["名刺ID"])).slice(0, RECENT_CARDS_COUNT);
  section.style.display = recent.length > 0 ? "block" : "none";
  document.getElementById("recentList").innerHTML = recent.map(buildCardItemHtml).join("");
}

// 一覧は描画のたびに作り直すため、クリックは枠で1回だけ受け取る
["searchResults", "recentList"].forEach(containerId => {
  document.getElementById(containerId).addEventListener("click", (e) => {
    const item = e.target.closest("[data-id]");
    if (item) openSavedCard(item.dataset.id);
  });
});

/** 登録済みの名刺を、編集画面に表示する */
async function openSavedCard(cardId) {
  const card = allCardsCache.find(c => c["名刺ID"] === cardId);
  if (!card) return;
  if (!card["名刺ID"]) {
    return Swal.fire({ icon: 'warning', title: '名刺IDが未設定です', text: '管理者に、名刺IDの付与（assignMissingCardIds の実行）を依頼してください。' });
  }

  currentCardId = card["名刺ID"];
  finalBase64 = "";
  fillCardForm(card);
  document.getElementById("date").innerText = card["登録日時"] || "未登録";
  showResultCard(false);
  window.scrollTo({ top: 0, behavior: "smooth" });

  await loadSavedCardImage(card);
  showToast("名刺データを読み込みました");
}

/** 登録済みの名刺の画像を、オンデマンドで取得して表示する */
async function loadSavedCardImage(card) {
  const container = document.getElementById("previewContainer");
  const img = document.getElementById("preview");
  if (!card["画像あり"]) {
    container.style.display = "none";
    return;
  }

  container.style.display = "flex";
  img.removeAttribute("src");
  img.alt = "⌛ 画像を読み込み中...";
  const requestedId = card["名刺ID"];
  try {
    const res = await apiCall("getCardImage", { cardId: requestedId });
    if (currentCardId !== requestedId) return; // 読み込み中に、別の名刺へ切り替わった
    img.src = `data:${res.mimeType};base64,${res.base64}`;
    img.alt = "名刺画像";
  } catch (err) {
    console.error("画像の取得に失敗しました:", err);
    if (currentCardId === requestedId) img.alt = "❌ 画像を取得できませんでした";
  }
}
