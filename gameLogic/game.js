const Board = require('./board'); 
const Player = require('./player'); 
const GRID_SIZE = 10; 

class Game {
    constructor(playersArray = [], gameId) { 
        this.gameId = gameId;
        this.gridSize = GRID_SIZE;
        this.board = new Board(this.gridSize); 

        this.players = Array.isArray(playersArray) ? playersArray : []; 
        this.monsters = {}; 
        this.currentPlayerId = null; 
        this.round = 1;
        this.gameLog = [];
        this.maxRemovedMonsters = 10; 
        this.isOver = false;
        this.winner = null;
        this.allPlayersSetupComplete = false; 

        this.initializeGame(); 
    }

    initializeGame() {
        this.board.initialize(); 
        if (this.players.length > 0) {
            this.logEvent(`Game ${this.gameId} created with players: ${this.players.map(p => p.id).join(' and ')}.`);
            this.determineFirstPlayer();
        } else {
            this.logEvent(`Game ${this.gameId} created with no players initially.`);
        }
    }

    logEvent(message) {
        const logEntry = `[Game ${this.gameId}]: ${message}`;
        this.gameLog.push(logEntry);
        console.log(logEntry); 
    }

    determineFirstPlayer() {
        if (!this.players || this.players.length === 0) {
            this.currentPlayerId = null;
            this.logEvent("Error: No players in game to determine first player.");
            return;
        }
        if (this.players.length === 1) {
             this.currentPlayerId = this.players[0].id; 
             this.logEvent(`Only one player, ${this.currentPlayerId}, starts (or is current).`);
             return;
        }
        const player1 = this.players[0];
        const player2 = this.players[1];

        const p1MonsterCount = (player1 && typeof player1.getMonsterCount === 'function') ? player1.getMonsterCount() : 0;
        const p2MonsterCount = (player2 && typeof player2.getMonsterCount === 'function') ? player2.getMonsterCount() : 0;

        if (p1MonsterCount < p2MonsterCount) {
            this.currentPlayerId = player1.id;
        } else if (p2MonsterCount < p1MonsterCount) {
            this.currentPlayerId = player2.id;
        } else {
            const randomIndex = Math.floor(Math.random() * this.players.length);
            this.currentPlayerId = this.players[randomIndex].id;
        }
        this.logEvent(`First turn for Game ${this.gameId} determined: ${this.currentPlayerId}`);
    }

    getGameState() {
        const playersPublicData = this.players.map(player => {
            if (player && typeof player.getPublicData === 'function') {
                return player.getPublicData();
            }
            return { id: player ? player.id : 'unknown', username: player ? player.id : 'unknown', monstersOnBoardCount: 0, removedCount: 0, setupComplete: false, monstersMovedThisTurn: 0, maxMonstersToMove: 5 };
        });

        return {
            gameId: this.gameId,
            board: (this.board && typeof this.board.getGridState === 'function') ? this.board.getGridState() : [],
            players: playersPublicData,
            currentPlayerId: this.currentPlayerId,
            isOver: this.isOver,
            winner: this.winner,
            allPlayersSetupComplete: this.allPlayersSetupComplete,
            gameLog: this.gameLog.slice(-15)
        };
    }

    placeMonster(playerId, monsterType, x, y) {
        this.logEvent(`${playerId} attempts to place ${monsterType} at (${x},${y}) - Logic TBD`);
        return true;
    }

    moveMonster(playerId, monsterId, newX, newY) {
        this.logEvent(`${playerId} attempts to move monster ${monsterId} to (${newX},${newY}) - Logic TBD`);
        return true;
    }

    endTurn(playerId) {
        this.logEvent(`Player ${playerId} ends their turn.`);
        const currentPlayerIndex = this.players.findIndex(p => p.id === playerId);
        if (currentPlayerIndex !== -1) {
            const nextPlayerIndex = (currentPlayerIndex + 1) % this.players.length;
            this.currentPlayerId = this.players[nextPlayerIndex].id;
            this.logEvent(`Next turn: ${this.currentPlayerId}`);
            const nextPlayer = this.players.find(p => p.id === this.currentPlayerId);
            if (nextPlayer && typeof nextPlayer.resetTurnState === 'function') {
                nextPlayer.resetTurnState();
            }
        } else {
            this.logEvent(`Error: Could not find player ${playerId} to end turn.`);
            this.determineFirstPlayer(); 
        }
        return this.currentPlayerId;
    }
}

module.exports = game; 
