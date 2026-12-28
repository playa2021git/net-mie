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

import { record, transferKind } from "./flow.mjs";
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
test("3人が開いたままなら保存は1件。どの端末からでも相手2人の既読を記録", () => {
  for (const i of [0, 1, 2]) {
    const s = new Simulation(false, 3);
    const frames = record(s, [post(i)]);
    assert.equal(s.db.length, 4);
    const m = s.clients[i].data.at(-1);
    assert.deepEqual(m.to, s.recipients(i));
    assert.deepEqual(m.readBy, m.to);
    assert.ok(frames.some((f) => f.clients[i].data.at(-1).readBy.length === 1));
    const kinds = frames.map((f) => transferKind(f.event));
    for (const [kind, count] of [
      ["要求", 7],
      ["応答", 7],
      ["通知", 4],
    ])
      assert.equal(kinds.filter((x) => x === kind).length, count);
    assert.equal(frames.at(-1).transfers, 18);
  }
});
test("3人のうち開いた人数で変わる片道回数、繰り返し更新しても重複なし", () => {
  const s = new Simulation(false, 3);
  record(s, [toggle(2)]);
  const first = record(s, [post()]);
  assert.equal(first.at(-1).transfers, 11);
  assert.deepEqual(s.clients[0].data.at(-1).readBy, [1]);
  record(s, [{ i: 1, action: "更新" }]);
  assert.deepEqual(s.db.at(-1).readBy, [1]);
  record(s, [toggle(1)]);
  assert.equal(record(s, [post()]).at(-1).transfers, 4);
  record(s, [toggle(2)]);
  assert.deepEqual(
    s.clients[0].data.slice(3).map((m) => m.readBy),
    [[1, 2], [2]],
  );
  assert.deepEqual(first.at(-1).clients[0].data.at(-1).readBy, [1]);
});
test("複数の送信者の投稿をまとめて開いたとき、該当する全員に既読が反映される", () => {
  const s = new Simulation(false, 3);
  record(s, [toggle(2), post(0), post(1)]);
  assert.deepEqual(
    s.db.slice(3).map((m) => m.readBy),
    [[1], [0]],
  );
  record(s, [toggle(2)]);
  assert.deepEqual(s.clients[0].data[3].readBy, [1, 2]);
  assert.deepEqual(s.clients[1].data[4].readBy, [0, 2]);
});

import { explain, readingPoints } from "./explanation.mjs";
import { trip } from "./tunnel.mjs";
test("解説の保存・表示・既読の切り替えが記録のコマと一致する", () => {
  const frames = record(new Simulation(), [post()]);
  const points = readingPoints(frames);
  for (const [index, place, text] of [
    [5, "共有表", "投稿を保存"],
    [18, "端末 B", "一覧を画面に表示"],
    [23, "共有表", "既読を記録"],
    [36, "端末 A", "既読を反映"],
  ]) {
    const p = points.find((p) => p.index === index);
    assert.equal(p.place, place);
    assert.ok(p.text.includes(text));
  }
  assert.equal(points.at(-1).index, 36);
  for (const [i, frame] of frames.entries()) {
    const p = points.findLast((p) => p.index <= i);
    assert.deepEqual([p.place, p.text], explain(frame));
  }
});
test("3人トーク、注文、障害でも各コマに解説がある", () => {
  const traces = [
    record(new Simulation(false, 3), [post(2)]),
    record(
      new Simulation(true),
      [0, 1].map((i) => ({ i, action: "注文", body: { ids: [0] } })),
    ),
    ...["通信失敗", "応答消失", "サーバー停止", "更新漏れ"].map((fault) =>
      record(new Simulation(), [{ ...post(), fault }]),
    ),
  ];
  for (const frames of traces)
    for (const frame of frames)
      for (const text of explain(frame)) {
        assert.ok(text && !text.includes("undefined"));
      }
  assert.match(explain(traces[1].at(-1))[1], /在庫が不足/);
  assert.match(explain(traces[3][8])[1], /保存済み/);
});
test("トンネルで行きが途切れると保存されず、出口で再送すると1件", () => {
  const r = trip("通信失敗");
  assert.deepEqual(r.initial, {
    failed: true,
    stored: 0,
    received: 0,
    shown: 0,
  });
  assert.equal(r.reconnect(false).shown, 0);
  assert.deepEqual(r.reconnect(true), {
    failed: false,
    stored: 1,
    received: 1,
    shown: 1,
  });
});
test("Aへの返事だけが消えてもBの受信は成功する。再取得と再送を比較", () => {
  const r = trip("応答消失");
  assert.deepEqual(r.initial, {
    failed: true,
    stored: 1,
    received: 1,
    shown: 0,
  });
  assert.deepEqual(r.reconnect(false), {
    failed: false,
    stored: 1,
    received: 1,
    shown: 1,
  });
  assert.deepEqual(trip("応答消失").reconnect(true), {
    failed: false,
    stored: 2,
    received: 2,
    shown: 2,
  });
  assert.deepEqual(trip("正常").initial, {
    failed: false,
    stored: 1,
    received: 1,
    shown: 1,
  });
});

