import { Simulation } from "./sim.mjs";
import { record } from "./flow.mjs";

const message = "もうすぐ着くよ";

// Only A loses its connection. B can fetch and acknowledge saved posts while
// A is offline. Reuse the normal simulator in a separate, disposable room.
export function trip(fault) {
  const sim = new Simulation();
  record(sim, [{ i: 0, action: "送信", body: { text: message }, fault }], {
    delivery: [fault === "正常" ? "push" : "manual", "push"],
  });
  function state() {
    const count = (rows) => rows.filter((m) => m.text === message).length;
    const [a, b] = sim.clients;
    return {
      failed: a.note === "応答なし",
      stored: count(sim.db),
      received: count(b.data),
      shown: count(a.data),
    };
  }
  return {
    initial: state(),
    reconnect(retry) {
      record(sim, [{ i: 0, action: retry ? "再送" : "更新" }]);
      return state();
    },
  };
}

export function bindTunnel(suspend) {
  const $ = (id) => document.getElementById(id);
  const dialog = $("tunnel");
  const choices = Array.from($("conditions").children);
  let fault, stage, run, result;
  function reset(condition) {
    fault = condition;
    stage = 0;
    result = run = null;
    for (const button of choices)
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.fault === fault),
      );
    render();
  }
  function render() {
    const inside = stage > 0 && stage < 4;
    const covered = fault === "正常";
    const offline = inside && !covered;
    const reveal = stage >= 3;
    $("journey").dataset.zone =
      stage === 0 ? "before" : inside ? "inside" : "after";
    $("repeater").style.display = covered ? "" : "none";
    $("signal").textContent = offline
      ? "トンネル内 ・ 圏外"
      : inside
        ? "トンネル内 ・ 圏内"
        : stage === 0
          ? "入口の手前 ・ 圏内"
          : "出口の先 ・ 圏内";
    $("signal").classList.toggle("lost", offline);
    const captions = [
      [
        "送る前",
        "車内の A から駅の B に「" + message + "」と送ります。B に届くかな？",
      ],
      [
        "送信中",
        covered
          ? "トンネル内の設備が電波を届けています。A は基地局を通じて投稿を送ります。"
          : fault === "通信失敗"
            ? "岩や土で外の電波が弱まり、A は基地局につながりません。ここで送信を試みます。"
            : "入口の手前で送信。返事を待つ間に山に遮られ、A と基地局の通信が途切れました。",
      ],
      [
        "A の画面",
        result?.failed
          ? "一定時間待っても保存の返事が来ず、A は送信失敗と表示。これだけで B に届いていないと言える？"
          : "保存の返事が届きました。トンネル内でも基地局と通信できれば、送信できます。",
      ],
      [
        "答え合わせ",
        !result?.stored
          ? "行きの通信が途切れ、投稿はサーバーに届きませんでした。B が取得できる投稿もありません。"
          : result.failed
            ? "途切れたのは帰りの返事です。投稿は保存され、圏内の B に届きました。もう一度送ったら？"
            : "行きも帰りもつながりました。B が投稿を表示して既読を知らせ、A にも反映されました。",
      ],
      [
        covered ? "出口で確認" : "圏内に復帰",
        result?.stored === 2
          ? "最初の投稿も保存済みでした。確認せずに再送したので、B に同じ文が 2 件届きました。"
          : !result?.stored
            ? "一覧を取り直しても投稿は 0 件。この模型では最初の要求は消えたので、再送を試そう。"
            : run?.initial.stored
              ? "一覧を取り直すと、保存済みの投稿が見えました。今回は再送せずに済みました。"
              : "圏内で再送した投稿が保存され、B に 1 件届きました。",
      ],
    ];
    const [place, text] = captions[stage];
    $("tripStage").textContent = place;
    $("tripReason").textContent = text;
    const connected = stage === 4;
    const sent = connected || result?.stored;
    const lost = result?.failed;
    const request = connected
      ? result.stored > run.initial.stored
        ? "再送"
        : "一覧を要求"
      : "投稿";
    $("outbound").textContent = !reveal
      ? "投稿 → ？"
      : sent
        ? request + " → 通過"
        : "投稿 → × 途切れた";
    $("inbound").textContent = !reveal
      ? "？ ← 返事"
      : !sent
        ? "返事なし"
        : lost
          ? "途切れた × ← 返事"
          : "通過 ← 返事";
    $("outbound").classList.toggle("break", reveal && !sent);
    $("inbound").classList.toggle("break", Boolean(reveal && sent && lost));
    const status = result?.failed ? "送信失敗（応答なし）" : "送信成功";
    $("sender").textContent = [
      "送信前",
      "返事を待っています",
      status,
      status,
      "一覧に " + result?.shown + " 件",
    ][stage];
    $("stored").textContent = reveal ? result.stored + " 件" : "？";
    $("receiver").textContent = reveal ? result.received + " 件受信" : "？";
    $("tripRetry").hidden = !(stage === 3 && result.failed);
    $("tripNext").textContent = [
      "送信して進む",
      "返事を待つ",
      "どこまで届いた？",
      "出口で一覧を確認",
      result?.stored ? "次の条件へ" : "圏内で再送",
    ][stage];
  }
  $("tunnelOpen").onclick = () => {
    dialog.addEventListener("close", suspend(), { once: true });
    reset("通信失敗");
    dialog.showModal();
  };
  for (const button of choices)
    button.onclick = () => reset(button.dataset.fault);
  $("tripReset").onclick = () => reset(fault);
  function reconnect(retry) {
    result = run.reconnect(retry);
    stage = 4;
    render();
  }
  $("tripRetry").onclick = () => {
    reconnect(true);
    $("tripNext").focus();
  };
  $("tripNext").onclick = () => {
    if (stage === 4) {
      if (!result.stored) return reconnect(true);
      const i = choices.findIndex((b) => b.dataset.fault === fault);
      return reset(choices[(i + 1) % choices.length].dataset.fault);
    }
    if (stage === 3) return reconnect(false);
    if (stage === 0) {
      run = trip(fault);
      result = run.initial;
    }
    stage++;
    render();
  };
}
