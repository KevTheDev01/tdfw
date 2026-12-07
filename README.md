# TDFW

**Torn Down For What.** A desktop app for [Torn](https://www.torn.com).

Unofficial fan-made tool. Not affiliated with, endorsed by or sponsored by Torn.

## Status

Early release. Alerts, bars and timers come live from the Torn API using your own Limited key. Loading torn.com inside the app was checked with Torn staff before release. API use stays well under Torn's limit of 100 requests a minute.

## What is in here

| Folder | What it is |
| --- | --- |
| `apps/desktop` | The Windows app: tray, alerts, reminders, settings, account sign-in |
| `packages/shared` | Types and constants, including the app name |

The account server (sign-in, premium, user count) is a separate, private project and is not part of this repo.

## What it does

- **Torn in its own window.** Torn's real site in a sealed view. Bookmarks bar with a star to save any page, back, forward and reload, and zoom that fits Torn to small windows.
- **Live alerts from the Torn API.** Energy, nerve and happy full, cooldowns over, landed, out of hospital or jail, chain about to drop, education finished, bank investment done, too much cash on hand. Windows notifications with sounds, quiet hours, and a catch-up summary when you open the app.
- **Status bar.** Your bars, cooldowns, flight and chain timers, TCT clock and connection status, always visible.
- **Reminders** on set days, every few hours, or when the app opens, with conditions like only when energy is full, and a Torn page that opens when you click them.
- **Notes and a daily checklist** beside the game. The checklist resets at 00:00 TCT.
- **Ctrl+K** jumps to any Torn page, bookmark or setting.
- **Taskbar jump list** for Gym, Crimes, Items, Travel and Faction, and the taskbar flashes when an alert arrives while the window is in the background.
- **First-run setup** that walks through the key, which alerts to show and how they behave.

Live data asks Torn for `profile, bars, cooldowns, travel, money, education` with a Limited Access key, and labels each request `TDFW` in the key's log. Torn errors that mean the key is no longer usable (2, 10, 13, 18) remove it from this PC, as Torn's API terms ask.

## Run it

You need Node 22 or newer.

```
npm install
npm run dev:desktop
```

Without an API key the bars stay empty. Practice data is off by default. To see made-up stats, sped up 20 times, set `TDFW_PRACTICE` to `regular`, or to `newbie` to see a brand new player:

```
TDFW_PRACTICE=regular npm run dev:desktop
```

## Check it

```
npm run typecheck
npm test
npm run build
```

## Rules this app follows

- Alerts come only from the Torn API, never from the game window.
- The game window is Torn's own site in a sealed session. The app injects no scripts into it and reads nothing from it, so it never sees what you type there, your password included.
- The game window only loads https pages on torn.com. Other links open in your normal browser. Downloads are refused, and so is every permission request except copying to the clipboard.
- It never asks for, reads or stores a Torn password.
- API keys are encrypted on the player's PC and only ever sent to api.torn.com.
- It does nothing in the game on the player's behalf.
- One Torn account per player.
- It never needs a Full Access API key.
- Wherever it asks for a key, it shows the usage table Torn's API terms require.
- It asks the TDFW server for announcements and update notes. That request carries no key, no Torn data and nothing that identifies the player. Pressing OK on an announcement adds one to a total.
- The account server address is fixed when the app is built, from `MAIN_VITE_SERVER_URL`. Without it the app looks for a server on this PC.

## Premium

Paid in Xanax, in game. A player sends Xanax with their link code in the message, and the account server adds 15 days per Xanax. Premium features live on that server, so the code here is the whole app.

Xanax stays in the game. Hosting is paid for by the developer.

## Licence

Copyright (C) 2026 hexly (KevTheDev01)

TDFW is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License, version 3, as published by the Free Software Foundation. It comes with no warranty. The full text is in `LICENSE`.

## Credits

Alert sounds are from [Notifications](https://github.com/akx/Notifications) by akx, used under CC0. Volumes are levelled, and the alarm and the three-times beeper are single sounds from the pack repeated.

## Naming

The display name lives in one place: `APP` in `packages/shared/src/index.ts`.

## Code signing

Windows releases will use free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org), once the application is approved. See [CODE_SIGNING.md](CODE_SIGNING.md).
