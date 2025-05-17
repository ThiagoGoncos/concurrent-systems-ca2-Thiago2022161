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
        this.monsterMaxMovementRange = 3;
        this.monsterDiagonalMovementRange = 2;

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

            const playerWithOrder1 = this.players.find(p => p.playerOrder === 1);
            if (playerWithOrder1) {
                this.currentPlayerId = playerWithOrder1.id;
            } else if (this.players.length > 0) {
                this.currentPlayerId = this.players[0].id;
            }
            this.logEvent(`Setup phase: First turn for Game ${this.gameId} determined: ${this.currentPlayerId}`);
            const firstPlayer = this.getPlayerById(this.currentPlayerId);
            if (firstPlayer) firstPlayer.resetTurnState();

        } else {
            this.logEvent(`Game ${this.gameId} created with an incorrect number of players: ${this.players.length}. Needs 2.`);
        }
        this.checkAllPlayersSetup();
    }

    logEvent(message) {
        const timestamp = new Date().toLocaleTimeString();
        const logEntry = `[${timestamp}][Game ${this.gameId}]: ${message}`;
        this.gameLog.push(logEntry);
        if (this.gameLog.length > 100) {
            this.gameLog.shift();
        }
        console.log(logEntry);
    }

    getPlayerById(playerId) {
        return this.players.find(p => p.id === playerId);
    }

    checkAllPlayersSetup() {
        if (this.players.length === 2) {
            const wasAlreadyComplete = this.allPlayersSetupComplete;
            this.allPlayersSetupComplete = this.players.every(p => p.setupComplete);

            if (this.allPlayersSetupComplete && !wasAlreadyComplete) {
                this.logEvent("All players have completed setup. Main game phase begins!");
                this.currentPlayerId = this.players[Math.floor(Math.random() * this.players.length)].id;
                this.logEvent(`Main game: First turn for Game ${this.gameId} randomly determined: ${this.currentPlayerId}`);
                const firstMainPlayer = this.getPlayerById(this.currentPlayerId);
                if (firstMainPlayer) firstMainPlayer.resetTurnState();
                this.round = 1;
                this.logEvent(`Starting Round ${this.round}`);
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
        else if (this.isOver) { message = "The game is over."; }
        else if (playerId !== this.currentPlayerId) { message = "Not your turn."; }
        else if (!this.board.isValidCoordinate(x, y)) { message = "Invalid placement coordinates."; }
        else if (this.board.getMonsterAt(x, y)) { message = "Cell is already occupied."; }
        else {
            if (!this.allPlayersSetupComplete) {
                if (player.setupComplete) { message = "You have already completed your setup."; }
                else if (player.getMonsterCount() >= INITIAL_MONSTERS_PER_PLAYER) {
                    message = `The initial ${INITIAL_MONSTERS_PER_PLAYER} monsters have already been placed. End your turn to confirm.`;
                }
                else if (!player.isOnTheirEdge(x, y)) { message = "Can only place on your starting edge during setup."; }
            } else {
                if (!player.isOnTheirEdge(x, y)) {
                    message = "New monsters can only be played on your starting edge.";
                }
            }
        }

        if (message) {
            this.logEvent(`Placement failed for ${playerId} at (${x},${y}): ${message}`);
            return { success: false, message: message };
        }

        const monsterId = player.generateMonsterId();
        const newMonster = new Monster(monsterId, monsterType, playerId, x, y);

        if (this.board.setMonsterAt(x, y, newMonster)) {
            player.addMonster(newMonster);
            this.logEvent(`${playerId} placed ${monsterType} (ID: ${monsterId}) at (${x},${y}). Player monsters: ${player.getMonsterCount()}`);
            newMonster.setMovedThisTurn(true);
            if (!player.setupComplete && player.getMonsterCount() >= INITIAL_MONSTERS_PER_PLAYER) {
                this.logEvent(`${playerId} has placed all ${INITIAL_MONSTERS_PER_PLAYER} initial monsters. Needs to end turn to finalize setup.`);
            }
            return { success: true, message: `${monsterType} placed successfully at (${x},${y})!`, newMonsterData: newMonster.getPublicData() };
        }
        this.logEvent(`Placement failed for ${playerId} at (${x},${y}): Board error.`);
        return { success: false, message: "Failed to set monster on board." };
    }

    isPathClear(startX, startY, endX, endY, movingPlayerId) {
        const dxNormalized = Math.sign(endX - startX);
        const dyNormalized = Math.sign(endY - startY);
        let currentX = startX + dxNormalized;
        let currentY = startY + dyNormalized;

        while (currentX !== endX || currentY !== endY) {
            if (!this.board.isValidCoordinate(currentX, currentY)) {
                this.logEvent(`Path check failed: Invalid intermediate coordinate (${currentX},${currentY})`);
                return false;
            }
            const monsterInPath = this.board.getMonsterAt(currentX, currentY);
            if (monsterInPath && monsterInPath.ownerId !== movingPlayerId) {
                this.logEvent(`Path for ${movingPlayerId} from (${startX},${startY}) to (${endX},${endY}) is blocked by opponent's monster at (${currentX},${currentY}).`);
                return false;
            }
            currentX += dxNormalized;
            currentY += dyNormalized;
        }
        return true;
    }

    resolveCombat(attacker, defender) {
        this.logEvent(`Combat started between Attacker ${attacker.type} (ID: ${attacker.id}, Owner: ${attacker.ownerId}) and Defender ${defender.type} (ID: ${defender.id}, Owner: ${defender.ownerId}) at (${defender.x}, ${defender.y})`);
        let attackerRemoved = false;
        let defenderRemoved = false;
        const attackerOwner = this.getPlayerById(attacker.ownerId);
        const defenderOwner = this.getPlayerById(defender.ownerId);

        if (!attackerOwner || !defenderOwner) {
            this.logEvent("Error: Combat involved a player not found. This should not happen.");
            return { combatOccurred: true, attackerSurvived: !!attackerOwner, defenderRemoved: !defenderOwner, attackerWasRemoved: !attackerOwner };
        }

        if (attacker.type === defender.type) {
            attackerRemoved = true;
            defenderRemoved = true;
            this.logEvent(`Clash of two ${attacker.type}s. Both are removed.`);
        } else {
            if (attacker.type === 'vampire' && defender.type === 'werewolf') { defenderRemoved = true; this.logEvent(`Vampire (Attacker) defeats Werewolf (Defender). Werewolf removed.`); }
            else if (attacker.type === 'werewolf' && defender.type === 'ghost') { defenderRemoved = true; this.logEvent(`Werewolf (Attacker) defeats Ghost (Defender). Ghost removed.`); }
            else if (attacker.type === 'ghost' && defender.type === 'vampire') { defenderRemoved = true; this.logEvent(`Ghost (Attacker) defeats Vampire (Defender). Vampire removed.`); }
            else if (attacker.type === 'werewolf' && defender.type === 'vampire') { attackerRemoved = true; this.logEvent(`Vampire (Defender) defeats Werewolf (Attacker). Attacker Werewolf removed.`); }
            else if (attacker.type === 'ghost' && defender.type === 'werewolf') { attackerRemoved = true; this.logEvent(`Werewolf (Defender) defeats Ghost (Attacker). Attacker Ghost removed.`); }
            else if (attacker.type === 'vampire' && defender.type === 'ghost') { attackerRemoved = true; this.logEvent(`Ghost (Defender) defeats Vampire (Attacker). Attacker Vampire removed.`); }
            else {
                this.logEvent(`No specific combat rule for ${attacker.type} vs ${defender.type}. No effect from this combat interaction.`);
            }
        }

        if (defenderRemoved) {
            const defenderPosition = { x: defender.x, y: defender.y };
            this.board.removeMonsterAt(defenderPosition.x, defenderPosition.y);
            defenderOwner.removeMonster(defender.id);
            defenderOwner.incrementRemovedCount();
            this.logEvent(`${defender.type} (ID: ${defender.id}, Owner: ${defenderOwner.id}) removed from board at (${defenderPosition.x},${defenderPosition.y}). ${defenderOwner.id} removed count: ${defenderOwner.removedCount}`);
        }
        if (attackerRemoved) {
            this.board.removeMonsterAt(attacker.x, attacker.y);
            attackerOwner.removeMonster(attacker.id);
            attackerOwner.incrementRemovedCount();
            this.logEvent(`${attacker.type} (ID: ${attacker.id}, Owner: ${attackerOwner.id}) removed from board at (${attacker.x},${attacker.y}). ${attackerOwner.id} removed count: ${attackerOwner.removedCount}`);
        }

        const attackerSurvived = !attackerRemoved;
        this.checkGameEndConditions();

        return {
            combatOccurred: true,
            attackerSurvived: attackerSurvived,
            defenderRemoved: defenderRemoved,
            attackerWasRemoved: attackerRemoved
        };
    }

    moveMonster(playerId, monsterId, newX, newY) {
        const player = this.getPlayerById(playerId);
        let message = "";

        if (!player) { message = "Player not found."; }
        else if (this.isOver) { message = "The game is over."; }
        else if (playerId !== this.currentPlayerId) { message = "Not your turn."; }
        else if (!this.allPlayersSetupComplete) { message = "Wait for all players to complete initial setup."; }
        else if (!player.canMoveMoreMonstersThisTurn()) { message = `Move limit of ${player.maxMonstersToMovePerTurn} monsters reached for this turn.`; }

        if (message) {
            this.logEvent(`Move attempt failed for ${playerId} (monster ${monsterId}): ${message}`);
            return { success: false, message: message, combatResult: null };
        }
        const monsterToMove = player.getMonsterById(monsterId);
        if (!monsterToMove) { message = `Monster with ID ${monsterId} not found for player ${playerId}.`; }
        else if (monsterToMove.ownerId !== playerId) { message = `Monster ${monsterId} does not belong to you.`; }
        else if (monsterToMove.hasMovedThisTurn) { message = `Monster ${monsterId} (${monsterToMove.type}) has already moved this turn.`; }
        else if (!this.board.isValidCoordinate(newX, newY)) { message = `Destination coordinates (${newX},${newY}) are invalid.`; }

        if (message) {
            this.logEvent(`Move attempt failed for ${playerId} (monster ${monsterToMove ? monsterToMove.type : monsterId}): ${message}`);
            return { success: false, message: message, combatResult: null };
        }
        const oldX = monsterToMove.x;
        const oldY = monsterToMove.y;
        const dx = Math.abs(newX - oldX);
        const dy = Math.abs(newY - oldY);
        let validMovementType = false;
        if (((dx > 0 && dy === 0) || (dx === 0 && dy > 0)) && Math.max(dx, dy) <= this.monsterMaxMovementRange) {
            validMovementType = true;
        } else if (dx > 0 && dy > 0 && dx === dy && dx <= this.monsterDiagonalMovementRange) {
            validMovementType = true;
        }
        if (!validMovementType) {
            message = `Move to (${newX},${newY}) is not a valid straight or diagonal move, or exceeds ${monsterToMove.type}'s movement range.`;
            this.logEvent(message);
            return { success: false, message: message, combatResult: null };
        }

        if ((dx > 1 || dy > 1) && !this.isPathClear(oldX, oldY, newX, newY, playerId)) {
            message = `Path to (${newX},${newY}) is blocked by an opponent's monster.`;
            this.logEvent(message);
            return { success: false, message: message, combatResult: null };
        }

        const defenderInstance = this.board.getMonsterAt(newX, newY);
        let successMessage = "";
        if (defenderInstance && defenderInstance.ownerId !== playerId) {
            this.logEvent(`${playerId} moves ${monsterToMove.type} (ID: ${monsterId}) from (${oldX},${oldY}) to engage ${defenderInstance.type} (ID: ${defenderInstance.id}) at (${newX},${newY}).`);
            const combatResult = this.resolveCombat(monsterToMove, defenderInstance);

            if (combatResult.attackerSurvived && combatResult.defenderRemoved) {
                this.board.removeMonsterAt(oldX, oldY);
                this.board.setMonsterAt(newX, newY, monsterToMove);
                monsterToMove.setMovedThisTurn(true);
                player.incrementMonstersMovedThisTurn();
                successMessage = `${monsterToMove.type} moved to (${newX},${newY}) and defeated ${defenderInstance.type}.`;
                this.logEvent(successMessage);
                return { success: true, message: successMessage, combatResult: combatResult };
            } else if (combatResult.attackerSurvived && !combatResult.defenderRemoved) {
                monsterToMove.setMovedThisTurn(true);
                player.incrementMonstersMovedThisTurn();
                successMessage = `${monsterToMove.type} engaged ${defenderInstance.type} at (${newX},${newY}) but did not defeat it. Attacker remains at (${oldX},${oldY}).`;
                this.logEvent(successMessage);
                return { success: true, message: successMessage, combatResult: combatResult };
            } else if (combatResult.attackerWasRemoved) {
                player.incrementMonstersMovedThisTurn();
                successMessage = `${monsterToMove.type} was defeated and removed while attempting to move/attack.`;
                this.logEvent(successMessage);
                return { success: true, message: successMessage, combatResult: combatResult };
            } else {
                monsterToMove.setMovedThisTurn(true);
                player.incrementMonstersMovedThisTurn();
                successMessage = `${monsterToMove.type} engaged ${defenderInstance.type} at (${newX},${newY}). Combat resolved, attacker remains.`;
                this.logEvent(successMessage);
                return { success: true, message: successMessage, combatResult: combatResult };
            }
        } else if (defenderInstance && defenderInstance.ownerId === playerId) {
            message = `Cannot move to a cell already occupied by another of your monsters (${newX},${newY}).`;
            this.logEvent(message);
            return { success: false, message: message, combatResult: null };
        }

        if (this.board.moveMonster(oldX, oldY, newX, newY)) {
            monsterToMove.setMovedThisTurn(true);
            player.incrementMonstersMovedThisTurn();
            successMessage = `${monsterToMove.type} moved successfully to (${newX},${newY})!`;
            this.logEvent(`${playerId} moved ${monsterToMove.type} (ID: ${monsterId}) from (${oldX},${oldY}) to (${newX},${newY}). Moves this turn: ${player.monstersMovedThisTurnCount}.`);
            return { success: true, message: successMessage, combatResult: null};
        } else {
            message = "Error moving monster on board to an empty cell.";
            this.logEvent(message);
            return { success: false, message: message, combatResult: null };
        }
    }

    checkGameEndConditions() {
        if (this.isOver) return;

        this.logEvent("Checking game end conditions...");
        this.players.forEach(player => {
            if (player.removedCount >= this.maxRemovedMonsters && !player.isEliminated) {
                player.isEliminated = true;
                this.logEvent(`Player ${player.id} has been eliminated! (${player.removedCount} monsters removed).`);
            }
        });

        const activePlayers = this.players.filter(p => !p.isEliminated);

        if (this.players.length >= 2) {
            if (activePlayers.length === 1) {
                this.isOver = true;
                this.winner = activePlayers[0].id;
                this.logEvent(`Game Over! Winner is ${this.winner}.`);
            } else if (activePlayers.length === 0) {
                this.isOver = true;
                this.winner = null;
                this.logEvent(`Game Over! All players eliminated or it's a draw.`);
            }
        } else if (this.players.length === 1 && activePlayers.length === 0) {
            this.isOver = true;
            this.winner = null;
            this.logEvent(`Game Over! No active players remaining (single player or error).`);
        }
    }

    determineNextPlayer() {
        this.checkGameEndConditions();
        if (this.isOver) {
             this.logEvent("DetermineNextPlayer: Game is over, no next player.");
             return;
        }

        if (this.players.length < 2) {
            this.logEvent("DetermineNextPlayer: Not enough players to determine next. Game may end.");
            if(!this.isOver) { this.isOver = true; this.winner = null; }
            return;
        }

        const eligiblePlayers = this.players.filter(p => !p.isEliminated);
        if (eligiblePlayers.length === 0) {
            this.logEvent("No eligible players remaining. Game should be over.");
            if (!this.isOver) this.isOver = true;
            return;
        }
        if (eligiblePlayers.length === 1) {
            if (!this.isOver) {
                this.winner = eligiblePlayers[0].id;
                this.isOver = true;
                this.logEvent(`Game over! Winner determined by elimination (last one standing): ${this.winner}`);
            }
            return;
        }

        let currentPlayerIndexInFullList = this.players.findIndex(p => p.id === this.currentPlayerId);

        if (currentPlayerIndexInFullList === -1 && this.players.length > 0) {
            const playerOrder1 = this.players.find(p => p.playerOrder === 1 && !p.isEliminated);
            if (playerOrder1) {
                currentPlayerIndexInFullList = this.players.findIndex(p => p.id === playerOrder1.id);
            } else {
                 const firstEligibleFallback = this.players.findIndex(p => !p.isEliminated);
                 currentPlayerIndexInFullList = firstEligibleFallback !== -1 ? firstEligibleFallback : 0;
            }
            this.logEvent(`Current player ID ${this.currentPlayerId} not found or starting sequence, defaulting index to ${currentPlayerIndexInFullList}`);
        }

        let nextPlayerIdToSet = null;
        for (let i = 1; i <= this.players.length; i++) {
            const nextPotentialIndex = (currentPlayerIndexInFullList + i) % this.players.length;
            const potentialNextPlayer = this.players[nextPotentialIndex];
            if (potentialNextPlayer && !potentialNextPlayer.isEliminated) {
                nextPlayerIdToSet = potentialNextPlayer.id;
                break;
            }
        }

        if (nextPlayerIdToSet) {
            this.currentPlayerId = nextPlayerIdToSet;
            const nextPlayerObject = this.getPlayerById(this.currentPlayerId);
            if (nextPlayerObject) {
                nextPlayerObject.resetTurnState();
                this.logEvent(`Next turn for: ${this.currentPlayerId}. Monsters reset for movement.`);
            } else {
                this.logEvent(`Critical Error: Next player ID ${this.currentPlayerId} set, but player object not found during alternation. Forcing game over.`);
                this.isOver = true;
                this.winner = null;
            }
        } else {
            this.logEvent("Error in turn determination: No valid next player found through alternation. Game might be over or in error state.");
            if (!this.isOver) this.isOver = true;
            this.checkGameEndConditions();
        }
    }

    endTurn(playerId) {
        const player = this.getPlayerById(playerId);
        if (!player) {
            return { success: false, message: "Player not found.", newCurrentPlayerId: this.currentPlayerId };
        }
        if (playerId !== this.currentPlayerId) {
            return { success: false, message: "Not your turn to end.", newCurrentPlayerId: this.currentPlayerId };
        }
        if (this.isOver) {
            return { success: false, message: "The game has already ended.", newCurrentPlayerId: this.currentPlayerId };
        }

        this.logEvent(`Player ${playerId} ends their turn.`);
        player.resetTurnState();

        if (!this.allPlayersSetupComplete && !player.setupComplete && player.getMonsterCount() >= INITIAL_MONSTERS_PER_PLAYER) {
            player.setupComplete = true;
            this.logEvent(`${playerId} confirmed setup completion.`);
            this.checkAllPlayersSetup();
        }

        this.checkGameEndConditions();
        if (this.isOver) {
            this.logEvent("The game ended (detected before/during determining next player in endTurn).");
            return { success: true, newCurrentPlayerId: this.winner, gameEnded: true };
        }

        const oldCurrentPlayerId = this.currentPlayerId;
        this.determineNextPlayer();

        if (this.isOver) {
            this.logEvent("The game ended after determining the next player in endTurn.");
            return { success: true, newCurrentPlayerId: this.winner, gameEnded: true };
        }

        if (this.currentPlayerId !== oldCurrentPlayerId && this.allPlayersSetupComplete) {
            const newCurrentPlayerObject = this.getPlayerById(this.currentPlayerId);
            const oldCurrentPlayerObject = this.getPlayerById(oldCurrentPlayerId);

            if (newCurrentPlayerObject && oldCurrentPlayerObject &&
                newCurrentPlayerObject.playerOrder === 1 && oldCurrentPlayerObject.playerOrder !== 1) {
                this.round++;
                this.logEvent(`Starting Round ${this.round}`);
            }
        }
        return { success: true, newCurrentPlayerId: this.currentPlayerId };
    }

    getGameState(perspectivePlayerId) {
        const playersPublicData = this.players.map(player =>
            player && typeof player.getPublicData === 'function' ? player.getPublicData() : { id: player?.id || 'unknown' }
        );

        const boardWithMoveState = this.board.getGridState().map((row, y) =>
            row.map((monsterCell, x) => {
                if (monsterCell) {
                    const monsterInstance = this.board.getMonsterAt(x,y);
                    if (!this.allPlayersSetupComplete && perspectivePlayerId && monsterInstance.ownerId !== perspectivePlayerId) {
                        return null; 
                    }
                    return {
                        ...monsterCell,
                        hasMovedThisTurn: monsterInstance ? monsterInstance.hasMovedThisTurn : false
                    };
                }
                return null;
            })
        );

        return {
            gameId: this.gameId,
            board: boardWithMoveState,
            players: playersPublicData,
            currentPlayerId: this.currentPlayerId,
            isOver: this.isOver,
            winner: this.winner,
            allPlayersSetupComplete: this.allPlayersSetupComplete,
            round: this.round,
            gameLog: this.gameLog.slice(-20)
        };
    }
}
module.exports = Game;