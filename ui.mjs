import { readingPoints, summary } from "./explanation.mjs";
import { bindTunnel } from "./tunnel.mjs";
import { record, transferKind } from "./flow.mjs";
import "./lesson.mjs";
import { Simulation, phase, names, price, size, unread } from "./sim.mjs";
const $ = (id) => document.getElementById(id),
  esc = (x) =>
    String(x)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
const paths = {
  talk: "M4 4h16v13H9l-5 4z M8 9h8 M8 13h5",
  shop: "M2 3h3l3 13h11l3-10H6 M10 20h.1 M18 20h.1",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4 3l-1 1v1 M12 17h.1",
  play: "M6 4l13 8-13 8z",
  pause: "M8 5v14 M16 5v14",
  step: "M5 5l10 7-10 7z M19 5v14",
  reset: "M3 10a9 9 0 1 1 2 8 M3 4v6h6",
  refresh:
    "M3 11a9 9 0 0 1 16-5l2 3 M21 4v5h-5 M21 13a9 9 0 0 1-16 5l-2-3 M3 20v-5h5",
  laptop: "M4 16V5h16v11 M2 19h20l-2-3H4z",
  send: "M2 10l20-8-8 20-3-9z M11 13L22 2",
  lab: "M9 3h6 M10 3v7L4 20h16l-6-10V3 M8 14h8",
  eye: "M2 12Q12-4 22 12Q12 28 2 12 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  log: "M4 3h16v18H4z M8 8h8 M8 12h8 M8 16h5",
  db: "M3 6a9 3 0 1 0 18 0 9 3 0 1 0-18 0 M3 6v12a9 3 0 0 0 18 0V6 M3 12a9 3 0 0 0 18 0",
  mail: "M2 5h20v14H2z M2 6l10 7 10-7",
  pulse: "M2 12h5l3-8 4 16 3-8h5",
};
const icon = (k, n = 18) =>
  `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`;
const avatar = (i) =>
  `<svg class="avatar" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="${i ? "#e8ddff" : "#daeaff"}"/><path fill="${i ? "#8054c9" : "#3979cc"}" d="M7 35q13-20 26 0q-13 10-26 0"/><circle cx="20" cy="19" r="12" fill="#ffdaad"/><path fill="#42374a" d="${i ? "M6 28Q2 4 20 4T34 28H30V17L18 11L10 18V28Z" : "M7 19Q3 4 18 5L25 2L24 5Q36 6 32 19L26 12L13 16L15 12Z"}"/><path stroke="#3d3642" stroke-width="2" stroke-linecap="round" fill="none" d="M15 19v1m10-1v1m-8 4q3 3 6 0"/></svg>`;
const server = `<svg width="100" height="84" viewBox="0 0 100 84"><ellipse cx="50" cy="73" rx="44" ry="8" fill="#d2e4ec"/><path d="M10 19L29 6H75L90 19" fill="#a1ede2"/>${[57, 37, 17].map((y) => `<g transform="translate(10 ${y})"><rect width="80" height="19" rx="5" fill="#16445c"/><rect width="64" height="18" rx="5" fill="#137e82"/><path d="M8 9h25" stroke="#7beada" stroke-width="3"/><circle cx="53" cy="9" r="3" fill="#aaffbe"/></g>`).join("")}</svg>`;
const disk = `<svg width="86" height="72" viewBox="0 0 86 72"><ellipse cx="43" cy="65" rx="40" ry="6" fill="#dae2ee"/>${[42, 26, 10].map((y) => `<g transform="translate(43 ${y})"><path d="M-33 0v14a33 10 0 0 0 66 0V0" fill="#526fbe"/><ellipse rx="33" ry="10" fill="#aac6ff"/><circle cx="-20" cy="14" r="2" fill="white"/></g>`).join("")}</svg>`;
let recordings = [],
  selected = 0,
  cursor = 0;
const frames = () => recordings[selected]?.frames ?? [];
const length = () => Math.max(0, frames().length - 1);
const live = () => selected === 0 && cursor === length();
const view = () => (live() ? sim : frames()[cursor]);
const group = () => sim.clients.length === 3;
const clientElement = (i) => $(["left", "right", "third"][i]);
const readLabel = (m) =>
  m.readBy.length ? (group() ? "既読 " + m.readBy.length : "既読") : "未読";
const destinations = (i, format) => sim.recipients(i).map(format).join("・");
let sim,
  mode = 0,
  tab = 0,
  paused = false,
  timer,
  autos = [],
  last,
  watchedProduct = 0;
const ip = (i) => "192.0.2." + (11 + i),
  letter = (i) => "ABC"[i],
  options = (arr) => arr.map((x) => "<option>" + x + "</option>").join("");
