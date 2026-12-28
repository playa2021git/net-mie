export const names = ["ソラ", "ヒナ", "レン"];
export function unread(m, i) {
  return m.to.includes(i) && !m.readBy.includes(i);
}
function markRead(m, i) {
  if (unread(m, i)) m.readBy.push(i);
  m.read = m.readBy.length === m.to.length;
}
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
export const clock = () => new Date().toTimeString().slice(0, 8);
export function phase(s) {
  return s < 2 ? "行き" : s < 5 ? "処理" : "帰り";
}
export class Simulation {
  constructor(shop = false, participants = 2) {
    this.members = Array.from(
      { length: !shop && participants === 3 ? 3 : 2 },
      (_, i) => i,
    );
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
            id: i + 1,
            from: i % this.members.length,
            to: this.recipients(i % this.members.length),
            readBy: this.recipients(i % this.members.length),
            time: "09:0" + i,
            text,
            read: true,
          }),
        );
    this.clients = this.members.map(() => ({
      data: copy(this.db),
      login: true,
      open: true,
      pending: false,
      cart: [],
      note: "",
      snapshot: clock(),
      nextTicket: 1,
    }));
    this.orders = [];
    this.dedupe = false;
    this.queue = [];
    this.logs = [];
    this.fault = "正常";
    this.count = this.bytes = 0;
  }
  recipients(sender) {
    return this.members.filter((id) => id !== sender);
  }
  request(i, action, body = {}, fault = this.fault) {
    let c = this.clients[i];
    if (action === "送信") {
      body = { text: body.text, ticket: c.nextTicket++ };
      c.lastPost = copy(body);
    }
    this.enqueue(i, action, body, fault);
  }
  retry(i) {
    const post = this.clients[i].lastPost;
    if (post) this.enqueue(i, "送信", post);
  }
  enqueue(i, action, body, fault = this.fault) {
    const c = this.clients[i];
    const job = {
      dedupe: this.dedupe,
      i,
      action,
      body: copy(body),
      login: c.login,
      f: fault,
      s: -1,
      method: ["送信", "注文", "既読通知"].includes(action) ? "POST" : "GET",
      path: {
        送信: "/messages",
        更新: "/messages",
        既読通知: "/receipts",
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
    j.snapshot = clock();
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
    } else if (a === "既読通知") {
      // Only acknowledge messages this client actually received.
      const ids = [];
      for (const m of this.db) {
        if (
          unread(m, i) &&
          b.ids.includes(m.id) &&
          this.clients[i].data.some((row) => row.id === m.id)
        ) {
          markRead(m, i);
          ids.push(m.id);
        }
      }
      j.result = { ids };
    } else {
      if (a === "送信") {
        j.duplicate =
          j.dedupe &&
          this.db.some((m) => m.from === i && m.ticket === b.ticket);
        if (!j.duplicate)
          this.db.push({
            id: this.db.length + 1,
            ticket: b.ticket,
            from: i,
            to: this.recipients(i),
            readBy: [],
            text: b.text,
            time: new Date().toTimeString().slice(0, 5),
            read: false,
          });
      }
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
      label = f + "・応答なし";
      c.note = "応答なし";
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
        label = {
          送信: j.duplicate ? "同じ受付番号のため保存せず" : "投稿を保存",
          更新: "投稿一覧を取得",
          既読通知: "既読を記録",
          検索: "商品を検索",
          注文: "在庫を減らし注文を記録",
        }[a];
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
      if (a === "注文") label = "注文結果を表示（一覧は未更新）";
      if (j.status !== 200) {
        c.note = j.result.error;
        label = a === "注文" ? label : "エラーを表示";
      } else if (f === "更新漏れ") label = c.note = "画面を更新せず終了";
      else if (a === "既読通知") {
        for (const m of c.data) if (j.result.ids.includes(m.id)) markRead(m, i);
        label = c.note = "既読通知完了";
      } else if (a === "注文") {
        c.cart = c.cart.filter((id) => !j.body.ids.includes(id));
        c.note = "注文完了 ¥" + j.result.total;
      } else {
        c.data = copy(j.result);
        c.snapshot = j.snapshot;
        c.note = j.duplicate ? "保存済み" : a + "完了";
      }
    }
    this.log({
      ...j,
      label,
      time: new Date().toTimeString().slice(0, 8),
    });

    if (stop || s === 7) this.queue.shift();
    return this.logs[0];
  }
  log(event) {
    this.logs.unshift(event);
    this.logs.length = Math.min(300, this.logs.length);
  }
}
export function size(x) {
  return new TextEncoder().encode(JSON.stringify(x)).length;
}
