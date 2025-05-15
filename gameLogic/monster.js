class Monster {
    constructor(id, type, ownerId, x, y) {
        this.id = id; 
        this.type = type; 
        this.ownerId = ownerId; 
        this.x = x;
        this.y = y;
        this.hasMovedThisTurn = false; 
        this.movementRange = 3;
    }

    setMovedThisTurn(moved) {
        this.hasMovedThisTurn = moved;
    }

    resetMoveState() {
        this.hasMovedThisTurn = false;
    }

    setPosition(newX, newY) {
        this.x = newX;
        this.y = newY;
    }

}

module.exports = monster;

// AI-Assisted Development Notice:
// The initial core game logic and fundamental functionalities within this file
// were developed with the assistance of generative AI (Gemini).
//
// Subsequent modifications or extensions, particularly those related to
// web server implementation, concurrency management,
// or other non-core game features, may have been developed independently
// and are not covered by this initial notice unless specified otherwise
// for those particular changes.
