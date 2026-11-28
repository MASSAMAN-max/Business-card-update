/**
 * =====================================================================
 * 06_scan.js：名刺の撮影・選択、解析、トリミング、回転
 * =====================================================================
 * 【流れ】画像を選ぶ → 縮小 → GASで解析（向き補正＋OCR）→ 座標でトリミング → 結果を入力欄へ表示
 *   ・向きの補正は、GAS側（Vercel の OSD API）が行う。補正したときだけ、補正後の画像が返ってくる。
 *   ・座標は、補正後の画像を基準にしているため、補正後の画像（無ければ縮小した画像）をトリミングする。
 *   ・解析に失敗したときは、同じ画像で、もう一度解析できる（選び直さなくてよい）。
 * 【依存】02_state.js、03_utils.js、04_api_auth.js、07_edit.js（showResultCard・fillCardForm）
 */

/** 解析中の画面の状態を切り替える（ボタンの無効化・進行中の表示） */
function setScanBusy(isBusy) {
  document.getElementById("progressIndicator").style.display = isBusy ? "block" : "none";
  document.getElementById("statusLabel").innerText = isBusy ? "⏳ AIが解析中..." : "名刺を選択すると、即座にAI解析を開始します";

  ["cameraInput", "fileInput"].forEach(id => {
    const input = document.getElementById(id);
    input.disabled = isBusy;
    if (!isBusy) input.value = ""; // 同じ画像をもう一度選べるようにする
  });
  document.querySelectorAll(".select-card-btn").forEach(el => {
    el.style.pointerEvents = isBusy ? "none" : "auto";
    el.style.opacity = isBusy ? "0.5" : "1";
  });
}

window.processAndRun = function(inputElement) {
  const selectedFile = inputElement.files[0];
  if (selectedFile) runAnalysis(selectedFile, "");
};

/**
 * 画像を解析して、結果を画面に表示する。失敗したときは、同じ画像での再試行を選べる。
 * @param {File} file 選んだ画像ファイル
 * @param {string} compressed 縮小済みの画像（再試行のときだけ渡す。縮小をやり直さないため）
 */
async function runAnalysis(file, compressed) {
  if (isProcessing) return;
  isProcessing = true;
  setScanBusy(true);

  let image = compressed;
  let failure = null;
  try {
    if (!image) image = await compressImageFile(file);
    // 解析は何も保存しないため、通信エラーのときは1回だけ自動で再試行する
    const result = await apiCall("analyzeCard", { fData: { base64: image } }, { retry: 1 });
    await showAnalyzeResult(result, image);
  } catch (e) {
    failure = e;
  } finally {
    isProcessing = false;
    setScanBusy(false);
  }

  if (failure) {
    const answer = await Swal.fire({
      icon: 'error',
      title: '解析に失敗しました',
      text: failure.message,
      showCancelButton: true,
      confirmButtonText: '🔄 同じ画像で再試行',
      cancelButtonText: '閉じる'
    });
    if (answer.isConfirmed) await runAnalysis(file, image);
  }
}

/** 解析結果を、トリミングして画面に表示する */
async function showAnalyzeResult(result, compressedBase64) {
  const baseImage = result.rotatedBase64 || compressedBase64; // 向きを補正したときは、補正後の画像が基準
  finalBase64 = result.bounds ? await cropImageByBounds(baseImage, result.bounds) : baseImage;

  currentCardId = ""; // 新規
  fillCardForm(result.card); // タグ・メモは空で返るため、前の名刺の内容は残らない
  document.getElementById("date").innerText = "新規";
  document.getElementById("preview").src = "data:image/jpeg;base64," + finalBase64;
  document.getElementById("preview").alt = "名刺画像";
  showResultCard(true);
  showToast(result.rotatedBase64 ? "解析が完了しました（向きを補正しました）" : "解析が完了しました");
}

/**
 * 座標（0〜1000）で画像をトリミングする。周囲に3%の余白を付ける。失敗したときは、元の画像をそのまま返す。
 * @param {string} base64 トリミング前の画像
 * @param {{ymin:number, xmin:number, ymax:number, xmax:number}} bounds 名刺の範囲
 */
async function cropImageByBounds(base64, bounds) {
  try {
    const img = await loadImageFromBase64(base64);
    const padW = (bounds.xmax - bounds.xmin) * 0.03;
    const padH = (bounds.ymax - bounds.ymin) * 0.03;
    const xmin = Math.max(0, bounds.xmin - padW);
    const ymin = Math.max(0, bounds.ymin - padH);
    const xmax = Math.min(1000, bounds.xmax + padW);
    const ymax = Math.min(1000, bounds.ymax + padH);

    const x = (xmin / 1000) * img.width;
    const y = (ymin / 1000) * img.height;
    const w = ((xmax - xmin) / 1000) * img.width;
    const h = ((ymax - ymin) / 1000) * img.height;
    if (!(w > 0 && h > 0)) return base64;

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d").drawImage(img, x, y, w, h, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", IMAGE_JPEG_QUALITY).split(",")[1];
  } catch (e) {
    console.error("トリミングに失敗しました:", e);
    return base64;
  }
}

/** 画像を回転する（スキャン直後の名刺の手動補正用。既定は時計回りに90度） */
window.rotateImage = async function(degrees = 90) {
  if (!finalBase64) return;
  try {
    const img = await loadImageFromBase64(finalBase64);
    const canvas = document.createElement("canvas");
    canvas.width = img.height;
    canvas.height = img.width;
    const ctx = canvas.getContext("2d");
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((degrees * Math.PI) / 180);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);

    finalBase64 = canvas.toDataURL("image/jpeg", IMAGE_JPEG_QUALITY).split(",")[1];
    document.getElementById("preview").src = "data:image/jpeg;base64," + finalBase64;
    showToast("画像を回転しました");
  } catch (e) {
    showToast("回転に失敗しました: " + e.message);
  }
};
