<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#6D28D9"><svg viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg></span><h1>UI Screens <span class="memo-route-pill">/ui-screens</span></h1></div>

**UI Screens** connects visual screen captures (`ScreenCapture`) to SysML v2 `UIElement` trees, controls, navigation flows (`NavigatesTo`), requirements, and IEC 62366-1 human-factors scenarios.

## How It Works

1. **All-systems discovery:** Even when the top-bar workspace is set to a System of Systems, **UI Screens** discovers every system's screens and provides a sidebar **System / Software** picker to switch between them.
2. **Interactive callout reader:** Each screen renders its cropped image with numbered region overlays. Clicking a callout or sidebar region displays its description, form kind (`button`, `field`, `panel`, `textMessage`), navigation targets, and traced requirements/functions.
3. **Screen editor & automatic region detection:** Click **Edit screen** (or **+ Add screen**) to:
   - Upload PNG, JPEG, or WebP captures into `assets/captures/` linked via `CapturesScreen`.
   - Run **Detect regions** to propose nested rectangular regions, then confirm or reject boxes individually or via **Accept All** / **Reject All**.
   - Draw manual bounding boxes and trace each control directly to requirements or functions.
