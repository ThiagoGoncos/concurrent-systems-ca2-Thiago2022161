const Board = require('./board');
const Player = require('./player'); // Assuming Player class is in player.js
const Monster = require('./monster'); // Assuming Monster class is in monster.js

const GRID_SIZE = 10;
const INITIAL_MONSTERS_PER_PLAYER = 10; // Each player must place this many

class Game {
    constructor(playersArray = [], gameId) {
        this.gameId = gameId;
        this.gridSize = GRID_SIZE;
        this.board = new Board(this.gridSize);
        this.players = Array.isArray(playersArray) ? playersArray : []; // Should be 2 Player instances
        this.currentPlayerId = null;
        this.round = 1;
        this.gameLog = [];
        this.maxRemovedMonsters = 10; // Player eliminated if this many are removed
        this.isOver = false;
        this.winner = null;
        this.allPlayersSetupComplete = false; // True when both players have placed initial monsters

        // Movement rules defined in Game class for centralized game logic
        this.monsterMaxMovementRange = 3; // Max 3 squares horizontally or vertically
        this.monsterDiagonalMovementRange = 2; // Max 2 squares diagonally

        this.initializeGame();
    }

    initializeGame() {
        this.board.initialize();
        if (this.players.length === 2) {
            this.logEvent(`Game ${this.gameId} created with players: ${this.players.map(p => p.id).join(' and ')}.`);
            this.players.forEach(p => {
                // Reset player state for a new game
                p.setupComplete = false;
                p.monsters = {}; // Clear any existing monsters from a previous game
                p.removedCount = 0;
                p.isEliminated = false;
                p.nextMonsterIdSuffix = 0; // Reset monster ID generation
                p.resetTurnState();
            });

            // During setup, turn order can be fixed (e.g., player with order 1 starts)
            const playerWithOrder1 = this.players.find(p => p.playerOrder === 1);
            if (playerWithOrder1) {
                this.currentPlayerId = playerWithOrder1.id;
            } else if (this.players.length > 0) {
                // Fallback if playerOrder isn't set or found, though it should be
                this.currentPlayerId = this.players[0].id;
            }
            this.logEvent(`Setup phase: First turn for Game ${this.gameId} determined: ${this.currentPlayerId}`);
            const firstPlayer = this.getPlayerById(this.currentPlayerId);
            if (firstPlayer) firstPlayer.resetTurnState(); // Ensure their state is fresh

        } else {
            this.logEvent(`Game ${this.gameId} created with an incorrect number of players: ${this.players.length}. Needs 2.`);
            // Potentially set this.isOver = true or handle error appropriately
        }
        this.checkAllPlayersSetup(); // Initial check (will be false)
    }

