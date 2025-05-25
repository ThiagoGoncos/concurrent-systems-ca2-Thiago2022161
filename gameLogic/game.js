/*
 * ⚠️ AI-ASSISTED CODE NOTICE ⚠️
 * This file includes code generated or partially assisted by a generative AI tool (e.g., Gemini),
 * strictly for the purpose of developing game logic for the Monster Mayhem project. 
 * No part of this file involves or supports server-side or concurrency logic.
 */

const Board = require('./board'); // Imports the Board class to handle the game grid
const Player = require('./player'); // Imports the Player class
const Monster = require('./monster'); // Imports the Monster class

const GRID_SIZE = 10; // Size of the board is 10x10
const INITIAL_MONSTERS_PER_PLAYER = 10; // Each player can place 10 monsters at the beginning

class Game {
    constructor(playersArray = [], gameId) {
        this.gameId = gameId; // Unique ID to identify the game session
        this.gridSize = GRID_SIZE;
        this.board = new Board(this.gridSize); // Creates the game board
        this.players = Array.isArray(playersArray) ? playersArray : []; // Array of players in the game
        this.currentPlayerId = null; // Will store whose turn it is
        this.round = 1; // Game starts at round 1
        this.gameLog = []; // Stores logs for actions and events
        this.maxRemovedMonsters = 10; // A player is eliminated after losing 10 monsters
        this.isOver = false; // Flag to say if the game is finished
        this.winner = null; // Will store the winner's ID if someone wins
        this.allPlayersSetupComplete = false; // Tells if both players finished placing their monsters
        this.monsterMaxMovementRange = 3; // Max number of cells a monster can move (straight)
        this.monsterDiagonalMovementRange = 2; // Max number of cells a monster can move diagonally

        this.initializeGame(); // Starts the setup logic
    }

    initializeGame() {
        this.board.initialize(); // Resets and prepares the board

        if (this.players.length === 2) { // Only start if there are exactly 2 players
            this.logEvent(`Game ${this.gameId} created with players: ${this.players.map(p => p.id).join(' and ')}.`);

            this.players.forEach(p => {
                p.setupComplete = false; // Player hasn't finished setup yet
                p.monsters = {}; // Clear their monster list
                p.removedCount = 0; // No monsters removed yet
                p.isEliminated = false; // Player still in the game
                p.nextMonsterIdSuffix = 0; // Helps create unique monster IDs
                p.resetTurnState(); // Resets how many monsters they moved this turn
            });

            const playerWithOrder1 = this.players.find(p => p.playerOrder === 1); // Try to find the one who should start

            if (playerWithOrder1) {
                this.currentPlayerId = playerWithOrder1.id; // Set turn to playerOrder 1
            } else if (this.players.length > 0) {
                this.currentPlayerId = this.players[0].id; // Otherwise, pick the first player by default
            }

            this.logEvent(`Setup phase: First turn for Game ${this.gameId} determined: ${this.currentPlayerId}`);

            const firstPlayer = this.getPlayerById(this.currentPlayerId);
            if (firstPlayer) firstPlayer.resetTurnState(); // Prepares the first player's turn

        } else {
            // Wrong number of players, can't start
            this.logEvent(`Game ${this.gameId} created with an incorrect number of players: ${this.players.length}. Needs 2.`);
        }

        this.checkAllPlayersSetup(); // Check if setup is complete
    }

    logEvent(message) {
        const timestamp = new Date().toLocaleTimeString(); // Get current time
        const logEntry = `[${timestamp}][Game ${this.gameId}]: ${message}`; // Format log message
        this.gameLog.push(logEntry); // Save log
        if (this.gameLog.length > 100) {
            this.gameLog.shift(); // Keep only last 100 logs
        }
        console.log(logEntry); // Also show log in the console
    }

    getPlayerById(playerId) {
        return this.players.find(p => p.id === playerId); // Find a player using their ID
    }

