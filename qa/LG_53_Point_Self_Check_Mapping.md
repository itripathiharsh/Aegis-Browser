# Nivrok Browser — LG 53-Point Seller Lounge Self-Check Mapping

- **Application:** Nivrok Browser (`v1.0.12`)
- **Package ID:** `io.github.itripathiharsh.nivrok` (Service: `io.github.itripathiharsh.nivrok.service`)
- **Target Test Device:** LG `55UT80506LA` · webOS `11.2.0` · LG Magic Remote
- **Authoritative QA Source:** LG Seller Lounge Self-check List `Version 5.0` (`Update Date: 2022-09-27 07:11:00.0`, 53 test cases)
- **Preparation Status:** Post-Live-TV QA & Defect-Fix Regression (`v1.0.12`, verified on `55UT80506LA`)

---

## Summary Counts

| Classification | Count | Notes |
| :--- | :---: | :--- |
| **Total LG Test Cases** | **53** | Preserves all original LG #1–#53 cases |
| **Applicable** | **27** | Core browser, UI, remote, reboot, back, and reset tests |
| **Partially Applicable** | **15** | General/MMRC remote nuances & third-party embedded web media/audio |
| **Not Applicable (N/A)** | **11** | First-party ads, seller accounts (Sign Up/In/Out), adult catalog, IAP payments, in-app language, Play Resume, Exit UI button, Color keys |
| **Requires Physical TV Verification** | **42** | All Applicable + Partially Applicable cases requiring hands-on 55UT80506LA testing |

---

## 1. Execution (3 cases)

### TC #1 — 1.1 Execution / Execution (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Launch app -> Execute app [CASE] App launching screen -> Execute app right away
- **LG Pass Criteria:** App is running properly
- **Why Applicable / N/A (Codebase Mapping):** Nivrok builds a webOS web app (`index.html`) paired with Luna service `io.github.itripathiharsh.nivrok.service` (`appinfo.json`).
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Highlight Nivrok icon on LG 55UT80506LA Home Launcher.
  - 2. Press OK on Magic Remote to launch immediately from splash screen.
- **Expected Result on TV:** App splash screen transitions cleanly into Nivrok UI without hanging or crashing.
- **What to Observe:** Startup time, splash-to-UI transition, and whether First-Launch Privacy Notice or Home screen appears cleanly.
- **Evidence to Capture:** Photo/video of launch + `ares-launch` / TV screen photo.
- **Notes / Defects:** _Pending live TV QA._

### TC #2 — 1.1 Execution / Main Page (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app: Main screen, intro/loading screen, overscan frame, layout/UI, device screen ratio (1920x1080)
- **LG Pass Criteria:** Main UI, buttons, text, and logos render within overscan frame and fit 16:9 screen ratio.
- **Why Applicable / N/A (Codebase Mapping):** `appinfo.json` specifies `resolution: 1920x1080` and `bgColor: #090C10`. `HomeStartPage.tsx` and `FirstLaunchConsentModal.tsx` render the main screens.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Launch Nivrok.
  - 2. Inspect First-Launch Privacy Notice (if fresh) and main `nivrok://home` screen.
  - 3. Check all four TV screen edges for overscan clipping.
- **Expected Result on TV:** All TopBar icons, search bar, shortcut tiles, and footer links fit cleanly inside the 16:9 TV safe area with no clipped logos or buttons.
- **What to Observe:** Edge clearance, 16:9 aspect fit, readability at 10-foot viewing distance.
- **Evidence to Capture:** Full-screen TV photo of First-Launch screen and Home screen.
- **Notes / Defects:** _Pending live TV QA._

### TC #3 — 1.1 Execution / Reboot (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Terminate app -> Reboot app [CASE0 OS: Launcher Bar, Recent List, Search] [CASE1 Remote Power Off/On] [CASE2 AC Unplug/Plug] (including video playback state)
- **LG Pass Criteria:** When rebooting app/TV, movement and playback resume properly without error.
- **Why Applicable / N/A (Codebase Mapping):** `StandalonePreviewBridge` persists bookmarks, settings, consent version, and optional non-incognito tabs in `localStorage`. `service.js` auto-restarts via Luna on relaunch.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Launch from Launcher Bar, then close and relaunch from Recent List.
  - 2. While browsing (and again while playing an embedded web video), power TV Off/On via Magic Remote.
  - 3. Repeat AC power unplug/re-plug test and relaunch Nivrok.
- **Expected Result on TV:** Nivrok launches cleanly after every termination, DC off/on, and AC power cycle; bookmarks/consent persist and proxy service restarts cleanly.
- **What to Observe:** Whether app recovers cleanly, preserves consent/bookmarks, and avoids white screen or proxy offline error.
- **Evidence to Capture:** Video/photos of relaunch after DC power cycle and AC power cycle.
- **Notes / Defects:** _Pending live TV QA._

## 2. Advertisement (1 cases)

### TC #4 — 1.2. Advertisement / Advertisement (`P2`)
- **Applicability:** `Not Applicable` | **Physical TV Verification:** `No (Confirm UI Absence)` | **Current Result:** `N/A`
- **LG Expected Intent:** Execute app -> Ad requiring entering depth is exposed -> Access ad -> Check whether user can return to app
- **LG Pass Criteria:** User can return to app screen after accessing advertisement.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok Browser contains zero first-party advertising SDKs and displays no Nivrok-served advertisements. Its core Shield feature blocks third-party ads on external websites.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Verify Nivrok Home, Settings, Bookmarks, History, Downloads, and Legal screens contain zero third-party ad banners or sponsored tiles.
- **Expected Result on TV:** No first-party ads exist in Nivrok UI; confirm N/A classification is accurate.
- **What to Observe:** Confirm zero ad units exist in Nivrok chrome/UI.
- **Evidence to Capture:** Screenshot of Home screen & Settings showing zero ads (supporting N/A justification).
- **Notes / Defects:** _Pending live TV QA._

## 3. Display (5 cases)

### TC #5 — 1.3. Display / Resolution (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Navigate to different menu and screen; check 1920x1080 / 16:9 layout and no afterimage
- **LG Pass Criteria:** Resolution, 16:9 ratio, and layout stay proper without image afterimages.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok targets 1920x1080 (`appinfo.json`) with responsive CSS tokens (`tokens.css`, `app.css`) and dynamic `tvScale` calculation (`computeAutoTvScale` in `webosAdapter.ts`).
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Open TopBar overflow menu, Tabs, Bookmarks, History, Downloads, Settings, Shields, and Legal modal.
  - 2. Navigate to a website and switch back to Home.
- **Expected Result on TV:** Every drawer, modal, and webpage frame scales cleanly at 1920x1080 16:9 with zero ghosting or layout collapse.
- **What to Observe:** Drawer widths, modal centering, absence of horizontal overflow or afterimages.
- **Evidence to Capture:** Photos of Settings drawer, Shields panel, Legal modal, and live webpage.
- **Notes / Defects:** _Pending live TV QA._

