# Changelog

All notable changes to Achievely will be documented in this file.

---

## [1.1.0] — 2026-05-01

### Summary
V1.1 focuses on visual polish and profile depth. SteamGridDB integration transforms the library with proper portrait covers and atmospheric game headers. Profile pages now surface owned games, jump back in sections, and Steam store pricing — making Achievely feel like a complete product rather than a tracker.

### 📚 Library Page
- Game cards now display proper 600x900 portrait covers via SteamGridDB
- Cover fallback chain — Steam CDN → SteamGridDB by appId → RAWG → placeholder
- Fixed blank cover bug where Steam CDN returned a grey placeholder with 200 status
- Jump Back In section — recently played games surfaced prominently (Only if linked a SteamId)

### 👤 Profile Page
- Owned games section added — full Steam library with playtime data
- Achievement completion percentage shown per recently played game
- Last played timestamp added per game
- Added Total games, Time Played and Most Played stats card

### 🎮 Game Detail Page
- Dynamic header banner in page background sourced from SteamGridDB
- Steam store pricing added — current price, original price, discount percentage
- All purchase editions listed — Standard, Deluxe, Ultimate etc
- On sale indicator when discount is active
- DLC list added
- Official Steam screenshots replace RAWG screenshots when available

### 🔧 Extra
- PWA manifest added — Achievely is now installable on desktop and mobile (uses web version)

*Built with 💛 and way too many Steam hours*

---

## [1.2.0] — 2026-09-02

### New

- Calendar page: Track your most anticipated games with their release dates
- Achievements search in game page & achievements dedicated page
- A documentation page now available `/docs`
- An API-documentation page now available `/api-docs`
- Added Achievements lookup by Steam appId
- Added announcements banner
- Added a new endpoint for Steam direct achievements fetch by appId

### Optimizations

- Enhanced Achievements tab rendering on Mobile and small dimensions window
- Many mobile layout improvements
- Improvements to the backend code to enhance performance and efficiency of the app

### Bug Fixes

- Fixed SVG icons in the whole app

---

## [1.3.0] — 2026-10-04

### New

- Complete the Hunt Section: Easy access to recently played games achievements in the achievements page 
- Achievements export as images: export any game achievements with many filters and image styles
- Export achievements as text & to-do list

### Optimizations

- Revamped Games Page UI
- Enhanced Screenshots Loading in games page
- Added SteamId validation
- Enhanced the Library page Design to give some of the sections more details

### Bug Fixes

- Fixed some bugs with mobile UI

---

## [2.0.0] — 2026-11-30

### New

- Achievely now runs on IGDB instead of RAWG (old provider)
- Game page: More metadata for games
- Game page: Store buttons (Steam, PlayStation Store, Epic Games, GOG, Xbox and more) now open the game's page on that store
- Search: every result now shows its type (Game, Edition, DLC, Bundle, Expansion, Remake, Remaster...)
- Search: new filter by type, with a count on each button
- Profile stats image: export your total playtime, owned games and top 3 played as an image
- Game stats image: export a single game's achievements, playtime and last played as an image
- New API v2 endpoints in the API documentation

### Optimizations

- Game pages load more smoothly
- Search is more optimized

### Bug Fixes

- Fixed games with no price yet showing "Free to Play"
and More