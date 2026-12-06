---
name: social-auto-upload
description: Universal YouTube, TikTok, and Instagram Reels auto-uploader and daily views monitor included in ELDO Studio. Uses each user's own local config under ~/.eldo-studio/ with zero hardcoded credentials.
---

# ELDO Studio Social Automation

YouTube, TikTok, and Instagram Reels multi-platform automation & analytics monitor.

## First-Time Setup (Per User)

```bash
eldo social init
```

This creates `~/.eldo-studio/config.json` from `social/config.example.json`. Each user places their own `client_secret.json` / `token.json` inside `~/.eldo-studio/` and logs in manually once in the opened browser profile for TikTok / Instagram.

## Commands

- `eldo social init`: Initialize `~/.eldo-studio/config.json` and profile folders
- `eldo social upload --video path/to/video.mp4 --platforms youtube tiktok instagram --title "..." --caption "..."`
- `eldo social monitor`: Launch the YouTube Daily Views Monitor GUI (Long-form vs Shorts vs Compilations)