    checkAllPlayersSetup() {
        if (this.players.length === 2) {
            const wasAlreadyComplete = this.allPlayersSetupComplete;
            this.allPlayersSetupComplete = this.players.every(p => p.setupComplete); // Check if both players are ready

            if (this.allPlayersSetupComplete && !wasAlreadyComplete) {
                this.logEvent("All players have completed setup. Main game phase begins!");

                this.currentPlayerId = this.players[Math.floor(Math.random() * this.players.length)].id; // Randomly select who starts

                this.logEvent(`Main game: First turn for Game ${this.gameId} randomly determined: ${this.currentPlayerId}`);

                const firstMainPlayer = this.getPlayerById(this.currentPlayerId);
                if (firstMainPlayer) firstMainPlayer.resetTurnState(); // Reset their turn status

                this.round = 1; // Start at round 1
                this.logEvent(`Starting Round ${this.round}`);
            }
        } else {
            this.allPlayersSetupComplete = false; // Setup can’t be complete if not 2 players
        }
        return this.allPlayersSetupComplete;
    }

    placeMonster(playerId, monsterType, x, y) {
    const player = this.getPlayerById(playerId); // Get the player object by their ID
    let message = "";

    // Check common placement errors
    if (!player) { message = "Player not found."; } // Player doesn't exist
    else if (this.isOver) { message = "The game is over."; } // Can't place after game ended
    else if (playerId !== this.currentPlayerId) { message = "Not your turn."; } // Not this player's turn
    else if (!this.board.isValidCoordinate(x, y)) { message = "Invalid placement coordinates."; } // Coordinates outside the board
    else if (this.board.getMonsterAt(x, y)) { message = "Cell is already occupied."; } // Another monster is already there
    else {
        // Check placement rules depending on game phase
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
        this.logEvent(`Placement failed for ${playerId} at (${x},${y}): ${message}`); // Log failure
        return { success: false, message: message };
    }

    const monsterId = player.generateMonsterId(); // Generate a unique ID for the monster
    const newMonster = new Monster(monsterId, monsterType, playerId, x, y); // Create a new monster instance

    // Try placing the monster on the board
    if (this.board.setMonsterAt(x, y, newMonster)) {
        player.addMonster(newMonster); // Add monster to the player's list
        this.logEvent(`${playerId} placed ${monsterType} (ID: ${monsterId}) at (${x},${y}). Player monsters: ${player.getMonsterCount()}`);
        newMonster.setMovedThisTurn(true); // Mark as already moved (so it can't move again this turn)

        // If this was the last monster to place in setup phase, remind the player to end turn
        if (!player.setupComplete && player.getMonsterCount() >= INITIAL_MONSTERS_PER_PLAYER) {
            this.logEvent(`${playerId} has placed all ${INITIAL_MONSTERS_PER_PLAYER} initial monsters. Needs to end turn to finalize setup.`);
        }

        return {
            success: true,
            message: `${monsterType} placed successfully at (${x},${y})!`,
            newMonsterData: newMonster.getPublicData()
        };
    }

    // If placement failed due to a board issue
    this.logEvent(`Placement failed for ${playerId} at (${x},${y}): Board error.`);
    return { success: false, message: "Failed to set monster on board." };
}

isPathClear(startX, startY, endX, endY, movingPlayerId) {
    // Get the direction to move in x and y (normalized to -1, 0, or 1)
    const dxNormalized = Math.sign(endX - startX);
    const dyNormalized = Math.sign(endY - startY);
    let currentX = startX + dxNormalized;
    let currentY = startY + dyNormalized;

    // Check each cell along the path
    while (currentX !== endX || currentY !== endY) {
        if (!this.board.isValidCoordinate(currentX, currentY)) {
            this.logEvent(`Path check failed: Invalid intermediate coordinate (${currentX},${currentY})`);
            return false;
        }
        const monsterInPath = this.board.getMonsterAt(currentX, currentY);

        // If an enemy is blocking the way, return false
        if (monsterInPath && monsterInPath.ownerId !== movingPlayerId) {
            this.logEvent(`Path for ${movingPlayerId} from (${startX},${startY}) to (${endX},${endY}) is blocked by opponent's monster at (${currentX},${currentY}).`);
            return false;
        }

        // Move to the next step in the path
        currentX += dxNormalized;
        currentY += dyNormalized;
    }
    return true; // Path is clear
}

resolveCombat(attacker, defender) {
    this.logEvent(`Combat started between Attacker ${attacker.type} (ID: ${attacker.id}, Owner: ${attacker.ownerId}) and Defender ${defender.type} (ID: ${defender.id}, Owner: ${defender.ownerId}) at (${defender.x}, ${defender.y})`);

    let attackerRemoved = false;
    let defenderRemoved = false;

    const attackerOwner = this.getPlayerById(attacker.ownerId);
    const defenderOwner = this.getPlayerById(defender.ownerId);

    if (!attackerOwner || !defenderOwner) {
        this.logEvent("Error: Combat involved a player not found. This should not happen.");
        return {
            combatOccurred: true,
            attackerSurvived: !!attackerOwner,
            defenderRemoved: !defenderOwner,
            attackerWasRemoved: !attackerOwner
        };
    }

    // Rule: same monster type = both are removed
    if (attacker.type === defender.type) {
        attackerRemoved = true;
        defenderRemoved = true;
        this.logEvent(`Clash of two ${attacker.type}s. Both are removed.`);
    } else {
        // Rock-paper-scissors combat logic
        if (attacker.type === 'vampire' && defender.type === 'werewolf') {
            defenderRemoved = true;
            this.logEvent(`Vampire (Attacker) defeats Werewolf (Defender). Werewolf removed.`);
        }
        else if (attacker.type === 'werewolf' && defender.type === 'ghost') {
            defenderRemoved = true;
            this.logEvent(`Werewolf (Attacker) defeats Ghost (Defender). Ghost removed.`);
        }
        else if (attacker.type === 'ghost' && defender.type === 'vampire') {
            defenderRemoved = true;
            this.logEvent(`Ghost (Attacker) defeats Vampire (Defender). Vampire removed.`);
        }
        else if (attacker.type === 'werewolf' && defender.type === 'vampire') {
            attackerRemoved = true;
            this.logEvent(`Vampire (Defender) defeats Werewolf (Attacker). Attacker Werewolf removed.`);
        }
        else if (attacker.type === 'ghost' && defender.type === 'werewolf') {
            attackerRemoved = true;
            this.logEvent(`Werewolf (Defender) defeats Ghost (Attacker). Attacker Ghost removed.`);
        }
        else if (attacker.type === 'vampire' && defender.type === 'ghost') {
            attackerRemoved = true;
            this.logEvent(`Ghost (Defender) defeats Vampire (Attacker). Attacker Vampire removed.`);
        }
        else {
            this.logEvent(`No specific combat rule for ${attacker.type} vs ${defender.type}. No effect from this combat interaction.`);
        }
    }

    // Remove defender if needed
    if (defenderRemoved) {
        const defenderPosition = { x: defender.x, y: defender.y };
        this.board.removeMonsterAt(defenderPosition.x, defenderPosition.y); // Remove from board
        defenderOwner.removeMonster(defender.id); // Remove from player's list
        defenderOwner.incrementRemovedCount(); // Count the removal
        this.logEvent(`${defender.type} (ID: ${defender.id}, Owner: ${defenderOwner.id}) removed from board at (${defenderPosition.x},${defenderPosition.y}). ${defenderOwner.id} removed count: ${defenderOwner.removedCount}`);
    }

    // Remove attacker if needed
    if (attackerRemoved) {
        this.board.removeMonsterAt(attacker.x, attacker.y);
        attackerOwner.removeMonster(attacker.id);
        attackerOwner.incrementRemovedCount();
        this.logEvent(`${attacker.type} (ID: ${attacker.id}, Owner: ${attackerOwner.id}) removed from board at (${attacker.x},${attacker.y}). ${attackerOwner.id} removed count: ${attackerOwner.removedCount}`);
    }

    const attackerSurvived = !attackerRemoved;
    this.checkGameEndConditions(); // Check if the game ended after this fight

    return {
        combatOccurred: true,
        attackerSurvived: attackerSurvived,
        defenderRemoved: defenderRemoved,
        attackerWasRemoved: attackerRemoved
    };
}

