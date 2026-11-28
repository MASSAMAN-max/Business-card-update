/**
 * =====================================================================
 * 04_api_auth.js：GASとの通信・認証・起動処理
 * =====================================================================
 * 【認証の方式（トークン認証）】ファイル管理アプリと同じ
 *   ・パスワードは端末に保存しない。ログイン直後の最初のリクエストにだけ使い、メモリ上から破棄する
 *   ・以後の通信は、サーバーが発行したトークン（TOKEN_KEY）だけで行う
 *   ・有効期限切れ（AUTH_EXPIRED）は、再試行せず、再ログインへ誘導する
 *   ・ログアウト時は、サーバー側のトークンも失効させる
 */

/** 端末に保存しているログイン情報を削除する */
function clearLoginStorage() {
  storage.removeItem(TOKEN_KEY);
}

/** 利用中にログインの有効期限が切れた場合の処理。トークンを破棄し、案内を出してOKで再読み込みする */
async function handleAuthExpired(message) {
  if (!isAppInitialized || isHandlingAuthExpired) return;
  isHandlingAuthExpired = true;
  clearLoginStorage();
  const result = await Swal.fire({
    icon: 'info',
    title: '再ログインが必要です',
    text: message || 'ログインの有効期限が切れました。再度ログインしてください。',
    confirmButtonText: 'OK'
  });
  if (result.isConfirmed) window.location.reload();
}

/** 通信エラーのメッセージを作る。再試行できないactionでは、サーバー側で処理が実行済みの可能性を伝える */
function buildCommunicationErrorMessage(action, baseMessage) {
  if (RETRY_SAFE_ACTIONS.has(action) || action === 'logout') return baseMessage;
  return `${baseMessage}\n処理はサーバー側で実行されている可能性があります。名刺を検索して結果を確認してから、必要であれば再度お試しください。`;
}

/**
 * GASへのAPI呼び出し。
 * @param {string} action 実行するaction名
 * @param {Object} payload 送信するデータ
 * @param {{retry?: number, timeoutMs?: number}} options 省略時は action に応じた既定値を使う
 *
 * 【再試行】RETRY_SAFE_ACTIONS のactionだけ、待機時間を伸ばしながら自動で再試行する（800ms → 1600ms）。
 *   サーバーが返したエラーは、再送しても結果が変わらないため再試行しない。
 * 【タイムアウト】通信が詰まって、ボタンが無効のまま戻らなくなることを防ぐため、1回ごとに打ち切る。
 * 【isRedirectFallback】POSTへの応答がGoogle側のリダイレクトでGETに変換され、疎通確認用の固定応答が
 *   届くことがある（HTTPは200）。目印の isRedirectFallback で見分けて、エラーとして扱う。
 */
async function apiCall(action, payload = {}, options = {}) {
  const maxRetry = options.retry !== undefined ? options.retry : (RETRY_SAFE_ACTIONS.has(action) ? 2 : 0);
  const timeoutMs = options.timeoutMs || ACTION_TIMEOUT_MS[action] || DEFAULT_TIMEOUT_MS;

  const token = payload.token || storage.getItem(TOKEN_KEY);
  if (token) {
    payload.token = token;
  } else if (pendingLoginCredentials) {
    payload.loginId = pendingLoginCredentials.loginId;
    payload.password = pendingLoginCredentials.password;
  }

  for (let attempt = 0; attempt <= maxRetry; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      // Content-Type を text/plain にして、CORSのプリフライトを避ける
      const response = await fetch(CONFIG.GAS_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ action: action, payload: payload }),
        signal: controller.signal
      });
      if (!response.ok) throw new Error(`HTTPエラー! ステータス: ${response.status}`);

      const resData = await response.json();
      if (resData.isRedirectFallback) {
        throw new Error("REDIRECT_FALLBACK:リクエストがリダイレクトにより正しく処理されませんでした。");
      }
      if (resData.status === "error") {
        const serverError = new Error(resData.message);
        serverError.code = resData.code || "";
        serverError.isServerError = true;
        throw serverError;
      }
      return resData.data;
    } catch (err) {
      if (err.isServerError) {
        if (err.code === "AUTH_EXPIRED") handleAuthExpired(err.message);
        throw err;
      }

      const isTimeout = err.name === "AbortError";
      const errMessage = isTimeout ? "タイムアウト:応答がありませんでした。" : err.message;
      if (attempt < maxRetry) {
        const waitMs = 800 * Math.pow(2, attempt);
        console.warn(`API呼び出し失敗。${waitMs}ms後に再試行します（action: ${action}, ${attempt + 1}回目）: ${errMessage}`);
        await new Promise(resolve => setTimeout(resolve, waitMs));
        continue;
      }
      throw new Error(buildCommunicationErrorMessage(action, errMessage));
    } finally {
      clearTimeout(timeoutId);
    }
  }
}

