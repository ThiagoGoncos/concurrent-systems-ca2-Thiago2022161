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

    getPublicData() {
        return {
            id: this.id,
            type: this.type,
            ownerId: this.ownerId,
            x: this.x,
            y: this.y,
            hasMovedThisTurn: this.hasMovedThisTurn
        };
    }
}

module.exports = Monster;
