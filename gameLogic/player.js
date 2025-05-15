const Monster = require('./monster'); 

class Player {
    constructor(socketId, playerId, edgeDefinition) { 
        this.socketId = socketId;      
        this.id = playerId;            
        this.username = playerId;      
        this.monsters = {};            
        this.removedCount = 0;
        this.isEliminated = false;
        this.edge = edgeDefinition;    
        this.monstersMovedThisTurnCount = 0;
        this.maxMonstersToMovePerTurn = 5;
        this.setupComplete = false;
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
            console.error("Attempted to add invalid monster instance for player:", this.id);
        }
    }

    removeMonster(monsterId) {
        if (this.monsters[monsterId]) {
            const removedMonster = this.monsters[monsterId];
            delete this.monsters[monsterId];
            return removedMonster; 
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
        if (this.removedCount >= 10) { 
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
        if (this.edge.type === 'row' && y === this.edge.index) return true;
        if (this.edge.type === 'column' && x === this.edge.index) return true;
        return false;
    }

    resetTurnState() {
        this.monstersMovedThisTurnCount = 0;
        Object.values(this.monsters).forEach(monster => {
            if (monster && typeof monster.resetMoveState === 'function') {
                monster.resetMoveState();
            }
        });
    }

    getPublicData() {
        return {
            id: this.id, 
            username: this.username,
            socketId: this.socketId, 
            monstersOnBoardCount: this.getMonsterCount(),
            removedCount: this.removedCount,
            isEliminated: this.isEliminated,
            monstersMovedThisTurn: this.monstersMovedThisTurnCount,
            maxMonstersToMove: this.maxMonstersToMovePerTurn,
            setupComplete: this.setupComplete,
            edge: this.edge 
        };
    }
}

module.exports = Player;