### TC #6 — 1.3. Display / Correct Text (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Check TEXT (no typos/broken text, long text ellipsis/rolling, scrollable lists, alignment)
- **LG Pass Criteria:** Text renders cleanly without typos, broken glyphs, or unintended cropping; scrolling works.
- **Why Applicable / N/A (Codebase Mapping):** UI text is English (`core-ui/src/`). Recent CSS updates enabled multi-line wrapping on `.consent-disclosure-item .row-meta`, `.panel-card > .row-meta`, and `.settings-feedback`; list titles use ellipsis.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Inspect every label across First-Launch modal, Legal tabs, Home shortcuts, TopBar, and all drawers.
  - 2. Scroll long Legal Policy text and History/Bookmarks lists.
- **Expected Result on TV:** No typos, broken characters, or cut-off legal/feedback text; long lists scroll cleanly.
- **What to Observe:** Alignment, wrapping of privacy notices, truncation behavior on long page titles/URLs.
- **Evidence to Capture:** Photos of First-Launch notice, Legal reader, and Settings feedback text.
- **Notes / Defects:** _Pending live TV QA._

### TC #7 — 1.3. Display / Mouse Over/Focus (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Put focus on UI Button (idle/focused/selected distinguished; navigation key focus visible)
- **LG Pass Criteria:** Mouse-over and navigation key focus effects appear distinctly on UI buttons.
- **Why Applicable / N/A (Codebase Mapping):** `app.css` and `useDpadNavigation.ts` apply orange focus outlines (`:focus-visible` and `[data-dpad-focused='true']`) plus hover states.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Hover Magic Remote pointer over Home tiles, TopBar buttons, toggles, and drawer items.
  - 2. Repeat using D-Pad Up/Down/Left/Right keys without moving the pointer.
- **Expected Result on TV:** Idle, focused, hover, and selected/active states are visually unmistakable for every interactive control.
- **What to Observe:** Clear focus ring visibility on dark theme and light theme.
- **Evidence to Capture:** Short video/photos showing both pointer hover and D-Pad focus highlights.
- **Notes / Defects:** _Pending live TV QA._

### TC #8 — 1.3. Display / Flickering (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Access content
- **LG Pass Criteria:** Content does not flicker when entering or playing content.
- **Why Applicable / N/A (Codebase Mapping):** Websites load inside `webos-viewport-frame` iframe (`App.tsx`) with proxy rewriting (`proxyServer.js`) and CSS transitions.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Switch tabs, open drawers, load heavy websites (news, search results, YouTube), and start video playback.
  - 2. Toggle Dark/Light theme in Settings.
- **Expected Result on TV:** Zero screen flashing, frame tearing, or rapid layout flicker during navigation or playback.
- **What to Observe:** Visual stability during page commits (`starting` -> `dom-ready` -> `loaded`) and scrolling.
- **Evidence to Capture:** Short video recording of navigation and video start.
- **Notes / Defects:** _Pending live TV QA._

### TC #9 — 1.3. Display / Full Size (`P2`)
- **Applicability:** `Partially Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Play video content (no unexpected margins; full screen supported)
- **LG Pass Criteria:** Video appears in full size without unintended margins (or switches cleanly to full screen).
- **Why Applicable / N/A (Codebase Mapping):** Nivrok is a web browser, not a dedicated video app. However, when a visited site plays HTML5/YouTube video, `App.tsx` auto-reveals a `Full Screen` button (`video-fs-chip`) hiding browser chrome (`nivrok:video-fullscreen`).
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Open a video webpage (e.g. YouTube) and play a 16:9 video.
  - 2. Click `Full Screen` button in TopBar.
  - 3. Verify video fills screen cleanly, then press Back / `Exit Full Screen`.
- **Expected Result on TV:** Video plays cleanly in viewport and expands to full 1920x1080 without leftover white/black chrome margins when Full Screen is active.
- **What to Observe:** Aspect ratio, hiding of TopBar, visibility/usability of `Exit Full Screen` button.
- **Evidence to Capture:** Photos before and during Full Screen video playback.
- **Notes / Defects:** _Pending live TV QA._

## 4. Function (16 cases)

### TC #10 — 1.4.Function / UI Button (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Test all UI buttons
- **LG Pass Criteria:** All UI buttons on screen work properly.
- **Why Applicable / N/A (Codebase Mapping):** All UI buttons in `TopBar.tsx`, `HomeStartPage.tsx`, drawers, `ShieldsPanel.tsx`, `FirstLaunchConsentModal.tsx`, and `LegalDocumentModal.tsx` are interactive.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Systematically test every button: Search/Go, Back, Forward, Home, Bookmark star, Reload/Stop, Shields badge, Tabs badge, Overflow menu, Zoom +/-, Find-in-Page, Desktop toggle, Reader Mode, Settings toggles, Legal links, and Downloads buttons.
- **Expected Result on TV:** Every visible button triggers its expected action cleanly (note: verify `DownloadsDrawer` `Open Downloads Folder` on webOS!).
- **What to Observe:** Any dead, non-responsive, or Android-only buttons exposed on webOS.
- **Evidence to Capture:** Checklist log + screenshot of any non-functional button (check Downloads!).
- **Notes / Defects:** _Pending live TV QA._

### TC #11 — 1.4.Function / BACK Button (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** BACK UI Button is supported -> Select BACK UI button in Main screen and after entering depth (pointer & D-Pad)
- **LG Pass Criteria:** BACK UI button and remote Back button move cleanly to previous page/layer.
- **Why Applicable / N/A (Codebase Mapping):** `TopBar.tsx` renders an explicit `Back` button (`aria-label='Back'`, disabled when `!activeTab.canGoBack`), `LegalDocumentModal` has `Back / Close`, and `App.tsx` handles remote Back (`keyCode 461`).
- **Steps on LG TV (`55UT80506LA`):**
  - 1. On `nivrok://home`, confirm TopBar Back button is hidden/disabled cleanly.
  - 2. Navigate 2+ pages deep, click TopBar Back UI button with pointer AND via D-Pad.
  - 3. Open Legal modal and click `Back / Close`.
- **Expected Result on TV:** Back UI button steps back one history entry cleanly; modal `Back / Close` returns to previous screen.
- **What to Observe:** No double-back jumps and accurate disabled/enabled state.
- **Evidence to Capture:** Video showing TopBar Back UI button + remote Back behavior.
- **Notes / Defects:** _Pending live TV QA._