// =====================================================================
// 起動処理
// =====================================================================
document.addEventListener("DOMContentLoaded", async () => {
  try {
    if (storage.getItem(TOKEN_KEY)) {
      await initializeApp();
    } else {
      document.getElementById("loginScreen").style.display = "flex";
    }
  } catch (e) {
    // 画面が真っ白のままにならないよう、必ずログイン画面は出す
    console.error("初期化エラー:", e);
    document.getElementById("loginScreen").style.display = "flex";
    const banner = document.getElementById('fatalErrorBanner');
    banner.style.display = 'block';
    banner.textContent = '初期化エラー: ' + e.message;
  }
});

// =====================================================================
// ログイン
// =====================================================================
async function handleLoginSubmit(e) {
  e.preventDefault();
  const id = document.getElementById("loginIdInput").value.trim();
  const pw = document.getElementById("loginPasswordInput").value.trim();
  if (!id || !pw) return Swal.fire({ icon: 'warning', title: 'IDとパスワードを入力してください。' });

  // 最初のリクエスト（loadInitialData）に付けるため、メモリ上にだけ一時的に保持する
  pendingLoginCredentials = { loginId: id, password: pw };
  document.getElementById("loginScreen").style.display = "none";
  await initializeApp();
}

/** ログイン（またはトークンでの再開）と、名刺一覧の取得を、1回のリクエストで行う */
async function initializeApp() {
  const loader = document.getElementById("initLoader");
  loader.style.display = "flex";

  try {
    const initialData = await apiCall("loadInitialData");

    // ログイン直後であれば、新しいトークンが返る。保存して、ID・パスワードは直ちに破棄する
    if (initialData.token) storage.setItem(TOKEN_KEY, initialData.token);
    pendingLoginCredentials = null;

    document.getElementById("userDisplayLabel").textContent = initialData.loginUser;
    allCardsCache = initialData.cards || [];
    renderCompanyOptions(); // 05_search.js
    renderRecentCards();

    loader.style.display = "none";
    document.getElementById("mainApp").style.display = "block";
    isAppInitialized = true; // 以後の認証エラーは、handleAuthExpired で処理する
  } catch (err) {
    loader.style.display = "none";
    pendingLoginCredentials = null;
    const isExpired = err.code === 'AUTH_EXPIRED';
    await Swal.fire({
      title: isExpired ? '再ログインが必要です' : 'ログインに失敗しました。',
      text: err.message,
      icon: isExpired ? 'info' : 'error',
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'OK'
    });
    clearLoginStorage();
    window.location.reload();
  }
}

/** 名刺の一覧だけを、サーバーから再取得する（保存したあとなどに使う） */
async function refreshCards() {
  const data = await apiCall("loadCards");
  allCardsCache = data.cards || [];
  renderCompanyOptions();
  renderRecentCards();
}

// =====================================================================
// ログアウト
// =====================================================================
window.handleLogout = async function() {
  const result = await Swal.fire({
    title: 'ログアウトしますか？',
    icon: 'question',
    showCancelButton: true,
    confirmButtonColor: '#ef4444',
    cancelButtonColor: '#64748b',
    confirmButtonText: 'ログアウト',
    cancelButtonText: 'キャンセル'
  });
  if (!result.isConfirmed) return;

  // サーバー側のトークンも失効させる。ページを再読み込みして通信が打ち切られるため、最大3秒まで待つ。
  // 失敗・時間切れでも、ログアウトは続行する（トークンは、期限が来れば無効になる）
  const tokenToRevoke = storage.getItem(TOKEN_KEY);
  if (tokenToRevoke) {
    try {
      await Promise.race([
        apiCall("logout", { token: tokenToRevoke }),
        new Promise(resolve => setTimeout(resolve, 3000))
      ]);
    } catch (revokeErr) {
      console.error("サーバー側のトークン失効に失敗しました:", revokeErr);
    }
  }
  clearLoginStorage();
  window.location.reload();
};
