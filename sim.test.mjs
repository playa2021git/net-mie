import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "./sim.mjs";
function run(s) {
  while (s.queue.length) s.step();
}
test("保存、応答、相手の取得、既読は別の段階", () => {
  const s = new Simulation(),
    [a, b] = s.clients;
  s.request(0, "送信", { text: "例" });
  for (let i = 0; i < 4; i++) s.step();
  assert.equal(s.db.length, 3);
  s.step();
  assert.equal(s.db.length, 4);
  assert.equal(a.data.length, 3);
  run(s);
  assert.equal(a.data.length, 4);
  assert.equal(b.data.length, 3);
  s.request(1, "更新");
  run(s);
  assert.equal(b.data.at(-1).read, false);
  assert.equal(s.db.at(-1).read, false);
  assert.equal(s.logs[0].method, "GET");
  s.request(1, "既読通知", { ids: [4] });
  run(s);
  assert.equal(s.logs[0].method, "POST");
  assert.equal(b.data.at(-1).read, true);
  assert.equal(a.data.at(-1).read, false);
  s.request(0, "更新");
  run(s);
  assert.equal(a.data.at(-1).read, true);
});
for (const [fault, n, local] of [
  ["サーバー停止", 3, 3],
  ["通信失敗", 3, 3],
  ["応答消失", 4, 3],
  ["重複送信", 5, 5],
  ["更新漏れ", 4, 3],
]) {
  test(fault, () => {
    const s = new Simulation();
    s.fault = fault;
    s.request(1, "送信", { text: "例" });
    run(s);
    assert.equal(s.db.length, n);
    assert.equal(s.clients[1].data.length, local);
  });
}
test("認証と入力検査", () => {
  const s = new Simulation();
  s.clients[0].login = false;
  s.request(0, "送信", { text: "例" });
  run(s);
  assert.equal(s.logs[0].status, 401);
  s.fault = "権限確認漏れ";
  s.request(0, "送信", { text: "例" });
  run(s);
  assert.equal(s.logs[0].status, 200);
  s.request(0, "送信", { text: " " });
  run(s);
  assert.equal(s.logs[0].status, 400);
});
for (const fault of ["正常", "在庫確認漏れ"])
  test("連続注文 " + fault, () => {
    const s = new Simulation(true);
    s.fault = fault;
    for (let i = 0; i < 2; i++) s.request(i, "注文", { ids: [0] });
    run(s);
    assert.equal(s.orders.length, fault === "正常" ? 1 : 2);
    assert.equal(s.db[0].stock, 1 - s.orders.length);
  });
test("検索と注文時の価格再計算", () => {
  const s = new Simulation(true);
  s.request(0, "検索", { query: "ペン", limit: 150 });
  run(s);
  assert.equal(s.clients[0].data.length, 1);
  s.db[1].sale = 50;
  s.request(0, "注文", { ids: [1] });
  run(s);
  assert.equal(s.orders[0].total, 60);
});
import { diagnose } from "./diagnosis.mjs";
test("端末から見た応答なしは同じでも保存状態が異なる", () => {
  const lost = diagnose("通信失敗"),
    saved = diagnose("応答消失");
  assert.deepEqual(lost.observation, saved.observation);
  assert.equal(lost.saved, 3);
  assert.equal(saved.saved, 4);
  for (const protect of [true, false]) {
    assert.equal(diagnose("通信失敗", true, protect).total, 4);
    assert.equal(diagnose("応答消失", true, protect).total, protect ? 4 : 5);
  }
});
test("受付番号は端末別。本文が同じ新規投稿も保存する", () => {
  const s = new Simulation();
  s.dedupe = true;
  s.fault = "重複送信";
  for (const i of [0, 1, 0]) s.request(i, "送信", { text: "同じ" });
  run(s);
  assert.deepEqual(
    s.db.slice(3).map((m) => [m.from, m.ticket]),
    [
      [0, 1],
      [1, 1],
      [0, 2],
    ],
  );
});
test("既読通知は受信済みの指定投稿だけを対象とする", () => {
  const s = new Simulation();
  s.request(0, "送信", { text: "前" });
  s.request(1, "更新");
  s.request(0, "送信", { text: "後" });
  s.request(1, "既読通知", { ids: [4] });
  run(s);
  assert.deepEqual(
    s.db.slice(3).map((m) => m.read),
    [true, false],
  );
  assert.equal(s.clients[1].data.length, 4);
});
test("Bが先のとき、一覧は再取得まで古いまま", () => {
  const s = new Simulation(true);
  for (const i of [1, 0]) s.request(i, "注文", { ids: [0] });
  run(s);
  assert.equal(s.orders[0].user, "ヒナ");
  assert.equal(s.clients[0].note, "在庫不足");
  assert.equal(s.clients[1].data[0].stock, 1);
  s.request(1, "検索", { query: "", limit: 0 });
  run(s);
  assert.equal(s.clients[1].data[0].stock, 0);
});

