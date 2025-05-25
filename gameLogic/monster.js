/*
 * ⚠️ AI-ASSISTED CODE NOTICE ⚠️
 * This file includes code generated or partially assisted by a generative AI tool (e.g., Gemini),
 * strictly for the purpose of developing game logic for the Monster Mayhem project. 
 * No part of this file involves or supports server-side or concurrency logic.
 */

class Monster {
    constructor(id, type, ownerId, x, y) {
        this.id = id; // Unique ID for this monster
        this.type = type; // Monster type (e.g. vampire, ghost, werewolf)
        this.ownerId = ownerId; // The ID of the player who owns this monster
        this.x = x; // X position on the board
        this.y = y; // Y position on the board
        this.hasMovedThisTurn = false; // Tracks if this monster already moved this turn
        this.movementRange = 3; // Default straight movement range (not used directly here)
    }

    setPosition(newX, newY) {
        this.x = newX; // Update X coordinate
        this.y = newY; // Update Y coordinate
    }

    setMovedThisTurn(moved) {
        this.hasMovedThisTurn = moved; // Set whether the monster has moved this turn
    }

    resetMoveState() {
        this.hasMovedThisTurn = false; // Reset the movement flag for new turn
    }

    getPublicData() {
        return {
            id: this.id, // Return public ID
            type: this.type, // Return type
            owner: this.ownerId, // Return owner's ID
            x: this.x, // Return current X position
            y: this.y, // Return current Y position
        };
    }
}

module.exports = Monster; // Export this class so we can use it in other files