import { OutageTrial, connections, working } from "./outage.mjs";
test("Wi-Fi OFF・ルーター停止・固定回線断を区別し、未保存の投稿は復旧後に再送する", () => {
  const trial = new OutageTrial(connections);
  const a = trial.path(0);
  a.radio = false;
  assert.equal(trial.link(0).local, false);
  trial.send();
  assert.equal(trial.sim.db.length, 0);
  a.radio = true;
  for (const state of ["再起動中", "故障中", "電源OFF"]) {
    a.device = state;
    assert.ok(trial.cause(0).includes(state));
    assert.equal(trial.link(0).local, false);
    trial.send();
    assert.equal(trial.sim.db.length, 0);
  }
  a.device = working;
  a.provider = false;
  assert.deepEqual(trial.link(0), {
    local: true,
    internet: false,
    service: false,
  });
  trial.send();
  trial.restore();
  assert.equal(trial.sim.db.length, 0);
  trial.send();
  assert.equal(trial.sim.db.length, 1);
  assert.equal(trial.post.read, true);
});
test("サーバー停止・サーバーへの回線断では全員が他サイトだけ開ける", () => {
  for (const part of ["server", "bridge"]) {
    const t = new OutageTrial(connections);
    t[part] = false;
    for (const i of [0, 1])
      assert.deepEqual(t.link(i), {
        local: true,
        internet: true,
        service: false,
      });
    t.send();
    assert.equal(t.sim.db.length, 0);
    assert.equal(
      t.sim.logs[0].f,
      part === "server" ? "サーバー停止" : "通信失敗",
    );
  }
});
test("相手の通信だけが途切れると未読のまま保存され、復旧時に同じ1件を取得する", () => {
  for (const sender of [0, 1]) {
    const t = new OutageTrial(connections, sender);
    const receiver = 1 - sender;
    t.path(receiver).provider = false;
    t.send();
    assert.equal(t.sim.db.length, 1);
    assert.equal(t.result(sender), "送信済み・未読");
    assert.equal(t.result(receiver), "未受信");
    t.path(sender).radio = false;
    t.path(receiver).provider = true;
    t.sync();
    assert.equal(t.result(receiver), "受信済み");
    assert.equal(t.result(sender), "送信済み・未読");
    assert.equal(t.post.read, true);
    t.restore();
    assert.equal(t.result(sender), "送信済み・既読");
    t.send();
    assert.equal(t.sim.db.length, 1);
  }
});
test("3人のうち一人だけがオフライン。経路を切り替えて復旧し、元の回線の障害も保持", () => {
  const t = new OutageTrial([...connections, "Wi-Fi"]);
  t.path(2).device = "故障中";
  t.send();
  assert.equal(t.result(0), "送信済み・既読1");
  assert.equal(t.result(1), "受信済み");
  assert.equal(t.result(2), "未受信");
  t.settings[2] = connections[1];
  t.sync();
  assert.equal(t.result(0), "送信済み・既読2");
  t.settings[2] = "Wi-Fi";
  assert.equal(t.link(2).service, false);
  assert.equal(t.result(2), "受信済み");
  assert.equal(t.sim.db.length, 1);
});
