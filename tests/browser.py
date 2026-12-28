"""Run directly with Python, Playwright and Chromium. Uses an ephemeral loopback port."""
import os
import shutil
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright


def send(p, sender, text):
    p.fill(f"#form{sender} input", text)
    p.click(f"#form{sender} button")


def wait_live(p):
    p.wait_for_selector("#end:disabled", state="attached")


def message_flow(p):
    assert p.is_hidden("#notebook") and p.is_hidden("#timeline")
    assert p.is_hidden("#reload1") and p.is_hidden("#auto0")
    send(p, 0, "おはよう")
    p.wait_for_selector('#feed1 :text("おはよう")')
    assert "未読" in p.inner_text("#feed0 .bubble:last-child")
    wait_live(p)
    assert "既読" in p.inner_text("#feed0 .bubble:last-child")
    p.click("#explore")
    p.wait_for_selector("#end:enabled")
    p.click("#play")
    p.click("#start")
    assert "おはよう" not in p.inner_text("#feed0")
    for _ in range(5):
        p.click("#step")
    assert "4件" in p.inner_text("#overview div:nth-child(3)")
    assert "投稿を保存" in p.inner_text("#overview")
    assert "おはよう" not in p.inner_text("#feed0")
    p.click("#back")
    assert "3件" in p.inner_text("#overview div:nth-child(3)")
    p.click('#guide [data-frame="18"]')
    assert "おはよう" in p.inner_text("#feed1")
    assert "末尾未読" in p.inner_text("#overview div:nth-child(3)")
    p.locator("#seek").focus()
    for _ in range(5):
        p.keyboard.press("ArrowRight")
    assert "末尾既読" in p.inner_text("#overview div:nth-child(3)")
    assert "末尾未読" in p.inner_text("#overview div:first-child")
    p.select_option("#speed", "35")
    p.click("#play")
    wait_live(p)
    assert "片道 10 回" in p.inner_text("#counter")
    p.click("#counter")
    assert p.locator("#info tbody tr").count() == 10
    assert "要求 4 ＋ 応答 4 ＋ 通知 2" in p.inner_text("#info")
    p.keyboard.press("Escape")
    assert p.inner_text("#position") == "36 / 36"
    assert p.inner_text("#feed0").count("おはよう") == 1
    p.click("#tabs button:last-child")
    assert p.locator("#content tbody tr").count() == 10
    p.click("#content button")
    assert p.is_visible("#info")
    assert not p.is_visible("#info pre")
    p.keyboard.press("Escape")
    p.click("#modes button:first-child")
    send(p, 1, "お返事")
    wait_live(p)
    assert "お返事" in p.inner_text("#feed0")
    p.click("#modes button:nth-child(2)")
    p.select_option("#recording", index=1)
    p.click("#play")
    p.wait_for_selector('#position:text("36 / 36")')
    assert "お返事" not in p.inner_text("#feed0")
    assert p.is_disabled("#form0 button")
    p.click("#end")
    assert "お返事" in p.inner_text("#feed0")


def closed_chat(p):
    p.click("#reset")
    p.click("#modes button:first-child")
    p.click("#toggle1")
    send(p, 0, "図書室")
    wait_live(p)
    assert "未読" in p.inner_text("#feed0 .bubble:last-child")
    assert "通知が届きました" in p.inner_text("#feed1")
    assert "図書室" not in p.inner_text("#feed1")
    p.click("#toggle1")
    wait_live(p)
    assert "図書室" in p.inner_text("#feed1")
    assert "既読" in p.inner_text("#feed0 .bubble:last-child")


def after_replay(p):
    p.set_viewport_size({"width": 1024, "height": 768})
    p.click("#reset")
    p.click("#modes button:nth-child(2)")
    p.select_option("#speed", "35")
    send(p, 0, "巻き戻し")
    p.click("#start")
    width = p.locator("#seek").bounding_box()["width"]
    p.locator("#seek").press("End")
    assert p.inner_text("#position") == "36 / 36"
    assert p.evaluate("document.body.scrollWidth") == 1024
    send(p, 1, "続きの投稿")
    wait_live(p)
    assert "続きの投稿" in p.inner_text("#feed0")
    assert "既読" in p.inner_text("#feed1 .bubble:last-child")
    assert abs(p.locator("#seek").bounding_box()["width"] - width) < 1
    p.set_viewport_size({"width": 1366, "height": 768})


