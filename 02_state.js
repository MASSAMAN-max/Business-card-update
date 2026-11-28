/**
 * =====================================================================
 * 02_state.js：ブラウザへの保存と、画面全体で共有する状態
 * =====================================================================
 * 画面全体の状態は、できるだけこのファイルに集める（各ファイルで勝手に増やさない）。
 */

// localStorage が使えない設定のブラウザでも動くよう、メモリ上の保存で代替する
function safeLocalStorage() {
  try {
    const testKey = "__bc_storage_test__";
    localStorage.setItem(testKey, "1");
    localStorage.removeItem(testKey);
    return localStorage;
  } catch (e) {
    console.warn("localStorageが利用できません。メモリ上の一時ストレージで代替します:", e.message);
    const memoryStore = {};
    return {
      getItem: (k) => (k in memoryStore ? memoryStore[k] : null),
      setItem: (k, v) => { memoryStore[k] = String(v); },
      removeItem: (k) => { delete memoryStore[k]; }
    };
  }
}

const storage = safeLocalStorage();

// ログイン直後の最初のリクエストにだけ使うID・パスワード（端末には保存しない。成功・失敗のどちらでも破棄する）
let pendingLoginCredentials = null;

// ログインの有効期限切れへの対応用フラグ
let isAppInitialized = false;
let isHandlingAuthExpired = false;

// サーバーから取得した名刺の一覧（検索の対象）
let allCardsCache = [];

// いま画面で扱っている名刺。新規（スキャン直後）は空文字、登録済みの名刺は名刺ID
let currentCardId = "";
// 保存する画像（トリミング済み）。新規では必須。登録済みの名刺では、空なら画像を変えない
let finalBase64 = "";

// 入力欄を画面へ反映した時点の内容（JSON）。「変更があるか」の判定に使う（07_edit.js）
let formSnapshot = "";

let isProcessing = false; // 解析中
let isSaving = false;     // 保存中
