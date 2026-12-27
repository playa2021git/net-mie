import { Simulation, names, price, size } from "./sim.mjs";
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
let sim,
  mode = 1,
  tab = 0,
  paused = false,
  timer,
  autos = [],
  last;
const ip = (i) => "192.0.2." + (11 + i),
  letter = (i) => "AB"[i],
  options = (arr) => arr.map((x) => "<option>" + x + "</option>").join("");
function nav(id, labels, icons, active, fn) {
  $(id).innerHTML = labels
    .map(
      (x, i) =>
        `<button class="${active === i ? "on" : ""}">${icon(icons[i])}${x}</button>`,
    )
    .join("");
  Array.from($(id).children).forEach((b, i) => (b.onclick = () => fn(i)));
}
function modal(html) {
  $("detail").innerHTML = html;
  document.querySelector("dialog").showModal();
}
function modes() {
  nav(
    "modes",
    ["体験", "解剖", "実験・改良"],
    ["play", "eye", "lab"],
    mode,
    (i) => {
      mode = i;
      modes();
      if (!i) {
        paused = false;
        resume();
      }
      panel();
    },
  );
  document.body.classList.toggle("simple", !mode);
  $("lab").hidden = mode !== 2;
}
function init() {
  clearTimeout(timer);
  autos.forEach(clearInterval);
  paused = false;
  tab = 0;
  last = null;
  sim = new Simulation(!!$("service").selectedIndex);
  $("symbol").innerHTML = icon(sim.shop ? "shop" : "talk", 28);
  $("lab").innerHTML =
    `実験条件 <select id="fault">${options(["正常", "サーバー停止", "通信遅延", "通信失敗", "応答消失", "重複送信", "更新漏れ", "権限確認漏れ", sim.shop ? "在庫確認漏れ" : "不適切な入力"])}</select>${names.map((_, i) => `<label><input style="width:auto;height:auto" type="checkbox" id="auth${i}" checked> ${letter(i)} ログイン</label>`).join("")}${sim.shop ? '<button id="both">両者のカートを同時注文</button>' : "<small>応答が消えても投稿は残るかな？</small>"}`;
  $("fault").onchange = (e) => {
    sim.fault = e.target.value;
    if (!sim.queue.length) map();
  };
  if (sim.shop)
    $("both").onclick = () => {
      if (sim.clients.some((c) => !c.cart.length))
        return modal("両方のカートに商品を追加してください。");
      [0, 1].forEach(order);
    };
  sim.clients.forEach((c, i) => {
    $("auth" + i).onchange = (e) => (c.login = e.target.checked);
    const el = $(i ? "right" : "left");
    el.innerHTML = `<div class="head"><span class="badge">${icon("laptop", 24)}</span><div><b>クライアント ${letter(i)}</b><small>${names[i]} ・ ${ip(i)}</small></div><button id="reload${i}">${icon("refresh", 16)}更新</button></div>
 ${sim.shop ? "" : `<div class="person">${avatar(1 - i)}${names[1 - i]}<small>トーク</small></div>`}
 <form id="form${i}" style="order:${sim.shop ? 0 : 1}"><input aria-label="${letter(i)}の入力" placeholder="${sim.shop ? "商品名" : "メッセージを入力…"}" maxlength="80">${sim.shop ? '<select aria-label="価格"><option value="0">全価格</option><option value="300">300円以下</option></select>' : ""}<button class="send" aria-label="${sim.shop ? "検索" : "送信"}">${sim.shop ? "検索" : icon("send")}</button></form>
 <div class="feed" id="feed${i}"></div><div class="auto" style="order:2">${sim.shop ? `<button class="buy" id="buy${i}"></button>` : `自動更新<select aria-label="更新間隔" id="auto${i}">${options(["オフ", "3秒", "5秒", "10秒", "30秒"])}</select>`}<small id="note${i}" role="status"></small></div>`;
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
      if (sim.shop) return refresh();
      const input = form.elements[0];
      if (!input.value.trim() && sim.fault !== "不適切な入力") return;
      send(i, "送信", {
        text: sim.fault === "不適切な入力" ? "" : input.value,
      });
      input.value = "";
    };
    if (sim.shop) $("buy" + i).onclick = () => order(i);
    else
      $("auto" + i).onchange = (e) => {
        clearInterval(autos[i]);
        const sec = parseInt(e.target.value);
        if (sec)
          autos[i] = setInterval(() => {
            if (
              !paused &&
              !sim.queue.some((j) => j.i === i && j.action === "更新")
            )
              refresh();
          }, sec * 1000);
      };
    render(i);
  });
  modes();
  map();
  panel();
  playLabel();
}
function render(i) {
  const c = sim.clients[i],
    feed = $("feed" + i);
  $("note" + i).textContent = c.note;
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
    feed.innerHTML =
      '<div class="day">今日</div>' +
      c.data
        .map(
          (m) =>
            `<div class="bubble ${m.from === i ? "mine" : ""}"><span>${esc(m.text)}</span><small>${m.from === i ? (m.read ? "既読" : "未読") + "<br>" : ""}${m.time}</small></div>`,
        )
        .join("");
    feed.scrollTop = feed.scrollHeight;
  }
}
function order(i) {
  send(i, "注文", { ids: sim.clients[i].cart });
}
function send(i, a, b) {
  sim.request(i, a, b);
  $("note" + i).textContent = "処理待ち";
  if (!paused && !timer) tick();
}
function playLabel() {
  $("play").innerHTML = paused
    ? icon("play") + "再生"
    : icon("pause") + "一時停止";
}
function duration() {
  return (
    +$("speed").value *
    (last?.f === "通信遅延" && [1, 6].includes(last.s) ? 5 : 1)
  );
}
function schedule() {
  timer = sim.queue.length ? setTimeout(tick, duration()) : null;
}
function tick() {
  timer = null;
  if (!sim.queue.length) return;
  last = sim.step();
  if (last.s === 7 || last.label.includes("応答なし")) render(last.i);
  map();
  panel();
  if (!paused) schedule();
}
function pause() {
  paused = true;
  clearTimeout(timer);
  timer = null;
  playLabel();
  $("map")
    .getAnimations({ subtree: true })
    .forEach((a) => a.pause());
}
function resume() {
  paused = false;
  playLabel();
  $("map")
    .getAnimations({ subtree: true })
    .forEach((a) => a.play());
  if (!timer && sim.queue.length) schedule();
}
$("play").onclick = () => (paused ? resume() : pause());
$("step").onclick = () => {
  pause();
  tick();
  $("map")
    .getAnimations({ subtree: true })
    .forEach((a) => a.finish());
};
function map() {
  const s = last?.s;
  $("map").innerHTML =
    `<div class="legend"><span><i></i>リクエスト</span><span><i class="back"></i>レスポンス</span></div>
 ${[0, 1].map((i) => `<div class="wire ${i ? "r" : ""}">${last?.i === i && [1, 6].includes(s) ? `<span class="packet ${s === 6 ? "return" : ""}" style="--duration:${duration()}ms">${icon("mail")}</span>` : ""}</div>`).join("")}
 <button class="node ${[2, 3, 5].includes(s) ? "active" : ""}" id="server">${server}サーバー<small>198.51.100.1</small></button><div class="link">↑ ↓</div>
 <button class="node db ${s === 4 ? "active" : ""}" id="database">${disk}データベース</button>
 <div class="status">${last ? letter(last.i) + " ・ " + last.label : "●　通信待機中"}${sim.fault === "正常" ? "" : " / " + sim.fault}</div>`;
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
function inspect(j) {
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
  modal(`<h2>#${j.id}　${j.action} ・ ${j.label}</h2>
 ${res ? "サーバー → 端末 " + letter(j.i) : "端末 " + letter(j.i) + " → サーバー"}（模擬）<p>${res ? "応答 " + j.status : j.method + " " + esc(path)}</p>
 <b>端点で見た内容</b>　${size(body)} B<pre>${data}</pre>
 <details><summary>発展 ・ 通信の階層</summary>
 IP　${route.join(" → ")}<br>TCP ポート　${res ? "443 → " + (50000 + j.i) : 50000 + j.i + " → 443"}<br>
 TLS　経路上では IP とポートは見えます。HTTPS の本文、パス、HTTP ヘッダーは暗号化されます。<br>
 HTTP ヘッダーの例　${res ? "Content-Type: application/json" : "User-Agent: NetMie/1.0"}<br>
 観測時刻　${j.time}（端末の時計）<p>すべて教材用の値です。封筒は通信全体を表し、実際の暗号処理、パケット分割・再構成は省略しています。</p></details>
 ${j.before ? "<details><summary>データベースの処理前 → 処理後</summary><pre>" + esc(JSON.stringify(j.before, null, 2)) + "\n↓\n" + esc(JSON.stringify(j.after, null, 2)) + "</pre></details>" : ""}`);
}
function panel() {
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
    "要求 " + sim.count + " 回　｜　送受信本文 " + sim.bytes + " B";
  const box = $("content");
  if (tab === 1) {
    if (!sim.shop)
      box.innerHTML = table(
        "送信者 宛先 時刻 メッセージ 状態",
        sim.db.map((m) => [
          names[m.from],
          names[m.to],
          m.time,
          esc(m.text),
          m.read ? "既読" : "未読",
        ]),
      );
    else {
      const field = (p, k, max = 99999) =>
        mode === 2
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
        : "端末を操作すると、ここに通信の流れが表示されます") +
      "</div>";
    return;
  }
  box.innerHTML = table(
    "時刻 通信 操作 処理 詳細",
    rows.map((j) => [
      j.time,
      "#" + j.id + "　" + letter(j.i),
      j.action,
      j.label,
      "<button>調べる</button>",
    ]),
  );
  box
    .querySelectorAll("button")
    .forEach((b, i) => (b.onclick = () => inspect(rows[i])));
}
for (const id of ["reset", "step", "help"])
  $(id).insertAdjacentHTML("afterbegin", icon(id));
$("help").onclick = () =>
  modal(`<h2>インターネットの裏側を、見て、触って、つくる。</h2>
 <p>体験では左右の端末を操作。解剖では一時停止してから操作し、ステップで一つずつ進めます。下の「調べる」で通信の中身を確認できます。</p>
 <b>メッセージ</b><p>A から送信 → 共有表を確認 → B で更新 → A で更新。どこで既読に変わる？ 自動更新の間隔と通信量も比べよう。送信時にも自分の一覧を取得します。既読にするのは更新時です。</p>
 <b>ショッピング</b><p>実験・改良で両者がノートをカートに入れ、同時注文。要求は順に処理します。在庫確認漏れだとどうなる？ 価格・在庫・割引は下の表で編集できます。カートは各商品1個まで。価格と在庫は注文時にサーバーで確定するので、端末の表示は更新して確認しよう。</p>
 <p>実験条件は次の要求から適用されます。ログインを外して権限確認の有無を比べよう。ログインは認証済み状態を表す簡易モデルです。モードを変えても条件は残ります。サービス変更とリセットでデータと条件が初期化されます。</p>
 <p>すべてブラウザ内の模擬通信です。個人情報は入力しないでください。ログは最新150段階で、通信量は JSON 本文だけです。</p>`);
$("reset").onclick = $("service").onchange = init;
init();
