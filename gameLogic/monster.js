class Monster {
    constructor(id, type, ownerId, x, y) {
        this.id = id;
        this.type = type; // 'vampire', 'werewolf', 'ghost'
        this.ownerId = ownerId; // The ID of the player who owns this monster
        this.x = x;
        this.y = y;
        this.hasMovedThisTurn = false; // Reset at the start of the owner's turn
        this.movementRange = 3; // Default, can be specific if needed, but Game class controls validation
    }

    setPosition(newX, newY) {
        this.x = newX;
        this.y = newY;
    }

    setMovedThisTurn(moved) {
        this.hasMovedThisTurn = moved;
    }

    resetMoveState() {
        this.hasMovedThisTurn = false;
    }

    // Provides a safe-to-send-to-client version of monster data
    getPublicData() {
        return {
            id: this.id,
            type: this.type,
            owner: this.ownerId, // Renamed for client consistency if 'ownerId' is server-only
            x: this.x,
            y: this.y,
            // hasMovedThisTurn can be added by Game.getGameState if needed by client for rendering
        };
    }
}

module.exports = Monster;