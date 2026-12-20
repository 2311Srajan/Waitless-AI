#!/usr/bin/env python3
"""Checks the "My turn" alert on a connected emulator, with the app closed.

Opens a place by link, sets the alert, closes the app, moves the clock forward
and checks that the notification rings, goes quiet and opens the place.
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


def note():
    dump = adb("dumpsys", "notification", "--noredact")
    found = re.search(rf"NotificationRecord\([^\n]*pkg={APP}.*?(?=NotificationRecord\(|\Z)", dump, re.S)
    return found.group(0) if found else ""


def alarm_time():
    prefs = adb("run-as", APP, "cat", "shared_prefs/turn.xml") or adb("cat", f"/data/data/{APP}/shared_prefs/turn.xml")
    return int(re.search(r'name="at" value="(\d+)"', prefs).group(1)) // 1000


def move_clock(to):
    adb("cmd", "alarm", "set-time", str(to * 1000))


def check(ok, what):
    print(("PASS" if ok else "FAILED") + f": {what}", flush=True)
    if not ok:
        shot("failed"); print(note()); sys.exit(1)


adb("settings", "put", "global", "auto_time", "0")
adb("appops", "set", APP, "SCHEDULE_EXACT_ALARM", "allow")
adb("am", "start", "-W", "-a", "android.intent.action.VIEW", "-d", "waitless://place/aiims-bhopal", APP)
button = wait_for("Ring me near my turn")
check(True, "a link opens the place")
shot("1-place")
tap(button)
tap(wait_for("Allow"))
wait_for("Your phone will ring at")
check(True, "the alert is set after asking for permission")
shot("2-alert-set")

due = alarm_time()
adb("input", "keyevent", "KEYCODE_HOME"); time.sleep(2)
adb("am", "kill", APP); time.sleep(2)
check(not adb("pidof", APP).strip(), "the app is closed")
check(not note(), "nothing rings early")
move_clock(due - 5); time.sleep(12)
ringing = note()
check("channel=my_turn " in ringing or "mId='my_turn'" in ringing, "the alert rings with the app closed")
check("INSISTENT" in ringing or re.search(r"flags=0x[0-9a-f]*[4-7c-f]\b", ringing), "the ring repeats")
shot("3-ringing")
adb("cmd", "statusbar", "expand-notifications"); time.sleep(3); shot("4-notification")
adb("cmd", "statusbar", "collapse"); time.sleep(1)

move_clock(int(adb("date", "+%s")) + 70); time.sleep(70)
check("my_turn_quiet" in note(), "it goes quiet after a minute and the message stays")
adb("cmd", "statusbar", "expand-notifications"); time.sleep(2)
tap(wait_for("Your turn is near"))
wait_for("Likely wait if you join now")
check(True, "tapping the message opens the place")
shot("5-opened")
