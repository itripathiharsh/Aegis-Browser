# Nivrok Browser — Live LG Smart TV Test Plan (`v1.0.13`)

- **Target Build:** Nivrok Browser `v1.0.13` (`io.github.itripathiharsh.nivrok`)
- **Hardware:** LG `55UT80506LA` · webOS `11.2.0` · LG Magic Remote

---

## 1. Automated CDP / CLI Checks Completed (`22` LG Cases + `13` Extended Cases Passed)
Verified directly against the live `55UT80506LA` WebView and Luna proxy (`qa/evidence/01`–`16`):
- App launch, `1920x1080` main screen & overscan (`#1, #2, #5, #6, #8`)
- `DEF-001` Downloads removal on webOS (`#10`, `NB-14`)
- `DEF-002` Search engines & bot-gate recovery (`#22`, `NB-02`)
- `DEF-003` YouTube Full Screen & centered Exit button (`#9, #44`, `12-def003-fullscreen-centered.png`)
- `DEF-004` Full Dual Navigation (Magic Remote Pointer + Directional D-Pad spatial focus inside HDHub4u, DuckDuckGo, forms, bot-gate recovery, and YouTube fullscreen) (`#27`–`#30`, `13-dpad-duckduckgo-focus.png`–`16-dpad-youtube-fs.png`)
- Magic Remote CDP pointer click, hover, wheel scroll (`deltaY=240`), D-Pad spatial focus, OK, Back (`461`), and unmapped digit keys (`#7, #11, #27–#31, #33, #37, #40`)
- Keyboard mixed text & backslash special characters (`#15, #16`), HTTPS, error recovery, Tabs/Incognito, Bookmarks, History/Clear Data, Privacy & Legal, and 51K Shields (`#18`, `NB-01`–`NB-13`)

---

## 2. Remaining Physical-Only Hardware Checklist (Manual Sign-Off)
Run these physical checks with the TV & Magic Remote in hand and update `Nivrok_QA_Result_Tracker.xlsx`:
1. **Hardware Keys (`#34, #35, #36, #38, #39`):** Press `Volume +/-`, `Mute`, `HOME`, `EXIT`, and `LIVE` (if on remote).
2. **TV Audio & Video Playback (`#42, #43, #45–#48, #50–#52`):** Verify TV speaker output without distortion, remote `Play/Pause/Seek`, YouTube `CC` captions & quality switching, Twitch live stream, and EME/DRM note.
3. **LG Virtual Keyboard Voice Mic (`#17`):** Open omnibox on TV and tap the Voice Search icon on LG's on-screen keyboard.
4. **Physical Wi-Fi Toggle (`#14`) & 20-Min Session / >10-Min Idle Resume (`#13`, `NB-15`):** Toggle TV Wi-Fi Off/On mid-load and resume after >10 min in background.
5. **TV DC Power Off/On & AC Unplug/Plug (`#3`) & Clean Reinstall (`#53`):** Test power cycles while browsing and playing video (do not factory reset unless explicitly intended for pre-submission check).
