const Board = require('./board');
const Player = require('./player');
const Monster = require('./monster'); 

const GRID_SIZE = 10;

class Game {
    constructor(playersArray = [], gameId) {
        this.gameId = gameId;
        this.gridSize = GRID_SIZE;
        this.board = new Board(this.gridSize);
        this.players = Array.isArray(playersArray) ? playersArray : [];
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
            this.players.forEach(p => {
                p.setupComplete = false;
                p.monsters = {}; 
                p.removedCount = 0;
                p.isEliminated = false;
            });
            this.determineFirstPlayer();
        } else {
            this.logEvent(`Game ${this.gameId} created with no players initially.`);
        }
        this.checkAllPlayersSetup();
    }

    logEvent(message) {
        const logEntry = `[Game ${this.gameId}]: ${message}`;
        this.gameLog.push(logEntry);
        console.log(logEntry);
    }

    getPlayerById(playerId) {
        return this.players.find(p => p.id === playerId);
    }

    determineFirstPlayer() {
        if (!this.players || this.players.length === 0) {
            this.currentPlayerId = null;
            this.logEvent("Error: No players in game to determine first player.");
            return;
        }
        if (this.players.length === 1) {
             this.currentPlayerId = this.players[0].id;
             this.logEvent(`Only one player, ${this.currentPlayerId}, starts.`);
             return;
        }
        const player1 = this.players[0];
        const player2 = this.players[1];
        const p1MonsterCount = (player1 && typeof player1.getMonsterCount === 'function') ? player1.getMonsterCount() : 0;
        const p2MonsterCount = (player2 && typeof player2.getMonsterCount === 'function') ? player2.getMonsterCount() : 0;

        if (p1MonsterCount < p2MonsterCount) this.currentPlayerId = player1.id;
        else if (p2MonsterCount < p1MonsterCount) this.currentPlayerId = player2.id;
        else this.currentPlayerId = this.players[Math.floor(Math.random() * this.players.length)].id;
        this.logEvent(`First turn for Game ${this.gameId} determined: ${this.currentPlayerId}`);
    }

    checkAllPlayersSetup() {
        if (this.players.length > 0) {
            this.allPlayersSetupComplete = this.players.every(p => p.setupComplete);
            if (this.allPlayersSetupComplete) {
                this.logEvent("All players have completed setup. Main game phase begins!");
            }
        } else {
            this.allPlayersSetupComplete = false;
        }
        return this.allPlayersSetupComplete;
    }

    placeMonster(playerId, monsterType, x, y) {
        const player = this.getPlayerById(playerId);
        if (!player) {
            this.logEvent(`Error: Player ${playerId} not found for placing monster.`);
            return { success: false, message: "Player not found." };
        }
        if (this.isOver) return { success: false, message: "Game is over." };
        if (playerId !== this.currentPlayerId) return { success: false, message: "Not your turn." };

        if (!this.allPlayersSetupComplete) {
            if (player.setupComplete) return { success: false, message: "You have already completed your setup." };
            if (player.getMonsterCount() >= INITIAL_MONSTERS_PER_PLAYER) {
                player.setupComplete = true; 
                this.checkAllPlayersSetup();
                return { success: false, message: `Initial ${INITIAL_MONSTERS_PER_PLAYER} monsters already placed. End your turn.` };
            }
            if (!player.isOnTheirEdge(x, y)) return { success: false, message: "Can only place on your starting edge during setup." };
        } else {
            this.logEvent("Post-setup monster placement logic not yet fully implemented.");
        }

        if (this.board.getMonsterAt(x, y)) return { success: false, message: "Cell is already occupied." };

        const monsterId = player.generateMonsterId();
        const newMonster = new Monster(monsterId, monsterType, playerId, x, y);
        
        if (this.board.setMonsterAt(x, y, newMonster)) {
            player.addMonster(newMonster);
            this.logEvent(`${playerId} placed ${monsterType} (ID: ${monsterId}) at (${x},${y}). Player monsters: ${player.getMonsterCount()}`);
            if (!player.setupComplete && player.getMonsterCount() >= INITIAL_MONSTERS_PER_PLAYER) {
                player.setupComplete = true;
                this.logEvent(`${playerId} has completed initial monster placement.`);
                this.checkAllPlayersSetup();
            }
            if (!this.allPlayersSetupComplete) {
                newMonster.setMovedThisTurn(true);
            }
            return { success: true, newMonster: newMonster.getPublicData() };
        }
        return { success: false, message: "Failed to set monster on board." };
    }

    moveMonster(playerId, monsterId, newX, newY) {
        this.logEvent(`Player ${playerId} attempts to move monster ${monsterId} to (${newX},${newY}) - Basic Logic TBD`);
        const player = this.getPlayerById(playerId);
        if (!player || playerId !== this.currentPlayerId || !this.allPlayersSetupComplete || this.isOver) {
            return { success: false, message: "Cannot move monster now." };
        }
        return { success: false, message: "Move failed (placeholder logic)." };
    }

    endTurn(playerId) {
        const player = this.getPlayerById(playerId);
        if (!player || playerId !== this.currentPlayerId || this.isOver) {
            return { success: false, newCurrentPlayerId: this.currentPlayerId };
        }

        this.logEvent(`Player ${playerId} ends their turn.`);
        player.resetTurnState(); 

        if (!player.setupComplete && player.getMonsterCount() >= INITIAL_MONSTERS_PER_PLAYER) {
            player.setupComplete = true;
            this.logEvent(`${playerId} confirmed setup completion by ending turn.`);
            this.checkAllPlayersSetup();
        }
    
        const currentPlayerIndex = this.players.findIndex(p => p.id === playerId);
        let nextPlayer;
        if (this.players.length > 1) {
            const nextPlayerIndex = (currentPlayerIndex + 1) % this.players.length;
            nextPlayer = this.players[nextPlayerIndex];
        } else {
            nextPlayer = player; 
        }
        
        this.currentPlayerId = nextPlayer.id;
        nextPlayer.resetTurnState(); 
        this.logEvent(`Next turn: ${this.currentPlayerId}. Round: ${this.round}`);
        
        if (this.players.indexOf(nextPlayer) < this.players.indexOf(player)) {
            this.round++;
            this.logEvent(`Starting Round ${this.round}`);
        }

        return { success: true, newCurrentPlayerId: this.currentPlayerId };
    }

    getGameState() {
        const playersPublicData = this.players.map(player =>
            player && typeof player.getPublicData === 'function' ? player.getPublicData() : { id: player?.id || 'unknown', username: player?.id || 'unknown' }
        );
        return {
            gameId: this.gameId,
            board: (this.board && typeof this.board.getGridState === 'function') ? this.board.getGridState() : [],
            players: playersPublicData,
            currentPlayerId: this.currentPlayerId,
            isOver: this.isOver,
            winner: this.winner,
            allPlayersSetupComplete: this.allPlayersSetupComplete,
            gameLog: this.gameLog.slice(-20) 
        };
    }
}

module.exports = Game;
