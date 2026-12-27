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
