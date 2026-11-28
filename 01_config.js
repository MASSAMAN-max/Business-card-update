/**
 * =====================================================================
 * 01_config.js：エラー表示・設定の確認・アプリ全体の定数
 * =====================================================================
 * 【config.js との違い】
 *   config.js … デプロイ先ごとに値が変わる設定（GASのURL）
 *   01_config.js（このファイル）… どの環境でも共通の、アプリの動作に関する定数
 * 【読み込み順】config.js の後、最初に読み込むこと。
 */

// 画面が真っ白になる代わりに、JSエラーが起きた場合は画面上部に表示する
window.onerror = function(message, source, lineno) {
  const banner = document.getElementById('fatalErrorBanner');
  if (banner) {
    banner.style.display = 'block';
    banner.textContent = 'JSエラーが発生しました: ' + message + ' (' + source + ':' + lineno + ')';
  }
};

if (typeof CONFIG === 'undefined' || !CONFIG.GAS_URL) {
  const banner = document.getElementById('fatalErrorBanner');
  banner.style.display = 'block';
  banner.textContent = 'config.js が読み込まれていないか、CONFIG.GAS_URL が未設定です。';
}

// ログイントークンを保存するキー
const TOKEN_KEY = 'bc_login_token';

// 自動で再試行してよいaction（同じリクエストを2回送っても、結果が変わらないもの）。
// 保存（saveCard）は、再送すると二重登録になるため含めない。
const RETRY_SAFE_ACTIONS = new Set(['loadInitialData', 'loadCards', 'getCardImage', 'analyzeCard']);

// 1回の通信を待つ最長時間（ミリ秒）。時間のかかるactionだけ個別に長くする
const DEFAULT_TIMEOUT_MS = 40000;
const ACTION_TIMEOUT_MS = {
  analyzeCard: 120000,  // 一時保存＋向き補正＋Gemini
  saveCard: 60000,      // 画像保存＋シート書き込み＋連絡先同期
  getCardImage: 60000
};

// 解析前に縮小する画像の設定（通信量とGeminiの処理時間を抑える）
const IMAGE_MAX_WIDTH = 1400;
const IMAGE_JPEG_QUALITY = 0.85;

// 検索結果として一度に表示する最大件数
const SEARCH_MAX_RESULTS = 100;

// 最初の画面に表示する、最近登録した名刺の件数
const RECENT_CARDS_COUNT = 5;

// 名刺の項目名（シートのヘッダー名・GASとのやり取りの項目名）→ 入力欄のid。
// 入力欄への反映・入力内容の取得の両方で、この対応表を使う
const CARD_FIELD_INPUT_IDS = {
  "会社名": "company",
  "部署": "department",
  "氏名": "name",
  "電話番号": "tel",
  "携帯番号": "mobile",
  "FAX": "fax",
  "メールアドレス": "email",
  "住所": "address",
  "会社URL": "url",
  "タグ": "tag",
  "メモ": "memo"
};