function nav(id, labels, icons, active, fn) {
  // Keep keyboard focus when the live log updates.
  const buttons = Array.from($(id).children);
  if (buttons.length === labels.length) {
    buttons.forEach((button, i) => {
      button.setAttribute("aria-pressed", String(active === i));
      button.classList.toggle("on", active === i);
    });
    return;
  }
  $(id).innerHTML = labels
    .map(
      (x, i) =>
        `<button aria-pressed="${active === i}" class="${active === i ? "on" : ""}">${icon(icons[i])}${x}</button>`,
    )
    .join("");
  Array.from($(id).children).forEach((b, i) => (b.onclick = () => fn(i)));
}
function modal(html) {
  $("detail").innerHTML = html;
  $("info").showModal();
}
function switchMode(next) {
  if (mode === next) return;
  const previous = mode;
  pause();
  mode = next;
  if (previous === 2) {
    sim.fault = "正常";
    sim.dedupe = false;
    $("fault").selectedIndex = 0;
    if (!sim.shop) {
      $("dedupe").checked = false;
      $("autoReceipt").checked = true;
    }
    sim.clients.forEach((c, i) => {
      c.login = true;
      $("auth" + i).checked = true;
      clearInterval(autos[i]);
      if (!sim.shop) $("auto" + i).selectedIndex = 0;
    });
  }
  modes();
  if (previous === 0 && mode === 1 && length()) {
    seek(0);
    resume();
  } else {
    selected = 0;
    cursor = length();
    paused = false;
    paint();
  }
}
$("explore").onclick = () => switchMode(1);
function modes() {
  nav(
    "modes",
    ["体験", "解剖", "実験"],
    ["play", "eye", "lab"],
    mode,
    switchMode,
  );
  document.body.classList.toggle("simple", mode === 0);
  document.body.classList.toggle("experiment", mode === 2);
  document.body.classList.toggle("chat", !sim.shop);
  $("lab").hidden = mode !== 2;
  if (group()) {
    $("rules").innerHTML =
      mode === 0
        ? "<b>3人で試そう</b>　Cのトークを閉じ、Aから送ろう。既読の人数は、Cが開くとどうなる？"
        : "<b>通信方式の一例</b>　投稿は1件だけ保存し、相手ごとに通知・取得・既読を追います。この模型では順番に処理します。";
  } else if (!sim.shop) {
    $("rules").innerHTML =
      mode === 0
        ? "<b>試してみよう</b>　Aから「おはよう」と送ろう。相手のトークを閉じてから送ったら、どうなる？"
        : "<b>通信方式の一例</b>　新着通知 → 一覧を取得 → トークに表示 → 既読を通知 → 送信側が再取得。人が読んだかは判定できません。";
  }
}
function init() {
  clearTimeout(timer);
  timer = null;
  autos.forEach(clearInterval);
  paused = false;
  selected = cursor = 0;
  recordings = [];
  $("recording").replaceChildren();
  tab = 0;
  last = null;
  watchedProduct = 0;
  $("overview").replaceChildren();
  const service = $("service").selectedIndex;
  sim = new Simulation(service === 1, service === 2 ? 3 : 2);
  document.body.classList.toggle("group", group());
  $("third").hidden = !group();
  $("third").replaceChildren();
  $("symbol").innerHTML = icon(sim.shop ? "shop" : "talk", 28);
  $("lab").innerHTML =
    `実験条件 <select aria-label="実験条件" id="fault">${options(["正常", "サーバー停止", "通信遅延", "通信失敗", "応答消失", "重複送信", "更新漏れ", "権限確認漏れ", sim.shop ? "在庫確認漏れ" : "不適切な入力"])}</select>${sim.members.map((i) => `<label><input style="width:auto;height:auto" type="checkbox" id="auth${i}" checked> ${letter(i)} ログイン</label>`).join("")}${sim.shop ? '<select aria-label="注文の到着順" id="sequence"><option>A → B</option><option>B → A</option></select><button id="both">この順で注文</button>' : '<label><input type="checkbox" id="dedupe">二重保存を防ぐ</label><label><input type="checkbox" id="autoReceipt" checked>既読を自動通知</label>'}`;
  $("fault").onchange = (e) => {
    sim.fault = e.target.value;
  };
  if (sim.shop)
    $("both").onclick = () => {
      if (sim.clients.some((c) => !c.cart.length))
        return modal("両方のカートに商品を追加してください。");
      const order = $("sequence").selectedIndex ? [1, 0] : [0, 1];
      perform(
        order.map((i) => ({
          i,
          action: "注文",
          body: { ids: sim.clients[i].cart },
        })),
        "注文 " + order.map(letter).join(" → "),
      );
    };
  else
    $("dedupe").onchange = (e) => {
      sim.dedupe = e.target.checked;
    };
  if (!sim.shop)
    $("autoReceipt").onchange = () => {
      for (const i of sim.members) render(i);
    };
  $("rules").innerHTML = sim.shop
    ? "<b>教材のルール</b> 注文は指定順に1件ずつ処理。注文時に価格・在庫を確認し、一覧は更新で再取得します。"
    : "";
  if (sim.shop) {
    $("rules").insertAdjacentHTML(
      "beforeend",
      ` <label>比較する商品 <select id="watch">${options(sim.db.map((p) => p.name))}</select></label>`,
    );
    $("watch").onchange = (e) => {
      watchedProduct = e.target.selectedIndex;
      overview();
    };
  }
  sim.clients.forEach((c, i) => {
    $("auth" + i).onchange = (e) => {
      c.login = e.target.checked;
    };
    const el = clientElement(i);
    el.innerHTML = `<div class="head"><span class="badge">${icon("laptop", 24)}</span><div><b><span class="technical">クライアント </span>${letter(i)}　${names[i]}</b><small class="technical">${ip(i)}</small></div>${sim.shop ? "" : `<button id="toggle${i}" class="toggle"></button>`}<button class="reload" id="reload${i}">${icon("refresh", 16)}更新</button></div>
 <div class="person">${sim.shop ? "商品一覧" : group() ? "放課後グループ (3)" : avatar(1 - i) + names[1 - i]}<small id="stamp${i}"></small></div>
 <form id="form${i}" style="order:${sim.shop ? 0 : 1}"><input aria-label="${letter(i)}の入力" placeholder="${sim.shop ? "商品名" : "メッセージを入力…"}" maxlength="80">${sim.shop ? '<select aria-label="価格"><option value="0">全価格</option><option value="300">300円以下</option></select>' : ""}<button class="send" aria-label="${sim.shop ? "検索" : "送信"}">${sim.shop ? "検索" : icon("send")}</button></form>
 <div class="feed" id="feed${i}"></div>${sim.shop ? "" : `<div class="postActions" style="order:2"><button hidden id="read${i}">既読を通知</button><button hidden id="retry${i}"></button></div>`}<div class="auto" style="order:3">${sim.shop ? `<button class="buy" id="buy${i}"></button>` : `<label>取得 <select aria-label="${letter(i)} の取得方法" id="auto${i}"><option value="push">通知で取得</option><option value="manual">手動</option>${options(["3秒", "5秒", "10秒", "30秒"])}</select></label>`}<small id="note${i}" role="status"></small></div>`;
    const form = $("form" + i);
    function refresh() {
      if (sim.shop)
        send(i, "検索", {
          query: form.elements[0].value,
          limit: +form.elements[1].value,
        });
      else send(i, "更新");
    }
    $("reload" + i).onclick = refresh;
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!live()) return;
      if (sim.shop) return refresh();
      const input = form.elements[0];
      if (!input.value.trim() && sim.fault !== "不適切な入力") return;
      send(i, "送信", {
        text: sim.fault === "不適切な入力" ? "" : input.value,
      });
      input.value = "";
    };
    if (sim.shop) $("buy" + i).onclick = () => order(i);
    else {
      $("toggle" + i).onclick = () => send(i, "トーク");
      $("read" + i).onclick = () => send(i, "既読通知");
      $("retry" + i).onclick = () => send(i, "再送");
      $("auto" + i).onchange = (e) => {
        clearInterval(autos[i]);
        const sec = parseInt(e.target.value);
        if (sec)
          autos[i] = setInterval(() => {
            if (mode === 2 && !paused && live() && c.open) refresh();
          }, sec * 1000);
      };
    }
  });
  modes();
  paint();
}
function render(i) {
  const c = view().clients[i],
    feed = $("feed" + i);
  $("note" + i).textContent = c.note;
  $("stamp" + i).textContent = c.snapshot + " 時点の一覧";
  if (sim.shop) {
    feed.innerHTML =
      c.data
        .map(
          (p) =>
            `<div class="product"><div>${p.name}　¥${price(p)}<br><small>在庫 ${p.stock} ${p.sale ? p.sale + "% 引き" : ""}</small></div><button data-id="${p.id}">${c.cart.includes(p.id) ? "削除" : "＋ カート"}</button></div>`,
        )
        .join("") || "該当商品なし";
    feed.querySelectorAll("button").forEach(
      (b) =>
        (b.onclick = () => {
          let id = +b.dataset.id;
          c.cart = c.cart.includes(id)
            ? c.cart.filter((x) => x !== id)
            : [...c.cart, id];
          render(i);
        }),
    );
    $("buy" + i).textContent = "注文 (" + c.cart.length + ")";
    $("buy" + i).disabled = !c.cart.length;
  } else {
    const el = clientElement(i);
    el.classList.toggle("closed", !c.open);
    $("toggle" + i).textContent =
      (mode === 0 ? "トークを" : "") + (c.open ? "閉じる" : "開く");
    $("toggle" + i).setAttribute(
      "aria-label",
      letter(i) + (c.open ? " のトークを閉じる" : " のトークを開く"),
    );
    $("read" + i).hidden =
      mode !== 2 ||
      $("autoReceipt").checked ||
      !c.data.some((m) => unread(m, i));
    updateRetry(i);
    if (!c.open) {
      feed.innerHTML =
        (group() ? icon("talk", 44) : avatar(1 - i)) +
        "<b>トークを閉じています</b><span>" +
        (c.pending ? "通知が届きました" : "通知はありません") +
        "</span>";
      return;
    }
    feed.innerHTML = c.data
      .map(
        (m) =>
          `<div class="bubble ${m.from === i ? "mine" : ""}"><span>${group() && m.from !== i ? '<b class="author">' + names[m.from] + "</b>" : ""}${esc(m.text)}</span><small>${m.from === i ? readLabel(m) + "<br>" : ""}${m.time}</small></div>`,
      )
      .join("");
    feed.scrollTop = feed.scrollHeight;
  }
}

