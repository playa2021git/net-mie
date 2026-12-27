"""Run directly with Python, Playwright and Chromium. Uses an ephemeral loopback port."""
import os
import shutil
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright


def message_flow(p):
    p.click("#play")
    p.fill("#form0 input", "テスト")
    p.click("#form0 button")
    for _ in range(5):
        p.click("#step")
    assert "4件" in p.inner_text("#overview div:nth-child(3)")
    assert "投稿を保存" in p.inner_text("#overview")
    assert "テスト" not in p.inner_text("#feed0")
    for _ in range(3):
        p.click("#step")
    assert "テスト" in p.inner_text("#feed0")
    assert "テスト" not in p.inner_text("#feed1")
    p.click("#play")
    p.select_option("#speed", "70")
    p.click("#reload1")
    p.wait_for_selector('#feed1 :text("テスト")')
    assert "末尾未読" in p.inner_text("#overview div:nth-child(3)")
    p.click("#read1")
    p.wait_for_selector('#note1:text("既読通知完了")')
    assert "末尾既読" in p.inner_text("#overview div:nth-child(3)")
    assert "末尾未読" in p.inner_text("#overview div:first-child")
    p.click("#reload0")
    p.wait_for_selector('#feed0 .mine:last-child small:text("既読")')
    p.click("#tabs button:last-child")
    p.click("#content button")
    assert p.is_visible("#info")
    assert not p.is_visible("#info pre")
    p.keyboard.press("Escape")


def retry_flow(p):
    p.click("#reset")
    p.click("#modes button:last-child")
    p.select_option("#fault", label="応答消失")
    p.fill("#form0 input", "再送テスト")
    p.click("#form0 button")
    p.wait_for_selector('#note0:text("応答なし")')
    assert "再送テスト" not in p.inner_text("#feed0")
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
    p.select_option("#speed", "70")
    p.click("#modes button:last-child")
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
        for check in [message_flow, retry_flow, notebook, shopping]:
            check(p)
            assert not errors, errors
            print(check.__name__, "OK")
        browser.close()
        server.shutdown()


if __name__ == "__main__":
    main()