import { record } from "./flow.mjs";
const post = (i = 0, text = "おはよう") => ({
  i,
  action: "送信",
  body: { text },
});
const toggle = (i) => ({ i, action: "トーク" });
test("1通の通知・取得・表示・既読は別の遷移。双方向で同じ順序", () => {
  for (const i of [0, 1]) {
    const s = new Simulation(),
      trace = record(s, [post(i)]);
    assert.equal(trace.length, 37);
    assert.equal(trace[4].db.length, 3);
    assert.equal(trace[5].db.length, 4);
    assert.equal(trace[5].clients[i].data.length, 3);
    assert.equal(trace[8].clients[i].data.at(-1).read, false);
    assert.equal(trace[10].clients[1 - i].pending, true);
    assert.equal(trace[17].clients[1 - i].data.length, 3);
    assert.equal(trace[18].clients[1 - i].data.at(-1).text, "おはよう");
    assert.equal(trace[22].db.at(-1).read, false);
    assert.equal(trace[23].db.at(-1).read, true);
    assert.equal(trace[35].clients[i].data.at(-1).read, false);
    assert.equal(trace[36].clients[i].data.at(-1).read, true);
    assert.equal(trace[36].transfers, 10);
    assert.equal(s.count, 4);
  }
});
test("過去のコマは返信後も再生可能。巻き戻しで状態とログを変更しない", () => {
  const s = new Simulation(),
    trace = record(s, [post()]),
    snapshot = structuredClone(trace);
  record(s, [post(1, "おはよう！")]);
  const live = structuredClone(s);
  for (let i = trace.length - 1; i >= 0; i--)
    assert.deepEqual(trace[i], snapshot[i]);
  assert.deepEqual(structuredClone(s), live);
  assert.equal(s.db.length, 5);
});
test("トークを閉じて通知だけ受信。開くとまとめて取得し既読", () => {
  const s = new Simulation();
  record(s, [toggle(1)]);
  for (let j = 0; j < 2; j++) {
    const trace = record(s, [post()]);
    assert.equal(trace.at(-1).transfers, 3);
  }
  assert.equal(s.clients[1].pending, true);
  assert.equal(s.clients[1].data.length, 3);
  assert.equal(s.db.at(-1).read, false);
  record(s, [toggle(1)]);
  assert.equal(s.clients[1].data.length, 5);
  assert.ok(s.clients[0].data.every((m) => m.read));
});
test("自動取得なしでは受信側と送信側それぞれの更新を待つ", () => {
  const s = new Simulation(),
    options = { delivery: ["manual", "manual"] };
  record(s, [post()], options);
  assert.equal(s.clients[1].data.length, 3);
  record(s, [{ i: 1, action: "更新" }], options);
  assert.equal(s.db.at(-1).read, true);
  assert.equal(s.clients[0].data.at(-1).read, false);
  record(s, [{ i: 0, action: "更新" }], options);
  assert.equal(s.clients[0].data.at(-1).read, true);
});
test("既読通知を止める実験では一覧を再取得しても未読を保つ", () => {
  const s = new Simulation();
  const frames = record(s, [post()], { receipt: false });
  assert.equal(frames.length, 19);
  assert.equal(s.db.at(-1).read, false);
  record(s, [{ i: 1, action: "既読通知" }], { receipt: false });
  assert.equal(s.clients[0].data.at(-1).read, true);
});
test("保存前の失敗では新着通知を送らない。応答消失時は保存済み", () => {
  const s = new Simulation();
  s.fault = "通信失敗";
  assert.equal(record(s, [post()]).at(-1).transfers, 1);
  assert.equal(s.db.length, 3);
  s.fault = "応答消失";
  record(s, [post()]);
  assert.equal(s.db.length, 4);
  assert.equal(s.clients[0].data.length, 3);
  assert.equal(s.clients[1].pending, true);
  assert.equal(s.db.at(-1).read, false);
});
