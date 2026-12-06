#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ELDO Studio - Universal YouTube Daily Views Monitor (Long-form vs Shorts vs Compilations)
Zero hardcoded credentials or personal paths. Uses ~/.eldo-studio/token.json and ~/.eldo-studio/daily_history.json
"""

import json
import os
import re
import threading
import tkinter as tk
from datetime import datetime
from pathlib import Path
from tkinter import messagebox, ttk
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build

DEFAULT_HOME = Path.home() / ".eldo-studio"
CONFIG_PATH = DEFAULT_HOME / "config.json"
DEFAULT_TOKEN = DEFAULT_HOME / "token.json"
HISTORY_PATH = DEFAULT_HOME / "daily_history.json"


def resolve_token_path() -> Path:
    env_tok = os.environ.get("ELDO_YT_TOKEN")
    if env_tok:
        return Path(env_tok).expanduser()
    if CONFIG_PATH.exists():
        try:
            cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            tf = cfg.get("youtube", {}).get("token_file")
            if tf:
                return Path(tf).expanduser()
        except Exception:
            pass
    return DEFAULT_TOKEN


def parse_dur(iso: str) -> int:
    m = re.match(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", iso or "")
    if not m:
        return 0
    return int(m.group(1) or 0) * 3600 + int(m.group(2) or 0) * 60 + int(m.group(3) or 0)


def fetch_channel_snapshot():
    token_path = resolve_token_path()
    if not token_path.exists():
        raise FileNotFoundError(
            f"YouTube token.json not found at {token_path}.\n"
            "Run 'eldo social init' and authenticate YouTube first."
        )
    creds = Credentials.from_authorized_user_file(str(token_path))
    yt = build("youtube", "v3", credentials=creds)
    ch = yt.channels().list(part="snippet,statistics,contentDetails", mine=True).execute()["items"][0]
    channel_name = ch["snippet"]["title"]
    subs = int(ch["statistics"].get("subscriberCount", 0))
    total_views = int(ch["statistics"].get("viewCount", 0))
    uploads = ch["contentDetails"]["relatedPlaylists"]["uploads"]

    all_ids = []
    next_page = None
    while True:
        pl = yt.playlistItems().list(part="snippet", playlistId=uploads, maxResults=50, pageToken=next_page).execute()
        all_ids.extend([it["snippet"]["resourceId"]["videoId"] for it in pl.get("items", [])])
        next_page = pl.get("nextPageToken")
        if not next_page:
            break

    videos = {}
    for i in range(0, len(all_ids), 50):
        res = yt.videos().list(
            part="snippet,status,statistics,contentDetails",
            id=",".join(all_ids[i : i + 50]),
        ).execute()
        for v in res.get("items", []):
            st = v["status"]["privacyStatus"]
            if st == "unlisted":
                continue
            vid = v["id"]
            sn = v["snippet"]
            stat = v["statistics"]
            dur = parse_dur(v["contentDetails"]["duration"])
            title = sn.get("title", "")
            is_short = dur <= 65 or "#Shorts" in title or "#shorts" in title
            kind = "모음집" if dur >= 900 else ("쇼츠" if is_short else "롱폼")
            videos[vid] = {
                "id": vid,
                "kind": kind,
                "status": "공개" if st == "public" else "예약",
                "dur": dur,
                "pub": (v["status"].get("publishAt") or sn.get("publishedAt", ""))[:10],
                "title": title,
                "views": int(stat.get("viewCount", 0)),
                "likes": int(stat.get("likeCount", 0)),
                "comments": int(stat.get("commentCount", 0)),
            }

    return {
        "channel_name": channel_name,
        "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "subs": subs,
        "total_views": total_views,
        "videos": videos,
    }


def load_history():
    if HISTORY_PATH.exists():
        try:
            return json.loads(HISTORY_PATH.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {}


def save_history(hist):
    HISTORY_PATH.parent.mkdir(parents=True, exist_ok=True)
    HISTORY_PATH.write_text(json.dumps(hist, ensure_ascii=False, indent=2), encoding="utf-8")


class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("ELDO Studio · YouTube Daily Views Monitor")
        self.geometry("1180x740")
        self.configure(bg="#111318")
        self.hist = load_history()
        self.current_snap = None
        self.filter_kind = tk.StringVar(value="전체")
        self.sort_col = "delta"
        self.sort_desc = True
        self._build_ui()
        self.refresh_async()

    def _build_ui(self):
        style = ttk.Style(self)
        style.theme_use("clam")
        style.configure("Treeview", background="#1A1D24", foreground="#F2F4F8", fieldbackground="#1A1D24", rowheight=28, font=("맑은 고딕", 10))
        style.configure("Treeview.Heading", background="#252A34", foreground="#E8A84C", font=("맑은 고딕", 10, "bold"))
        style.map("Treeview", background=[("selected", "#2F3B52")])

        top = tk.Frame(self, bg="#181B22", pady=12, padx=16)
        top.pack(fill="x")
        self.lbl_title = tk.Label(top, text="🎧 ELDO Studio · 일별 조회수 모니터", bg="#181B22", fg="#E8A84C", font=("맑은 고딕", 15, "bold"))
        self.lbl_title.pack(side="left")
        self.lbl_status = tk.Label(top, text="불러오는 중...", bg="#181B22", fg="#9AA4B2", font=("맑은 고딕", 10))
        self.lbl_status.pack(side="left", padx=16)
        tk.Button(top, text="🔄 새로고침", command=self.refresh_async, bg="#E8A84C", fg="#111318", font=("맑은 고딕", 10, "bold"), relief="flat", padx=12, pady=4).pack(side="right")

        kpi_frame = tk.Frame(self, bg="#111318", pady=10, padx=16)
        kpi_frame.pack(fill="x")
        self.kpis = {}
        for key, label in [
            ("subs", "구독자"),
            ("total", "누적 조회수"),
            ("long_delta", "오늘 롱폼(+증감)"),
            ("short_delta", "오늘 쇼츠(+증감)"),
            ("comp_delta", "오늘 모음집(+증감)"),
        ]:
            box = tk.Frame(kpi_frame, bg="#1A1D24", padx=14, pady=10, highlightbackground="#2C323F", highlightthickness=1)
            box.pack(side="left", expand=True, fill="x", padx=5)
            tk.Label(box, text=label, bg="#1A1D24", fg="#9AA4B2", font=("맑은 고딕", 9)).pack(anchor="w")
            val = tk.Label(box, text="-", bg="#1A1D24", fg="#FFFFFF", font=("맑은 고딕", 14, "bold"))
            val.pack(anchor="w", pady=(4, 0))
            self.kpis[key] = val

        bar = tk.Frame(self, bg="#111318", padx=16, pady=6)
        bar.pack(fill="x")
        for k in ["전체", "롱폼", "쇼츠", "모음집"]:
            tk.Radiobutton(
                bar, text=k, variable=self.filter_kind, value=k, command=self._render_table,
                bg="#111318", fg="#E6EAF0", selectcolor="#252A34", activebackground="#111318", font=("맑은 고딕", 10, "bold")
            ).pack(side="left", padx=(0, 14))

        cols = ("kind", "pub", "title", "views", "delta", "likes", "comments", "status")
        headers = {
            "kind": ("구분", 70),
            "pub": ("게시일", 95),
            "title": ("영상 제목", 520),
            "views": ("누적 조회수", 105),
            "delta": ("오늘 +증감", 105),
            "likes": ("좋아요", 75),
            "comments": ("댓글", 65),
            "status": ("상태", 65),
        }
        wrap = tk.Frame(self, bg="#111318", padx=16, pady=6)
        wrap.pack(fill="both", expand=True)
        self.tree = ttk.Treeview(wrap, columns=cols, show="headings")
        for c, (txt, w) in headers.items():
            self.tree.heading(c, text=txt, command=lambda col=c: self._sort_by(col))
            self.tree.column(c, width=w, anchor="w" if c == "title" else "center")
        vsb = ttk.Scrollbar(wrap, orient="vertical", command=self.tree.yview)
        self.tree.configure(yscrollcommand=vsb.set)
        self.tree.pack(side="left", fill="both", expand=True)
        vsb.pack(side="right", fill="y")

    def refresh_async(self):
        self.lbl_status.config(text="유튜브 데이터 불러오는 중...")
        threading.Thread(target=self._worker, daemon=True).start()

    def _worker(self):
        try:
            snap = fetch_channel_snapshot()
            today = datetime.now().strftime("%Y-%m-%d")
            self.hist[today] = snap
            save_history(self.hist)
            self.current_snap = snap
            self.after(0, self._on_loaded)
        except Exception as e:
            self.after(0, lambda: messagebox.showerror("오류", str(e)))

    def _prev_snapshot(self):
        dates = sorted(self.hist.keys())
        today = datetime.now().strftime("%Y-%m-%d")
        prev_dates = [d for d in dates if d < today]
        return (prev_dates[-1], self.hist[prev_dates[-1]]) if prev_dates else (None, None)

    def _on_loaded(self):
        snap = self.current_snap
        prev_date, prev = self._prev_snapshot()
        self.lbl_title.config(text=f"🎧 {snap['channel_name']} · 일별 조회수 모니터")
        self.lbl_status.config(text=f"업데이트: {snap['updated_at']}  |  비교 기준: {prev_date or '오늘 첫 기록'}")
        sub_diff = snap["subs"] - prev["subs"] if prev else 0
        view_diff = snap["total_views"] - prev["total_views"] if prev else 0
        self.kpis["subs"].config(text=f"{snap['subs']:,}명 ({sub_diff:+d})" if prev else f"{snap['subs']:,}명")
        self.kpis["total"].config(text=f"{snap['total_views']:,} ({view_diff:+,})" if prev else f"{snap['total_views']:,}")

        d_sums = {"롱폼": 0, "쇼츠": 0, "모음집": 0}
        t_sums = {"롱폼": 0, "쇼츠": 0, "모음집": 0}
        for vid, v in snap["videos"].items():
            t_sums[v["kind"]] += v["views"]
            if prev and vid in prev["videos"]:
                d_sums[v["kind"]] += max(0, v["views"] - prev["videos"][vid]["views"])
            elif prev:
                d_sums[v["kind"]] += v["views"]

        self.kpis["long_delta"].config(text=f"+{d_sums['롱폼']:,} (총 {t_sums['롱폼']:,})" if prev else f"총 {t_sums['롱폼']:,}")
        self.kpis["short_delta"].config(text=f"+{d_sums['쇼츠']:,} (총 {t_sums['쇼츠']:,})" if prev else f"총 {t_sums['쇼츠']:,}")
        self.kpis["comp_delta"].config(text=f"+{d_sums['모음집']:,} (총 {t_sums['모음집']:,})" if prev else f"총 {t_sums['모음집']:,}")
        self._render_table()

    def _sort_by(self, col):
        if self.sort_col == col:
            self.sort_desc = not self.sort_desc
        else:
            self.sort_col = col
            self.sort_desc = True
        self._render_table()

    def _render_table(self):
        if not self.current_snap:
            return
        for item in self.tree.get_children():
            self.tree.delete(item)
        _, prev = self._prev_snapshot()
        fk = self.filter_kind.get()
        rows = []
        for vid, v in self.current_snap["videos"].items():
            if fk != "전체" and v["kind"] != fk:
                continue
            delta = (v["views"] - prev["videos"][vid]["views"]) if (prev and vid in prev["videos"]) else (v["views"] if prev else 0)
            rows.append({**v, "delta": max(0, delta)})
        key_map = {
            "kind": lambda r: r["kind"],
            "pub": lambda r: r["pub"],
            "title": lambda r: r["title"],
            "views": lambda r: r["views"],
            "delta": lambda r: (r["delta"], r["views"]),
            "likes": lambda r: r["likes"],
            "comments": lambda r: r["comments"],
            "status": lambda r: r["status"],
        }
        rows.sort(key=key_map.get(self.sort_col, key_map["delta"]), reverse=self.sort_desc)
        for r in rows:
            d_str = f"+{r['delta']:,}" if prev else "-"
            self.tree.insert("", "end", values=(
                r["kind"], r["pub"], r["title"], f"{r['views']:,}", d_str, f"{r['likes']:,}", r["comments"], r["status"]
            ))


if __name__ == "__main__":
    App().mainloop()
