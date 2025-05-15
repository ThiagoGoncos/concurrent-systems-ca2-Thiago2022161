const Board = require('./board');
const Player = require('./player');
const Monster = require('./monster'); 
const GRID_SIZE = 10;
const INITIAL_MONSTERS_PER_PLAYER = 10; 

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
        if (this.players.length === 2) { 
            this.logEvent(`Game ${this.gameId} created with players: ${this.players.map(p => p.id).join(' and ')}.`);
            this.players.forEach(p => {
                p.setupComplete = false;
                p.monsters = {}; 
                p.removedCount = 0;
                p.isEliminated = false;
                p.nextMonsterIdSuffix = 0;
                p.resetTurnState();
            });
            this.determineFirstPlayer();
        } else {
            this.logEvent(`Game ${this.gameId} created with an incorrect number of players: ${this.players.length}.`);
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
        if (this.players.length < 2) {
            this.currentPlayerId = this.players[0] ? this.players[0].id : null;
            this.logEvent(`Cannot determine first player properly with ${this.players.length} player(s).`);
            return;
        }
        const player1 = this.players[0];
        const player2 = this.players[1];
        const p1MonsterCount = player1.getMonsterCount();
        const p2MonsterCount = player2.getMonsterCount();

        if (p1MonsterCount < p2MonsterCount) this.currentPlayerId = player1.id;
        else if (p2MonsterCount < p1MonsterCount) this.currentPlayerId = player2.id;
        else this.currentPlayerId = this.players[Math.floor(Math.random() * 2)].id; 
        this.logEvent(`First turn for Game ${this.gameId} determined: ${this.currentPlayerId}`);
    }

    checkAllPlayersSetup() {
        if (this.players.length === 2) {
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
        let message = "";

        if (!player) { message = "Player not found."; }
        else if (this.isOver) { message = "Game is over."; }
        else if (playerId !== this.currentPlayerId) { message = "Not your turn."; }
        else if (this.board.getMonsterAt(x, y)) { message = "Cell is already occupied."; }
        else {
            if (!this.allPlayersSetupComplete) { 
                if (player.setupComplete) { message = "You have already completed your setup."; }
                else if (player.getMonsterCount() >= INITIAL_MONSTERS_PER_PLAYER) {
                    message = `Initial ${INITIAL_MONSTERS_PER_PLAYER} monsters already placed. End your turn to confirm setup.`;
                }
                else if (!player.isOnTheirEdge(x, y)) { message = "Can only place on your starting edge during setup."; }
            } else { 
                message = "Cannot place new monsters after setup phase.";
            }
        }

        if (message) {
            this.logEvent(`Placement failed for ${playerId}: ${message}`);
            return { success: false, message: message };
        }

        const monsterId = player.generateMonsterId();
        const newMonster = new Monster(monsterId, monsterType, playerId, x, y);

        if (this.board.setMonsterAt(x, y, newMonster)) {
            player.addMonster(newMonster);
            this.logEvent(`${playerId} placed ${monsterType} (ID: ${monsterId}) at (${x},${y}). Player monsters: ${player.getMonsterCount()}`);
            
            if (!player.setupComplete && player.getMonsterCount() >= INITIAL_MONSTERS_PER_PLAYER) {
                this.logEvent(`${playerId} has placed all ${INITIAL_MONSTERS_PER_PLAYER} initial monsters. Needs to end turn to finalize setup.`);
            }
            if (!this.allPlayersSetupComplete) {
                newMonster.setMovedThisTurn(true);
            }
            return { success: true, message: `${monsterType} placed!`, newMonsterData: newMonster.getPublicData() };
        }
        
        this.logEvent(`Placement failed for ${playerId}: Board error.`);
        return { success: false, message: "Failed to set monster on board." };
    }

    moveMonster(playerId, monsterId, newX, newY) {
        this.logEvent(`Player ${playerId} attempts to move monster ${monsterId} to (${newX},${newY}) - Logic TBD`);
        return { success: false, message: "Move logic not yet implemented." };
    }

    endTurn(playerId) {
        const player = this.getPlayerById(playerId);
        if (!player || playerId !== this.currentPlayerId || this.isOver) {
            return { success: false, message: "Cannot end turn now.", newCurrentPlayerId: this.currentPlayerId };
        }

        this.logEvent(`Player ${playerId} ends their turn.`);
        player.resetTurnState();

        if (!this.allPlayersSetupComplete && !player.setupComplete && player.getMonsterCount() >= INITIAL_MONSTERS_PER_PLAYER) {
            player.setupComplete = true;
            this.logEvent(`${playerId} confirmed setup completion.`);
            this.checkAllPlayersSetup(); 
        }
        
        const currentPlayerIndex = this.players.findIndex(p => p.id === playerId);
        let nextPlayer = this.players[(currentPlayerIndex + 1) % this.players.length];
        
        this.currentPlayerId = nextPlayer.id;
        if (!this.isOver && this.getPlayerById(this.currentPlayerId)) {
             this.getPlayerById(this.currentPlayerId).resetTurnState();
        }
       
        this.logEvent(`Next turn: ${this.currentPlayerId}.`);
        if (this.players.indexOf(nextPlayer) < currentPlayerIndex) { 
            this.round++;
            this.logEvent(`Starting Round ${this.round}`);
        }

        return { success: true, newCurrentPlayerId: this.currentPlayerId };
    }

    getGameState() {
        const playersPublicData = this.players.map(player =>
            player && typeof player.getPublicData === 'function' ? player.getPublicData() : { id: player?.id || 'unknown' }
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