def manual(p):
    p.click("#reset")
    p.click("#modes button:last-child")
    p.select_option("#auto1", "manual")
    send(p, 0, "手動テスト")
    wait_live(p)
    assert "手動テスト" not in p.inner_text("#feed1")
    p.click("#reload1")
    wait_live(p)
    assert "既読" in p.inner_text("#feed0 .bubble:last-child")
    p.uncheck("#autoReceipt")
    p.select_option("#auto1", "push")
    send(p, 0, "未読テスト")
    wait_live(p)
    assert "未読テスト" in p.inner_text("#feed1")
    assert "未読" in p.inner_text("#feed0 .bubble:last-child")
    p.click("#read1")
    wait_live(p)
    assert "既読" in p.inner_text("#feed0 .bubble:last-child")
    p.select_option("#auto1", label="3秒")
    send(p, 0, "定期取得テスト")
    p.wait_for_selector('#feed1 :text("定期取得テスト")')
    p.click("#modes button:first-child")
    assert p.input_value("#auto1") == "push"
    assert p.is_checked("#autoReceipt")


def retry_flow(p):
    p.click("#reset")
    p.click("#modes button:last-child")
    p.select_option("#fault", label="応答消失")
    p.fill("#form0 input", "再送テスト")
    p.click("#form0 button")
    p.wait_for_selector('#note0:text("応答なし")')
    assert "再送テスト" not in p.inner_text("#feed0")
    wait_live(p)
    p.select_option("#fault", label="正常")
    p.check("#dedupe")
    p.click("#retry0")
    p.wait_for_selector('#note0:text("保存済み")')
    assert p.inner_text("#feed0").count("再送テスト") == 1


def notebook(p):
    p.click("#lesson")
    p.fill("#prediction", "保存後、まだ見えない")
    p.click("#next")
    p.fill("#row1-2", "4件")
    p.click("#next")
    for i in [0, 1]:
        assert not p.is_visible(f"#results{i}")
        assert p.is_disabled(f"#reveal{i}")
        p.fill(f"#guess{i}", "要求か応答か")
        p.click(f"#reveal{i}")
        for button in p.locator(f"#results{i} button").all():
            button.click()
    assert p.inner_text("#cases").count("4件 → 5件") == 1
    assert p.inner_text("#cases").count("3件 → 4件（追加分") == 2
    assert p.inner_text("#cases").count("4件 → 4件") == 1
    p.keyboard.press("Escape")
    p.click("#reset")
    p.reload()
    p.click("#lesson")
    assert "4件 → 5件" in p.inner_text("#cases")
    p.click("#chapters button:first-child")
    assert p.input_value("#prediction") == "保存後、まだ見えない"
    p.once("dialog", lambda d: d.accept())
    p.click("#erase")
    assert not p.input_value("#prediction")
    p.keyboard.press("Escape")


def shopping(p):
    p.set_viewport_size({"width": 1024, "height": 768})
    p.select_option("#service", index=1)
    p.click("#modes button:last-child")
    p.select_option("#speed", "70")
    for first in [0, 1]:
        p.click("#reset")
        p.select_option("#sequence", index=first)
        for i in [0, 1]:
            p.click(f"#feed{i} button")
        p.click("#both")
        p.wait_for_selector(f'#note{1-first}:text("在庫不足")')
        assert "注文完了" in p.inner_text(f"#note{first}")
        assert "一覧は未更新" in p.inner_text("#map")
        assert "ノート 0個" in p.inner_text("#overview div:nth-child(3)")
        assert "ノート 1個" in p.inner_text("#overview div:first-child")
        assert p.locator("#note1").bounding_box()["y"] < 730
        p.click("#tabs button:nth-child(2)")
        assert p.evaluate("document.body.scrollWidth") == 1024
        assert p.locator('#content input[data-key=stock]').first.input_value() == "0"
        p.click("#reload0")
        p.wait_for_selector('#note0:text("検索完了")')
        assert "ノート 0個" in p.inner_text("#overview div:first-child")


