# Panda Notch

![Interface preview](docs/images/preview.jpg)

A small macOS companion that keeps tasks, focus time, and calendar reminders close at hand, with a panda named Bubu living beside the camera notch.

Designed and built by [Vansita Addanki](https://vansita.design).

## The idea

Useful reminders disappear when they live in another tab. Panda brings the next event, today's tasks, and gentle breaks into a compact panel that can expand when needed.

## What works

- Tasks with a daily checklist and a panel that grows with the list.
- A focus timer, short and long breaks, and optional sound.
- Calendar access through macOS EventKit, requested explicitly by the app.
- Ideas, saved links and files, and configurable reminders.
- A native macOS shell with a React interface and animated interactions.

## Try the interface

With Node.js 22 and pnpm installed:

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm exec tsc
pnpm build
python3 -m http.server 47824 --directory dist
```

Open http://localhost:47824. The browser preview uses sample events; native calendar and notch placement require the macOS app.

## Build the macOS app

On an Apple Silicon Mac running macOS 14 or later, with Xcode Command Line Tools installed, build the frontend above and then run:

```sh
zsh scripts/package.sh
```

The script creates `Panda.app` next to the repository folder. This is a development build with an ad-hoc signature, not a notarized public release. Source is provided so the app can be inspected and built locally.

## Structure

- `src/`: React interface, interaction components, and state model.
- `native/`: Swift AppKit/WebKit shell and EventKit calendar bridge.
- `tests/`: state, task-progress, and motion checks.
- `assets/audio/`: interface sounds.
- `assets/menu/`: the local Figma artwork used by the Menu cards.
- `scripts/`: frontend and native build tooling.

No personal tasks, calendar exports, or saved application data are included. See `THIRD-PARTY-NOTICES.md` and `licenses/` for dependency and component credits.

## Everyday tools

### Menu
Panda starts at **Menu** on first use, with cards for **To-Do**, **Tracker**, **Focus**, **All links**, **Ideas**, and **Reminders**. It remembers the last feature you used and returns there when reopened, including after relaunching the app. Settings preserves that destination. Scroll the Menu sideways to reach every card, or use Tab and the arrow keys. Cards are 200 pixels square at Retina resolution, with proportionally scaled artwork, icons, and labels. Overflow edges fade softly. While hovered, each card has its own continuous motion: drifting task glows, a pronounced breathing Focus glow, a left-to-right wave through the link bars at their original brightness, a softly pulsing Ideas heart, and three staggered reminder ripples. Leaving settles the artwork over one second; reminder wavefronts continue fading outward instead of shrinking backward, then stop. Keyboard input, reduced-motion preferences, or dismissal stop decorative motion. Tabs appear after entering a feature and remain available when returning to Menu.

A divider separates the Menu cards from one compact gray Upcoming card. It shows up to two evenly spaced events, with the first highlighted and the second muted gray. An event already underway is labeled Now. When today has no remaining events, the card uses the next event's day. Clicking an event opens Mac Calendar; no card is shown when there are no remaining events.

To-Do, Tracker, All links, Ideas, and Reminders fit their content when opened, up to the available screen height. Longer content scrolls. Manually resizing the current view keeps that height until the next view entry; the saved width remains available.

Inner selectors use a quiet underline instead of filled tabs: **Today / This Month** and **Work / Short break / Long break** share the same faint divider, muted labels, and thin active underline. Main navigation retains its raised slot style.

### To-Do
**To-Do → Today** opens the day’s calendar. Drag over an empty time range, then name the task. The calendar uses a 12-hour clock and 15-minute intervals. Drag a saved block to move it, or drag its bottom edge to change its duration. Select a block to edit its details or mark its task complete. Panda uses the selected writable Mac calendar when connected and saves local time blocks when Calendar is off.

The checkbox button switches to the task list. Scheduled times appear beside task names, and unfinished work carries forward as the same task. Today’s calendar starts with today’s schedule. A carried task’s previous time stays on its original date until you schedule it again. Completed tasks leave the daily list at rollover and count toward **This Month**, which shows daily completion rings.

Completed tasks have solid green checkboxes with white ticks. Finishing the last unfinished task gives a brief green celebration and an **All done for today** confirmation with Undo. Reduced Motion shows a still highlight.

Select a task and press Delete or Backspace to remove it and its owned calendar event. Selecting a calendar block and pressing Delete or Backspace clears the time and keeps the task. Both actions offer Undo. Confirmation bubbles and calendar reminders appear separately below the notch.

### Tracker
Tracker sits immediately after To-Do. Job applications starts with fifteen empty boxes per local day. Each green check counts as one application; unchecking corrects it. The right-aligned count reads `0/15` through `15/15`. Previous/Next arrows browse past dates, and clicking the date returns to Today. Today follows local midnight; a selected past date stays selected. History shows a month of progress for the selected habit. Choose a day to open its daily log.

Add tracker lets you choose Count for checkboxes or Duration for a daily goal in minutes. Type your minutes for the day or drag the slider toward your goal. Each habit keeps its own target; existing application checks and the fifteen-box job target stay intact. Hover or keyboard focus reveals rename and remove controls; removing a tracker offers Undo with its history intact. Arrow keys move between its boxes and Space toggles one. Tracker rows fit the notch width, wrapping boxes only on narrow layouts; long lists scroll at the display limit. Checks and minutes save on this Mac and travel in JSON backups. Old saves receive Job applications once; an explicitly empty list remains empty.

### Focus
The **Focus** tab uses a recessed circular dial with **Work**, **Short break**, and **Long break** modes. Idle duration fields show Hours:Minutes with H/M labels: drag a digit up or down, click to type, scroll the continuous number reel, or use the arrow keys. Dragging previews the reel and saves on release; Escape cancels. A boxed five-minute stepper rolls through the intermediate values, with the Start button below. Durations remain between one minute and two hours. Running and paused sessions show Minutes:Seconds; the colored gradient fills the elapsed sector along with the edge progress. Pause/Resume and Reset preserve existing sessions, and idle entry defaults to Work. Reduced motion keeps the picker transitions still.

### All links
**All links** stores web links and file copies in a grid. Click a card to copy it. A brief glow and a checkmark confirm the copy. Click the arrow to open the link or file. Right-click a card to remove it and use Undo to bring it back. Panda uses recognizable icons for common sites and a consistent icon for each other domain.

Add a file with the Mac file picker. Drag its card into a compatible app or copy and paste it into Finder. Files stay in `Application Support/Panda/Pins` and are limited to 50 MB each. Panda holds up to 200 pins. JSON exports contain pin metadata, so include the Pins folder in a full backup.

### Ideas
Ideas opens the current note as a clean writing canvas with an editable title. Drafts and existing-note edits save locally as you type. **All notes** shows a four-column grid of note cards with only the title and saved date; **Back** returns to the current note. Opening the grid saves a nonempty draft into the collection, and **New note** starts another canvas. Existing untitled notes use their first line as the card title without rewriting their content. Deleting a note offers Undo in the detached confirmation bubble.

### Copy text from screen
Choose **Menu → Screenshot Image**, or the menu-bar paw → **Copy text from screen…**. Drag a rectangle around the text; Escape cancels. Panda invokes macOS interactive screenshot selection directly, without the redundant full-screen permission preflight that could reject an enabled permission. macOS still controls capture access. Apple Vision recognizes the selected text locally and copies it for Command-V. No account or upload is involved; the temporary image is deleted after processing. Cancel leaves the clipboard unchanged. No window-sharing picker, continuous recording, or capture history is used.

The resting notch uses a smaller camera-aware width with just the panda and menu; a running timer retains its countdown. Opening Panda restores the saved workspace width. Pull the bottom grip to detach the panel. Drag the detached window’s title bar toward the top-center notch and release to merge it back. The red close button returns it to the compact notch.
