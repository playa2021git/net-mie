// Each explanation starts at a real transition in the recorded operation.
// A manual step can stop on any frame, even between these reading points.
export function explain(frame) {
  const e = frame?.event;
  if (!e)
    return ["操作前", "端末と共有表を比べよう。先に変わるのはどこだろう？"];
  const who = "端末 " + "ABC"[e.i];
  const { action: a, s, f } = e;
  if (e.local)
    return [
      who,
      frame.clients[e.i].open
        ? "トークを開きました。端末にある一覧を表示します。"
        : "トークを閉じました。通知が来ても、まだ本文は表示しません。",
    ];
  if (e.push) {
    const news = a === "新着通知";
    return [
      "サーバー → " + who,
      s === 7 && !frame.clients[e.i].open
        ? "通知だけが届きました。トークを開くまで一覧は取得しません。"
        : news
          ? "新しい投稿があると知らせます。本文はまだ届いていません。"
          : "既読が変わったと知らせます。最新の状態は一覧で確認します。",
    ];
  }
  if (s === 2 && f === "通信失敗")
    return [
      "通信経路",
      "要求が途中で途切れました。サーバーに届かず、記録も残りません。",
    ];
  if (s === 2 && f === "サーバー停止")
    return [
      "サーバー",
      "サーバーが停止中です。要求を処理できず、返事も届きません。",
    ];
  if (s === 7 && f === "応答消失")
    return [
      "通信経路",
      e.before && e.after.length > e.before.length
        ? "投稿は保存済みです。返事だけが消え、送信側には成功が分かりません。"
        : "返事が途中で消えました。端末では処理結果を確認できません。",
    ];
  const task = {
    送信: "相手に届けるため、投稿の保存を頼みます。",
    更新: "手元の一覧を最新にするため、投稿と既読の情報を求めます。",
    既読通知: "画面に表示した投稿を、既読として記録するよう頼みます。",
    検索: "条件に合う商品と現在の価格・在庫を問い合わせます。",
    注文: "購入を確定するため、カートの商品番号を送ります。",
  }[a];
  if (s < 2)
    return [
      who + " → サーバー",
      s === 1 && f === "通信遅延"
        ? "要求が届くまで時間がかかっています。" + task
        : task,
    ];
  if (s === 2)
    return ["サーバー", who + "の要求が届きました。処理してよいか確かめます。"];
  if (e.status >= 400) {
    const why = {
      400: "入力に問題があります。",
      401: "ログインを確認できません。",
      409: "在庫が不足しています。",
    }[e.status];
    return [
      s === 7 ? who : "サーバー",
      why +
        (s === 7
          ? "端末にエラーを表示します。"
          : "共有表を変更せず、エラーを返します。"),
    ];
  }
  if (s === 3)
    return [
      "サーバー",
      !e.login
        ? "ログインの確認を省いたため、未ログインでも処理が進みます。"
        : "ログインと入力を確認し、共有表を使う準備をします。",
    ];
  if (s === 4)
    return [
      "共有表",
      {
        送信: e.duplicate
          ? "同じ受付番号があるので、二重に保存しません。"
          : "投稿を保存しました。端末にはまだ返事が届いていません。",
        更新: "投稿と既読の状態を読み出します。取得だけでは既読は付きません。",
        既読通知: "既読を記録しました。投稿した人の画面はまだ変わりません。",
        検索: "商品を検索し、割引後の価格と在庫を読み出します。",
        注文:
          f === "在庫確認漏れ"
            ? "在庫の確認を省いて注文を記録しました。在庫数を見てみよう。"
            : "在庫を確認して数を減らし、注文を記録しました。",
      }[a],
    ];
  if (s < 7)
    return [
      "サーバー → " + who,
      s === 6 && f === "通信遅延"
        ? "返事が遅れています。端末はまだ前の表示のままです。"
        : {
            送信: "保存したことを伝えるため、投稿を含む一覧を返します。",
            更新: "新しい投稿や既読を表示できるよう、一覧を返します。",
            既読通知: "既読を記録したことを、通知してくれた端末に返します。",
            検索: "検索条件に合う商品の一覧を返します。",
            注文: "注文の結果と金額を返します。商品一覧は含まれません。",
          }[a],
    ];
  if (f === "更新漏れ")
    return [who, "返事は届きましたが、画面に反映する処理が抜けています。"];
  if (a === "更新") {
    const latest = e.result.at(-1);
    if (latest?.from === e.i && latest.readBy.length)
      return [
        who,
        "取得した一覧から既読を反映しました。既読は画面表示をもとにした印です。",
      ];
    return [
      who,
      "受け取った一覧を画面に表示します。既読を知らせる処理は別です。",
    ];
  }
  return [
    who,
    {
      送信: "保存の返事が届き、自分の投稿が画面に現れました。",
      既読通知: "既読を記録できたことを確認しました。",
      検索: "検索結果を表示しました。価格と在庫は取得した時点の値です。",
      注文: "注文結果を表示しました。新しい在庫は「更新」で確かめます。",
    }[a],
  ];
}
export function readingPoints(frames) {
  const points = [];
  for (const [index, frame] of frames.entries()) {
    const [place, text] = explain(frame);
    if (points.at(-1)?.text !== text || points.at(-1)?.place !== place)
      points.push({ index, place, text });
  }
  return points;
}

// During the quick first pass keep one viewing prompt on screen throughout.
export function summary(frames, event) {
  const e = frames[1].event;
  const who = "端末 " + "ABC"[e.i];
  const actor = "ABC"[event?.i];
  const current = event
    ? {
        送信: actor + " が送信",
        更新: actor + " が一覧を取得",
        既読通知: actor + " が既読を通知",
        新着通知: actor + " に新着通知",
        既読のお知らせ: actor + " に既読のお知らせ",
        注文: actor + " が注文",
        検索: actor + " が検索",
      }[event.action]
    : null;
  return [
    current ?? "流れを見よう",
    {
      送信:
        who + "から送信。共有表への保存、相手の画面、既読の順に注目しよう。",
      検索: who + "が商品を検索。共有表の在庫がいつ画面に反映されるか見よう。",
      注文: "注文が届くたびに、共有表の在庫と端末の表示を比べよう。",
      更新: who + "が一覧を取得。共有表と端末の表示がそろう瞬間を見よう。",
      既読通知:
        who + "が既読を通知。共有表と送信者の画面はどちらが先に変わる？",
    }[e.action] ?? who + "のトークの開閉で、どんな通信が起きるか見よう。",
  ];
}
