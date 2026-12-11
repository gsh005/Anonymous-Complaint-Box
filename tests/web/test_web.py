"""Browser tests (spec 10.3) with Playwright + Chromium against real servers.
Skipped automatically when the web app is not built or Playwright/Chromium is missing.

    python -m pytest -m web
"""
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
pytestmark = pytest.mark.web
pw = pytest.importorskip("playwright.sync_api")
if not os.path.exists(os.path.join(ROOT, "ccb/web/dist/index.html")):
    pytest.skip("web app not built", allow_module_level=True)


def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p


def wait(url):
    for _ in range(100):
        try:
            urllib.request.urlopen(url, timeout=1); return
        except Exception:
            time.sleep(0.2)
    raise RuntimeError(url)


@pytest.fixture(scope="module")
def servers(tmp_path_factory):
    from ccb.crypto import blind
    d = tmp_path_factory.mktemp("data")
    pub, priv = blind.desk_keygen(1024)
    json.dump(priv, open(d / "desk_key.json", "w")); json.dump(pub, open(d / "desk_pub.json", "w"))
    sp, dp = free_port(), free_port()
    app, desk = f"http://127.0.0.1:{sp}", f"http://127.0.0.1:{dp}"
    env = dict(os.environ, DEMO_MODE="1", CCB_DATA_DIR=str(d), DESK_ORIGIN=desk, APP_ORIGIN=app)
    procs = [subprocess.Popen([sys.executable, "-m", "ccb.server.desk_app"], cwd=ROOT, env=dict(env, PORT=str(dp))),
             subprocess.Popen([sys.executable, "-m", "ccb.server.complaint_app"], cwd=ROOT, env=dict(env, PORT=str(sp)))]
    wait(app + "/api/config"); wait(desk + "/desk/pubkey")
    # two other students register from the command-line client
    from ccb import client_core as core
    import http.cookiejar
    for usn in ("USN010", "USN011"):
        op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        call = lambda u, b=None: json.load(op.open(urllib.request.Request(u, json.dumps(b).encode() if b is not None else None, {"Content-Type": "application/json"})))
        call(desk + "/desk/login", {"usn": usn, "password": "demo"})
        dpub = call(desk + "/desk/pubkey"); k = core.keygen(); bt = core.blind_token(dpub)
        ub = core.unblind_token(bt["token"], call(desk + "/desk/issue", {"blinded_msg": bt["blinded_msg"]})["blinded_sig"], bt["r"], dpub)
        call(app + "/api/register", {"public_key": k["public_key"], "token": bt["token"], "token_sig": ub["token_sig"], "ring_ids": ["college"]})
    yield app, desk
    for p in procs:
        p.terminate()


@pytest.fixture(scope="module")
def browser():
    with pw.sync_playwright() as p:
        br = p.chromium.launch()
        yield br
        br.close()


@pytest.fixture(scope="module")
def page(servers, browser):
    app, desk = servers
    if True:
        br = browser
        pg = br.new_page(accept_downloads=True)
        pg.outside = []
        pg.on("request", lambda r: pg.outside.append(r.url) if not r.url.startswith((app, desk, "blob:", "data:")) else None)
        pg.goto(app + "/register")
        pg.get_by_role("button", name="Start").click()
        pg.fill("#usn", "USN001"); pg.fill("#pw", "demo")
        pg.get_by_role("button", name="Sign in at the desk").click()
        pg.get_by_role("button", name="Make my keys").click()
        pg.wait_for_selector("text=Protect and save your key file", timeout=120000)
        pg.fill("#kp", "password12"); pg.fill("#kp2", "password12")
        with pg.expect_download():
            pg.get_by_role("button", name="Encrypt and download").click()
        pg.get_by_role("button", name="Join the ring").click()
        pg.wait_for_selector("text=You are in the ring", timeout=30000)
        yield pg
        pg.close()


def nav(pg, name):
    pg.get_by_role("navigation", name="Main").get_by_role("link", name=name).click()