    logEvent(message) {
        const timestamp = new Date().toLocaleTimeString();
        const logEntry = `[${timestamp}][Game ${this.gameId}]: ${message}`;
        this.gameLog.push(logEntry);
        if (this.gameLog.length > 100) { // Keep log size manageable
            this.gameLog.shift();
        }
        console.log(logEntry); // Server-side console log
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
                // First turn of the main game is decided randomly
                this.currentPlayerId = this.players[Math.floor(Math.random() * this.players.length)].id;
                this.logEvent(`Main game: First turn for Game ${this.gameId} randomly determined: ${this.currentPlayerId}`);
                const firstMainPlayer = this.getPlayerById(this.currentPlayerId);
                if (firstMainPlayer) firstMainPlayer.resetTurnState();
                this.round = 1;
                this.logEvent(`Starting Round ${this.round}`);
            }
        } else {
            this.allPlayersSetupComplete = false; // Not enough players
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
            if (!this.allPlayersSetupComplete) { // Setup Phase Logic
                if (player.setupComplete) { message = "You have already completed your setup."; }
                else if (player.getMonsterCount() >= INITIAL_MONSTERS_PER_PLAYER) {
                    message = `The initial ${INITIAL_MONSTERS_PER_PLAYER} monsters have already been placed. End your turn to confirm.`;
                } // Player must place on their edge during setup
                else if (!player.isOnTheirEdge(x, y)) { message = "Can only place on your starting edge during setup."; }
            } else { // Main Game Phase Logic for placing new monsters
                if (!player.isOnTheirEdge(x, y)) { // New monsters still on starting edge
                    message = "New monsters can only be played on your starting edge.";
                }
                // Potentially add a limit to how many monsters can be on board or placed per turn in main game
            }
        }

        if (message) {
            this.logEvent(`Placement failed for ${playerId} at (${x},${y}): ${message}`);
            return { success: false, message: message };
        }

        // If all checks pass
        const monsterId = player.generateMonsterId();
        const newMonster = new Monster(monsterId, monsterType, playerId, x, y);

        if (this.board.setMonsterAt(x, y, newMonster)) {
            player.addMonster(newMonster);
            this.logEvent(`${playerId} placed ${monsterType} (ID: ${monsterId}) at (${x},${y}). Player monsters: ${player.getMonsterCount()}`);

            // Monsters placed cannot move in the same turn they are played (original rule)
            newMonster.setMovedThisTurn(true);

            if (!player.setupComplete && player.getMonsterCount() >= INITIAL_MONSTERS_PER_PLAYER) {
                // Player has placed all initial monsters but hasn't confirmed by ending turn
                this.logEvent(`${playerId} has placed all ${INITIAL_MONSTERS_PER_PLAYER} initial monsters. Needs to end turn to finalize setup.`);
            }
            return { success: true, message: `${monsterType} placed!`, newMonsterData: newMonster.getPublicData() };
        } else {
            // Should not happen if previous checks are correct
            this.logEvent(`Placement failed for ${playerId} at (${x},${y}): Board error.`);
            return { success: false, message: "Failed to set monster on board." };
        }
    }

    isPathClear(startX, startY, endX, endY, movingPlayerId) {
        const dxNormalized = Math.sign(endX - startX);
        const dyNormalized = Math.sign(endY - startY);

        let currentX = startX + dxNormalized;
        let currentY = startY + dyNormalized;

        // Check all intermediate cells up to, but not including, the end cell
        while (currentX !== endX || currentY !== endY) {
            if (!this.board.isValidCoordinate(currentX, currentY)) {
                // This should ideally not be reached if move validation (range) is correct
                this.logEvent(`Path check failed: Invalid intermediate coordinate (${currentX},${currentY})`);
                return false;
            }
            const monsterInPath = this.board.getMonsterAt(currentX, currentY);
            if (monsterInPath && monsterInPath.ownerId !== movingPlayerId) {
                this.logEvent(`Path for ${movingPlayerId} from (${startX},${startY}) to (${endX},${endY}) is blocked by opponent's monster at (${currentX},${currentY}).`);
                return false; // Path blocked by an opponent's monster
            }
            // If it's an allied monster, path is clear to move over it.
            currentX += dxNormalized;
            currentY += dyNormalized;
        }
        return true; // Path is clear of opponent's monsters
    }

    resolveCombat(attacker, defender) {
        this.logEvent(`Combat started between Attacker ${attacker.type} (ID: ${attacker.id}, Owner: ${attacker.ownerId}) and Defender ${defender.type} (ID: ${defender.id}, Owner: ${defender.ownerId}) at (${defender.x}, ${defender.y})`);
        let attackerRemoved = false;
        let defenderRemoved = false;
        const attackerOwner = this.getPlayerById(attacker.ownerId);
        const defenderOwner = this.getPlayerById(defender.ownerId);

        if (!attackerOwner || !defenderOwner) {
            this.logEvent("Error: Combat involved a player not found. This should not happen.");
            // Decide how to handle this critical error. For now, assume combat doesn't proceed safely.
            return { combatOccurred: true, attackerSurvived: !!attackerOwner, defenderRemoved: !defenderOwner, attackerWasRemoved: !attackerOwner };
        }

        // Combat rules
        if (attacker.type === defender.type) {
            attackerRemoved = true;
            defenderRemoved = true;
            this.logEvent(`Clash of two ${attacker.type}s. Both are removed.`);
        } else {
            if (attacker.type === 'vampire' && defender.type === 'werewolf') { defenderRemoved = true; this.logEvent(`Vampire (Attacker) defeats Werewolf (Defender). Werewolf removed.`); }
            else if (attacker.type === 'werewolf' && defender.type === 'ghost') { defenderRemoved = true; this.logEvent(`Werewolf (Attacker) defeats Ghost (Defender). Ghost removed.`); }
            else if (attacker.type === 'ghost' && defender.type === 'vampire') { defenderRemoved = true; this.logEvent(`Ghost (Attacker) defeats Vampire (Defender). Vampire removed.`); }
            // If defender wins (attacker loses)
            else if (attacker.type === 'werewolf' && defender.type === 'vampire') { attackerRemoved = true; this.logEvent(`Vampire (Defender) defeats Werewolf (Attacker). Attacker Werewolf removed.`); }
            else if (attacker.type === 'ghost' && defender.type === 'werewolf') { attackerRemoved = true; this.logEvent(`Werewolf (Defender) defeats Ghost (Attacker). Attacker Ghost removed.`); }
            else if (attacker.type === 'vampire' && defender.type === 'ghost') { attackerRemoved = true; this.logEvent(`Ghost (Defender) defeats Vampire (Attacker). Attacker Vampire removed.`); }
            else {
                this.logEvent(`No specific combat rule for ${attacker.type} vs ${defender.type}. No effect from this combat interaction.`);
                // This scenario implies the attacker cannot move into the defender's square if no one is removed.
            }
        }

        // Process removals
        if (defenderRemoved) {
            const defenderPosition = { x: defender.x, y: defender.y }; // Store before defender object might become invalid
            this.board.removeMonsterAt(defenderPosition.x, defenderPosition.y);
            defenderOwner.removeMonster(defender.id);
            defenderOwner.incrementRemovedCount();
            this.logEvent(`${defender.type} (ID: ${defender.id}, Owner: ${defenderOwner.id}) removed from board at (${defenderPosition.x},${defenderPosition.y}). ${defenderOwner.id} removed count: ${defenderOwner.removedCount}`);
        }
        if (attackerRemoved) {
            // Attacker is removed from its original square, not the target square
            this.board.removeMonsterAt(attacker.x, attacker.y);
            attackerOwner.removeMonster(attacker.id);
            attackerOwner.incrementRemovedCount();
            this.logEvent(`${attacker.type} (ID: ${attacker.id}, Owner: ${attackerOwner.id}) removed from board at (${attacker.x},${attacker.y}). ${attackerOwner.id} removed count: ${attackerOwner.removedCount}`);
        }

        const attackerSurvived = !attackerRemoved;
        this.checkGameEndConditions(); // Check if this combat ended the game

        return {
            combatOccurred: true,
            attackerSurvived: attackerSurvived,
            defenderRemoved: defenderRemoved,
            attackerWasRemoved: attackerRemoved // Explicitly state if attacker was removed
        };
    }


    moveMonster(playerId, monsterId, newX, newY) {
        const player = this.getPlayerById(playerId);
        let message = "";

        // Initial checks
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

        // Monster specific checks
        if (!monsterToMove) { message = `Monster with ID ${monsterId} not found for player ${playerId}.`; }
        else if (monsterToMove.ownerId !== playerId) { message = `Monster ${monsterId} does not belong to you.`; } // Should be redundant if getMonsterById is correct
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

        // Validate movement type and range
        let validMovementType = false;
        // Horizontal or Vertical move
        if (((dx > 0 && dy === 0) || (dx === 0 && dy > 0)) && Math.max(dx, dy) <= this.monsterMaxMovementRange) {
            validMovementType = true;
        }
        // Diagonal move
        else if (dx > 0 && dy > 0 && dx === dy && dx <= this.monsterDiagonalMovementRange) {
            validMovementType = true;
        }

        if (!validMovementType) {
            message = `Move to (${newX},${newY}) is not a valid straight or diagonal move, or exceeds ${monsterToMove.type}'s movement range. (dx: ${dx}, dy: ${dy})`;
            this.logEvent(message);
            return { success: false, message: message, combatResult: null };
        }

        // Check path clearance (only if moving more than 1 square)
        // This checks for blocking *opponent* monsters in intermediate cells.
        if ((dx > 1 || dy > 1) && !this.isPathClear(oldX, oldY, newX, newY, playerId)) {
            message = `Path to (${newX},${newY}) is blocked by an opponent's monster.`;
            this.logEvent(message);
            return { success: false, message: message, combatResult: null };
        }

        const defenderInstance = this.board.getMonsterAt(newX, newY);

        // Case 1: Moving to an occupied cell by an enemy monster -> Resolve Combat
        if (defenderInstance && defenderInstance.ownerId !== playerId) {
            this.logEvent(`${playerId} moves ${monsterToMove.type} (ID: ${monsterId}) from (${oldX},${oldY}) to engage ${defenderInstance.type} (ID: ${defenderInstance.id}) at (${newX},${newY}).`);
            const combatResult = this.resolveCombat(monsterToMove, defenderInstance);

            if (combatResult.attackerSurvived && combatResult.defenderRemoved) {
                // Attacker won, defender removed. Move attacker to new cell.
                this.board.removeMonsterAt(oldX, oldY); // Remove attacker from old position
                this.board.setMonsterAt(newX, newY, monsterToMove); // Place attacker in new (defender's old) position
                monsterToMove.setMovedThisTurn(true);
                player.incrementMonstersMovedThisTurn();
                message = `${monsterToMove.type} moved to (${newX},${newY}) and defeated ${defenderInstance.type}.`;
                this.logEvent(message);
                return { success: true, message: message, combatResult: combatResult };
            } else if (combatResult.attackerSurvived && !combatResult.defenderRemoved) {
                // Attacker survived, but defender also survived (e.g., no combat rule, or specific scenario).
                // Attacker does NOT move to the new cell. Only its state (moved, count) is updated.
                monsterToMove.setMovedThisTurn(true);
                player.incrementMonstersMovedThisTurn();
                message = `${monsterToMove.type} engaged ${defenderInstance.type} at (${newX},${newY}) but did not defeat it. Attacker remains at (${oldX},${oldY}).`;
                this.logEvent(message);
                // Note: success is true because an action (attack attempt, using a move) occurred.
                // The client will see the monster didn't change position via gameStateUpdate if it wasn't removed.
                return { success: true, message: message, combatResult: combatResult };
            } else if (combatResult.attackerWasRemoved) {
                // Attacker was defeated and removed. Player's turn state updated.
                // The attacker is already removed from board and player in resolveCombat.
                player.incrementMonstersMovedThisTurn(); // Attempting to move/attack still counts as a monster move for the turn.
                message = `${monsterToMove.type} was defeated and removed while attempting to move/attack.`;
                this.logEvent(message);
                return { success: true, message: message, combatResult: combatResult };
            } else {
                 // Default case if combat occurred but no one was removed and attacker survived (e.g. Ghost vs Ghost where both should be removed)
                 // This path might indicate an unhandled combat outcome. For now, treat as "move failed to occupy"
                monsterToMove.setMovedThisTurn(true);
                player.incrementMonstersMovedThisTurn();
                message = `${monsterToMove.type} engaged ${defenderInstance.type} at (${newX},${newY}). Combat resolved, attacker remains.`;
                this.logEvent(message);
                return { success: true, message: message, combatResult: combatResult };
            }
        }
        // Case 2: Moving to an occupied cell by an allied monster
        else if (defenderInstance && defenderInstance.ownerId === playerId) {
            message = `Cannot move to a cell already occupied by another of your monsters (${newX},${newY}).`;
            this.logEvent(message);
            return { success: false, message: message, combatResult: null };
        }
        // Case 3: Moving to an empty cell
        else {
            if (this.board.moveMonster(oldX, oldY, newX, newY)) {
                monsterToMove.setMovedThisTurn(true);
                player.incrementMonstersMovedThisTurn();
                this.logEvent(`${playerId} moved ${monsterToMove.type} (ID: ${monsterId}) from (${oldX},${oldY}) to (${newX},${newY}). Moves this turn: ${player.monstersMovedThisTurnCount}.`);
                return { success: true, message: `${monsterToMove.type} moved!`, combatResult: null};
            } else {
                // Should not happen if board.moveMonster is robust and coordinates are valid
                message = "Error moving monster on board to an empty cell.";
                this.logEvent(message);
                return { success: false, message: message, combatResult: null };
            }
        }
    }


    checkGameEndConditions() {
        if (this.isOver) return; // Don't re-evaluate if already over

        this.logEvent("Checking game end conditions...");
        this.players.forEach(player => {
            if (player.removedCount >= this.maxRemovedMonsters && !player.isEliminated) {
                player.isEliminated = true;
                this.logEvent(`Player ${player.id} has been eliminated! (${player.removedCount} monsters removed).`);
            }
        });

        const activePlayers = this.players.filter(p => !p.isEliminated);

        if (this.players.length >= 2) { // Standard game condition
            if (activePlayers.length === 1) {
                this.isOver = true;
                this.winner = activePlayers[0].id;
                this.logEvent(`Game Over! Winner is ${this.winner}.`);
            } else if (activePlayers.length === 0) {
                // All players eliminated simultaneously (e.g. last two monsters kill each other)
                this.isOver = true;
                this.winner = null; // Draw or mutual destruction
                this.logEvent(`Game Over! All players eliminated or it's a draw.`);
            }
        } else if (this.players.length === 1 && activePlayers.length === 0) {
            // Scenario for a single player game ending, or error state
            this.isOver = true;
            this.winner = null;
            this.logEvent(`Game Over! No active players remaining (single player or error).`);
        }
        // If players.length < 1, it's an error state, isOver might be set by other logic.
    }


    determineNextPlayer() {
        this.checkGameEndConditions(); // Check if game ended before switching turns
        if (this.isOver) {
             this.logEvent("DetermineNextPlayer: Game is over, no next player.");
             return;
        }

        if (this.players.length < 2) {
            this.logEvent("DetermineNextPlayer: Not enough players to determine next. Game may end.");
            // If not already over, this is a critical state.
            if(!this.isOver) { this.isOver = true; this.winner = null; } // Or handle as appropriate
            return;
        }

        const eligiblePlayers = this.players.filter(p => !p.isEliminated);
        if (eligiblePlayers.length === 0) {
            this.logEvent("No eligible players remaining. Game should be over.");
            if (!this.isOver) this.isOver = true; // Ensure game over is flagged
            return;
        }
        if (eligiblePlayers.length === 1) {
            // This check is technically already in checkGameEndConditions, but good for safety.
            if (!this.isOver) {
                this.winner = eligiblePlayers[0].id;
                this.isOver = true;
                this.logEvent(`Game over! Winner determined by elimination (last one standing): ${this.winner}`);
            }
            return;
        }

        // Standard turn alternation for 2+ eligible players
        let currentPlayerIndexInFullList = this.players.findIndex(p => p.id === this.currentPlayerId);

        // Fallback if currentPlayerId is somehow invalid or not found (e.g. during first turn selection error)
        if (currentPlayerIndexInFullList === -1 && this.players.length > 0) {
            // Try to find the first non-eliminated player based on playerOrder or just index 0
            const playerOrder1 = this.players.find(p => p.playerOrder === 1 && !p.isEliminated);
            if (playerOrder1) {
                currentPlayerIndexInFullList = this.players.findIndex(p => p.id === playerOrder1.id);
            } else {
                 // Fallback to the first player in the array who is not eliminated
                 const firstEligibleFallback = this.players.findIndex(p => !p.isEliminated);
                 currentPlayerIndexInFullList = firstEligibleFallback !== -1 ? firstEligibleFallback : 0;
            }
            this.logEvent(`Current player ID ${this.currentPlayerId} not found or starting sequence, defaulting index to ${currentPlayerIndexInFullList}`);
        }


        let nextPlayerIdToSet = null;
        // Loop through players to find the next eligible one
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
                // This is a critical error state
                this.logEvent(`Critical Error: Next player ID ${this.currentPlayerId} set, but player object not found during alternation. Forcing game over.`);
                this.isOver = true;
                this.winner = null; // Or determine winner based on who was left, if any
            }
        } else {
            // Should not happen if eligiblePlayers.length >= 1
            this.logEvent("Error in turn determination: No valid next player found through alternation. Game might be over or in error state.");
            if (!this.isOver) this.isOver = true; // Force game over if not already.
            this.checkGameEndConditions(); // Re-check to be sure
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
        player.resetTurnState(); // Reset monster move state and monstersMovedThisTurnCount

        // If in setup phase and player has placed enough monsters, mark their setup as complete
        if (!this.allPlayersSetupComplete && !player.setupComplete && player.getMonsterCount() >= INITIAL_MONSTERS_PER_PLAYER) {
            player.setupComplete = true;
            this.logEvent(`${playerId} confirmed setup completion.`);
            this.checkAllPlayersSetup(); // This will check if all players are done and potentially start the main game
        }

        this.checkGameEndConditions(); // Check if ending the turn (e.g. by elimination) ended the game
        if (this.isOver) {
            this.logEvent("The game ended (detected before/during determining next player in endTurn).");
            return { success: true, newCurrentPlayerId: this.winner, gameEnded: true };
        }

        const oldCurrentPlayerId = this.currentPlayerId;
        this.determineNextPlayer(); // This will set the new currentPlayerId

        if (this.isOver) { // determineNextPlayer might also end the game
            this.logEvent("The game ended after determining the next player in endTurn.");
            return { success: true, newCurrentPlayerId: this.winner, gameEnded: true };
        }

        // Check if a new round starts (only if game is ongoing and all players have set up)
        if (this.currentPlayerId !== oldCurrentPlayerId && this.allPlayersSetupComplete) {
            const newCurrentPlayerObject = this.getPlayerById(this.currentPlayerId);
            const oldCurrentPlayerObject = this.getPlayerById(oldCurrentPlayerId);

            // Assuming 2 players and playerOrder is 1 and 2.
            // A new round starts when the turn goes from P2 back to P1 (or equivalent logic for more players).
            if (newCurrentPlayerObject && oldCurrentPlayerObject &&
                newCurrentPlayerObject.playerOrder === 1 && oldCurrentPlayerObject.playerOrder !== 1) {
                // This condition might need adjustment if playerOrder isn't strictly P1 having order 1
                // A more general approach for N players: if the new player's index in a turn sequence is 0.
                this.round++;
                this.logEvent(`Starting Round ${this.round}`);
            }
        }
        return { success: true, newCurrentPlayerId: this.currentPlayerId };
    }

    getGameState() {
        // Prepare player data, ensuring global stats are included if available from Player.getPublicData
        const playersPublicData = this.players.map(player =>
            player && typeof player.getPublicData === 'function' ? player.getPublicData() : { id: player?.id || 'unknown' }
        );

        // Add hasMovedThisTurn to monster data for client rendering
        const boardWithMoveState = this.board.getGridState().map((row, y) =>
            row.map((monsterCell, x) => {
                if (monsterCell) {
                    const monsterInstance = this.board.getMonsterAt(x,y); // Get the actual monster instance
                    return {
                        ...monsterCell, // Basic data: id, type, owner
                        hasMovedThisTurn: monsterInstance ? monsterInstance.hasMovedThisTurn : false
                    };
                }
                return null;
            })
        );

        return {
            gameId: this.gameId,
            board: boardWithMoveState, // Board with monster move state
            players: playersPublicData, // Array of public player data
            currentPlayerId: this.currentPlayerId,
            isOver: this.isOver,
            winner: this.winner,
            allPlayersSetupComplete: this.allPlayersSetupComplete,
            round: this.round,
            gameLog: this.gameLog.slice(-20) // Send last 20 log entries
        };
    }
}
module.exports = Game;