def group_chat(p):
    p.reload()
    p.select_option("#service", label="3人トーク")
    p.click("#toggle2")
    send(p, 0, "おはよう")
    wait_live(p)
    assert "既読 1" in p.inner_text("#feed0 .bubble:last-child")
    assert "おはよう" in p.inner_text("#feed1")
    assert "通知が届きました" in p.inner_text("#feed2")
    p.click("#toggle2")
    wait_live(p)
    assert "既読 2" in p.inner_text("#feed0 .bubble:last-child")
    assert "おはよう" in p.inner_text("#feed2")
    send(p, 2, "集合！")
    wait_live(p)
    assert "既読 2" in p.inner_text("#feed2 .bubble:last-child")
    p.click("#explore")
    p.click("#end")
    assert "片道 18 回" in p.inner_text("#counter")
    p.click("#counter")
    assert p.locator("#info tbody tr").count() == 18
    assert "要求 7 ＋ 応答 7 ＋ 通知 4" in p.inner_text("#info")
    p.keyboard.press("Escape")
    p.click("#tabs button:nth-child(2)")
    assert "既読 2" in p.inner_text("#content tbody tr:last-child")
    assert p.evaluate("document.body.scrollWidth") == 1024
    p.select_option("#recording", index=2)
    p.locator("#seek").press("End")
    assert "片道 11 回" in p.inner_text("#counter")
    assert "既読 1" in p.inner_text("#feed0 .bubble:last-child")
    p.click("#end")
    p.click("#modes button:last-child")
    p.select_option("#auto2", "manual")
    send(p, 1, "ここで待って")
    wait_live(p)
    assert "既読 1" in p.inner_text("#feed1 .bubble:last-child")
    assert "ここで待って" not in p.inner_text("#feed2")
    p.click("#reload2")
    wait_live(p)
    assert "既読 2" in p.inner_text("#feed1 .bubble:last-child")


def narration_and_tunnel(p):
    p.reload()
    assert p.is_hidden("#focus")
    send(p, 0, "トンネルの前")
    wait_live(p)
    p.click("#explore")
    p.click('#nextReason:text("ここで止める")')
    p.click("#start")
    p.click("#nextReason")
    assert p.inner_text("#position") == "1 / 36"
    p.click("#nextReason")
    assert p.inner_text("#position") == "3 / 36"
    p.click("#prevReason")
    assert p.inner_text("#position") == "1 / 36"
    p.click('#guide [data-frame="5"]')
    assert p.inner_text("#place") == "共有表"
    assert "投稿を保存" in p.inner_text("#reason")
    p.evaluate("window.scrollTo(0,document.body.scrollHeight)")
    assert p.locator("#narration").bounding_box()["y"] == 0
    p.click("#nextReason")
    assert p.locator("#narration").bounding_box()["y"] == 0
    p.select_option("#speed", "read")
    p.click("#play")
    assert "一覧を返します" in p.inner_text("#reason")
    p.click("#play")
    frame = p.inner_text("#position")
    p.click("#tunnelOpen")
    for fault, saved in [("通信失敗", 0), ("応答消失", 1), ("正常", 1)]:
        p.click(f'[data-fault="{fault}"]')
        p.click("#tripNext")
        assert "トンネル内" in p.inner_text("#signal")
        p.click("#tripNext")
        assert p.inner_text("#sender") == ("送信成功" if fault == "正常" else "送信失敗（応答なし）")
        assert p.inner_text("#stored") == p.inner_text("#receiver") == "？"
        p.click("#tripNext")
        assert p.inner_text("#stored") == f"{saved} 件"
        assert p.inner_text("#receiver") == f"{saved} 件受信"
        if fault == "応答消失":
            assert "途切れた" in p.inner_text("#inbound")
            p.click("#tripRetry")
            assert p.inner_text("#receiver") == "2 件受信"
            assert p.inner_text("#outbound") == "再送 → 通過"
        else:
            p.click("#tripNext")
            assert "出口の先" in p.inner_text("#signal")
            assert p.inner_text("#outbound") == "一覧を要求 → 通過"
            if not saved:
                p.click("#tripNext")
                assert p.inner_text("#receiver") == "1 件受信"
    p.keyboard.press("Escape")
    assert p.inner_text("#position") == frame
    p.click("#end")
    assert p.inner_text("#feed0").count("トンネルの前") == 1
    assert "もうすぐ着くよ" not in p.inner_text("#feed0")
    p.click("#nextReason")
    assert p.inner_text("#position") == "0 / 36"


