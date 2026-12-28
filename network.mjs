import { Simulation, names } from "./sim.mjs";
import { record, transferKind } from "./flow.mjs";
import { explain } from "./explanation.mjs";

const art = {
  device:
    '<rect x="18" y="3" width="28" height="50" rx="6" fill="currentColor"/><rect x="21" y="7" width="22" height="39" rx="3" fill="#f8fbff"/><path d="M29 49h6" stroke="white"/><path d="M25 17h15v9h-8l-5 4v-4h-2z" fill="currentColor" stroke="none"/>',
  home: '<path d="M5 31V14m54 17V14" stroke-width="3"/><rect x="3" y="30" width="58" height="17" rx="5" fill="#e2faf5"/><path d="M11 39h18m14 0h1m6 0h1" stroke-width="3"/><path d="M17 13q15-14 30 0m-25 5q10-10 20 0m-15 5q5-5 10 0" stroke="#00887b" stroke-width="3"/>',
  cell: '<path d="M18 50h28M20 50l12-32 12 32M24 41l13-9H27l13 9z" fill="#d1e2f1"/><circle cx="32" cy="17" r="4" fill="#158b83"/><path d="M23 9q-9 8 0 16m18-16q9 8 0 16M17 4q-15 13 0 26M47 4q15 13 0 26" stroke="#00887b" stroke-width="3"/>',
  net: '<circle cx="32" cy="28" r="23" fill="#d9f2ff"/><ellipse cx="32" cy="28" rx="11" ry="23"/><path d="M10 28h44M14 15q18 8 36 0M14 41q18-8 36 0"/><circle cx="23" cy="18" r="4" fill="#05ac95" stroke="white"/><circle cx="42" cy="38" r="4" fill="#05ac95" stroke="white"/>',
  server:
    '<path d="M6 13l11-8h32l9 8" fill="#78d6c8"/>' +
    [13, 26, 39]
      .map(
        (y) =>
          `<g transform="translate(6 ${y})"><rect width="52" height="11" rx="3" fill="#126478"/><path d="M6 5h15" stroke="#89efe0"/><circle cx="43" cy="5" r="2" fill="#99ffc6" stroke="none"/></g>`,
      )
      .join(""),
  db: '<path d="M10 12v31a22 8 0 0 0 44 0V12" fill="#d6e9ff"/><ellipse cx="32" cy="12" rx="22" ry="8" fill="#a2c5fb"/><path d="M10 22a22 8 0 0 0 44 0M10 32a22 8 0 0 0 44 0"/>',
};
const picture = (k) =>
  `<svg aria-hidden="true" viewBox="0 0 64 56" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">${art[k]}</svg>`;

// Both views use the same snapshot. Only the central diagram links to the
// detailed program / table views on the main page.
export function serverBox(frame, event, interactive = false) {
  const tag = interactive ? "button" : "div";
  const s = event?.s;
  const stage = event?.label.includes("応答なし")
    ? -1
    : s === 2
      ? 0
      : s === 3
        ? 1
        : s === 5 || s === 6
          ? 2
          : -1;
  const stored = s === 4 && event.status === 200;
  const latest = frame.db.at(-1);
  const info = frame.shop
    ? "商品 " + frame.db.length + " 件 ・ 注文 " + frame.orders.length + " 件"
    : frame.db.length +
      " 件 ・ " +
      (latest.readBy.length
        ? "既読 " +
          (frame.clients.length === 3 ? latest.readBy.length + "人" : "")
        : "未読");
  const row = frame.shop
    ? info
    : "最新　" +
      (latest.text.length > 9 ? latest.text.slice(0, 9) + "…" : latest.text);
  const safe = row
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  return `<section class="serverBox" aria-label="サーバー">
    <b class="hostLabel">${picture("server")}サーバー</b>
    <${tag} ${interactive ? 'id="server"' : ""} class="program">
      <b>プログラム</b><span>${["受け取る", "確かめる", event?.push ? "知らせる" : "返す"].map((text, i) => `<i class="${i === stage ? "lit" : ""}">${text}</i>`).join("")}</span>
    </${tag}>
    <${tag} ${interactive ? 'id="database"' : ""} class="store ${stored ? "lit" : ""}">
      <b>${picture("db")}共有表<span>データベース</span></b>
      <span>${safe}</span>${frame.shop ? "" : `<span>${info}</span>`}
    </${tag}>
  </section>`;
}

const connections = ["Wi-Fi", "4G", "5G"];
const terminal = (i) => "ABC"[i];
function lane(i) {
  return `<div class="lane">
    <div class="phone">${picture("device")}<b>${terminal(i)}　${names[i]}</b>
    <select aria-label="${terminal(i)} の接続方法">${connections.map((label, j) => `<option value="${label}">${j === 0 ? "家" : "外"}・${label}</option>`).join("")}</select></div>
    <div class="hop radio"></div><div class="access"></div>
    <div class="hop provider"></div>
  </div>`;
}

