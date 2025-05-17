class Player {
    constructor(socketId, playerId, edgeDefinition, playerOrder) {
        this.socketId = socketId;
        this.id = playerId; // username is used as id
        this.username = playerId;
        this.monsters = {}; // Store monster instances, keyed by monsterId
        this.removedCount = 0;
        this.isEliminated = false;
        this.edge = edgeDefinition; // Example: { type: 'row', index: 0 } or { type: 'column', index: 9 }
        this.playerOrder = playerOrder; // 1 or 2, for UI consistency
        this.monstersMovedThisTurnCount = 0;
        this.maxMonstersToMovePerTurn = 5;
        this.setupComplete = false; // True when initial monsters are placed and confirmed
        this.nextMonsterIdSuffix = 0;
    }

    generateMonsterId() {
        this.nextMonsterIdSuffix++;
        return `${this.id}_m${this.nextMonsterIdSuffix}`;
    }

    addMonster(monsterInstance) {
        if (monsterInstance && monsterInstance.id) {
            this.monsters[monsterInstance.id] = monsterInstance;
        } else {
            console.error(`Attempted to add invalid monster to player ${this.id}`);
        }
    }

    removeMonster(monsterId) {
        if (this.monsters[monsterId]) {
            const removed = this.monsters[monsterId];
            delete this.monsters[monsterId];
            return removed; // Return the removed monster instance if needed
        }
        return null;
    }

    getMonsterCount() {
        return Object.keys(this.monsters).length;
    }

    getMonsterById(monsterId) {
        return this.monsters[monsterId];
    }

    incrementRemovedCount() {
        this.removedCount++;
        // Elimination condition is checked in Game.js, but good to have self-awareness
        if (this.removedCount >= 10) { // Assuming 10 is maxRemovedMonsters from Game
            this.isEliminated = true;
        }
    }

    incrementMonstersMovedThisTurn() {
        this.monstersMovedThisTurnCount++;
    }

    canMoveMoreMonstersThisTurn() {
        return this.monstersMovedThisTurnCount < this.maxMonstersToMovePerTurn;
    }

    isOnTheirEdge(x, y) {
        if (!this.edge) return false;
        return (this.edge.type === 'row' && y === this.edge.index) || (this.edge.type === 'column' && x === this.edge.index);
    }

    resetTurnState() {
        this.monstersMovedThisTurnCount = 0;
        Object.values(this.monsters).forEach(monster => {
            if (monster && typeof monster.resetMoveState === 'function') {
                monster.resetMoveState(); // Resets hasMovedThisTurn for each monster
            }
        });
    }

    getPublicData(serverGlobalStatsForThisPlayer) {
        let publicData = {
            id: this.id,
            username: this.username,
            monstersOnBoardCount: this.getMonsterCount(),
            removedCount: this.removedCount,
            isEliminated: this.isEliminated,
            monstersMovedThisTurn: this.monstersMovedThisTurnCount,
            maxMonstersToMove: this.maxMonstersToMovePerTurn,
            setupComplete: this.setupComplete,
            edge: this.edge,
            playerOrder: this.playerOrder
            // Does not include socketId or full monster objects for security/brevity
        };

        // If server.js provides updated global stats for this player (e.g., for gameOver event)
        if (serverGlobalStatsForThisPlayer) {
            publicData.wins = serverGlobalStatsForThisPlayer.wins;
            publicData.losses = serverGlobalStatsForThisPlayer.losses;
            publicData.gamesPlayed = serverGlobalStatsForThisPlayer.gamesPlayed;
        }
        return publicData;
    }
}
module.exports = Player;