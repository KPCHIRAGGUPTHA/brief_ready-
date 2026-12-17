# Screen-reader pass: NVDA + Chrome (about 15 minutes)

**Setup**
- Install NVDA (free, nvaccess.org) and start it. The NVDA key is **Insert**.
- In Chrome, open https://brief-ready-three.vercel.app/ in a fresh Incognito window.
- If speech is too fast, press **Insert + Ctrl + Down arrow** to slow it down.

**Useful keys**
- **H** / **Shift + H**: next or previous heading.
- **Tab**: next control.
- **Arrow keys**: read or move.
- **Insert + Space**: switch between browse and focus mode. NVDA usually switches by itself when you Tab into a text box.
- **Insert + F7**: list of headings, links and controls.

For each step, write **OK** or what you actually heard in the Result column. Any wording is fine, as long as the meaning comes across.

| # | Do this | You should hear (roughly) | Result |
|---|---|---|---|
| 1 | Load the page and wait | The page title "BriefReady: an honest brief…", then the main heading. If the intro animation plays, press any key to skip it | |
| 1b | **Tab** to the round switch at the top right and press **Space** | "Dark theme, switch, on". After Space: "off", and the page turns light. Press Space again to go back | |
| 2 | Press **H** a few times | Headings in order, including "Project request" | |
| 3 | **Tab** to the big text box | "Paste one project request…, edit, multi line", plus the help text | |
| 4 | **Tab** on to the Offline checkbox | "Offline, checkbox, not checked", plus "(no AI, nothing leaves this browser)" | |
| 5 | **Tab** to the sample buttons and press **Enter** on "Bakery website (chat)" | The button name. The text box is now filled | |
| 6 | **Tab** to "Analyse request" and press **Enter** | A progress message such as "Checking wording…", then focus lands on the "Review: …" heading and it is read out | |
| 7 | Press **H** through the review | Group headings such as "Confirmed (n)", "Unclear (n)", "Missing (n)". Each row reads its status **as a word**, not as a colour | |
| 8 | **Tab** to the tab list and use **Left/Right arrows** | "Brief, tab, selected, 2 of 5" or similar. Each arrow press moves and announces the next tab | |
| 9 | On the **Brief** tab, **Tab** into a field | The field's name, for example "Deadline, edit". Not the whole text inside it | |
| 10 | Find "Copy …" and press **Enter** | "Copied" | |
| 11 | Find "Paste client reply" and press **Enter** | "expanded". Focus goes into the reply box, "Client reply, edit" | |
| 12 | Find "Use the sample client reply", press **Enter**, then "Update the brief" | A progress message, then a "What changed in v2" heading with the changed points read as text | |
| 13 | Find "Lock as agreed" and press **Enter**, then "Use a sample client message", then "Check against the brief" | A progress message, then a result heading and groups such as "New scope" and "Conflict", each as text | |
| 14 | Go back to the empty input ("New request"), leave it empty, and press "Analyse request" | An error is read out **straight away**, without moving focus: "Paste a project request first…" | |
| 15 | Anything confusing, silent or read twice? | Free text | |

**When you're done:** send me the Result column, plus your NVDA version (**Insert + N → Help → About**). I'll fix anything that failed and record the pass in `ACCESSIBILITY.md`.