### TC #12 — 1.4.Function / EXIT Button (`P2`)
- **Applicability:** `Not Applicable` | **Physical TV Verification:** `No (Confirm UI Absence)` | **Current Result:** `N/A`
- **LG Expected Intent:** EXIT UI Button is supported -> Select 'EXIT' UI Button
- **LG Pass Criteria:** App terminates properly and moves to Live TV or previous launcher screen.
- **Why Applicable / N/A (Codebase Mapping):** LG Developer Guide notes `EXIT UI Button is an option` on webOS. Nivrok does not include an in-app `EXIT` UI button; app exit is handled via webOS remote `EXIT` key (#38) and `BACK` on Home (`PalmSystem.platformBack()`).
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Verify Nivrok UI does not expose a broken/unwired `EXIT` button.
  - 2. Test remote `EXIT` key separately under TC #38.
- **Expected Result on TV:** No custom `EXIT` UI button present; remote EXIT/BACK handle exit per webOS guidelines.
- **What to Observe:** Confirm absence of `EXIT` UI button in TopBar/Home/Menu.
- **Evidence to Capture:** Screenshot of TopBar and overflow menu.
- **Notes / Defects:** _Pending live TV QA._

### TC #13 — 1.4.Function / LockUp/LatchUp (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> App function movement (ensure no lockup, latch, or TV power-off)
- **LG Pass Criteria:** No lockup, latch, or unexpected TV power-off occurs during app operation.
- **Why Applicable / N/A (Codebase Mapping):** App runs Chromium WebView + Node.js proxy (`proxyServer.js`, 10-min idle auto-shutdown) with `service.js` health polling.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Run a 20+ minute browsing session: open 5+ tabs, switch rapidly, scroll heavy sites, toggle Shields, play embedded video, and open/close drawers repeatedly.
- **Expected Result on TV:** TV remains responsive throughout; no UI freeze, remote unresponsiveness, or spontaneous TV power-off.
- **What to Observe:** Memory/CPU responsiveness over extended browsing.
- **Evidence to Capture:** Timestamped session notes + TV behavior log.
- **Notes / Defects:** _Pending live TV QA._

### TC #14 — 1.4.Function / Abnormal End (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> App function movement across wired/wireless LAN, static/dynamic IP (no abnormal termination)
- **LG Pass Criteria:** App does not terminate abnormally; network environments (Wi-Fi/LAN, DHCP/Static) work cleanly.
- **Why Applicable / N/A (Codebase Mapping):** Diagnostics tracks `hasUnacknowledgedCrash` and `nonFatalCount`. Network errors render `buildProxyErrorHtml` recovery UI or `webos-stalled-banner` instead of crashing.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Browse over Wi-Fi (DHCP).
  - 2. If available, test Ethernet/Static IP.
  - 3. Disconnect Wi-Fi mid-load, click Retry, then reconnect Wi-Fi.
  - 4. Visit invalid domain (`https://nonexistent.invalid`).
- **Expected Result on TV:** App never force-closes; graceful error/stalled banner appears on disconnect and recovers upon reconnection.
- **What to Observe:** Crash banners on relaunch (`Settings -> Diagnostics`), proxy recovery behavior.
- **Evidence to Capture:** Photos of offline error screen, recovery after reconnect, and `0 Warnings` Diagnostics.
- **Notes / Defects:** _Pending live TV QA._

### TC #15 — 1.4.Function / Keyboard (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Select input window -> Input Text/Num, caps/small letters, virtual keyboard UI buttons, cursor < >
- **LG Pass Criteria:** Text/numbers appear properly; case switching and virtual keyboard cursor buttons work.
- **Why Applicable / N/A (Codebase Mapping):** Text inputs exist on `#nivrok-omnibox`, `HomeStartPage` search box, `HomeStartPage` Add Bookmark modal, `FindBar`, and external webpage forms.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Focus omnibox and Home search box to open LG Virtual Keyboard.
  - 2. Type uppercase, lowercase, numbers, and use `<` / `>` cursor keys.
  - 3. Submit via keyboard Enter/Go.
- **Expected Result on TV:** LG Virtual Keyboard opens reliably, characters match input, cursor moves accurately, and submission triggers navigation/search.
- **What to Observe:** Focus retention when virtual keyboard closes, case switching, cursor movement.
- **Evidence to Capture:** Photos/video of LG Virtual Keyboard typing into omnibox and webpage search.
- **Notes / Defects:** _Pending live TV QA._

### TC #16 — 1.4.Function / Keyboard (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Select input window -> Check special characters (e.g. '\' vs '＼') apply properly
- **LG Pass Criteria:** Inputted special characters match the exact virtual keyboard keys pressed.
- **Why Applicable / N/A (Codebase Mapping):** Standard HTML `<input>` elements in React (`TopBar`, `HomeStartPage`) and proxied webpages receive raw keystrokes from webOS IME.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Open LG Virtual Keyboard on omnibox and on an external site form.
  - 2. Enter special characters: `:`, `/`, `?`, `&`, `=`, `@`, `-`, `_`, `\`.
  - 3. Verify exact ASCII glyph appears.
- **Expected Result on TV:** All special characters render and submit accurately without full-width/mismapped substitution.
- **What to Observe:** URL punctuation (`https://`, query parameters) and backslash handling.
- **Evidence to Capture:** Photo of special characters in omnibox input.
- **Notes / Defects:** _Pending live TV QA._

### TC #17 — 1.4.Function / Keyboard (`P2`)
- **Applicability:** `Partially Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Requires Verification`
- **LG Expected Intent:** Execute app -> Select input window -> Check linkage to TV functions in Virtual Keyboard (e.g. Voice Search)
- **LG Pass Criteria:** Virtual Keyboard TV-linked buttons (such as Voice Search / microphone input) work properly if enabled.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok uses webOS Chromium's native `<input>` IME integration rather than custom voice APIs. On LG Magic Remote, LG Virtual Keyboard exposes a Voice Search button whose behavior with `<input>` requires physical TV testing.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Open LG Virtual Keyboard in `#nivrok-omnibox`.
  - 2. If the Voice Search / Mic icon is active on the LG Virtual Keyboard, select it and speak a query (e.g., 'weather today').
- **Expected Result on TV:** Either spoken text populates the omnibox cleanly or TV indicates voice availability without freezing/crashing Nivrok.
- **What to Observe:** Whether Voice button is enabled on LG Keyboard and cleanly fills input.
- **Evidence to Capture:** Video/photo of Virtual Keyboard Voice Search test on 55UT80506LA.
- **Notes / Defects:** _Pending live TV QA._

### TC #18 — 1.4.Function / Terms (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Terms are supported -> Execute app -> Select Terms [CASE: at launch / in settings] (Agree/Disagree movement)
- **LG Pass Criteria:** Terms & conditions appear without error and Agree/Disagree controls work properly.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok displays `FirstLaunchConsentModal` at first launch (`PRIVACY_POLICY_VERSION = '2026-11-28-v1'`) with `Read Privacy Policy` and `Continue / Acknowledge`, plus all 4 legal docs under `Settings -> Privacy & Legal`. Note: there is no explicit `Disagree` exit button.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. On clean install/data clear, inspect First-Launch Privacy Notice.
  - 2. Click `Read Privacy Policy`, switch all 4 tabs (`Privacy Policy`, `Terms of Use`, `Data & Third-Party`, `Security Disclosure`), press Back.
  - 3. Click `Continue / Acknowledge`.
  - 4. Re-open from `Settings -> Privacy & Legal`.
- **Expected Result on TV:** All 4 legal screens open cleanly, scroll via D-Pad/Wheel, and acknowledging saves consent and dismisses modal.
- **What to Observe:** Verify whether lack of explicit `Disagree` exit button on `FirstLaunchConsentModal` raises any UX/LG review concern.
- **Evidence to Capture:** Photos of First-Launch modal, Terms of Use tab, and Settings Privacy & Legal.
- **Notes / Defects:** _Pending live TV QA._

### TC #19 — 1.4.Function / Sign Up (`P2`)
- **Applicability:** `Not Applicable` | **Physical TV Verification:** `No (Confirm UI Absence)` | **Current Result:** `N/A`
- **LG Expected Intent:** Join membership function is supported -> Try joining membership / cancelling mid-flow
- **LG Pass Criteria:** Able to join membership without error.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok Browser has no user account or membership registration system (local-first browser). External websites may have sign-up forms, which are third-party web pages rather than Nivrok app membership.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Confirm Settings, Home, and Menus contain zero Nivrok sign-up or account registration prompts.
- **Expected Result on TV:** Confirmed N/A: no first-party membership/sign-up exists in Nivrok.
- **What to Observe:** Confirm zero account registration screens in Nivrok.
- **Evidence to Capture:** Screenshot of Settings drawer showing no account/profile section.
- **Notes / Defects:** _Pending live TV QA._

### TC #20 — 1.4.Function / Sign In (`P2`)
- **Applicability:** `Not Applicable` | **Physical TV Verification:** `No (Confirm UI Absence)` | **Current Result:** `N/A`
- **LG Expected Intent:** Sign-in function is supported -> Sign-in with/without 'Stay signed-in', relaunch, TV reboot
- **LG Pass Criteria:** Able to sign in without error and session persistence matches expectation.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok Browser has no first-party user accounts or sign-in screens. (Third-party website logins use standard browser cookies, not Nivrok Seller-account login.)
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Confirm no Nivrok account login or profile sync UI exists anywhere in the app.
- **Expected Result on TV:** Confirmed N/A: no first-party app Sign-In feature exists.
- **What to Observe:** Confirm zero login screens in Nivrok.
- **Evidence to Capture:** Screenshot of Home/Settings confirming no login requirement.
- **Notes / Defects:** _Pending live TV QA._

### TC #21 — 1.4.Function / Sign Out (`P2`)
- **Applicability:** `Not Applicable` | **Physical TV Verification:** `No (Confirm UI Absence)` | **Current Result:** `N/A`
- **LG Expected Intent:** Sign-in function is supported -> Execute app -> Sign in -> Sign Out
- **LG Pass Criteria:** Able to sign out properly.
- **Why Applicable / N/A (Codebase Mapping):** Directly tied to TC #20 (`Sign-in function is supported`). Nivrok has no first-party user accounts or Sign Out option.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Confirm no Sign Out control exists in Nivrok UI.
- **Expected Result on TV:** Confirmed N/A: depends on #19/#20.
- **What to Observe:** Confirm zero Sign Out UI.
- **Evidence to Capture:** N/A (covered with #20).
- **Notes / Defects:** _Pending live TV QA._

### TC #22 — 1.4.Function / Search (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Search function is supported -> Select search window -> Enter clear/unclear word, non-supported language, autocomplete
- **LG Pass Criteria:** Search results appear properly on screen.
- **Why Applicable / N/A (Codebase Mapping):** Search bar on `HomeStartPage.tsx` and `#nivrok-omnibox` (`TopBar.tsx`) route queries through `resolveOmniboxInput()` to DuckDuckGo HTML, Brave Search, Startpage, or Google (`urlResolver.ts`), with local `buildOmniboxSuggestions` autocomplete.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Search clear query (`lg webos`), unclear/gibberish query (`asdfqwer1234`), and non-English characters.
  - 2. Switch search engine across DuckDuckGo, Brave Search, Startpage, and Google.
  - 3. Verify autocomplete dropdown for partial URLs/bookmarks/history (when Save History enabled).
- **Expected Result on TV:** All 4 search engines return results (note: Brave/Google may show bot-check banners via proxy as flagged by `tvVerifies`), autocomplete updates cleanly, and unclear queries don't crash.
- **What to Observe:** Search submission reliability across all 4 engines and autocomplete dropdown navigation.
- **Evidence to Capture:** Photos of search results on DuckDuckGo & Google, plus omnibox autocomplete dropdown.
- **Notes / Defects:** _Pending live TV QA._

### TC #23 — 1.4.Function / Adult authentication (`P2`)
- **Applicability:** `Not Applicable` | **Physical TV Verification:** `No (Confirm UI Absence)` | **Current Result:** `N/A`
- **LG Expected Intent:** Adult contents are included -> Access adult content -> Check adult authentication process
- **LG Pass Criteria:** Adult verification process is included if app distributes adult content.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok Browser is a general-purpose web browser and does not host, bundle, curate, or distribute adult content. (See Known Risks regarding LG review questions on parental controls/SafeSearch.)
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Verify default bookmarks (YouTube, Google News, Cricbuzz, Twitch, Weather, Speed Test) and bundled UI contain zero adult content.
- **Expected Result on TV:** Confirmed N/A: Nivrok includes no adult content.
- **What to Observe:** Verify clean default bookmarks and UI.
- **Evidence to Capture:** Screenshot of Home screen default shortcuts.
- **Notes / Defects:** _Pending live TV QA._

### TC #24 — 1.4.Function / Payment (`P2`)
- **Applicability:** `Not Applicable` | **Physical TV Verification:** `No (Confirm UI Absence)` | **Current Result:** `N/A`
- **LG Expected Intent:** In-app purchase function is included -> Execute app -> Purchase content
- **LG Pass Criteria:** Content payment works properly.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok Browser is 100% free software with zero in-app purchases, subscriptions, paywalls, or LG Billing SDK integration.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Confirm no paid tiers, checkout screens, or billing prompts exist in Nivrok.
- **Expected Result on TV:** Confirmed N/A: no in-app purchase exists.
- **What to Observe:** Confirm zero payment UI.
- **Evidence to Capture:** N/A.
- **Notes / Defects:** _Pending live TV QA._

### TC #25 — 1.4.Function / Payment (`P2`)
- **Applicability:** `Not Applicable` | **Physical TV Verification:** `No (Confirm UI Absence)` | **Current Result:** `N/A`
- **LG Expected Intent:** In-app purchase function is included -> Check payment method, make payment, verify purchased list & playback
- **LG Pass Criteria:** Payment succeeds and purchased content appears and plays properly.
- **Why Applicable / N/A (Codebase Mapping):** Directly tied to TC #24; no purchase flow, My Page purchases list, or paid media exists in Nivrok.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Confirm no purchase history / My Page billing UI exists in Nivrok.
- **Expected Result on TV:** Confirmed N/A: no in-app purchase exists.
- **What to Observe:** Confirm zero billing UI.
- **Evidence to Capture:** N/A.
- **Notes / Defects:** _Pending live TV QA._

## 5. Remote Control (15 cases)

### TC #26 — 1.5. Remote Control / General Remote Control (`P2`)
- **Applicability:** `Partially Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Requires Verification`
- **LG Expected Intent:** Execute app -> Press general remote control (TR) keys; verify key operations and return state
- **LG Pass Criteria:** App supports general remote control keys cleanly.
- **Why Applicable / N/A (Codebase Mapping):** Test TV (`55UT80506LA`) uses LG Magic Remote (`MMRC`). Standard IR/General remote keys overlap with D-Pad, OK, Back, Home, Exit, Volume; verify if a standard LG IR remote is available.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. If a standard LG IR remote is available, test D-Pad, OK, Back, Home, Exit, and Volume.
  - 2. Otherwise document Magic Remote D-Pad key testing under #31/#33/#34.
- **Expected Result on TV:** Every supported key responds cleanly and returns to expected state.
- **What to Observe:** Availability of physical general IR remote alongside Magic Remote.
- **Evidence to Capture:** Test log noting remote hardware used.
- **Notes / Defects:** _Pending live TV QA._

### TC #27 — 1.5. Remote Control / Magic remote Control (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Navigate and execute functions of app using Magic remote control
- **LG Pass Criteria:** Magic Remote Control is fully supported across the entire app.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok is built for LG Magic Remote: pointer hover/click plus D-Pad navigation (`useDpadNavigation.ts`), Back (`461`), and proxy drag/wheel support (`proxyServer.js`).
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Navigate Home, TopBar, Bookmarks, History, Settings, Shields, Legal modal, and live websites using only the LG Magic Remote.
- **Expected Result on TV:** Every core browser workflow is completable with the Magic Remote without dead ends.
- **What to Observe:** Smooth switching between pointer mode and D-Pad mode.
- **Evidence to Capture:** End-to-end video clip of Magic Remote operation.
- **Notes / Defects:** _Pending live TV QA._

### TC #28 — 1.5. Remote Control / MMRC/Pointer (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Move Magic remote control screen cursor (pointer) in app screen
- **LG Pass Criteria:** Cursor moves properly and tracks Magic Remote movement across app and webpages.
- **Why Applicable / N/A (Codebase Mapping):** Standard webOS Chromium pointer events drive hover and clicks across React UI and `webos-viewport-frame` iframe.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Wave Magic Remote to activate on-screen pointer.
  - 2. Move cursor across Home tiles, TopBar, Settings toggles, and links inside a loaded webpage.
- **Expected Result on TV:** Cursor tracks smoothly with no disappearing cursor, offset mismatch, or blocked hover states.
- **What to Observe:** Pointer responsiveness over scaled `webos-viewport-frame` (`effectiveTvScale`).
- **Evidence to Capture:** Short video of pointer movement over UI and scaled webpage.
- **Notes / Defects:** _Pending live TV QA._

### TC #29 — 1.5. Remote Control / MMRC/OK Key (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Put Magic remote pointer over UI Button -> Press OK Key
- **LG Pass Criteria:** App activates the hovered UI button accurately when OK is pressed.
- **Why Applicable / N/A (Codebase Mapping):** Pointer click dispatches standard `click` events to buttons, links, checkboxes, and switches.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Point cursor at shortcut tiles, Settings switches, Legal tabs, and webpage links.
  - 2. Press OK wheel button.
- **Expected Result on TV:** Target element activates immediately without hitting wrong adjacent controls.
- **What to Observe:** Hit-target accuracy on small TopBar buttons and webpage links.
- **Evidence to Capture:** Video/log of pointer + OK clicks.
- **Notes / Defects:** _Pending live TV QA._

### TC #30 — 1.5. Remote Control / MMRC/Wheel (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Wheel function is supported -> Use Magic remote wheel on Page/List scroll contents (up/down, left/right)
- **LG Pass Criteria:** Magic Remote scroll wheel scrolls pages, drawers, and lists smoothly.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok uses native overflow scrolling on `.legal-doc-scroll`, `.drawer-panel`, and proxied webpages inside `.webos-viewport-frame`.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Roll Magic Remote wheel up/down over `Privacy Policy` modal, `SettingsDrawer`, `HistoryDrawer`, and a long webpage (e.g. Wikipedia/news).
  - 2. Test horizontal scroll if a wide page overflows.
- **Expected Result on TV:** Wheel scrolls smoothly in both Nivrok UI panels and external webpages.
- **What to Observe:** Wheel scroll speed inside proxied iframe vs native drawers.
- **Evidence to Capture:** Short video of Magic Remote wheel scrolling.
- **Notes / Defects:** _Pending live TV QA._

### TC #31 — 1.5. Remote Control / Navigation Key (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Press Navigation Keys (Up/Down/Left/Right) of remote control
- **LG Pass Criteria:** Navigation keys move focus cleanly across controls and scroll containers.
- **Why Applicable / N/A (Codebase Mapping):** `useDpadNavigation.ts` implements spatial `findSpatialNextIndex`, modal focus trapping, `[data-dpad-scroll='true']` scrolling, and `onExitDownToWebContent` handoff into the webpage iframe.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Without using pointer, press D-Pad Up/Down/Left/Right across Home, TopBar, Settings, First-Launch modal, and Legal tabs.
  - 2. Press Down from TopBar onto a loaded webpage.
- **Expected Result on TV:** Focus moves predictably in the pressed direction, stays trapped inside open modals, and hands down into webpage content.
- **What to Observe:** Verify Legal body scrolling back up after hitting bottom, and focus return from iframe to TopBar.
- **Evidence to Capture:** Video of D-Pad-only navigation across all screens.
- **Notes / Defects:** _Pending live TV QA._

### TC #32 — 1.5. Remote Control / Function(Color) Key (`P2`)
- **Applicability:** `Not Applicable` | **Physical TV Verification:** `No (Confirm UI Absence)` | **Current Result:** `N/A`
- **LG Expected Intent:** Execute app -> Press function key (Red/Green/Yellow/Blue color key) of remote control
- **LG Pass Criteria:** Color keys work if mapped to UI buttons.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok UI does not map or display any Red/Green/Yellow/Blue remote color-key buttons (`useDpadNavigation.ts` binds no color keyCodes 403-406).
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Confirm zero color-key OSD badges appear in Nivrok.
  - 2. Press Red/Green/Yellow/Blue keys (if present) during TC #40 to confirm no crash.
- **Expected Result on TV:** Confirmed N/A: no color-key shortcuts defined in Nivrok UI.
- **What to Observe:** Verify unmapped color keys cause no error.
- **Evidence to Capture:** Test log (see #40).
- **Notes / Defects:** _Pending live TV QA._

### TC #33 — 1.5. Remote Control / General/OK Key (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Press OK key of remote control (while D-Pad focused)
- **LG Pass Criteria:** OK key activates the focused UI button or input.
- **Why Applicable / N/A (Codebase Mapping):** Focused HTML `<button>`, `<input>`, and links receive native `Enter` / `OK` click activation when focused via `useDpadNavigation.ts`.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Move focus to a shortcut, TopBar button, toggle switch, and omnibox using D-Pad.
  - 2. Press OK without moving pointer.
- **Expected Result on TV:** Focused item opens/toggles cleanly.
- **What to Observe:** Verify toggle switches in Settings and Consent modal flip reliably on OK.
- **Evidence to Capture:** Video/log of D-Pad + OK activation.
- **Notes / Defects:** _Pending live TV QA._

### TC #34 — 1.5. Remote Control / Support Only MMRC/General/Basic (`P2`)
- **Applicability:** `Partially Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Magic remote control only -> Check HOME, BACK, EXIT, and VOLUME keys work properly
- **LG Pass Criteria:** HOME, BACK, EXIT, and VOLUME keys operate properly.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok supports BOTH Magic Remote pointer AND D-Pad navigation keys (so it is not strictly 'MMRC-only'), and system keys HOME, BACK, EXIT, and VOLUME must work reliably.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Test Volume +/- and Mute while audio/video plays.
  - 2. Test BACK, HOME, and EXIT keys.
- **Expected Result on TV:** Volume overlay adjusts TV sound; BACK, HOME, and EXIT behave per webOS rules.
- **What to Observe:** Confirm no key interception blocks TV Volume/Mute/HOME/EXIT.
- **Evidence to Capture:** Test log of all 4 basic keys.
- **Notes / Defects:** _Pending live TV QA._

### TC #35 — 1.5. Remote Control / Support Only MMRC/General/Non Basic (`P2`)
- **Applicability:** `Partially Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Magic remote control only -> Check keys other than POWER, HOME, BACK, EXIT, VOLUME
- **LG Pass Criteria:** Non-basic keys operate appropriately (or do not cause failures if unsupported).
- **Why Applicable / N/A (Codebase Mapping):** Applies partially because LG's Developer Guide says non-basic keys apply to MMRC-only restrictions; Nivrok intentionally supports D-Pad and OK keys in addition to MMRC.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Test D-Pad, OK, Number keys, Play/Pause (if on remote), and Channel/Guide keys.
- **Expected Result on TV:** D-Pad/OK navigate; unsupported keys cause no hang, crash, or broken UI state.
- **What to Observe:** Check clean handling of unmapped remote keys.
- **Evidence to Capture:** Test log.
- **Notes / Defects:** _Pending live TV QA._

### TC #36 — 1.5. Remote Control / HOME Key (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Press HOME key of remote control
- **LG Pass Criteria:** webOS Home Launcher Bar appears properly.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok does not override the TV system `HOME` key; `visibilitychange` and `webOSRelaunch` hooks in `nativeBridge.ts` re-check proxy health when returning to the app.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Browse a website in Nivrok.
  - 2. Press `HOME` key on Magic Remote.
  - 3. Re-select Nivrok from Home Launcher / Recent List.
- **Expected Result on TV:** webOS Home Launcher Bar opens smoothly; returning to Nivrok resumes cleanly and restarts proxy if needed.
- **What to Observe:** No black screen or dead proxy upon resuming from Home.
- **Evidence to Capture:** Video of HOME key press and resume.
- **Notes / Defects:** _Pending live TV QA._

### TC #37 — 1.5. Remote Control / BACK Key (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Press BACK key [CASE1 Main screen -> BACK] [CASE2 Depth -> BACK]
- **LG Pass Criteria:** BACK moves one layer/page back accurately and exits/returns to TV when on Main screen.
- **Why Applicable / N/A (Codebase Mapping):** `appinfo.json` sets `disableBackHistoryAPI: true`. `handleBackKey()` in `App.tsx` walks back through modals/fullscreen/menus/drawers/findbar/web history, then calls `PalmSystem.platformBack()` on `nivrok://home`.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Open stacked Privacy Policy over Consent -> press BACK -> returns to Consent.
  - 2. Open Settings -> press BACK -> closes Settings.
  - 3. Browse 2 webpages -> press BACK -> goes back 1 page at a time to Home.
  - 4. Press BACK on `nivrok://home`.
- **Expected Result on TV:** Every press steps back exactly one layer; pressing BACK on `nivrok://home` yields cleanly to webOS launcher/previous app.
- **What to Observe:** Verify single-step history back (no double-back) and clean exit from Home.
- **Evidence to Capture:** Video of layered BACK key navigation.
- **Notes / Defects:** _Pending live TV QA._

### TC #38 — 1.5. Remote Control / EXIT Key (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Press EXIT key of remote control
- **LG Pass Criteria:** App terminates properly and switches to Live TV.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok does not block the webOS system `EXIT` key; `service.js` idles out cleanly after 10 minutes or restarts cleanly on next launch.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. While browsing or playing web video in Nivrok, press `EXIT` key on remote (or long-press `BACK` if 55UT80506LA remote lacks dedicated `EXIT`).
  - 2. Relaunch Nivrok afterwards.
- **Expected Result on TV:** TV switches cleanly to Live TV / previous input and Nivrok relaunches normally without crash state.
- **What to Observe:** Note physical button layout on 55UT80506LA Magic Remote (dedicated EXIT vs long-press BACK).
- **Evidence to Capture:** Test log + photo of remote button used.
- **Notes / Defects:** _Pending live TV QA._

### TC #39 — 1.5. Remote Control / LIVE Key (`P2`)
- **Applicability:** `Partially Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** NetCast4.5/webOS1.0 Remote control has LIVE key -> Press LIVE key
- **LG Pass Criteria:** App moves properly to Live TV.
- **Why Applicable / N/A (Codebase Mapping):** LG checklist notes LIVE key for NetCast 4.5/webOS 1.0 remotes; if the 55UT80506LA remote or quick input switches to Live TV, Nivrok must yield cleanly without hanging.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Check whether the test remote has a LIVE / TV key.
  - 2. If present, press it during browsing and confirm clean switch to Live TV and clean relaunch.
- **Expected Result on TV:** Switches to Live TV cleanly (or N/A hardware note if remote has no LIVE key).
- **What to Observe:** Physical remote key presence.
- **Evidence to Capture:** Test log.
- **Notes / Defects:** _Pending live TV QA._

### TC #40 — 1.5. Remote Control / Other Key (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Execute app -> Press number keys or other unsupported remote keys
- **LG Pass Criteria:** App continues working properly without errors when unsupported keys are pressed.
- **Why Applicable / N/A (Codebase Mapping):** `useDpadNavigation.ts` ignores unmapped `keydown` events when outside editable inputs.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. On `nivrok://home` and inside a loaded webpage, press Number keys (`0-9`), Guide, Info, Subtitles, and Color keys.
- **Expected Result on TV:** No errors, freezes, unintended navigation jumps, or dialog crashes occur.
- **What to Observe:** Clean no-op behavior on unmapped keys (and digit entry when inside `<input>`).
- **Evidence to Capture:** Test log.
- **Notes / Defects:** _Pending live TV QA._

## 6. Language (1 cases)

### TC #41 — 1.6. Language / Change Language (`P2`)
- **Applicability:** `Not Applicable` | **Physical TV Verification:** `No (Confirm UI Absence)` | **Current Result:** `N/A`
- **LG Expected Intent:** "Change language settings" function is included in app -> Change language settings
- **LG Pass Criteria:** App language changes properly.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok ships an English-only UI and includes no in-app language selection setting (`SettingsDrawer.tsx`). (`proxyServer.js` forwards TV `Accept-Language` to external websites.)
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Confirm `SettingsDrawer.tsx` exposes no language selector.
  - 2. Optionally verify changing TV system language does not break Nivrok English UI.
- **Expected Result on TV:** Confirmed N/A: in-app language switching is not included in Nivrok.
- **What to Observe:** Confirm absence of language switcher.
- **Evidence to Capture:** Screenshot of Settings drawer.
- **Notes / Defects:** _Pending live TV QA._

## 7. Sound (1 cases)

### TC #42 — 1.7. Sound / Sound (`P2`)
- **Applicability:** `Partially Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Sound is included -> Check BGM/Sound Effect/audio output, no noise, Volume & Mute operation
- **LG Pass Criteria:** Audio plays cleanly without noise; TV Volume and Mute operate properly.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok UI itself has no background music or UI sound effects. However, HTML5 audio/video on visited websites plays through webOS Chromium audio output.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Confirm Nivrok Home/menus emit no unintended audio.
  - 2. Open a webpage with audio/video (e.g. YouTube).
  - 3. Test Volume Up/Down and Mute on Magic Remote.
- **Expected Result on TV:** Audio plays clearly in sync without crackling/noise; Volume +/- and Mute work immediately.
- **What to Observe:** Audio-video sync inside `webos-viewport-frame` and Clean Mute recovery.
- **Evidence to Capture:** Test log / short video clip.
- **Notes / Defects:** _Pending live TV QA._

## 8. Multimedia (10 cases)

### TC #43 — 1.8. Multimedia / Play Contents (`P2`)
- **Applicability:** `Partially Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Requires Verification`
- **LG Expected Intent:** Playback content is included -> Play video across network speeds (512Kbps, 1Mbps, 7Mbps, 17.5Mbps) and IPv6
- **LG Pass Criteria:** Video playback adapts/works properly without constant buffering.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok is a web browser, not a hosted VOD/streaming service. However, users play HTML5/YouTube videos through the browser and `proxyServer.js` (`Range` requests & direct YouTube embed optimization).
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Open an adaptive web video (e.g. YouTube) and play at standard broadband speed.
  - 2. If router QoS / bandwidth throttling and IPv6 are available, test constrained speeds (512Kbps-17.5Mbps) and IPv6.
  - 3. Verify proxy does not hang or stall >10s.
- **Expected Result on TV:** Embedded web videos start promptly, stream via `Range` without stalling, and adapt without proxy deadlock.
- **What to Observe:** Startup latency, buffering behavior, and whether router QoS/IPv6 is available in test network.
- **Evidence to Capture:** Video/log of playback start & seek.
- **Notes / Defects:** _Pending live TV QA._

### TC #44 — 1.8. Multimedia / Play Contents/Full/Original Screen (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Able to change to Full/Original Screen -> Play video -> Toggle Full/Original Screen
- **LG Pass Criteria:** Video switches cleanly between original viewport size and full screen.
- **Why Applicable / N/A (Codebase Mapping):** `App.tsx` + `TopBar.tsx` + `proxyServer.js` implement automatic `nivrok:video-state` detection, showing `Full Screen` in TopBar (`video-fs-chip`) and `Exit Full Screen` button (`video-fs-exit-btn`).
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Open a webpage with HTML5 video (e.g. YouTube) and start playback.
  - 2. Observe `Full Screen` button appear in TopBar.
  - 3. Click `Full Screen`, verify chrome hides.
  - 4. Click `Exit Full Screen` or press `BACK` to restore original browser view.
- **Expected Result on TV:** Video switches smoothly to full 1920x1080 and back to normal browser viewport cleanly.
- **What to Observe:** Visibility of `Full Screen` chip, chrome hiding, and clean exit via both UI button and remote BACK.
- **Evidence to Capture:** Photos of normal view, TopBar Full Screen chip, and active Full Screen mode.
- **Notes / Defects:** _Pending live TV QA._

### TC #45 — 1.8. Multimedia / Play Contents/Playback Control/MMRC (`P2`)
- **Applicability:** `Partially Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Check Play, Pause, Stop, FF, Rewind, Seek controls with UI buttons and Magic Remote
- **LG Pass Criteria:** Playback controls work cleanly via UI buttons and Magic Remote.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok does not implement a proprietary media player API (`Uses developer company's own API` is N/A), but embedded HTML5/YouTube players expose Play/Pause/Seek/Volume UI operated by Magic Remote pointer & D-Pad.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Start a web video (e.g. YouTube).
  - 2. Test Play, Pause, Seek bar scrub, and Next/Previous using Magic Remote pointer and OK/D-Pad.
- **Expected Result on TV:** Web player controls respond cleanly and audio/video remain synchronized.
- **What to Observe:** Whether remote media keys (Play/Pause) also pass through to web `<video>`.
- **Evidence to Capture:** Video/log of Play, Pause, and Seek.
- **Notes / Defects:** _Pending live TV QA._

### TC #46 — 1.8. Multimedia / Play Contents/Replay (`P2`)
- **Applicability:** `Partially Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Complete video playback -> Replay content again
- **LG Pass Criteria:** Video can be replayed cleanly after finishing.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok hosts no series/VOD library; applies when replaying a completed embedded web video inside a visited website.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Play a short web video (e.g. <1 min clip on YouTube) to completion.
  - 2. Click Replay button inside the web player.
- **Expected Result on TV:** Video replays cleanly from 0:00 with audio/video sync and no proxy hang.
- **What to Observe:** Replay behavior without needing full page refresh.
- **Evidence to Capture:** Test log.
- **Notes / Defects:** _Pending live TV QA._

### TC #47 — 1.8. Multimedia / Play Contents/Real Time (`P2`)
- **Applicability:** `Partially Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Real time streaming is included in app content -> Access streaming content
- **LG Pass Criteria:** Real-time streaming plays cleanly without excessive delay.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok has no built-in live TV/streaming channels, though users can visit live web streams (e.g. Twitch, YouTube Live).
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Open `https://www.twitch.tv/` or a YouTube Live stream from shortcuts.
  - 2. Observe playback for 2-3 minutes.
- **Expected Result on TV:** Live web stream plays smoothly with stable audio and no proxy Range-stall.
- **What to Observe:** Stability of HLS/DASH web live streams in TV WebView.
- **Evidence to Capture:** Test log + photo of live stream playback.
- **Notes / Defects:** _Pending live TV QA._

### TC #48 — 1.8. Multimedia / Play Contents/subtitle (`P2`)
- **Applicability:** `Partially Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Subtitles are supported -> Playback subtitle content -> Check display & settings
- **LG Pass Criteria:** Subtitles display properly.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok includes no custom subtitle engine or subtitle styling menu; captions on visited sites (e.g. YouTube CC) are rendered by the site's HTML5/WebVTT player.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Play a YouTube video with Closed Captions (CC).
  - 2. Toggle CC ON inside the web player.
- **Expected Result on TV:** Web player captions render legibly inside both normal and Full Screen views.
- **What to Observe:** No clipping of bottom captions by Full Screen exit button or overscan.
- **Evidence to Capture:** Photo of web captions enabled in Full Screen.
- **Notes / Defects:** _Pending live TV QA._

### TC #49 — 1.8. Multimedia / Play Contents/Play Resume (`P2`)
- **Applicability:** `Not Applicable` | **Physical TV Verification:** `No (Confirm UI Absence)` | **Current Result:** `N/A`
- **LG Expected Intent:** Play resume function is supported -> Play content with history -> Select 'Resume play'
- **LG Pass Criteria:** Resume Play resumes from previous timestamp.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok has no first-party media catalog, watch history timestamps, or 'Resume Play' prompt feature.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Confirm Nivrok browser history stores only visited page URLs/titles/times (`HistoryEntry`), with zero media-timestamp resume controls.
- **Expected Result on TV:** Confirmed N/A: no Play Resume feature exists in Nivrok.
- **What to Observe:** Confirm History drawer shows webpage entries only.
- **Evidence to Capture:** Screenshot of History drawer.
- **Notes / Defects:** _Pending live TV QA._

### TC #50 — 1.8. Multimedia / Contents Resolution (`P2`)
- **Applicability:** `Partially Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Resolution supported by content of app -> Playback SD, HD, FHD, UHD
- **LG Pass Criteria:** Available video resolutions output normally.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok hosts no media files; web video resolution depends on the visited website and LG WebView hardware decoder (`55UT80506LA` supports up to 4K UHD).
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Play a web video (e.g. YouTube) and switch quality across 480p (SD), 720p (HD), 1080p (FHD), and 2160p (UHD if offered).
- **Expected Result on TV:** Video renders cleanly without green screen, freeze, or severe frame drops.
- **What to Observe:** Maximum selectable web resolution and decoder stability.
- **Evidence to Capture:** Test log noting resolutions tested.
- **Notes / Defects:** _Pending live TV QA._

### TC #51 — 1.8. Multimedia / Contents Codec (`P2`)
- **Applicability:** `Partially Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Video/Audio codecs supported by content of app -> Playback all supported codecs
- **LG Pass Criteria:** Supported codecs play back normally.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok embeds no custom media codec library; it relies strictly on webOS Chromium's platform media codecs (H.264, VP9, AV1, AAC, Opus) and passes media bytes transparently in `proxyServer.js`.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Play standard web HTML5 MP4/H.264 and WebM/VP9 videos (e.g. YouTube + direct HTML5 `<video>` page).
- **Expected Result on TV:** Standard browser-supported HTML5 video/audio codecs play cleanly.
- **What to Observe:** Any codec errors on embedded `<video>` tags.
- **Evidence to Capture:** Test log.
- **Notes / Defects:** _Pending live TV QA._

### TC #52 — 1.8. Multimedia / Contents DRM (`P2`)
- **Applicability:** `Partially Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Requires Verification`
- **LG Expected Intent:** DRM method supported by paid content of app -> Playback DRM-paid content (PlayReady, Widevine, Marlin, etc.)
- **LG Pass Criteria:** DRM-paid content plays normally.
- **Why Applicable / N/A (Codebase Mapping):** Nivrok is free and distributes zero DRM-paid content. `App.tsx` sets `allow='... encrypted-media ...'` on the iframe, BUT proxied sites load from `http://127.0.0.1` (HTTP loopback), which can restrict EME/Widevine DRM on third-party paid streaming sites (`Known Risk`).
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Verify Nivrok has zero paid DRM streams of its own.
  - 2. Optionally test a DRM web check (e.g. EME diagnostic page or direct-embed origin) and document exact behavior.
- **Expected Result on TV:** If tested on third-party DRM sites, note honestly whether `http://127.0.0.1` proxy origin blocks EME (`Requires Verification` / document clearly for LG).
- **What to Observe:** EME/Widevine availability in webOS iframe vs direct HTTPS.
- **Evidence to Capture:** Test log / EME status note.
- **Notes / Defects:** _Pending live TV QA._

## 9. Factory Reset (1 cases)

### TC #53 — 1.9. Factory Reset / Factory Reset (`P2`)
- **Applicability:** `Applicable` | **Physical TV Verification:** `Yes` | **Current Result:** `Pending`
- **LG Expected Intent:** Reset device to factory settings -> Execute app -> Playback contents
- **LG Pass Criteria:** App installs/executes properly on factory-clean TV state.
- **Why Applicable / N/A (Codebase Mapping):** Fresh TV state means empty `localStorage`. On first start, `FirstLaunchConsentModal` (`2026-11-28-v1`) must appear, default bookmarks must seed, and proxy service must start cleanly.
- **Steps on LG TV (`55UT80506LA`):**
  - 1. Perform TV Factory Reset (if authorized on test TV) OR execute clean uninstall + `ares-install` fresh install + reboot TV to simulate clean storage.
  - 2. Launch Nivrok, complete First-Launch Privacy Notice, and browse.
- **Expected Result on TV:** Clean first-launch disclosure displays, consent saves, default shortcuts appear, and browsing/video work cleanly.
- **What to Observe:** Note in tracker whether full TV Factory Reset or clean app uninstall/reinstall was performed.
- **Evidence to Capture:** Photos of clean first-launch flow after reset/clean install.
- **Notes / Defects:** _Pending live TV QA._