function updateRetry(i) {
  const c = view().clients[i],
    button = $("retry" + i);
  button.hidden = !(c.lastPost && mode === 2);
  if (c.lastPost) {
    button.textContent = letter(i) + "-" + c.lastPost.ticket + " を再送";
  }
}
function order(i) {
  send(i, "注文", { ids: sim.clients[i].cart });
}
function send(i, action, body) {
  const title =
    action === "送信"
      ? letter(i) +
        " → " +
        destinations(i, letter) +
        "「" +
        body.text.slice(0, 18) +
        "」"
      : letter(i) + " ・ " + action;
  perform([{ i, action, body }], title);
}
function perform(actions, title) {
  if (!live()) return;
  const settings = sim.shop
    ? {}
    : {
        receipt: $("autoReceipt").checked,
        delivery: sim.clients.map((_, i) => $("auto" + i).value),
      };
  const trace = record(sim, actions, settings);
  if (trace.length <= 1) return;
  recordings.unshift({ frames: trace, title, points: readingPoints(trace) });
  recordings.length = Math.min(recordings.length, 12);
  $("recording").replaceChildren(
    ...recordings.map(
      (item, i) => new Option((i ? "" : "最新 ・ ") + item.title, i),
    ),
  );
  selected = cursor = 0;
  if (paused) paint();
  else tick();
}
function playLabel() {
  $("play").innerHTML =
    paused || (length() && cursor === length())
      ? icon("play") + "再生"
      : icon("pause") + "一時停止";
}
const points = () => recordings[selected]?.points ?? [];
const pointIndex = () => points().findLastIndex((p) => p.index <= cursor);
function fastOverview() {
  return !paused && cursor < length() && +$("speed").value <= 140;
}
function narrate() {
  if (mode === 0) return;
  const index = pointIndex();
  const point = points()[index];
  const fast = fastOverview();
  const [place, text] = !point
    ? [
        "ここで解説",
        sim.shop
          ? "商品を検索・注文して、在庫と画面の変化を追ってみよう。"
          : "メッセージを送ってみよう。再生速度「じっくり」で解説を読めます。",
      ]
    : fast
      ? summary(frames(), last)
      : [point.place, point.text];
  if ($("place").textContent !== place) $("place").textContent = place;
  if ($("reason").textContent !== text) $("reason").textContent = text;
  $("prevReason").disabled = index <= 0;
  $("nextReason").disabled = !point;
  $("nextReason").textContent = fast
    ? "ここで止める"
    : point && cursor === length()
      ? "最初から読む"
      : "次の解説";
}
$("prevReason").onclick = () => seek(points()[pointIndex() - 1].index);
$("nextReason").onclick = () => {
  if (fastOverview()) seek(cursor);
  else seek(points()[pointIndex() + 1]?.index ?? 0);
};
function duration() {
  if (mode !== 0 && $("speed").value === "read") {
    const index = pointIndex();
    const n =
      (points()[index + 1]?.index ?? length() + 1) - points()[index].index;
    return 3400 / n;
  }
  return (
    (mode === 0 ? 32 : +$("speed").value) *
    (last?.f === "通信遅延" && [1, 6].includes(last.s) ? 5 : 1)
  );
}
function tick() {
  timer = null;
  if (cursor >= length()) return;
  cursor++;
  paint();
  if (!paused && cursor < length()) timer = setTimeout(tick, duration());
}
function pause() {
  paused = true;
  narrate();
  clearTimeout(timer);
  timer = null;
  playLabel();
  $("map")
    .getAnimations({ subtree: true })
    .forEach((a) => a.pause());
}
function resume() {
  paused = false;
  narrate();
  playLabel();
  $("map")
    .getAnimations({ subtree: true })
    .forEach((a) => a.play());
  if (!timer && cursor < length()) timer = setTimeout(tick, duration());
}
function seek(position) {
  pause();
  cursor = Math.min(length(), Math.max(0, position));
  // Finishing a replay manually must not pause the next live message.
  if (live() && cursor > 0) paused = false;
  paint();
}
function paint() {
  const frame = frames()[cursor];
  last = frame?.event ?? null;
  const locked = !live();
  $("recording").value = String(selected);
  $("timeline").classList.toggle("review", locked);
  $("returnHint").textContent = locked
    ? "操作は「最新へ」"
    : "端末を操作できます";
  $("recording").disabled = !recordings.length;
  $("position").textContent = cursor + " / " + length();
  $("seek").setAttribute(
    "aria-valuetext",
    cursor + "コマ目　" + (last?.label ?? "操作前"),
  );
  $("counter").textContent =
    "模型の片道 " + (frame?.transfers ?? 0) + " 回 ・ 内訳";
  $("seek").max = length();
  $("seek").value = cursor;
  $("seek").disabled = !length();
  $("start").disabled = !length();
  $("back").disabled = cursor === 0;
  $("end").disabled = !locked;
  $("step").disabled = cursor === length();
  $("explore").hidden = mode !== 0 || !length() || sim.shop;
  $("lab").inert = locked;
  for (const i of sim.members) {
    render(i);
    const el = clientElement(i);
    el.classList.toggle(
      "working",
      mode !== 0 && last?.i === i && [0, 1, 7].includes(last.s),
    );
    for (const control of el.querySelectorAll("button,select"))
      control.disabled =
        locked ||
        (control.classList.contains("buy") && !view().clients[i].cart.length);
    $("form" + i).elements[0].readOnly = locked && mode !== 0;
  }
  if (mode !== 0) {
    narrate();
    map();
    panel();
  } else overview();
  guide();
  playLabel();
  if (paused)
    $("map")
      .getAnimations({ subtree: true })
      .forEach((a) => a.finish());
}
function guide() {
  const box = $("guide");
  box.hidden = sim.shop;
  if (sim.shop) return;
  if (mode === 0) {
    box.innerHTML = length()
      ? "<b>今のやりとりで通信は何回あった？</b><span>予想してから「解剖」で確かめよう。要求、応答、通知を片道ずつ数えます。</span>"
      : "<b>体験 → 解剖 → 実験</b><span>まずは会話を試そう。個人情報は入力しないでください。</span>";
    return;
  }
  if (mode === 2) {
    box.innerHTML =
      "<b>実験ミッション</b><span>① 相手が取得しても未読のままにしよう　② 10秒ごとの取得に変えよう　③ 応答消失後の二重投稿を防ごう</span>";
    return;
  }
  if (group()) {
    const buttons = frames().flatMap(({ event: e }, idx) => {
      if (!e) return [];
      let text;
      if (e.label === "投稿を保存") text = "保存";
      if (e.push && e.action === "新着通知" && e.s === 7)
        text = letter(e.i) + " 通知";
      if (e.label === "既読を記録") text = letter(e.i) + " 既読";
      if (!text) return [];
      return [
        '<button data-frame="' +
          idx +
          '" aria-current="' +
          (idx === cursor) +
          '">' +
          text +
          "　" +
          idx +
          "</button>",
      ];
    });
    box.innerHTML =
      buttons.join("") +
      "<span>上の「内訳」で端末ごとの通信を確認できます。</span>";
    return;
  }
  const marks = [
    ["送信", (e) => e.action === "送信" && e.s === 1],
    ["保存", (e) => e.label === "投稿を保存"],
    [
      "受信",
      (e) => e.action === "更新" && e.s === 7 && e.label === "端末の画面を更新",
    ],
    ["既読の記録", (e) => e.label === "既読を記録"],
  ];
  const data = frames();
  const points = marks
    .map(([name, test]) => [
      name,
      data.findIndex((f) => f.event && test(f.event)),
    ])
    .filter(([, idx]) => idx > 0);
  if (
    points.length &&
    data.at(-1)?.event?.action === "更新" &&
    data.at(-1).event.label === "端末の画面を更新" &&
    points.some(([name]) => name === "既読の記録")
  )
    points.push(["既読の反映", length()]);
  if (points.length === 0 || !points.some(([name]) => name === "送信")) {
    box.textContent =
      "メッセージを送信するか、上の記録を選んで再生しよう。コマ数と通信回数の違いに注目。";
    return;
  }
  box.innerHTML =
    "<b>場面へ移動</b>" +
    points
      .map(
        ([name, idx]) =>
          '<button data-frame="' +
          idx +
          '" aria-current="' +
          (idx === cursor) +
          '">' +
          name +
          "　" +
          idx +
          "</button>",
      )
      .join("") +
    "<span>片道ずつ通信を数えます。</span>";
}
$("guide").onclick = (e) => {
  if (e.target.dataset.frame) seek(+e.target.dataset.frame);
};
$("play").onclick = () => {
  if (cursor === length() && length()) seek(0);
  else if (!paused) return pause();
  resume();
};
$("start").onclick = () => seek(0);
$("back").onclick = () => seek(cursor - 1);
$("step").onclick = () => seek(cursor + 1);
$("seek").oninput = (e) => seek(+e.target.value);
$("recording").onchange = (e) => {
  selected = +e.target.value;
  seek(0);
};
$("end").onclick = () => {
  selected = 0;
  seek(length());
  resume();
};
$("speed").onchange = () => {
  narrate();
  if (timer) {
    clearTimeout(timer);
    timer = setTimeout(tick, duration());
  }
};
function overview() {
  const sim = view();
  const shop = sim.shop;
  const stock = sim.db[watchedProduct];
  const state = (data, viewer) =>
    shop
      ? data.some((p) => p.id === stock.id)
        ? stock.name + " " + data.find((p) => p.id === stock.id).stock + "個"
        : stock.name + "は対象外"
      : data.length +
        "件" +
        (data.length > 3
          ? " ・ 末尾" +
            (group() && viewer !== undefined && data.at(-1).from !== viewer
              ? unread(data.at(-1), viewer)
                ? "未通知"
                : "既読通知済"
              : readLabel(data.at(-1)))
          : "");
  const clientState = (c, i) =>
    c.open ? state(c.data, i) : c.pending ? "閉 ・ 通知あり" : "閉 ・ 通知なし";
  function summary(snapshot, event) {
    const clients = snapshot.clients.map((c, i) => [
      letter(i) + " の画面",
      clientState(c, i),
    ]);
    const server = ["サーバー", event ? serverState(event) : "待機中"];
    const db = ["共有表", state(snapshot.db)];
    return group()
      ? [...clients, server, db]
      : [clients[0], server, db, clients[1]];
  }
  const cells = summary(sim, last);
  const root = $("overview");
  const before = frames()[cursor - 1];
  const old = before
    ? summary(before, before.event).map(([, value]) => value)
    : [];
  root.innerHTML = cells
    .map(
      ([name, value], i) =>
        `<div class="${old[i] && old[i] !== value ? "changed" : ""}"><small>${name}　</small><b>${value}</b></div>`,
    )
    .join("");
}
function serverState(j) {
  if (j.local) return "待機中";
  if (j.push) return j.action + "を送信";
  if (j.s === 2 && j.label.includes("応答なし")) return "処理なし";
  if (j.s < 2) return "受信前";
  if (j.s <= 4) return j.label;
  if (j.s === 5) return "応答を生成";
  return "応答を送信済み";
}
function map() {
  overview();
  const s = last?.s;
  if (group()) {
    const active = last ? letter(last.i) + " " + names[last.i] : "端末 A・B・C";
    const moving = transferKind(last);
    const route = moving ? (s === 1 ? "要求 →" : "← " + moving) : "";
    const detail = last
      ? last.local
        ? last.label
        : last.action + " ・ " + last.label
      : "通信待機中";
    $("map").innerHTML =
      `<b>${active}</b><div class="route">${route}${moving ? `<span class="packet ${s === 6 ? "return" : ""}" style="--duration:${duration()}ms">${icon("mail")}</span>` : ""}</div>
   <button id="server">${icon("laptop")}サーバー</button>↔<button id="database">${icon("db")}共有表</button>
   <b class="progress">${detail}</b>`;
  } else
    $("map").innerHTML =
      `<div class="legend"><span><i></i>リクエスト</span><span><i class="back"></i>レスポンス</span></div>
 ${[0, 1].map((i) => `<div class="wire ${i ? "r" : ""}">${last?.i === i && [1, 6].includes(s) ? `<span class="packet ${s === 6 ? "return" : ""}" style="--duration:${duration()}ms">${icon("mail")}</span>` : ""}</div>`).join("")}
 <button class="node ${[2, 3, 5].includes(s) ? "active" : ""}" id="server">${server}サーバー<small>198.51.100.1</small></button><div class="link">↑ ↓</div>
 <button class="node db ${s === 4 ? "active" : ""}" id="database">${disk}データベース</button>
 <div class="status">${last ? (last.push ? "通知" : last.local ? "操作" : last.action + " " + (s + 1) + "/8") + "　" + letter(last.i) + " ・ " + last.label : "●　通信待機中"}</div>`;
  $("server").onclick = () =>
    modal(
      "<h2>サーバーの仕事</h2>要求を受け取り、ログインと入力を確認 → 共有データの検索・記録 → 結果を返信。<p>現在の処理　" +
        (last?.label || "待機中") +
        "</p>",
    );
  $("database").onclick = () => {
    tab = 1;
    panel();
    $("content").scrollIntoView({ block: "nearest" });
  };
}
function table(head, rows) {
  return (
    "<table><thead><tr>" +
    head
      .split(" ")
      .map((h) => "<th>" + h + "</th>")
      .join("") +
    "</tr></thead><tbody>" +
    rows
      .map(
        (row) =>
          "<tr>" + row.map((x) => "<td>" + x + "</td>").join("") + "</tr>",
      )
      .join("") +
    "</tbody></table>"
  );
}
$("counter").onclick = () => {
  if (!paused) {
    pause();
    $("info").addEventListener("close", resume, { once: true });
  }
  const rows = frames()
    .slice(1, cursor + 1)
    .filter((f) => transferKind(f.event));
  const counts = { 要求: 0, 応答: 0, 通知: 0 };
  const transfers = rows.map(({ event: e }, i) => {
    const kind = transferKind(e);
    counts[kind]++;
    const terminal = letter(e.i) + " " + names[e.i];
    return [
      i + 1,
      kind,
      e.s === 1 ? terminal + " → サーバー" : "サーバー → " + terminal,
      e.action,
    ];
  });
  modal(`<h2>この模型での片道のやりとり</h2>
    <p>選んだ操作の先頭から現在のコマまで。要求 ${counts.要求} ＋ 応答 ${counts.応答} ＋ 通知 ${counts.通知} ＝ <b>${rows.length} 回</b></p>
    <p>LINEの実測値やパケット数ではありません。この例では、通知の後に一覧を別途取得します。通知と一緒に内容を届ける方式なら回数は変わります。</p>
    ${rows.length ? table("順 種類 経路 操作", transfers) : "送信してから内訳を確認しよう。"}`);
};
function inspect(j) {
  if (j.push)
    return modal(
      `<h2>${j.action}</h2>サーバー → 端末 ${letter(j.i)}（模擬）<p>サーバーからの通知です。トークが開いていれば、端末が別の要求で一覧を取得します。通知の接続手順は省略しています。</p><p>通知本文 ${size(j.result)} B ・ ${j.time}</p>`,
    );
  const res = j.s >= 5,
    client = ip(j.i),
    server = "198.51.100.1",
    get = j.method === "GET";
  const path =
    j.path + (j.action === "検索" ? "?" + new URLSearchParams(j.body) : "");
  const body = res ? j.result : get ? undefined : j.body;
  const data =
    body === undefined ? "本文なし" : esc(JSON.stringify(body, null, 2));
  const route = res ? [server, client] : [client, server];
  const summary =
    j.action === "送信"
      ? names[j.i] +
        " → " +
        destinations(j.i, (id) => names[id]) +
        "　受付番号 " +
        letter(j.i) +
        "-" +
        j.body.ticket +
        "<br>「" +
        esc(j.body.text) +
        "」"
      : names[j.i] +
        " ・ " +
        {
          更新: "一覧を取得（既読は変更しない）",
          既読通知: "取得した投稿の既読を通知",
          注文: "注文結果と商品一覧は別々に取得",
          検索: "条件に合う商品を取得",
        }[j.action];
  modal(`<h2>#${j.id}　${j.action} ・ ${j.label}</h2>
 ${res ? "サーバー → 端末 " + letter(j.i) : "端末 " + letter(j.i) + " → サーバー"}（模擬）<p>${res ? "応答 " + j.status : j.method + " " + esc(path)}</p>
 <p>${summary}</p><details><summary>端点の本文（JSON）　${size(body)} B</summary><p>送信者 from ・ 宛先 to ・ 既読者 readBy　0 はソラ、1 はヒナ、2 はレン</p><pre>${data}</pre></details>
 <details><summary>発展 ・ 通信の階層</summary>
 IP　${route.join(" → ")}<br>TCP ポート　${res ? "443 → " + (50000 + j.i) : 50000 + j.i + " → 443"}<br>
 TLS　経路上では IP とポートは見えます。HTTPS の本文、パス、HTTP ヘッダーは暗号化されます。<br>
 HTTP ヘッダーの例　${res ? "Content-Type: application/json" : "User-Agent: NetMie/1.0"}<br>
 観測時刻　${j.time}（端末の時計）<p>すべて教材用の値です。封筒は通信全体を表し、実際の暗号処理、パケット分割・再構成は省略しています。</p></details>
 ${j.before ? "<details><summary>データベースの処理前 → 処理後</summary><pre>" + esc(JSON.stringify(j.before, null, 2)) + "\n↓\n" + esc(JSON.stringify(j.after, null, 2)) + "</pre></details>" : ""}`);
}
function panel() {
  const sim = view();
  nav(
    "tabs",
    ["通信ログ", "データベース", "通信インスペクター"],
    ["log", "db", "pulse"],
    tab,
    (i) => {
      tab = i;
      panel();
    },
  );
  $("stats").textContent =
    "累計要求 " + sim.count + " 回　｜　送受信本文 " + sim.bytes + " B";
  const box = $("content");
  if (tab === 1) {
    if (!sim.shop)
      box.innerHTML = table(
        "受付番号 送信者 宛先 時刻 メッセージ 状態",
        sim.db.map((m) => [
          m.ticket ? letter(m.from) + "-" + m.ticket : "初期",
          names[m.from],
          m.to.map((id) => names[id]).join("・"),
          m.time,
          esc(m.text),
          readLabel(m) +
            (group() && m.readBy.length
              ? "（" + m.readBy.map((id) => names[id]).join("・") + "）"
              : ""),
        ]),
      );
    else {
      const field = (p, k, max = 99999) =>
        mode === 2 && live()
          ? `<input type="number" aria-label="${p.name} ${k}" min="0" max="${max}" value="${p[k]}" data-id="${p.id}" data-key="${k}">`
          : p[k];
      box.innerHTML =
        table(
          "商品 定価(円) 在庫 割引(%) 販売価格",
          sim.db.map((p) => [
            p.name,
            field(p, "price"),
            field(p, "stock"),
            field(p, "sale", 100),
            price(p),
          ]),
        ) +
        table(
          "注文者 商品 合計",
          sim.orders.map((o) => [o.user, o.items.join("、"), o.total]),
        );
      box.querySelectorAll("input").forEach(
        (el) =>
          (el.onchange = () => {
            if (el.checkValidity() && el.value)
              sim.db[el.dataset.id][el.dataset.key] = +el.value;
            overview();
            panel();
          }),
      );
    }
    return;
  }
  const rows = sim.logs.filter((j) => !tab || [1, 6].includes(j.s));
  if (!rows.length) {
    box.innerHTML =
      '<div class="empty">' +
      icon("pulse", 24) +
      (tab
        ? "送受信した通信をここで調べられます"
        : "初めての人は「学習ノート」で予想を書こう。端末を操作すると通信の流れがここに表示されます。") +
      "</div>";
    return;
  }
  box.innerHTML = table(
    "時刻 通信 操作 処理 詳細",
    rows.map((j) => [
      j.time,
      "#" + j.id + "　" + letter(j.i),
      j.action,
      j.push ? j.label : phase(j.s) + " " + (j.s + 1) + "/8 ・ " + j.label,
      "<button>調べる</button>",
    ]),
  );
  box
    .querySelectorAll("button")
    .forEach((b, i) => (b.onclick = () => inspect(rows[i])));
}
$("back").innerHTML = icon("step");
$("start").insertAdjacentHTML("afterbegin", icon("reset"));
for (const id of ["reset", "step", "help"])
  $(id).insertAdjacentHTML("afterbegin", icon(id));
