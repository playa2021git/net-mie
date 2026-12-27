export const names = ["ソラ", "ヒナ"];
const copy = structuredClone;
export const price = (p) => Math.floor((p.price * (100 - p.sale)) / 100);
export const stages = [
  "要求を生成",
  "リクエストを送信",
  "サーバーが受信",
  "アクセスと入力を確認",
  "データベースを検索・更新",
  "レスポンスを生成",
  "レスポンスを送信",
  "端末の画面を更新",
];
export class Simulation {
  constructor(shop = false) {
    this.shop = shop;
    this.db = shop
      ? ["ノート", "ペン", "消しゴム", "マグカップ", "バッグ"].map(
          (name, id) => ({
            id,
            name,
            price: [250, 120, 80, 800, 1500][id],
            stock: id ? 5 : 1,
            sale: 0,
          }),
        )
      : ["明日の集合は何時？", "朝9時だよ！", "ありがとう！"].map(
          (text, i) => ({
            from: i % 2,
            to: 1 - (i % 2),
            time: "09:0" + i,
            text,
            read: true,
          }),
        );
    this.clients = names.map(() => ({
      data: copy(this.db),
      login: true,
      cart: [],
      note: "",
      query: "",
      limit: 0,
    }));
    this.orders = [];
    this.queue = [];
    this.logs = [];
    this.fault = "正常";
    this.count = this.bytes = 0;
  }
  request(i, action, body = {}) {
    let c = this.clients[i];
    let job = {
      i,
      action,
      body: copy(body),
      login: c.login,
      f: this.fault,
      s: -1,
      method: ["送信", "注文"].includes(action) ? "POST" : "GET",
      path: {
        送信: "/messages",
        更新: "/messages",
        検索: "/products",
        注文: "/orders",
      }[action],
    };
    this.queue.push(job);
    if (job.f === "重複送信" && job.method === "POST")
      this.queue.push(copy(job));
  }
  process(j) {
    const { action: a, i, body: b, f } = j;
    if (j.status) return;
    j.status = 200;
    if (a === "検索") {
      j.result = this.db.filter(
        (p) => p.name.includes(b.query) && (!b.limit || price(p) <= b.limit),
      );
    } else if (a === "注文") {
      const items = b.ids.map((id) => this.db[id]);
      if (
        new Set(b.ids).size !== items.length ||
        !items.length ||
        items.some((p) => !p)
      ) {
        j.status = 400;
        return;
      }
      if (f !== "在庫確認漏れ" && items.some((p) => p.stock < 1)) {
        j.status = 409;
        return;
      }
      items.forEach((p) => p.stock--);
      const order = {
        user: names[i],
        items: items.map((p) => p.name),
        total: items.reduce((n, p) => n + price(p), 0),
      };
      this.orders.push(order);
      j.result = order;
    } else {
      if (a === "送信")
        this.db.push({
          from: i,
          to: 1 - i,
          text: b.text,
          time: new Date().toTimeString().slice(0, 5),
          read: false,
        });
      if (a === "更新")
        this.db.forEach((m) => {
          if (m.to === i) m.read = true;
        });
      j.result = this.db;
    }
    j.result = copy(j.result);
  }
  step() {
    const j = this.queue[0];
    if (!j) return;
    const s = ++j.s,
      { i, f, action: a } = j,
      c = this.clients[i];
    let label = stages[s],
      stop = false;
    if (!s) j.id = ++this.count;
    if (s === 1 || s === 6)
      this.bytes += size(
        s === 6 ? j.result : j.method === "POST" ? j.body : undefined,
      );
    if (
      (s === 2 && ["通信失敗", "サーバー停止"].includes(f)) ||
      (s === 7 && f === "応答消失")
    ) {
      label = c.note = f + "・応答なし";
      stop = true;
    } else if (s === 3) {
      if (!j.login && f !== "権限確認漏れ") j.status = 401;
      else if (a === "送信" && (!j.body.text.trim() || j.body.text.length > 80))
        j.status = 400;
      if (j.status) label = "要求を拒否";
    } else if (s === 4) {
      if (j.status) label = "DB 操作なし";
      else {
        j.before = copy(this.db);
        this.process(j);
        j.after = copy(this.db);
        if (j.status === 409) label = "在庫不足・注文中止";
      }
    } else if (s === 5) {
      if (j.status !== 200)
        j.result = {
          error: { 400: "入力を確認", 401: "ログインが必要", 409: "在庫不足" }[
            j.status
          ],
        };
      label += " " + j.status;
    } else if (s === 7) {
      if (j.status !== 200) c.note = j.result.error;
      else if (f === "更新漏れ") label = c.note = "画面を更新せず終了";
      else if (a === "注文") {
        c.cart = c.cart.filter((id) => !j.body.ids.includes(id));
        c.note = "注文完了 ¥" + j.result.total;
      } else {
        c.data = copy(j.result);
        c.note = a + "完了";
      }
    }
    this.logs.unshift({
      ...j,
      label,
      time: new Date().toTimeString().slice(0, 8),
    });
    this.logs.length = Math.min(150, this.logs.length);
    if (stop || s === 7) this.queue.shift();
    return this.logs[0];
  }
}
export function size(x) {
  return new TextEncoder().encode(JSON.stringify(x)).length;
}
