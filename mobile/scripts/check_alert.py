#!/usr/bin/env python3
"""Checks the "My turn" alert button on a connected emulator.

Opens a place by link, taps the alert button and checks that Android asks the
user for permission. It does not answer the question, so it does not test the ring.
"""
import re, subprocess, sys, time
from pathlib import Path

APP = "com.srajan.waitless"
SHOTS = Path("shots"); SHOTS.mkdir(exist_ok=True)


def adb(*args):
    return subprocess.run(["adb", "shell", *args], capture_output=True, text=True).stdout


def shot(name):
    png = subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True).stdout
    (SHOTS / f"{name}.png").write_bytes(png)


def screen():
    adb("uiautomator", "dump", "/sdcard/ui.xml")
    return adb("cat", "/sdcard/ui.xml")


def wait_for(text, seconds=60):
    end = time.time() + seconds
    while time.time() < end:
        ui = screen()
        for node in re.findall(r"<node [^>]*>", ui):
            if text in node:
                x1, y1, x2, y2 = map(int, re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', node).groups())
                return (x1 + x2) // 2, (y1 + y2) // 2
        time.sleep(2)
    shot("failed")
    print(ui)
    sys.exit(f"FAILED: '{text}' is not on the screen")


def tap(point):
    adb("input", "tap", *map(str, point))


def check(ok, what):
    print(("PASS" if ok else "FAILED") + f": {what}", flush=True)
    if not ok:
        shot("failed"); sys.exit(1)


adb("am", "start", "-W", "-a", "android.intent.action.VIEW", "-d", "waitless://place/aiims-bhopal", APP)
button = wait_for("Ring me near my turn")
check(True, "a link opens the place")
shot("1-place")
tap(button)
wait_for("send you notifications")
check(True, "the app asks before it sends notifications")
shot("2-permission")
# The ring itself needs a person to allow notifications. Check it on a phone.