def test_ring_hash_mismatch_blocks_signing(page):
    def fake(route):
        body = json.loads(route.fetch().text())
        body["members"] = body["members"][:-1] + ["02" + "79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798"]
        route.fulfill(json=body)
    page.route("**/api/rings/college", fake)
    nav(page, "File a complaint")
    for _ in range(8):
        page.get_by_role("button", name="Next", exact=True).click()
    page.get_by_role("button", name="Sign and send").click()
    page.wait_for_selector("text=Refused to sign", timeout=60000)
    page.unroute("**/api/rings/college")


def test_form_with_every_question_skipped(page):
    nav(page, "File a complaint")
    page.wait_for_selector("text=Step")
    while page.get_by_role("button", name="Back", exact=True).is_enabled():
        page.wait_for_timeout(250)
        page.get_by_role("button", name="Back", exact=True).click()
    for i in range(8):
        btn = page.get_by_role("button", name="Skip", exact=True)
        (btn if btn.count() else page.get_by_role("button", name="Next", exact=True)).click()
    page.get_by_role("button", name="Sign and send").click()
    page.wait_for_selector("text=Complaint filed", timeout=60000)


def test_language_switch(page):
    nav(page, "File a complaint")
    page.get_by_role("button", name="ಕನ್ನಡ").first.click()
    page.wait_for_selector("text=ದೂರು ನೀಡಿ")
    page.get_by_role("button", name="हिन्दी").first.click()
    page.wait_for_selector("text=शिकायत दर्ज करें")
    page.get_by_role("button", name="English").first.click()


def test_no_third_party_requests_and_no_cookies(page, servers):
    app, _ = servers
    nav(page, "Verify")
    page.get_by_role("button", name="Run the check").click()
    page.wait_for_selector("text=entries check out", timeout=60000)
    assert page.outside == []
    assert [c for c in page.context.cookies() if c["domain"] == "127.0.0.1" and str(app.split(":")[-1]) in c.get("path", "")] == []
    r = urllib.request.urlopen(app + "/api/board")
    assert r.headers.get("Set-Cookie") is None


AXE = os.path.join(ROOT, "frontend/node_modules/axe-core/axe.min.js")


@pytest.mark.skipif(not os.path.exists(AXE), reason="axe-core not installed (cd frontend && npm install)")
@pytest.mark.parametrize("path", ["/", "/register", "/unlock", "/submit", "/board", "/verify", "/help", "/how", "/committee"])
@pytest.mark.parametrize("width", [1440, 390])
def test_axe_no_serious_violations(servers, browser, path, width):
    """UI UX Pro Max §1 Accessibility (CRITICAL), checked with axe-core: WCAG 2.2 AA + best practice."""
    app, _ = servers
    if True:
        pg = browser.new_page(viewport={"width": width, "height": 900}, reduced_motion="reduce")
        pg.goto(app + path)
        pg.wait_for_timeout(1200)
        pg.evaluate(open(AXE).read() + ";0")      # CSP blocks inline <script>, so inject via eval
        bad = pg.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a','wcag2aa','wcag21aa','wcag22aa','best-practice']}))
            .violations.filter(v => ['serious','critical'].includes(v.impact)).map(v => v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(', '))""")
        overflow = pg.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
        pg.close()
    assert bad == [], bad
    assert not overflow, "horizontal scroll"


def test_keyboard_dialog_and_route_focus(servers, browser):
    """Trace drawer traps focus and closes on Escape, returning focus; route changes move focus to <main>."""
    app, _ = servers
    if True:
        pg = browser.new_page()
        pg.goto(app + "/")
        opener = pg.get_by_role("button", name="Under the hood")
        opener.focus(); pg.keyboard.press("Enter")
        pg.wait_for_selector("[role=dialog]")
        pg.wait_for_timeout(200)
        assert pg.evaluate("document.activeElement.closest('[role=dialog]') !== null")
        for _ in range(6):
            pg.keyboard.press("Tab")
        assert pg.evaluate("document.activeElement.closest('[role=dialog]') !== null")
        pg.keyboard.press("Escape")
        pg.wait_for_selector("[role=dialog]", state="detached")
        assert pg.evaluate("document.activeElement.textContent.includes('Under the hood')")
        pg.get_by_role("navigation", name="Main").get_by_role("link", name="Help").click()
        pg.wait_for_selector("text=Get help now")
        pg.wait_for_timeout(200)
        assert pg.evaluate("document.activeElement.id") == "main"
        assert pg.title().startswith("Get help")
        pg.close()