def network_path(p):
    p.reload()
    p.click("#pathOpen")
    assert "お手本" in p.inner_text("#pathSource")
    assert "家のWi-Fiルーター" in p.inner_text("#pathStory")
    p.select_option("#pathLanes .phone select", "4G・5G")
    assert "4G・5Gの基地局" in p.inner_text("#pathStory")
    p.click("#pathNext")
    assert "おはよう" in p.inner_text("#pathServer .store.lit")
    assert not p.locator(".lane.sending, .lane.returning").count()
    p.select_option("#pathScene", label="5　B ・ 新着通知")
    assert "サーバー → インターネット → 携帯会社の回線 → 4G・5Gの基地局 → B" in p.inner_text("#pathStory")
    assert "本文はまだ" in p.inner_text("#pathReason")
    p.keyboard.press("Escape")
    assert "おはよう" not in p.inner_text("#feed0")
    send(p, 0, "到着したよ")
    wait_live(p)
    p.click("#explore")
    p.click('#guide [data-frame="5"]')
    assert "到着したよ" in p.inner_text("#map .serverBox #database.lit")
    p.click("#pathOpen")
    assert "到着したよ" in p.inner_text("#pathServer .store.lit")
    p.click("#pathPrev")
    assert "4G・5Gの基地局" in p.inner_text("#pathStory")
    p.click("#pathPlay")
    p.wait_for_selector("#pathServer .store.lit")
    p.click("#pathPlay")
    p.keyboard.press("Escape")
    assert p.inner_text("#position") == "5 / 36"
    p.click("#end")
    assert p.inner_text("#feed1").count("到着したよ") == 1
    assert "片道 10 回" in p.inner_text("#counter")


def outages(p):
    p.reload()
    p.set_viewport_size({"width":1024,"height":768})
    p.click("#pathOpen")
    initial=p.inner_text("#pathStory")
    a=".lane:first-child "
    b=".lane:nth-child(2) "
    assert p.locator(a+".phone select option").count()==2
    p.click(b+".radio")
    assert p.is_visible("#trialSend")
    assert p.is_hidden("#pathControls")
    p.click("#trialSend")
    assert "送信済み・未読" in p.inner_text("#pathStory")
    assert "保存 1 件" in p.inner_text("#pathStory")
    assert "B 未受信" in p.inner_text("#pathStory")
    p.click(b+".radio")
    assert "B 受信済み" in p.inner_text("#pathStory")
    assert "既読" in p.inner_text("#pathStory")
    p.click("#trialReset")
    p.click(a+".provider")
    p.click("#trialSend")
    assert "Wi-Fi は接続中" in p.inner_text("#pathReason")
    assert "保存 0 件" in p.inner_text("#pathStory")
    assert p.inner_text(a+".webCheck") == "別サイト 不可"
    p.click(a+".provider")
    assert "保存 0 件" in p.inner_text("#pathStory")
    p.click("#pathServer")
    p.click("#trialSend")
    assert "サーバーが停止中" in p.inner_text("#pathReason")
    assert p.inner_text(a+".webCheck") == "別サイト 可"
    p.click("#pathServer")
    p.click("#pathBridge button")
    p.click("#trialSend")
    assert "経路が切断中" in p.inner_text("#pathReason")
    p.click("#trialRestore")
    p.click(a+".handset")
    p.click("#trialSend")
    assert "OFF" in p.inner_text("#pathReason")
    p.select_option(a+".phone select", "4G・5G")
    p.click("#trialSend")
    assert "B 受信済み" in p.inner_text("#pathStory")
    p.click("#trialToggle")
    assert p.inner_text("#pathStory")==initial
    p.keyboard.press("Escape")
    assert "おはよう" not in p.inner_text("#feed1")
    p.select_option("#service",index=2)
    p.click("#pathOpen")
    p.click("#trialToggle")
    p.select_option("#trialSender","2")
    p.select_option(a+".deviceState",label="再起動中")
    p.click("#trialSend")
    assert "C 送信済み・既読1" in p.inner_text("#pathStory")
    assert "A 未受信" in p.inner_text("#pathStory")
    p.click(a+".power")
    assert "C 送信済み・既読2" in p.inner_text("#pathStory")
    assert "保存 1 件" in p.inner_text("#pathStory")
    p.keyboard.press("Escape")


