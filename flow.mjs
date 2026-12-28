import { clock, size } from "./sim.mjs";

// Record the visible state at each transition. Log rows are append-only and
// can be shared. Keep large tables shared until an operation changes them.
export function record(sim, actions, settings = {}) {
  const { delivery = ["push", "push"], receipt = true } = settings;
  const frames = [];
  let db,
    clients,
    orders,
    transfers = 0;
  function capture(event) {
    if (!event || event.s === 4) {
      db = structuredClone(sim.db);
      orders = structuredClone(sim.orders);
    }
    if (
      !event ||
      event.s === 7 ||
      event.local ||
      event.label.includes("応答なし")
    )
      clients = structuredClone(sim.clients);
    if (event && [1, 6].includes(event.s)) transfers++;
    frames.push({
      event,
      clients,
      db,
      orders,
      transfers,
      logs: sim.logs.slice(),
      count: sim.count,
      bytes: sim.bytes,
      shop: sim.shop,
    });
  }
  capture(null);

  function notice(i, action, id) {
    const c = sim.clients[i];
    if (delivery[i] !== "push" || !c.login) return;
    const result = { type: action };
    sim.bytes += size(result);
    for (const s of [6, 7]) {
      if (s === 7) c.pending = true;
      const row = {
        id,
        i,
        action,
        s,
        push: true,
        result,
        time: clock(),
        f: sim.fault,
        label: s === 6 ? action + "を送信" : action + "を受信",
      };
      sim.log(row);
      capture(row);
    }
    if (c.open) exchange(i, "更新");
  }

  function acknowledge(i) {
    const ids = sim.clients[i].data
      .filter((m) => m.to === i && !m.read)
      .map((m) => m.id);
    if (ids.length) exchange(i, "既読通知", { ids });
  }

  function exchange(i, action, body) {
    if (action === "再送") sim.retry(i);
    else sim.request(i, action, body);
    // Drain duplicate requests before scheduling dependent communications.
    const completed = [];
    while (sim.queue.length) {
      const event = sim.step();
      if (event.s === 7) {
        if (
          event.status === 200 &&
          ["更新", "送信"].includes(event.action) &&
          !["応答消失", "更新漏れ"].includes(event.f)
        )
          sim.clients[i].pending = false;
        completed.push(event);
      }
      capture(event);
    }
    if (sim.shop) return;
    for (const e of completed) {
      if (e.status !== 200) continue;
      // A lost response does not roll back a committed write.
      if (e.action === "送信" && !e.duplicate) notice(1 - i, "新着通知", e.id);
      if (e.action === "既読通知" && e.result.ids.length)
        notice(1 - i, "既読のお知らせ", e.id);
    }
    if (
      receipt &&
      sim.clients[i].open &&
      completed.some(
        (e) =>
          ["更新", "送信"].includes(e.action) &&
          e.status === 200 &&
          !["応答消失", "更新漏れ"].includes(e.f),
      )
    )
      acknowledge(i);
  }

  for (const { i, action, body } of actions) {
    const c = sim.clients[i];
    if (action === "トーク") {
      c.open = !c.open;
      c.note = "";
      capture({
        local: true,
        i,
        label: c.open ? "トークを開く" : "トークを閉じる",
      });
      if (c.open) {
        if (delivery[i] === "push") exchange(i, "更新");
        else if (receipt) acknowledge(i);
      }
    } else if (action === "既読通知") acknowledge(i);
    else exchange(i, action, body);
  }
  return frames;
}
