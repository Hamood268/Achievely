const express = require("express");
const router = express.Router();

const {
    profiles,
    profile_lastplayed,
    profile_ownedgames,
    profile_game
} = require("../Controllers/profiles");

router.get('/users/:steamId/profile', profiles)
router.get('/users/:steamId/games', profile_lastplayed)
router.get('/users/:steamId/games/owned', profile_ownedgames)
router.get('/users/:steamId/games/:appId', profile_game)

module.exports = router;