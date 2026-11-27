/**
 * =====================================================================
 * 03_utils.js：共通ヘルパー
 * =====================================================================
 * 表示用ヘルパー（エスケープ・トースト・ダイアログ）、入力欄の読み書き、検索用の文字の正規化、画像の読み込み・縮小
 * 【注意】HTMLへ値を埋め込む時は、必ず escapeHtml を通すこと（XSS対策）
 */

/** HTMLに埋め込む文字列をエスケープする（textContent・value へ代入する場合は不要） */
function escapeHtml(value) {
  return String(value === null || value === undefined ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** 画面下部のトーストを4秒間表示する */
let toastTimerId = null;
function showToast(message) {
  const toast = document.getElementById("toast");
  toast.style.display = "block";
  toast.innerText = message;
  clearTimeout(toastTimerId);
  toastTimerId = setTimeout(() => { toast.style.display = "none"; }, 4000);
}

/** エラーダイアログを表示する（エラーの表示は、ここを通して見た目・文言をそろえる） */
function showErrorDialog(err, title = 'エラー') {
  return Swal.fire({ icon: 'error', title: title, text: err.message, confirmButtonText: 'OK' });
}

/** 入力欄の値を取得・設定する */
function getValue(id) { return document.getElementById(id).value.trim(); }
function setValue(id, value) { document.getElementById(id).value = value || ""; }

/**
 * 検索用に文字を正規化する（全角・半角、大文字・小文字、ひらがな・カタカナの違いを無視する）
 */
function normalizeSearchText(text) {
  if (!text) return "";
  return String(text).normalize("NFKC").toLowerCase()
    .replace(/[\u3041-\u3096]/g, ch => String.fromCharCode(ch.charCodeAt(0) + 0x60));
}

/** 画像を読み込む（src は URL またはデータURL） */
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("画像を読み込めませんでした。別の画像をお試しください。"));
    img.src = src;
  });
}

/** base64（JPEG）の画像を読み込む */
function loadImageFromBase64(base64) {
  return loadImage("data:image/jpeg;base64," + base64);
}

/**
 * 画像を、幅の上限に合わせて縮小し、JPEGのbase64（「data:」の接頭辞なし）にする。
 * 描画のたびに新しいcanvasを作る（前の描画の変形・内容が残らないようにするため）。
 */
function imageToJpegBase64(img, maxWidth, quality) {
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxWidth) {
    height = Math.round(height * (maxWidth / width));
    width = maxWidth;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d").drawImage(img, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", quality).split(",")[1];
}

/** 選んだ画像ファイルを、解析用に縮小したJPEG（base64）にする */
async function compressImageFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    return imageToJpegBase64(img, IMAGE_MAX_WIDTH, IMAGE_JPEG_QUALITY);
  } finally {
    URL.revokeObjectURL(url);
  }
}
