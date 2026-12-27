import { Simulation } from "./sim.mjs";

// Run the same initial conditions for each comparison. No effect on the main lab.
export function diagnose(fault, retry = false, dedupe = false) {
  const sim = new Simulation();
  sim.fault = fault;
  sim.dedupe = dedupe;
  sim.request(0, "送信", { text: "図書室に集合！" });
  while (sim.queue.length) sim.step();
  const client = sim.clients[0];
  const observation = { note: client.note, count: client.data.length };
  const saved = sim.db.length;
  const trace = sim.logs.map((row) => row.label).reverse();
  if (retry) {
    sim.fault = "正常";
    sim.retry(0);
    while (sim.queue.length) sim.step();
  }
  return {
    observation,
    saved,
    trace,
    total: sim.db.length,
    posts: sim.db.slice(3),
  };
}
