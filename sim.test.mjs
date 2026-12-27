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
  test("同時注文 " + fault, () => {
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
