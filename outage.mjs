import { Simulation } from "./sim.mjs";
import { record } from "./flow.mjs";

export const connections = ["Wi-Fi", "4G・5G"];
export const working = "稼働中";

function intact() {
  return { radio: true, device: working, provider: true };
}

// A separate room for a single test message. Changing a link can trigger
// a fetch of an existing post, but can never submit the post again.
export class OutageTrial {
  constructor(settings, sender = 0) {
    this.settings = [...settings];
    this.sender = sender;
    this.restore();
    this.clear();
  }
  clear() {
    this.sim = new Simulation(false, this.settings.length);
    this.sim.db = [];
    for (const c of this.sim.clients) c.data = [];
    this.attempted = false;
  }
  restore() {
    this.bridge = true;
    this.server = true;
    this.paths = this.settings.map(() =>
      Object.fromEntries(connections.map((c) => [c, intact()])),
    );
    this.sync();
  }
  path(i) {
    return this.paths[i][this.settings[i]];
  }
  get post() {
    return this.sim.db[0];
  }
  get available() {
    return this.bridge && this.server;
  }
  link(i) {
    const { radio, device, provider } = this.path(i);
    const local = radio && device === working;
    const internet = local && provider;
    return { local, internet, service: internet && this.available };
  }
  get delivery() {
    return this.sim.members.map((i) =>
      this.link(i).service ? "push" : "manual",
    );
  }
  send() {
    if (this.post) return;
    this.attempted = true;
    const i = this.sender;
    const fault =
      !this.link(i).internet || !this.bridge
        ? "通信失敗"
        : !this.server
          ? "サーバー停止"
          : "正常";
    record(
      this.sim,
      [{ i, action: "送信", body: { text: "おはよう" }, fault }],
      { delivery: this.delivery },
    );
  }
  // Receivers that missed a notification fetch the stored post on reconnect.
  // The sender can also be offline when a receipt is written.
  sync() {
    if (!this.sim || !this.post) return;
    for (const i of this.sim.members) {
      if (!this.link(i).service) continue;
      const local = this.sim.clients[i].data[0];
      if (
        !local ||
        (i === this.sender && local.readBy.length !== this.post.readBy.length)
      )
        record(this.sim, [{ i, action: "更新" }], { delivery: this.delivery });
    }
  }
  cause(i) {
    const home = this.settings[i] === "Wi-Fi";
    const { radio, device, provider } = this.path(i);
    if (!radio)
      return home ? "スマホの Wi-Fi が OFF" : "モバイルデータ通信が OFF";
    if (device !== working)
      return (home ? "ルーター" : "基地局") + "が" + device;
    if (!provider)
      return home
        ? "Wi-Fi は接続中でも、家の固定回線が切断中"
        : "基地局から先の回線が切断中";
    if (!this.bridge) return "ネットにはつながっても、サーバーへの経路が切断中";
    if (!this.server) return "ほかのサイトは開けても、トークのサーバーが停止中";
    return "";
  }
  result(i) {
    if (i !== this.sender)
      return this.sim.clients[i].data.length ? "受信済み" : "未受信";
    if (!this.attempted) return "送信前";
    if (!this.post) return "送信失敗";
    const n = this.sim.clients[i].data[0].readBy.length;
    return (
      "送信済み・" +
      (n ? "既読" + (this.settings.length === 3 ? n : "") : "未読")
    );
  }
  describe() {
    const letter = (i) => "ABC"[i];
    const from = letter(this.sender);
    if (!this.attempted) {
      const blocked = this.sim.members.find((i) => !this.link(i).service);
      if (blocked !== undefined)
        return [
          letter(blocked) + " の接続",
          this.cause(blocked) +
            "です。" +
            from +
            " が送ると、どこまで届くかな？",
        ];
      return [
        "送る前に予想",
        "線や機器を押すと、通信を切ったり戻したりできます。どこまで届くかな？",
      ];
    }
    if (!this.post) {
      const reason = this.cause(this.sender);
      return [
        from + " の送信失敗",
        reason
          ? reason + "です。投稿は保存されていません。"
          : "接続が戻りました。最初の投稿は保存されていないので、もう一度送ってみよう。",
      ];
    }
    const pending = this.sim
      .recipients(this.sender)
      .filter((i) => !this.sim.clients[i].data.length);
    if (pending.length) {
      const i = pending[0];
      return [
        pending.map(letter).join("・") + " が未受信",
        "投稿は保存済み。" +
          letter(i) +
          " は" +
          this.cause(i) +
          "です。接続を戻すとどうなる？",
      ];
    }
    if (
      this.sim.clients[this.sender].data[0].readBy.length <
      this.post.readBy.length
    )
      return [
        "既読の反映待ち",
        "相手は受信済み。" +
          from +
          " がつながると、保存された既読情報を取得できます。",
      ];
    return [
      "全員に届いた",
      "投稿は 1 件だけです。受信後に回線を切っても、届いたメッセージは消えません。",
    ];
  }
}