def isolated_faults(p):
    p.reload()
    p.click("#pathOpen")
    row = ".lane:nth-child(2) "
    p.select_option(row + ".phone select", "Wi-Fi")
    p.click("#trialToggle")

    def fault_marks():
        return p.locator(row + "button").evaluate_all("""buttons => buttons
            .filter(b => getComputedStyle(b, '::after').content.includes('×'))
            .map(b => b.dataset.part)""")

    for state in ["再起動中", "故障中", "電源OFF"]:
        p.select_option(row + ".deviceState", label=state)
        assert fault_marks() == ["device"]
        assert p.inner_text(row + ".radio").splitlines() == ["Wi-Fi ON", "未接続"]
        assert p.inner_text(row + ".provider").splitlines() == ["固定回線", "正常"]
        assert p.inner_text(row + ".webCheck") == "別サイト 不可"
        for control in [".handset", ".radio", ".provider"]:
            assert p.get_attribute(row + control, "aria-pressed") == "false"
    p.click("#trialSend")
    assert "B 未受信" in p.inner_text("#pathStory")
    p.click(row + ".provider")
    assert fault_marks() == ["device", "provider"]
    p.select_option(row + ".deviceState", label="稼働中")
    assert fault_marks() == ["provider"]
    assert p.inner_text(row + ".radio").splitlines() == ["Wi-Fi ON", "接続中"]
    assert "B 未受信" in p.inner_text("#pathStory")
    p.click(row + ".provider")
    assert fault_marks() == []
    assert "B 受信済み" in p.inner_text("#pathStory")
    p.click(row + ".handset")
    assert fault_marks() == ["radio"]
    assert "正常" in p.inner_text(row + ".provider")
    p.select_option(row + ".phone select", "4G・5G")
    p.click(row + ".power")
    assert fault_marks() == ["device"]
    assert "正常" in p.inner_text(row + ".provider")
    assert "未接続" in p.inner_text(row + ".radio")
    p.keyboard.press("Escape")


def main():
    handler = partial(SimpleHTTPRequestHandler, directory=Path(__file__).resolve().parents[1])
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or shutil.which("chromium"))
        p = browser.new_page(viewport={"width": 1366, "height": 768})
        errors = []
        url = f"http://127.0.0.1:{server.server_port}/"
        p.on("pageerror", lambda error: errors.append(str(error)))
        p.on("request", lambda req: None if req.url.startswith(url) else errors.append(req.url))
        p.set_default_timeout(6000)
        p.goto(url)
        for check in [message_flow, closed_chat, after_replay, manual, retry_flow, notebook, shopping, group_chat, narration_and_tunnel, network_path, outages, isolated_faults]:
            check(p)
            assert not errors, errors
            print(check.__name__, "OK")
        browser.close()
        server.shutdown()


if __name__ == "__main__":
    main()
