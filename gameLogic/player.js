/*
 * ⚠️ AI-ASSISTED CODE NOTICE ⚠️
 * This file includes code generated or partially assisted by a generative AI tool (e.g., Gemini),
 * strictly for the purpose of developing game logic for the Monster Mayhem project. 
 * No part of this file involves or supports server-side or concurrency logic.
 */

class Player {
    constructor(socketId, playerId, edgeDefinition, playerOrder) {
        this.socketId = socketId; // Unique socket connection ID for the player
        this.id = playerId; // Unique player identifier
        this.username = playerId; // Username is same as ID for now
        this.monsters = {}; // Stores the player's monsters (keyed by ID)
        this.removedCount = 0; // How many monsters the player has lost
        this.isEliminated = false; // True if player is out of the game
        this.edge = edgeDefinition; // Defines the player's starting edge on the board
        this.playerOrder = playerOrder; // Order in which this player takes their turn (1 or 2)
        this.monstersMovedThisTurnCount = 0; // How many monsters moved in current turn
        this.maxMonstersToMovePerTurn = 5; // Limit of monsters a player can move each turn
        this.setupComplete = false; // True when player finishes placing initial monsters
        this.nextMonsterIdSuffix = 0; // Helps generate unique monster IDs for this player
    }

    generateMonsterId() {
        this.nextMonsterIdSuffix++; // Increase the suffix
        return `${this.id}_m${this.nextMonsterIdSuffix}`; // Format: "player1_m1"
    }

    addMonster(monsterInstance) {
        if (monsterInstance && monsterInstance.id) {
            this.monsters[monsterInstance.id] = monsterInstance; // Add monster to player’s list
        } else {
            console.error(`Attempted to add invalid monster to player ${this.id}`);
        }
    }

    removeMonster(monsterId) {
        if (this.monsters[monsterId]) {
            const removed = this.monsters[monsterId];
            delete this.monsters[monsterId]; // Remove monster from player's list
            return removed; // Return removed monster
        }
        return null;
    }

    getMonsterCount() {
        return Object.keys(this.monsters).length; // Total monsters currently on board
    }

    getMonsterById(monsterId) {
        return this.monsters[monsterId]; // Get a monster by its ID
    }

    incrementRemovedCount() {
        this.removedCount++; // Increase count of monsters lost
        if (this.removedCount >= 10) { // Player loses if 10 monsters are removed
            this.isEliminated = true;
        }
    }

    incrementMonstersMovedThisTurn() {
        this.monstersMovedThisTurnCount++; // Track how many moved this turn
    }

    canMoveMoreMonstersThisTurn() {
        return this.monstersMovedThisTurnCount < this.maxMonstersToMovePerTurn; // Check if move limit reached
    }

    isOnTheirEdge(x, y) {
        if (!this.edge) return false;
        // Validates if coordinates belong to the player’s starting edge
        return (this.edge.type === 'row' && y === this.edge.index) || 
               (this.edge.type === 'column' && x === this.edge.index);
    }

    resetTurnState() {
        this.monstersMovedThisTurnCount = 0; // Reset how many monsters moved
        Object.values(this.monsters).forEach(monster => {
            if (monster && typeof monster.resetMoveState === 'function') {
                monster.resetMoveState(); // Allow monster to move again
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
        };

        // If server has extra stats (like wins/losses), include them
        if (serverGlobalStatsForThisPlayer) {
            publicData.wins = serverGlobalStatsForThisPlayer.wins;
            publicData.losses = serverGlobalStatsForThisPlayer.losses;
            publicData.gamesPlayed = serverGlobalStatsForThisPlayer.gamesPlayed;
        }
        return publicData; // Return simplified data for the frontend
    }
}

module.exports = Player; // Makes this class available to other files