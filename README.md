# Huss Huss

Run these commands from this folder using Node.js 22.12 or newer.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open the local address printed in the terminal in Chrome or Edge. Select **Start camera** and allow camera access. Hold either open hand with its fingers together, pointing diagonally up. When it counts, make the pose with your other hand. Each count plays `huss.MP3` once, increments the counter, and shows an animated overlay. **Reset count** clears the total and lets either hand start again. **Stop camera** releases the webcam and keeps the total and whose turn it is.

Camera frames stay in the browser. The app serves the sound, model, and tracking runtime from the same local address.

After the first huss, the opposite hand scores on the first camera frame that recognizes its pose. Lower a hand or leave the pose before using it again.

Raise both hands with all ten fingers spread to start a 3–2–1 countdown, then play a 30-second round. You can lower your hands as soon as the countdown starts. Your free-play score stays separate, and the round shows combo effects at 5, 10, 20, and every additional 10 husses. To replay, lower at least one hand and show all ten fingers again.

Run `npm.cmd test` for the gesture tests and `npm.cmd run build` to build the app.
