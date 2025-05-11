class Player {
    constructor(socketId, playerId, edgeDefinition) { 
        this.socketId = socketId; 
        this.id = playerId;       
        this.monsters = {};       
        this.removedCount = 0;
        this.isEliminated = false;
        this.edge = edgeDefinition;
    }

    addMonster(monster) {
        this.monsters[monster.id] = monster;
    }

    removeMonster(monsterId) {
        delete this.monsters[monsterId];
    }

    getMonsterCount() {
        return Object.keys(this.monsters).length;
    }

    incrementRemovedCount() {
        this.removedCount++;
    }

    isOnTheirEdge(x, y) {
        if (!this.edge) return false;
        if (this.edge.type === 'row' && y === this.edge.index) return true;
        if (this.edge.type === 'column' && x === this.edge.index) return true;
        return false;
    }

    resetMonstersMoveState() {
        Object.values(this.monsters).forEach(monster => {
            if (monster && typeof monster.hasMovedThisTurn !== 'undefined') {
                 monster.hasMovedThisTurn = false;
            }
        });
    }

    getPublicData() {
        return {
            id: this.id,
            monstersOnBoardCount: this.getMonsterCount(),
            removedCount: this.removedCount,
            isEliminated: this.isEliminated
        };
    }
}

// AI-Assisted Development Notice:
// The initial core game logic and fundamental functionalities within this file
// were developed with the assistance of generative AI (Gemini).
//
// Subsequent modifications or extensions, particularly those related to
// web server implementation, concurrency management,
// or other non-core game features, may have been developed independently
// and are not covered by this initial notice unless specified otherwise
// for those particular changes.

