# UI Screens & Usability

The **UI Screens** workspace (`/ui-screens`) connects visual screen captures (`ScreenCapture`) to SysML v2 `UIElement` hierarchies, controls, requirements, and human-factors use scenarios (IEC 62366-1).

## Reading Screens Across Systems

- **System & Software Switcher:** Use the sidebar **System** dropdown to switch between every system and software unit that defines UI screens, regardless of which workspace is active in the top bar.
- **Callouts & Regions:** Each screen renders its cropped capture with numbered callout overlays. Click any callout or sidebar region to inspect its description, `NavigatesTo` links, and traced requirements/functions.

## Authoring & Automatic Region Detection

Click **Edit screen** (or **+ Add screen**) to enter the screen editor:

1. **Upload or Attach Capture:** Upload PNG, JPEG, or WebP screen captures into `assets/captures/` and link them via `CapturesScreen`.
2. **Detect Regions:** Run automatic boundary detection on the capture to propose nested UI regions, then accept or reject individual boxes—or use **Accept All** / **Reject All** in one step.
3. **Draw Manually & Trace:** Draw bounding boxes directly on the screen and link each `UIElement` control to its `Requirement`, `SystemFunction`, or `UserAction`.
