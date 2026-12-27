import { diagnose } from "./diagnosis.mjs";
const $ = (id) => document.getElementById(id);
const book = $("notebook"),
  key = "net-mie.lesson.v1";
const chapters = Array.from(book.querySelectorAll(".chapter"));
const labels = ["予想", "観察", "診断", "まとめ"];
const fresh = () => ({
  page: 0,
  reverse: Math.random() < 0.5,
  fields: {},
  open: [false, false],
  trials: [[], []],
});
let state = fresh();
try {
  const saved = JSON.parse(sessionStorage.getItem(key));
  if (saved && saved.fields && labels[saved.page]) state = saved;
} catch {}
function save() {
  try {
    sessionStorage.setItem(key, JSON.stringify(state));
    $("persistence").textContent =
      "このタブに一時保存。リセットやサービス変更でも残ります。共有端末では終了時に消去してください。個人情報は書かないでください。";
  } catch {
    $("persistence").textContent =
      "この画面を再読み込みすると記録が消えます。印刷で保存してください。";
  }
}
function show(page) {
  state.page = page;
  chapters.forEach((ch, i) => (ch.hidden = i !== page));
  Array.from($("chapters").children).forEach((button, i) =>
    button.setAttribute("aria-pressed", i === page),
  );
  $("next").textContent = page === 3 ? "完了して閉じる" : "次へ";
  book.scrollTop = 0;
  save();
}
labels.forEach((label, i) => {
  const b = document.createElement("button");
  b.textContent = i + 1 + "　" + label;
  b.onclick = () => show(i);
  $("chapters").append(b);
});
for (const [i, label] of [
  "要求生成（1回）",
  "処理後（5回）",
  "応答後（8回）",
  "Bの更新完了",
].entries()) {
  const row = $("observations").tBodies[0].insertRow();
  row.insertCell().textContent = label;
  for (const [col, name] of ["A画面", "処理", "共有表", "B画面"].entries()) {
    row.insertCell().innerHTML = `<textarea rows="2" id="row${i}-${col}" aria-label="${label} ${name}"></textarea>`;
  }
}
function evidence(i) {
  const fault = ["通信失敗", "応答消失"][state.reverse ? 1 - i : i];
  const { observation, saved, trace } = diagnose(fault);
  $("symptom" + i).textContent =
    "Aの画面　" + observation.count + "件 ・ " + observation.note;
  const out = $("results" + i);
  const reveal = $("reveal" + i);
  reveal.hidden = state.open[i];
  reveal.disabled = !$("guess" + i).value.trim();
  out.hidden = !state.open[i];
  if (out.hidden) return;
  out.querySelector("p").textContent =
    fault + "　共有表は3件 → " + saved + "件。" + trace.join(" → ");
  const rows = out.querySelector("ul");
  rows.replaceChildren();
  for (const guard of state.trials[i]) {
    const result = diagnose(fault, true, guard);
    const li = document.createElement("li");
    li.textContent =
      (guard ? "二重保存を防ぐ" : "対策なし") +
      "　共有表 " +
      saved +
      "件 → " +
      result.total +
      "件（追加分の受付番号 " +
      result.posts.map((m) => "A-" + m.ticket).join("、") +
      "）";
    rows.append(li);
  }
}
for (const i of [0, 1]) {
  const section = document.createElement("fieldset");
  section.innerHTML = `<legend>ケース ${i + 1}</legend><b id="symptom${i}"></b>
 <label>どこで何が起きた？ 複数の仮説を書こう。<textarea id="guess${i}" rows="2"></textarea></label>
 <button id="reveal${i}">仮説を書いて共有表を確認</button>
 <div id="results${i}" aria-live="polite"><p></p>通信を正常に戻し、同じ投稿を同じ受付番号で1回再送。どちらも元の失敗直後から試します。
 <div class="row"><button>対策なしで再送</button><button>二重保存を防いで再送</button></div><ul></ul></div>`;
  $("cases").append(section);
  $("guess" + i).oninput = () => evidence(i);
  $("reveal" + i).onclick = () => {
    state.open[i] = true;
    evidence(i);
    save();
  };
  section.querySelectorAll(".row button").forEach(
    (b, k) =>
      (b.onclick = () => {
        if (!state.trials[i].includes(!!k)) state.trials[i].push(!!k);
        evidence(i);
        save();
      }),
  );
}
function restore() {
  for (const field of book.querySelectorAll("textarea")) {
    field.value = state.fields[field.id] ?? "";
  }
  [0, 1].forEach(evidence);
  show(state.page);
}
book.addEventListener("input", (e) => {
  if (e.target.matches("textarea")) {
    state.fields[e.target.id] = e.target.value;
    save();
  }
});
$("lesson").onclick = () => {
  $("reference").textContent = $("service").selectedIndex
    ? "メッセージに切り替えて観察しよう。"
    : "今の状態　" +
      Array.from($("overview").children)
        .map((e) => e.textContent)
        .join("  /  ");
  book.showModal();
  restore();
};
$("next").onclick = () =>
  state.page === 3 ? book.close() : show(state.page + 1);
$("erase").onclick = () => {
  if (confirm("予想、観察、診断結果を含むノート全体を消去しますか？")) {
    state = fresh();
    restore();
  }
};
$("print").onclick = () => window.print();
// Modal dialogs are centered in the browser's top layer and can be clipped on paper.
// Use a normal block in the page flow for printing, including all four chapters.
window.addEventListener("beforeprint", () => {
  if (!book.open) return;
  $("paper")?.remove();
  const paper = document.createElement("div");
  paper.id = "paper";
  paper.append(
    $("lessonTitle").cloneNode(true),
    ...chapters.map((ch) => ch.cloneNode(true)),
  );
  for (const field of paper.querySelectorAll("textarea")) {
    const value = document.createElement("div");
    value.className = "written";
    value.textContent = $(field.id).value;
    field.replaceWith(value);
  }
  for (const el of paper.querySelectorAll("fieldset")) {
    if (el.querySelector("ul").children.length === 0) {
      const line = document.createElement("p");
      line.textContent =
        "共有表は（　）件。再送後は対策なし（　）件、二重保存防止あり（　）件。";
      el.append(line);
    }
  }
  for (const el of paper.querySelectorAll("button,.row,#reference"))
    el.remove();
  for (const el of paper.querySelectorAll("[id]")) el.removeAttribute("id");
  for (const el of paper.querySelectorAll(".chapter")) el.hidden = false;
  document.body.append(paper);
});
window.addEventListener("afterprint", () => $("paper")?.remove());
