#!/usr/bin/env python3
"""Run muse-client/post_web.py on Linux/WSL, reading the app queue from the Linux path.
Used by pm2 "post-web": TikTok only (the app posts the other platforms itself)."""
import os
import sys
from pathlib import Path

MUSE = os.environ.get("MUSE_DIR", "/mnt/f/Claude/Dao Ly/muse-client")
sys.path.insert(0, MUSE)
import post_web as w  # noqa: E402

w.APP_DB = Path(__file__).resolve().parent.parent / "data" / "db.json"
if not w.APP_DB.exists():
    sys.exit(f"missing {w.APP_DB}")
# TikTok Studio shows a product-tour overlay that swallows every click: hide it
HIDE_TOUR = """addEventListener('DOMContentLoaded', () => {
  const s = document.createElement('style');
  s.textContent = '#react-joyride-portal{display:none!important}';
  document.head.appendChild(s);
});"""
_browser = w.browser


def browser(pw):
    ctx = _browser(pw)
    ctx.add_init_script(HIDE_TOUR)
    return ctx


w.browser = browser
# pm2 takes a "--watch" argument as its own file watching and restarts on every
# db.json change, so the defaults live here instead of on the pm2 command line.
if len(sys.argv) == 1:
    sys.argv += ["--watch", "5", "--only", "tiktok"]
w.main()