$("help").onclick = () =>
  modal(`<h2>送った投稿はどこにある？</h2>
 <p>体験で「おはよう」と送ってみよう。相手のトークを閉じたままだとどうなる？ 個人情報は書かないでください。</p>
 <b>3人トーク</b><p>左上のサービスを「3人トーク」に切り替えると3人で会話できます。送信者には既読の人数を表示します。共有表では、模型の中で誰が既読通知を送ったか確認できます。</p>
 <b>解剖</b><p>体験から解剖に移ると直前の操作を再生します。上の解説欄で「ここで止める」か「最初から読む」を押すと、解説ごとに進めたり戻したりできます。速度を「じっくり」にすると解説を自動で送ります。1コマずつの操作もできます。最新12操作を選べます。再生しても投稿は増えません。「最新へ」で操作に戻れます。</p>
 <b>実験条件</b><p>通知による自動取得・手動更新・定期取得を端末ごとに選べます。既読の自動通知を外すと自分で通知できます。実験を離れると条件は通常に戻り、記録は残ります。</p>
 <b>実験</b><p>応答消失で投稿したら、正常に戻し、同じ受付番号で再送しよう。二重保存を防ぐ設定だと何が変わる？ 新規送信には新しい番号が付きます。ログインのチェックは認証済みの状態を表します。</p>
 <b>ショッピング</b><p>実験で両方のカートにノートを追加し、到着順を選んで注文。並列処理は省いています。共有表の定価、在庫、割引を変更し、端末で更新して比較できます。検索で隠れた商品もカートに残ります。</p>
 <b>この模型の範囲</b><p>端末とサーバーの処理をブラウザ内で再現します。実際の経路にはパケットの宛先を見て次の転送先を決めるルーターなどがあります。図では中継を省略しています。ログは最新300段階、通信量はJSON本文だけです。</p>
 <p>リセットとサービス切替で通信と実験データが消えます。ノートは別に消去してください。</p>`);
bindTunnel(() => {
  const wasPlaying = !paused;
  pause();
  return () => {
    if (wasPlaying) resume();
  };
});
let continueLesson = false;
$("lesson").addEventListener("click", () => {
  continueLesson = !paused;
  pause();
});
$("notebook").addEventListener("close", () => {
  if (continueLesson) resume();
});
$("reset").onclick = init;
$("service").onchange = () => {
  if (
    (sim.count || sim.queue.length || sim.clients.some((c) => c.cart.length)) &&
    !confirm(
      "サービスを切り替えると実験データが消えます。学習ノートは残ります。切り替えますか？",
    )
  ) {
    $("service").selectedIndex = group() ? 2 : Number(sim.shop);
    return;
  }
  init();
};
init();
