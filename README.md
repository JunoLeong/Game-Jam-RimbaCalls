# Rimba Calls: Defender of Sarawak's Rainforest

![Rimba Calls Cover](cover.png)

> **[Xsolla Game Jam (28–29 Nov 2026)](https://www.gamepix.com/jams/xsolla-game-jam-28-nov)**  
> *Theme: Malaysian & Bornean Cultural & Ecological Heritage*  
> **Tech Stack:** Three.js (WebGL), HTML5 Canvas 2D, Procedural Web Audio API, Vite, GamePix SDK  
> **AI Assistance:** Developed with assistance from the organizer-provided Claude model

[![Xsolla Game Jam](https://img.shields.io/badge/Jam-Xsolla%20Game%20Jam%202026-orange?style=flat-square)](https://www.gamepix.com/jams/xsolla-game-jam-28-nov)
[![GamePix Ready](https://img.shields.io/badge/Platform-GamePix%20Ready-blue?style=flat-square)](https://www.gamepix.com/jams/xsolla-game-jam-28-nov)
[![AI Assisted](https://img.shields.io/badge/AI%20Assisted-Claude%20(Organizer%20Model)-blueviolet?style=flat-square)](https://www.gamepix.com/jams/xsolla-game-jam-28-nov)
[![Three.js](https://img.shields.io/badge/3D%20Engine-Three.js%20r187-black?style=flat-square&logo=three.js)](https://threejs.org/)
[![Audio](https://img.shields.io/badge/Audio-Procedural%20Web%20Audio-green?style=flat-square)](#pure-procedural-web-audio)
[![License](https://img.shields.io/badge/License-MIT-lightgrey?style=flat-square)](LICENSE)

---

## 🌿 About The Game

**Rimba Calls** is a high-octane 2D/3D action-drawing web game set deep within the ancient, mist-shrouded rainforests of Sarawak, Borneo. 

The ruthless lumber baron **Bos Tebang** and his illegal logging syndicate have encroached upon the sacred forest with axes, chainsaws, fire-burners, and heavy excavators. Guided by senior forest ranger **Kak Ranger**, you step into the boots of **Adi'**, an apprentice ranger gifted with ancient ancestral magic. By sketching the sacred spirit sigils of Borneo’s iconic wildlife and flora onto an enchanted parchment canvas, you channel nature's wrath to repel the loggers and restore balance to the wild.

---

## 🎮 Core Gameplay Mechanics
### Memory & Dynamic Canvas Flickering
As you venture deeper into the jungle, the guidance lines begin to fade:
- **Level 1:** Constant, clear guide outline ($70\%$ accuracy required).
- **Level 2 (Rejang Mangroves):** The dotted silhouette flickers randomly once the brush touches paper ($80\%$ accuracy required).
- **Level 3 (Logging Camp):** High precision required ($85\%$ accuracy) under intense pressure.
  
**Speed & Star Rating:**
  - ⭐⭐⭐ **3 Stars:** Completed in $< 3.0$ seconds (Maximum attack damage).
  - ⭐⭐ **2 Stars:** Completed in $< 6.0$ seconds (Standard attack damage).
  - ⭐ **1 Star:** Completed in $\ge 6.0$ seconds (Reduced attack damage).


---

## 🐾 The Sacred Guardians (Fauna & Flora)

Each spirit guardian embodies real ecological characteristics and cultural significance in Sarawak:

| Guardian Spirit | Type | Malay / Iban Call | Combat Role | Educational Conservation Fact |
| :--- | :--- | :--- | :--- | :--- |
| **Kenyalang** *(Rhinoceros Hornbill)* | ⚔️ Attack | *"Kenyalang, terbai!"* | Swift aerial bombardment | Sarawak is known as the "Land of the Hornbills". The Rhinoceros Hornbill adorns the state crest and is revered by the Iban community. |
| **Harimau Dahan** *(Bornean Clouded Leopard)* | ⚔️ Attack | *"Harimau Dahan, mari!"* | High-agility pounce | Possesses the longest canine teeth relative to skull size of any living carnivore. DNA in 2006 confirmed the Bornean subspecies is distinct from mainland leopards. |
| **Orang Utan** *(Person of the Forest)* | ⚔️ Attack | *"Orang Utan, mari!"* | Heavy crushing blow | "Orang Utan" literally translates to "person of the forest" in Malay. Sarawak's Semenggoh Wildlife Centre has rehabilitated rescued apes since the 1970s. |
| **Buaya** *(Bujang Senang / Saltwater Croc)* | ⚔️ Attack | *"Buaya, mari!"* | Devastating river strike | Nicknamed *Bujang Senang* ("The Happy Bachelor") in local folklore. Saltwater crocs in Sarawak can exceed 5.5 meters in length. |
| **Rafflesia** *(Bunga Pakma)* | 💫 Stun / Defend | *"Bunga Pakma, lindung!"* | 25s Stun & Counterattack Block | *Rafflesia tuan-mudae* has no roots, stems, or leaves. It blooms for merely 5–7 days, emitting an overpowering scent of rotting meat to immobilize foes. |

---

## 🍲 Sarawakian Culinary Power-Ups (Items)

Collect authentic traditional Sarawakian delicacies by winning levels to gain tactical advantages in combat:

- **Kek Lapis (Sarawak Layer Cake)**  
  *Reward from Level 1.* Consuming this multi-layered cake grants **60 seconds of unyielding Focus**, completely stopping the guide silhouette from flickering on Level 2 & 3.
- **Kuih Jala**  
  *Reward from Level 2.* This intricate woven rice lattice manifests a magical ward that **blocks the next 2 enemy counterattacks**.
- **Laksa Sarawak**  
  *Reward from Level 2.* Anthony Bourdain’s beloved "Breakfast of the Gods." Consuming a steaming bowl immediately **restores 1 lost heart (❤️)**.

---

## 🌲 Campaign Levels & Boss Fights

1. **Level 1: Hutan Outskirts**  
   - Enemy: *Bos Tebang's Vanguard Workers* (axe & parang).
   - Serves as the interactive tutorial teaching attack combinations and timing the Rafflesia shield against telegraphed strikes.
2. **Level 2: Rejang River Basin**  
   - Enemy: *Bos Tebang's Hired Crew* (chainsaws & fire burners).
   - Unlocks Buaya and Orang Utan. Dynamic memory flickering introduced.
3. **Level 3: Deep Forest Sawmill (The Final Showdown)**  
   - Enemy: *Bos Tebang & Heavy Logging Excavator*.
   - **Enrage Mechanic:** Below $40\%$ HP, Bos Tebang gains fortified defense.
   - **Last Stand:** Near defeat, Bos Tebang triggers a desperate $+20\%$ HP adrenaline heal.
   - **Branching Endings:** Features both a triumphant celebration and a dramatic bad ending if you fail to save the rainforest.

---

## 🎶 Pure Procedural Web Audio

To maintain zero loading lag and eliminate copyright/licensing overhead, **100% of the game's audio is procedurally synthesized via the Web Audio API**:
- **Borneo Rainforest Ambience:** Synthesized white noise rain, filtered canopy wind, and periodic insect chirps.
- **Traditional Instrumentation:** 
  - Plucked **Sape** melodies using custom decaying harmonic oscillator banks.
  - Resonant **Kendang** drum beats and deep brass **Gong** impacts.
- **Dynamic SFX:** Tactile parchment sketching noise, unique animal roars, stun wafts, and damage cues.

---

## 📱 Responsive & Adaptive Design

- **Mobile First:** Optimized for portrait gameplay with single-thumb interaction and safe-area notch support (`env(safe-area-inset-*)`).
- **Desktop & Tablet Landscape:** Seamlessly rearranges into a dual-column command dashboard:
  - Left column: Full-height 3D Three.js battle arena with animated parallax layers and hit spark particle systems.
  - Right column: Dialogue box, summon selector, and parchment drawing canvas.
- **Bilingual Interface:** Instant language toggle between **Bilingual (Dwi)**, **Bahasa Melayu / Sarawak**, and **English**.

---

## 🗂️ Project Structure

```
Game-Jam/
├── index.html                   # Main page shell, HUD, overlays, and responsive styles
├── cover.png                    # Official cover art (16:10 format)
├── vite.config.js               # Vite bundler configuration (base: './' for GamePix)
├── package.json                 # Project dependencies and build scripts
├── scripts/
│   └── zip.mjs                  # GamePix packaging script (verifies root index.html)
├── src/
│   ├── boot3d.js                # ES module bridge between Three.js and classic scripts
│   └── stage3d.js               # Three.js WebGL battle arena, particle effects & parallax
└── public/
    ├── assets/
    │   ├── animals and plant/   # Sprites for Kenyalang, Leopard, Orangutan, Buaya, Rafflesia
    │   ├── awards/              # Food rewards (Kek Lapis, Kuih Jala, Laksa)
    │   ├── background/          # Level battlegrounds (Jungle, Rejang river, Logging camp)
    │   ├── cover/               # Raw and processed GamePix cover assets (1360x850)
    │   ├── enemy/               # Bos Tebang, workers, excavators, run animations
    │   └── ui/                  # Buttons, dialogue boxes, status bars, icons
    ├── fonts/
    │   └── PatrickHand-latin.woff2 # Self-hosted offline font
    └── js/
        ├── animals.js           # Guardian stats, outlines, and educational facts
        ├── audio.js             # Web Audio API procedural sound engine
        ├── main.js              # State machine, game loop, combat logic & events
        ├── outlines.js          # Vector silhouettes traced from original art
        ├── recognizer.js        # $1 Unistroke recognizer fallback
        ├── sprites.js           # Sprite cache & DOM image helper
        └── trace.js             # Real-time path tracing accuracy judge
```

---

## 🚀 Getting Started

### Prerequisites
- Node.js (v18 or higher recommended)
- npm or pnpm

### Development
```bash
# Clone the repository
git clone <repo-url>
cd Game-Jam

# Install dependencies
npm install

# Run Vite local development server
npm run dev
```
Open [http://localhost:5173](http://localhost:5173) in your browser. The page hot-reloads instantly upon saving code changes.

### Production Build & GamePix Packaging
```bash
# Builds into dist/ and bundles game.zip verified for GamePix
npm run zip
```
The [scripts/zip.mjs](scripts/zip.mjs) utility automatically:
1. Executes `vite build` into `dist/`.
2. Packages all files into `game.zip`.
3. Verifies that `index.html` is located strictly at the root level of the ZIP file with forward-slash paths.
4. Confirms that the final package size is lightweight and compliant ($< 15\text{ MB}$).

---

## 📦 GamePix Acceptance Checklist

This project is built from the ground up to comply with the official GamePix and Xsolla Game Jam requirements:
- [x] **Root `index.html`:** Built directly at zip root via custom packager (`npm run zip`).
- [x] **Cover Image:** Meets 16:10 aspect ratio ($\ge 1360 \times 850\text{ px}$, $\le 1.5\text{ MB}$) at [public/assets/cover/gamepix_cover_1360x850.jpg](public/assets/cover/gamepix_cover_1360x850.jpg).
- [x] **Square Icon:** $\ge 256 \times 256\text{ px}$ available in assets.
- [x] **Self-Contained Bundle:** All fonts, textures, and procedural audio run offline without external CDN dependencies.
- [x] **Touch & Mouse:** Complete pointer-event compatibility across mobile, tablet, and desktop.
- [x] **Jam Code:** Compatible with jam tag `xsolla-game-jam-28-nov`.

---

## 🌿 Credits & Acknowledgments

- **Game Design & Code:** Created for the **[Xsolla Game Jam (28–29 Nov 2026)](https://www.gamepix.com/jams/xsolla-game-jam-28-nov)**.
- **AI Development Assistance:** Built with the assistance of the **official Claude model provided by the hackathon organizers (Xsolla & GamePix)**, supporting game architecture design, creative ideation, and code implementation.
- **Cultural & Botanical Heritage:** Dedicated to the biodiversity of Sarawak and the indigenous folklore of Borneo.
- **Typography:** *Patrick Hand* font by Christian Robertson (SIL Open Font License 1.1).
