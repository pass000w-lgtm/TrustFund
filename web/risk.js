import { esc, money } from "./market";
export function mountRisk(root, { id, finance }) {
  const btn = root.querySelector("button"),
    body = root.querySelector(".riskBody");
  if (!window.trustRuntime.config.instant) {
    btn.hidden = true;
    body.textContent = "Gemini 分析僅適用於新版 Sepolia 平台。";
    return;
  }
  btn.onclick = async () => {
    btn.disabled = true;
    body.textContent = "Gemini 正在分析募資計畫…";
    try {
      const r = await fetch("/api/risk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
        signal: AbortSignal.timeout(32000),
      });
      const out = await r.json();
      if (!r.ok) {
        body.textContent =
          out.error === "setup"
            ? "Gemini 尚未啟用，等待管理者設定金鑰。"
            : out.error === "quota"
              ? "Gemini 額度或速率已達上限，分析暫停，請稍後再試。"
              : "分析服務暫時無法使用，請稍後再試。";
        return;
      }
      body.innerHTML = `<div class="riskLevel ${out.level === "高" ? "high" : ""}"><b>Gemini 風險評估 · ${esc(out.level)}</b></div>
 <p>${esc(out.summary)}</p><ul>${out.risks.map((t) => "<li>" + esc(t) + "</li>").join("")}</ul>
 <h3>贊助前先問</h3>${esc(out.question)}
 <h3>鏈上保證金</h3>${money(finance.bond, finance.stable)}（${Number(finance.rate) / 100}%）
 <small>AI 僅分析公開企劃，未查證身分與實際成本，可能出錯。結果可能快取一小時。</small>`;
    } catch {
      body.textContent = "分析暫時無法使用，請稍後再試。";
    } finally {
      btn.disabled = false;
      btn.textContent = "重新分析";
    }
  };
}