   moveMonster(playerId, monsterId, newX, newY) {
    const player = this.getPlayerById(playerId); // Get the player trying to move
    let message = "";

    // Check if move is allowed
    if (!player) { message = "Player not found."; }
    else if (this.isOver) { message = "The game is over."; }
    else if (playerId !== this.currentPlayerId) { message = "Not your turn."; }
    else if (!this.allPlayersSetupComplete) { message = "Wait for all players to complete initial setup."; }
    else if (!player.canMoveMoreMonstersThisTurn()) { message = `Move limit of ${player.maxMonstersToMovePerTurn} monsters reached for this turn.`; }

    // If move not allowed, log and return error
    if (message) {
        this.logEvent(`Move attempt failed for ${playerId} (monster ${monsterId}): ${message}`);
        return { success: false, message: message, combatResult: null };
    }

    const monsterToMove = player.getMonsterById(monsterId); // Get the monster object

    // Check if monster is valid and can move
    if (!monsterToMove) { message = `Monster with ID ${monsterId} not found for player ${playerId}.`; }
    else if (monsterToMove.ownerId !== playerId) { message = `Monster ${monsterId} does not belong to you.`; }
    else if (monsterToMove.hasMovedThisTurn) { message = `Monster ${monsterId} (${monsterToMove.type}) has already moved this turn.`; }
    else if (!this.board.isValidCoordinate(newX, newY)) { message = `Destination coordinates (${newX},${newY}) are invalid.`; }

    // If any problem with the monster or the move
    if (message) {
        this.logEvent(`Move attempt failed for ${playerId} (monster ${monsterToMove ? monsterToMove.type : monsterId}): ${message}`);
        return { success: false, message: message, combatResult: null };
    }

    const oldX = monsterToMove.x;
    const oldY = monsterToMove.y;
    const dx = Math.abs(newX - oldX);
    const dy = Math.abs(newY - oldY);

    let validMovementType = false;

    // Check if move is straight (max 3 cells) or diagonal (max 2)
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

    // Check if path is clear when moving more than 1 cell
    if ((dx > 1 || dy > 1) && !this.isPathClear(oldX, oldY, newX, newY, playerId)) {
        message = `Path to (${newX},${newY}) is blocked by an opponent's monster.`;
        this.logEvent(message);
        return { success: false, message: message, combatResult: null };
    }

    const defenderInstance = this.board.getMonsterAt(newX, newY); // Check if destination has enemy

    let successMessage = "";

    if (defenderInstance && defenderInstance.ownerId !== playerId) {
        // If there's an enemy monster, resolve combat
        this.logEvent(`${playerId} moves ${monsterToMove.type} (ID: ${monsterId}) from (${oldX},${oldY}) to engage ${defenderInstance.type} (ID: ${defenderInstance.id}) at (${newX},${newY}).`);
        const combatResult = this.resolveCombat(monsterToMove, defenderInstance);

        if (combatResult.attackerSurvived && combatResult.defenderRemoved) {
            this.board.removeMonsterAt(oldX, oldY); // Remove from old position
            this.board.setMonsterAt(newX, newY, monsterToMove); // Move to new position
            monsterToMove.setMovedThisTurn(true);
            player.incrementMonstersMovedThisTurn();
            successMessage = `${monsterToMove.type} moved to (${newX},${newY}) and defeated ${defenderInstance.type}.`;
            this.logEvent(successMessage);
            return { success: true, message: successMessage, combatResult: combatResult };
        } else if (combatResult.attackerSurvived && !combatResult.defenderRemoved) {
            // Attack failed, attacker stays in old position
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
            // Combat result but no monster was removed
            monsterToMove.setMovedThisTurn(true);
            player.incrementMonstersMovedThisTurn();
            successMessage = `${monsterToMove.type} engaged ${defenderInstance.type} at (${newX},${newY}). Combat resolved, attacker remains.`;
            this.logEvent(successMessage);
            return { success: true, message: successMessage, combatResult: combatResult };
        }
    } else if (defenderInstance && defenderInstance.ownerId === playerId) {
        // Can't move into a cell occupied by your own monster
        message = `Cannot move to a cell already occupied by another of your monsters (${newX},${newY}).`;
        this.logEvent(message);
        return { success: false, message: message, combatResult: null };
    }

    // If the destination is empty and move is valid, just move
    if (this.board.moveMonster(oldX, oldY, newX, newY)) {
        monsterToMove.setMovedThisTurn(true);
        player.incrementMonstersMovedThisTurn();
        successMessage = `${monsterToMove.type} moved successfully to (${newX},${newY})!`;
        this.logEvent(`${playerId} moved ${monsterToMove.type} (ID: ${monsterId}) from (${oldX},${oldY}) to (${newX},${newY}). Moves this turn: ${player.monstersMovedThisTurnCount}.`);
        return { success: true, message: successMessage, combatResult: null };
    } else {
        message = "Error moving monster on board to an empty cell.";
        this.logEvent(message);
        return { success: false, message: message, combatResult: null };
    }
}
    checkGameEndConditions() {
    if (this.isOver) return; // Don't check again if the game is already over

    this.logEvent("Checking game end conditions...");
    
    // Mark any player as eliminated if they lost too many monsters
    this.players.forEach(player => {
        if (player.removedCount >= this.maxRemovedMonsters && !player.isEliminated) {
            player.isEliminated = true;
            this.logEvent(`Player ${player.id} has been eliminated! (${player.removedCount} monsters removed).`);
        }
    });

    const activePlayers = this.players.filter(p => !p.isEliminated); // Players still in the game

    // Decide winner or if it's a draw
    if (this.players.length >= 2) {
        if (activePlayers.length === 1) {
            this.isOver = true;
            this.winner = activePlayers[0].id; // Last player standing wins
            this.logEvent(`Game Over! Winner is ${this.winner}.`);
        } else if (activePlayers.length === 0) {
            this.isOver = true;
            this.winner = null; // No one wins
            this.logEvent(`Game Over! All players eliminated or it's a draw.`);
        }
    } else if (this.players.length === 1 && activePlayers.length === 0) {
        // If there's only one player and they're eliminated
        this.isOver = true;
        this.winner = null;
        this.logEvent(`Game Over! No active players remaining (single player or error).`);
    }
}

determineNextPlayer() {
    this.checkGameEndConditions(); // Always check if the game has ended first
    if (this.isOver) {
         this.logEvent("DetermineNextPlayer: Game is over, no next player.");
         return;
    }

    if (this.players.length < 2) {
        this.logEvent("DetermineNextPlayer: Not enough players to determine next. Game may end.");
        if(!this.isOver) { this.isOver = true; this.winner = null; }
        return;
    }

    const eligiblePlayers = this.players.filter(p => !p.isEliminated); // Who is still in the game

    if (eligiblePlayers.length === 0) {
        this.logEvent("No eligible players remaining. Game should be over.");
        if (!this.isOver) this.isOver = true;
        return;
    }
    if (eligiblePlayers.length === 1) {
        // Only one player left = winner
        if (!this.isOver) {
            this.winner = eligiblePlayers[0].id;
            this.isOver = true;
            this.logEvent(`Game over! Winner determined by elimination (last one standing): ${this.winner}`);
        }
        return;
    }

    // Find the current player in the list
    let currentPlayerIndexInFullList = this.players.findIndex(p => p.id === this.currentPlayerId);

    // If current player is not found, default to first eligible player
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

    // Loop through the list to find the next eligible player
    let nextPlayerIdToSet = null;
    for (let i = 1; i <= this.players.length; i++) {
        const nextPotentialIndex = (currentPlayerIndexInFullList + i) % this.players.length;
        const potentialNextPlayer = this.players[nextPotentialIndex];
        if (potentialNextPlayer && !potentialNextPlayer.isEliminated) {
            nextPlayerIdToSet = potentialNextPlayer.id;
            break;
        }
    }

    // Set the next player's turn
    if (nextPlayerIdToSet) {
        this.currentPlayerId = nextPlayerIdToSet;
        const nextPlayerObject = this.getPlayerById(this.currentPlayerId);
        if (nextPlayerObject) {
            nextPlayerObject.resetTurnState(); // Allow their monsters to move again
            this.logEvent(`Next turn for: ${this.currentPlayerId}. Monsters reset for movement.`);
        } else {
            // Serious error: player not found
            this.logEvent(`Critical Error: Next player ID ${this.currentPlayerId} set, but player object not found during alternation. Forcing game over.`);
            this.isOver = true;
            this.winner = null;
        }
    } else {
        // Something went wrong
        this.logEvent("Error in turn determination: No valid next player found through alternation. Game might be over or in error state.");
        if (!this.isOver) this.isOver = true;
        this.checkGameEndConditions();
    }
}

endTurn(playerId) {
    const player = this.getPlayerById(playerId); // Get player ending the turn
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
    player.resetTurnState(); // Reset their monster moves

    // If player placed all initial monsters, mark setup complete
    if (!this.allPlayersSetupComplete && !player.setupComplete && player.getMonsterCount() >= INITIAL_MONSTERS_PER_PLAYER) {
        player.setupComplete = true;
        this.logEvent(`${playerId} confirmed setup completion.`);
        this.checkAllPlayersSetup();
    }

    // Check if game should end after this turn
    this.checkGameEndConditions();
    if (this.isOver) {
        this.logEvent("The game ended (detected before/during determining next player in endTurn).");
        return { success: true, newCurrentPlayerId: this.winner, gameEnded: true };
    }

    const oldCurrentPlayerId = this.currentPlayerId;
    this.determineNextPlayer(); // Choose the next player

    if (this.isOver) {
        this.logEvent("The game ended after determining the next player in endTurn.");
        return { success: true, newCurrentPlayerId: this.winner, gameEnded: true };
    }

    // If we completed a round (back to player 1), increase the round count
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
    // Build a simplified public version of each player for the frontend
    const playersPublicData = this.players.map(player =>
        player && typeof player.getPublicData === 'function' ? player.getPublicData() : { id: player?.id || 'unknown' }
    );

    // Build board state from the player's perspective
    const boardWithMoveState = this.board.getGridState().map((row, y) =>
        row.map((monsterCell, x) => {
            if (monsterCell) {
                const monsterInstance = this.board.getMonsterAt(x,y);
                // Hide enemy monsters during setup phase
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

    // Return full game status for the frontend
    return {
        gameId: this.gameId,
        board: boardWithMoveState,
        players: playersPublicData,
        currentPlayerId: this.currentPlayerId,
        isOver: this.isOver,
        winner: this.winner,
        allPlayersSetupComplete: this.allPlayersSetupComplete,
        round: this.round,
        gameLog: this.gameLog.slice(-20) // Show last 20 log messages
    };
}
}

module.exports = Game; // Export this class so we can use it in other files