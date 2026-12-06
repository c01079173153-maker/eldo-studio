#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ELDO Studio - Universal Social Auto-Uploader (YouTube / TikTok / Instagram Reels)
Zero hardcoded credentials or personal paths. All sessions & tokens live under ~/.eldo-studio/
"""

import argparse
import json
import os
import shutil
import sys
from pathlib import Path


DEFAULT_HOME = Path.home() / ".eldo-studio"


def load_config(config_path: str | None) -> dict:
    p = Path(config_path).expanduser() if config_path else (DEFAULT_HOME / "config.json")
    if p.exists():
        with open(p, "r", encoding="utf-8") as f:
            return json.load(f)
    return {
        "youtube": {
            "client_secrets_file": str(DEFAULT_HOME / "client_secret.json"),
            "token_file": str(DEFAULT_HOME / "token.json"),
            "category_id": "10",
            "default_language": "ko",
            "playlist_id": "",
            "ai_label_default": True,
        },
        "profiles": {
            "tiktok": str(DEFAULT_HOME / "profiles" / "tiktok"),
            "instagram": str(DEFAULT_HOME / "profiles" / "instagram"),
        },
        "browser_executable": "",
    }


def find_browser_executable(cfg: dict) -> str:
    custom = cfg.get("browser_executable")
    if custom and Path(custom).expanduser().exists():
        return str(Path(custom).expanduser())
    candidates = [
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
    ]
    for c in candidates:
        if Path(c).exists():
            return c
    for cmd in ("google-chrome", "chromium", "chrome", "msedge"):
        found = shutil.which(cmd)
        if found:
            return found
    raise RuntimeError("No Chrome/Edge executable found. Set 'browser_executable' in ~/.eldo-studio/config.json")


def upload_youtube(args, cfg: dict):
    from google.oauth2.credentials import Credentials
    from google_auth_oauthlib.flow import InstalledAppFlow
    from google.auth.transport.requests import Request
    from googleapiclient.discovery import build
    from googleapiclient.http import MediaFileUpload

    yt_cfg = cfg.get("youtube", {})
    scopes = [
        "https://www.googleapis.com/auth/youtube.upload",
        "https://www.googleapis.com/auth/youtube.force-ssl",
        "https://www.googleapis.com/auth/youtube.readonly",
    ]
    token_path = Path(args.token or yt_cfg.get("token_file", DEFAULT_HOME / "token.json")).expanduser()
    secrets_path = Path(args.client_secrets or yt_cfg.get("client_secrets_file", DEFAULT_HOME / "client_secret.json")).expanduser()

    creds = None
    if token_path.exists():
        creds = Credentials.from_authorized_user_file(str(token_path), scopes)
    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            if not secrets_path.exists():
                raise FileNotFoundError(f"YouTube OAuth client_secret.json not found at: {secrets_path}")
            flow = InstalledAppFlow.from_client_secrets_file(str(secrets_path), scopes)
            creds = flow.run_local_server(port=0)
        token_path.parent.mkdir(parents=True, exist_ok=True)
        token_path.write_text(creds.to_json(), encoding="utf-8")

    yt = build("youtube", "v3", credentials=creds)
    tags = [t.strip() for t in (args.tags or "").split(",") if t.strip()]
    privacy = "private" if args.publish_at else args.privacy
    status_body = {
        "privacyStatus": privacy,
        "selfDeclaredMadeForKids": False,
        "containsSyntheticMedia": bool(args.ai_label),
    }
    if args.publish_at:
        status_body["publishAt"] = args.publish_at

    body = {
        "snippet": {
            "title": args.title or Path(args.video).stem,
            "description": args.caption or "",
            "tags": tags,
            "categoryId": str(yt_cfg.get("category_id", "10")),
            "defaultLanguage": yt_cfg.get("default_language", "ko"),
        },
        "status": status_body,
    }
    media = MediaFileUpload(args.video, chunksize=8 * 1024 * 1024, resumable=True)
    req = yt.videos().insert(part="snippet,status", body=body, media_body=media)
    resp = None
    while resp is None:
        st, resp = req.next_chunk()
        if st:
            print(f"[YouTube] Upload {int(st.progress() * 100)}%")
    vid = resp["id"]
    print(f"[YouTube] Uploaded: https://youtu.be/{vid}")

    if args.thumbnail and Path(args.thumbnail).exists():
        from PIL import Image
        tmp_jpg = Path(args.thumbnail).with_suffix(".yt_tmp.jpg")
        Image.open(args.thumbnail).convert("RGB").save(tmp_jpg, "JPEG", quality=92, optimize=True)
        if tmp_jpg.stat().st_size > 1950 * 1024:
            Image.open(args.thumbnail).convert("RGB").save(tmp_jpg, "JPEG", quality=85, optimize=True)
        yt.thumbnails().set(videoId=vid, media_body=MediaFileUpload(str(tmp_jpg))).execute()
        tmp_jpg.unlink(missing_ok=True)
        print(f"[YouTube] Thumbnail set for {vid}")

    playlist_id = args.playlist_id or yt_cfg.get("playlist_id")
    if playlist_id:
        yt.playlistItems().insert(
            part="snippet",
            body={"snippet": {"playlistId": playlist_id, "resourceId": {"kind": "youtube#video", "videoId": vid}}},
        ).execute()
        print(f"[YouTube] Added to playlist: {playlist_id}")


def upload_tiktok(args, cfg: dict):
    from playwright.sync_api import sync_playwright

    exe = find_browser_executable(cfg)
    profile = Path(cfg.get("profiles", {}).get("tiktok", DEFAULT_HOME / "profiles" / "tiktok")).expanduser()
    profile.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(profile),
            executable_path=exe,
            headless=False,
            args=["--disable-blink-features=AutomationControlled"],
            viewport={"width": 1280, "height": 900},
        )
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto("https://www.tiktok.com/tiktokstudio/upload", wait_until="domcontentloaded")
        print("[TikTok] Waiting for upload input (sign in manually if prompted)...")
        file_input = page.locator('input[type="file"]').first
        file_input.wait_for(state="attached", timeout=180000)
        file_input.set_input_files(args.video)
        page.wait_for_timeout(25000)

        cap = page.locator('div[contenteditable="true"], [data-e2e="caption-input"]').first
        cap.wait_for(state="visible", timeout=20000)
        cap.click()
        page.keyboard.press("Control+A")
        page.keyboard.press("Delete")
        page.keyboard.type(args.caption or "", delay=25)
        page.wait_for_timeout(2000)

        page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
        page.wait_for_timeout(1000)
        expand = page.locator("text=펼치기, text=Show more").first
        if expand.count() > 0:
            try:
                expand.click()
                page.wait_for_timeout(1000)
            except Exception:
                pass

        if args.ai_label:
            page.evaluate("""() => {
                const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
                let node;
                while ((node = walker.nextNode())) {
                    const txt = node.textContent.trim();
                    if (/AI.*생성|AI.*콘텐츠|AI-generated|인공지능/i.test(txt) && txt.length < 40) {
                        let p = node.parentElement;
                        for (let i = 0; i < 6 && p; i++) {
                            const sw = p.querySelector('[role="switch"], input[type="checkbox"]');
                            if (sw) {
                                if (sw.getAttribute('aria-checked') !== 'true') sw.click();
                                return true;
                            }
                            p = p.parentElement;
                        }
                    }
                }
                return false;
            }""")
            page.wait_for_timeout(1000)

        post_btn = page.locator('button:has-text("게시"), button:has-text("Post")').last
        post_btn.click()
        page.wait_for_timeout(3000)
        confirm_btn = page.locator('button:has-text("지금 게시"), button:has-text("Post now")').last
        if confirm_btn.count() > 0:
            try:
                confirm_btn.click()
            except Exception:
                pass
        page.wait_for_timeout(15000)
        print("[TikTok] Upload flow finished.")
        ctx.close()


def upload_instagram(args, cfg: dict):
    from playwright.sync_api import sync_playwright

    exe = find_browser_executable(cfg)
    profile = Path(cfg.get("profiles", {}).get("instagram", DEFAULT_HOME / "profiles" / "instagram")).expanduser()
    profile.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(profile),
            executable_path=exe,
            headless=False,
            args=["--disable-blink-features=AutomationControlled"],
            viewport={"width": 1280, "height": 900},
        )
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto("https://www.instagram.com/", wait_until="domcontentloaded")
        print("[Instagram] Waiting for Create button (sign in manually if prompted)...")
        create_btn = page.locator('svg[aria-label="새로운 게시물"], svg[aria-label="New post"], a:has-text("만들기"), span:has-text("만들기"), span:has-text("Create")').first
        create_btn.wait_for(state="visible", timeout=180000)
        create_btn.click()
        page.wait_for_timeout(1500)

        file_input = page.locator('input[type="file"]').first
        file_input.wait_for(state="attached", timeout=30000)
        file_input.set_input_files(args.video)
        page.wait_for_timeout(4000)

        for _ in range(2):
            nxt = page.locator('button:has-text("다음"), div[role="button"]:has-text("다음"), button:has-text("Next")').first
            nxt.wait_for(state="visible", timeout=20000)
            nxt.click()
            page.wait_for_timeout(2000)

        cap = page.locator('div[aria-label*="문구"], div[aria-label*="caption"], div[contenteditable="true"]').first
        cap.wait_for(state="visible", timeout=15000)
        cap.click()
        page.keyboard.type(args.caption or "", delay=20)
        page.wait_for_timeout(1500)

        if args.ai_label:
            page.evaluate("""() => {
                const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
                let node;
                while ((node = walker.nextNode())) {
                    const txt = node.textContent.trim();
                    if (/AI|인공지능/i.test(txt) && txt.length < 30) {
                        let p = node.parentElement;
                        for (let i = 0; i < 6 && p; i++) {
                            const sw = p.querySelector('input[type="checkbox"], [role="switch"]');
                            if (sw) { sw.click(); return true; }
                            p = p.parentElement;
                        }
                    }
                }
                return false;
            }""")
            page.wait_for_timeout(1000)

        share_btn = page.locator('button:has-text("공유하기"), div[role="button"]:has-text("공유하기"), button:has-text("Share")').first
        share_btn.click()
        page.wait_for_timeout(20000)
        print("[Instagram] Reels upload flow finished.")
        ctx.close()


def main():
    parser = argparse.ArgumentParser(description="ELDO Studio Universal Social Auto-Uploader")
    parser.add_argument("--video", required=True, help="Path to MP4 video")
    parser.add_argument("--platforms", nargs="+", default=["youtube"], choices=["youtube", "tiktok", "instagram"])
    parser.add_argument("--title", default="", help="YouTube video title")
    parser.add_argument("--caption", default="", help="Description / caption")
    parser.add_argument("--tags", default="", help="Comma-separated YouTube tags")
    parser.add_argument("--thumbnail", default="", help="Optional YouTube thumbnail path")
    parser.add_argument("--playlist-id", default="", help="Optional YouTube playlist ID")
    parser.add_argument("--publish-at", default="", help="Optional ISO8601 publishAt for YouTube")
    parser.add_argument("--privacy", default="private", choices=["private", "unlisted", "public"])
    parser.add_argument("--ai-label", action="store_true", default=True, help="Mark AI-generated content ON")
    parser.add_argument("--no-ai-label", dest="ai_label", action="store_false")
    parser.add_argument("--config", default="", help="Path to social config JSON")
    parser.add_argument("--token", default="", help="Override YouTube token.json path")
    parser.add_argument("--client-secrets", default="", help="Override YouTube client_secret.json path")
    args = parser.parse_args()

    if not Path(args.video).exists():
        raise FileNotFoundError(f"Video file not found: {args.video}")
    cfg = load_config(args.config or None)

    for plat in args.platforms:
        if plat == "youtube":
            upload_youtube(args, cfg)
        elif plat == "tiktok":
            upload_tiktok(args, cfg)
        elif plat == "instagram":
            upload_instagram(args, cfg)


if __name__ == "__main__":
    main()
