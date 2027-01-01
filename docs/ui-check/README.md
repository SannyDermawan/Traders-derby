# Design check

Left: the approved design. Right: https://traders-derby.vercel.app on 1 January 2027, in simulation mode, in a real Chromium browser.

| Size | Landing | App |
| --- | --- | --- |
| 1536 | [landing](1536-landing.jpg) | [contests](1536-contests.jpg) |
| 1440 | not compared | [contests](1440-contests.jpg), [create](1440-create.jpg) |
| 1366 | [landing](1366-landing.jpg) | [create](1366-create.jpg) |
| 390 | [landing](390-landing.jpg) | [contests](390-contests.jpg) |

Differences we found and why:

- **Bar on top of the app:** the design has "Design preview" there. The site shows "Simulation, not on the blockchain" in that place, in orange, only while it is a simulation. It stays visible on phones.
- **Hero picture:** it is an animation, so the two sides show different moments.
- **Backdrop:** the test browser has no WebGL. The site then draws the same backdrop as a still picture. With WebGL it moves, as in the design. We did not photograph the moving version.
- **Font weight:** small text looks slightly thinner in our pictures. The font files are the same. The design was photographed on another system.
- **390:** taken in a 390-pixel frame on a desktop browser ([`/phone.html`](../../public/phone.html)), not on a phone.
- **Scrollbar:** our pictures include the browser's scrollbar on the right.

Problems this check found, now fixed: the landing page could be pushed sideways, and the hero art lay on top of the menu links.

Other screens (dialogs, trading, result, payout) were opened and used in the same browser at 1536. They have no side-by-side picture here.
