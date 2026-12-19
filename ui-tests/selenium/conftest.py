"""Serves docs/ on a free port and gives every test a clean headless Chrome.

Set BASE_URL to test a deployed site instead, e.g. https://2311srajan.github.io/Waitless-AI/
"""
import functools
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest
from selenium import webdriver
from selenium.webdriver.chrome.service import Service

DOCS = Path(__file__).resolve().parents[2] / "docs"


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@pytest.fixture(scope="session")
def base_url():
    if os.environ.get("BASE_URL"):
        yield os.environ["BASE_URL"].rstrip("/") + "/"
        return
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=DOCS))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}/"
    server.shutdown()


@pytest.fixture
def driver(request):
    options = webdriver.ChromeOptions()
    for flag in ("--headless=new", "--no-sandbox", "--window-size=1280,1000"):
        options.add_argument(flag)
    # The app asks for notification permission when a token is taken; block the prompt.
    options.add_experimental_option("prefs", {"profile.default_content_setting_values.notifications": 2})
    path = os.environ.get("CHROMEDRIVER")
    browser = webdriver.Chrome(options=options, service=Service(path) if path else None)
    yield browser
    if getattr(request.node, "failed", False):
        shots = Path(__file__).parent / "screenshots"
        shots.mkdir(exist_ok=True)
        browser.save_screenshot(str(shots / f"{request.node.name}.png"))
    browser.quit()


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item):
    report = (yield).get_result()
    if report.when == "call" and report.failed:
        item.failed = True