// Pick stops within the recorded trace. Visiting a stop or changing access
// networks never runs a request or changes the recorded transfer count.
export function routeStops(frames, start) {
  const stops = [];
  frames.forEach(({ event: e }, i) => {
    if (
      i === start ||
      i === frames.length - 1 ||
      transferKind(e) ||
      e?.label.includes("応答なし") ||
      e?.local ||
      e?.s === 4 ||
      (e?.s === 7 && (!e.push || !frames[i].clients[e.i].open))
    )
      stops.push(i);
  });
  return stops;
}
function pathText(e, network) {
  const nodes = [
    terminal(e.i),
    ...(network === "Wi-Fi"
      ? ["家のWi-Fiルーター", "固定回線"]
      : [network + "の基地局", "携帯会社の回線"]),
    "インターネット",
    "サーバー",
  ];
  if (e.s === 6) nodes.reverse();
  return nodes.join(" → ");
}

export function bindPath(suspend, getView) {
  const $ = (id) => document.getElementById(id);
  const dialog = $("pathDialog");
  const settings = ["Wi-Fi", "5G", "4G"];
  $("internet").innerHTML = picture("net") + "インターネット";
  let frames, stops, position, timer;
  function render() {
    const frame = frames[stops[position]];
    const e = frame.event;
    const kind = transferKind(e);
    const [place, reason] = explain(frame);
    $("pathPlace").textContent = place;
    $("pathReason").textContent = !e
      ? "A と B はそれぞれどこからインターネットにつながるかな？"
      : reason;
    $("pathServer").innerHTML = serverBox(frame, e);
    const direction = kind ? (e.s === 1 ? "sending" : "returning") : "";
    $("pathBridge").className = direction;
    const bridge = $("pathBridge").firstElementChild;
    bridge.replaceChildren();
    if (kind) bridge.append(document.createElement("i"));
    for (const [i, row] of Array.from($("pathLanes").children).entries()) {
      const home = settings[i] === "Wi-Fi";
      const active = kind && i === e.i;
      row.className = active ? "lane " + direction : "lane";
      row.querySelector(".radio").textContent = settings[i];
      row.querySelector(".access").innerHTML =
        picture(home ? "home" : "cell") + (home ? "家のルーター" : "基地局");
      row.querySelector(".provider").textContent = home
        ? "固定回線"
        : "携帯会社の回線";

      if (active)
        row
          .querySelectorAll(".hop")
          .forEach((h) => h.append(document.createElement("i")));
    }
    $("pathStory").textContent = kind
      ? pathText(e, settings[e.i])
      : e?.label.includes("応答なし")
        ? {
            通信失敗: "行きのお願いがサーバーに届きませんでした。",
            応答消失: "帰りの返事が端末に届きませんでした。",
            サーバー停止: "サーバーが止まり、返事を作れませんでした。",
          }[e.f]
        : e?.s === 4
          ? "サーバーの中で処理しています。この場面では、通信の回数は増えません。"
          : e
            ? e.label
            : "端末からサーバーまでの道のりを見てみよう。";
    $("pathScene").value = String(position);
    $("pathIndex").textContent = position + 1 + " / " + stops.length + " 場面";
    $("pathStart").disabled = $("pathPrev").disabled = position === 0;
    $("pathNext").disabled = position === stops.length - 1;
    $("pathPlay").disabled = stops.length === 1;
    $("pathPlay").textContent = timer ? "一時停止" : "自動再生";
  }
  function stop() {
    clearInterval(timer);
    timer = null;
  }
  function jump(to) {
    stop();
    position = to;
    render();
  }
  $("pathOpen").onclick = () => {
    const view = getView();
    const restore = suspend();
    frames = view.frames;
    let start = view.cursor;
    if (!frames.length) {
      start = null;
      const example = view.shop
        ? { action: "検索", body: { query: "ノート" } }
        : { action: "送信", body: { text: "おはよう" } };
      frames = record(new Simulation(view.shop, view.members), [
        { i: 0, ...example },
      ]);
      $("pathSource").textContent = view.shop
        ? "お手本 ・ ノートを検索"
        : "お手本 ・ A「おはよう」";
    } else $("pathSource").textContent = "記録 ・ " + view.title;
    if (start === frames.length - 1) start = null;
    stops = routeStops(frames, start);
    $("pathScene").replaceChildren(
      ...stops.map((idx, n) => {
        const e = frames[idx].event;
        let label = "操作前";
        if (e) {
          const who = terminal(e.i);
          const description = e.push
            ? e.action
            : e.s === 1
              ? e.action + "のお願い"
              : e.s === 6
                ? e.action + "の返事"
                : e.label;
          label = who + " ・ " + description;
        }
        return new Option(n + 1 + "　" + label, n);
      }),
    );
    $("pathLanes").innerHTML = frames[0].clients
      .map((_, i) => lane(i))
      .join("");
    $("pathLanes")
      .querySelectorAll("select")
      .forEach((select, i) => {
        select.value = settings[i];
        select.onchange = () => {
          settings[i] = select.value;
          jump(position);
        };
      });
    dialog.addEventListener(
      "close",
      () => {
        stop();
        restore();
      },
      { once: true },
    );
    jump(Math.max(0, stops.indexOf(start)));
    dialog.showModal();
  };
  $("pathScene").onchange = () => jump(+$("pathScene").value);
  $("pathStart").onclick = () => jump(0);
  $("pathPrev").onclick = () => jump(position - 1);
  $("pathNext").onclick = () => jump(position + 1);
  $("pathPlay").onclick = () => {
    if (timer) return jump(position);
    if (position === stops.length - 1) position = 0;
    timer = setInterval(() => {
      position++;
      if (position === stops.length - 1) stop();
      render();
    }, 3600);
    render();
  };
}
