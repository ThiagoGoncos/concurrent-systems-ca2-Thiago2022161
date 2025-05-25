/*
 * ⚠️ AI-ASSISTED CODE CLARIFICATION ⚠️
 * While parts of this file may have been assisted by a generative AI tool (e.g., Gemini),
 * such assistance was used ONLY for game logic, or non-server/non-concurrent structures.
 * No AI-generated code was used for backend (web server) or concurrent programming components.
 * This file fully respects the academic restriction: no AI used for server or concurrency tasks.
 */

const GRID_SIZE = 10; // Size of the game board (10x10 grid)
const CONCEPTUAL_P1_VISUAL_ID = 'p1Visual'; // Used to identify player 1 visuals
const CONCEPTUAL_P2_VISUAL_ID = 'p2Visual'; // Used to identify player 2 visuals

// This defines the style and colors for each player on the board
const PLAYER_VISUAL_IDENTITIES = {
    [CONCEPTUAL_P1_VISUAL_ID]: { name: "P1", uiTextClass: 'player1-text-style', cellBgClass: 'occupied-by-player1', monsterTextClass: 'monster-text-player1', edgeZoneClass: 'player1-edge-zone' },
    [CONCEPTUAL_P2_VISUAL_ID]: { name: "P2", uiTextClass: 'player2-text-style', cellBgClass: 'occupied-by-player2', monsterTextClass: 'monster-text-player2', edgeZoneClass: 'player2-edge-zone' },
};

// Icons for each monster type
const MONSTER_EMOJIS = { vampire: '🧛', werewolf: '🐺', ghost: '👻' };
const MONSTER_MAX_MOVEMENT_RANGE = 3; // Max distance a monster can move
const MONSTER_DIAGONAL_MOVEMENT_RANGE = 2; // Diagonal movement is limited
const INITIAL_MONSTERS_PER_PLAYER = 10; // How many monsters each player starts with

// Game state variables
let currentPlayerId = null; // Whose turn it is
let selectedMonsterType = null; // Selected type to place
let selectedMonsterOnBoard = null; // Selected monster already on board
let boardState = Array(GRID_SIZE).fill(null).map(() => Array(GRID_SIZE).fill(null)); // 2D grid representing the board
let playerStats = {}; // Stats for each player in the game
let menuPlayerStats = { totalGamesPlayedGlobally: 0 }; // Stats for menu display
let placementMode = false; // Whether we're in monster placement mode
let allPlayersSetupComplete = false; // Flag to block movement until setup is done
let localPlayerInfo = { id: null, username: null, socketId: null, playerOrder: null }; // Info about the current user
let gameId = null;
let displayedLogTimestamps = new Set(); // To avoid showing the same log message twice

// Getting references to important HTML elements
const menuView = document.getElementById('menu-view');
const lobbyView = document.getElementById('lobby-view');
const gameView = document.getElementById('game-view');
const usernameInput = document.getElementById('username-input');
const connectBtn = document.getElementById('connect-btn');
const totalGamesDisplay = document.getElementById('total-games-display');
const playerStatsDisplay = document.getElementById('player-stats-display');
const lobbyMessage = document.getElementById('lobby-message');
const gameBoard = document.getElementById('game-board');
const turnInfo = document.getElementById('turn-info');

// Elements to show Player 1 and Player 2 info
const p1UsernameDisplay = document.getElementById('p1-username-display');
const p1MonstersEl = document.getElementById('p1-monsters');
const p1RemovedEl = document.getElementById('p1-removed');
const p1GlobalWinsEl = document.getElementById('p1-global-wins');
const p1GlobalLossesEl = document.getElementById('p1-global-losses');
const p1GlobalGamesEl = document.getElementById('p1-global-games');

const p2UsernameDisplay = document.getElementById('p2-username-display');
const p2MonstersEl = document.getElementById('p2-monsters');
const p2RemovedEl = document.getElementById('p2-removed');
const p2GlobalWinsEl = document.getElementById('p2-global-wins');
const p2GlobalLossesEl = document.getElementById('p2-global-losses');
const p2GlobalGamesEl = document.getElementById('p2-global-games');

const gameLog = document.getElementById('game-log');

// Buttons to select monster types
const monsterTypeButtons = [
    document.getElementById('vampire-btn'),
    document.getElementById('werewolf-btn'),
    document.getElementById('ghost-btn')
].filter(btn => btn != null);

const endTurnBtn = document.getElementById('end-turn-btn');

// Message modal (alerts during the game)
const messageBox = document.getElementById('message-box');
const messageText = document.getElementById('message-text');
const messageOkBtn = document.getElementById('message-ok-btn');

let socket; // WebSocket connection

// === UI view transitions ===

// Show the initial menu screen
function showMenuView() {
    menuView.classList.remove('hidden');
    lobbyView.classList.add('hidden');
    gameView.classList.add('hidden');
    if (connectBtn) {
        connectBtn.disabled = false;
        connectBtn.textContent = "Join / Start Game";
    }
    updateMenuStatsUI(); // Refresh stats
}

// Show the lobby while waiting for an opponent
function showLobbyView(message = "Looking for an opponent...") {
    menuView.classList.add('hidden');
    lobbyView.classList.remove('hidden');
    gameView.classList.add('hidden');
    if (lobbyMessage) lobbyMessage.textContent = message;
}

// Show the actual game screen
function showGameView() {
    menuView.classList.add('hidden');
    lobbyView.classList.add('hidden');
    gameView.classList.remove('hidden');
    initializeBoard(); // Draw the grid
    displayedLogTimestamps.clear(); // Reset logs
}

// Get player's name using their ID (used when rendering info)
function getPlayerNameFromGameState(pId, playersArray) {
    if (playersArray && Array.isArray(playersArray)) {
        const player = playersArray.find(pl => pl.id === pId);
        if (player && player.username) return player.username;
    }
    if (playerStats[pId] && playerStats[pId].username) {
        return playerStats[pId].username;
    }
    if (localPlayerInfo && localPlayerInfo.id === pId) {
        return localPlayerInfo.username;
    }
    return pId || "Opponent";
}

// Adds a message to the game log UI (bottom box)
function logMessage(message, isSuccess = false, isError = false) {
    if (!gameLog) return;
    const p = document.createElement('p');
    p.textContent = message;
    if (isSuccess) p.classList.add('log-success');
    if (isError) p.classList.add('log-error');

    while (gameLog.childNodes.length > 50) {
        gameLog.removeChild(gameLog.firstChild); // Keep log clean
    }
    gameLog.appendChild(p);
    gameLog.scrollTop = gameLog.scrollHeight;
}

// Show a pop-up message to the player
function showMessage(text) {
    if (messageBox && messageText && messageOkBtn) {
        messageText.textContent = text;
        messageBox.classList.remove('hidden');
    } else {
        alert(text);
    }
}
if (messageOkBtn) messageOkBtn.addEventListener('click', () => {
    if (messageBox) messageBox.classList.add('hidden');
});

// Clears any monster or button selection
function clearSelection() {
    selectedMonsterType = null;
    selectedMonsterOnBoard = null;
    placementMode = false;
    monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
    if (!gameView.classList.contains('hidden')) {
        renderBoard();
    }
}

// Creates the 10x10 board with clickable cells
function initializeBoard() {
    if (!gameBoard) return;
    gameBoard.innerHTML = '';
    for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
            const cell = document.createElement('div');
            cell.classList.add('cell');
            cell.dataset.x = x;
            cell.dataset.y = y;
            cell.addEventListener('click', () => onCellClick(x, y)); // Handle click
            gameBoard.appendChild(cell);
        }
    }
}

// Updates the board display based on the game state
function renderBoard() {
    if (gameView.classList.contains('hidden') || !gameBoard) return;
    const cells = gameBoard.querySelectorAll('.cell');
    const uiP1DataForBoard = Object.values(playerStats).find(p => p && p.playerOrder === 1);
    const uiP2DataForBoard = Object.values(playerStats).find(p => p && p.playerOrder === 2);

    cells.forEach(cell => {
        const x = parseInt(cell.dataset.x);
        const y = parseInt(cell.dataset.y);
        const monsterData = boardState[y] ? boardState[y][x] : null;

        cell.innerHTML = '';
        cell.className = 'cell';

        // Paints the edge zones
        if (uiP1DataForBoard && uiP1DataForBoard.edge && uiP1DataForBoard.visualIdentity &&
            ((uiP1DataForBoard.edge.type === 'row' && y === uiP1DataForBoard.edge.index) ||
             (uiP1DataForBoard.edge.type === 'column' && x === uiP1DataForBoard.edge.index))) {
            cell.classList.add(uiP1DataForBoard.visualIdentity.edgeZoneClass);
        }

        if (uiP2DataForBoard && uiP2DataForBoard.edge && uiP2DataForBoard.visualIdentity &&
            ((uiP2DataForBoard.edge.type === 'row' && y === uiP2DataForBoard.edge.index) ||
             (uiP2DataForBoard.edge.type === 'column' && x === uiP2DataForBoard.edge.index))) {
            cell.classList.add(uiP2DataForBoard.visualIdentity.edgeZoneClass);
        }

        // Show monster emoji and color
        if (monsterData && monsterData.type && monsterData.owner) {
            const monsterEmojiSpan = document.createElement('span');
            monsterEmojiSpan.textContent = MONSTER_EMOJIS[monsterData.type] || '?';
            const ownerDisplayData = playerStats[monsterData.owner];
            if (ownerDisplayData && ownerDisplayData.visualIdentity) {
                cell.classList.add(ownerDisplayData.visualIdentity.cellBgClass);
                monsterEmojiSpan.classList.add(ownerDisplayData.visualIdentity.monsterTextClass);
            } else {
                cell.classList.add('occupied-by-default');
            }
            cell.appendChild(monsterEmojiSpan);

            // Gray out if monster has already moved
            if (monsterData.hasMovedThisTurn && allPlayersSetupComplete) {
                cell.classList.add('monster-moved');
            }
        }

        // Highlight selected monster or valid move options
        if (selectedMonsterOnBoard && selectedMonsterOnBoard.x === x && selectedMonsterOnBoard.y === y) {
            cell.classList.add('selected');
        } else if (selectedMonsterOnBoard && isValidMove(selectedMonsterOnBoard, x, y, boardState, localPlayerInfo.id)) {
            cell.classList.add('valid-move');
        }
    });
}

function updateMenuStatsUI() {
    // Updates the menu with total games and current player's stats
    if (totalGamesDisplay) {
        totalGamesDisplay.textContent = menuPlayerStats.totalGamesPlayedGlobally || 0;
    }
    if (playerStatsDisplay && localPlayerInfo.username) {
        const stats = menuPlayerStats[localPlayerInfo.username];
        if (stats) {
            const gamesPlayedText = stats.gamesPlayed !== undefined ? ` / Played: ${stats.gamesPlayed}` : '';
            playerStatsDisplay.innerHTML = `<span class="font-bold text-teal-400">${localPlayerInfo.username}</span> (Wins: ${stats.wins || 0} / Losses: ${stats.losses || 0}${gamesPlayedText})`;
        } else {
            // If stats are not available, show default zeroes
            playerStatsDisplay.innerHTML = `<span class="font-bold text-teal-400">${localPlayerInfo.username}</span> (Wins: 0 / Losses: 0 / Played: 0)`;
        }
    } else if (playerStatsDisplay) {
        // Fallback if username is missing
        playerStatsDisplay.innerHTML = `<span class="font-bold text-teal-400">N/A</span> (Wins: 0 / Losses: 0 / Played: 0)`;
    }
}

function updateInGamePlayerDisplays() {
    // Updates the player info boxes during the game
    if (gameView.classList.contains('hidden')) return;

    const uiP1Data = Object.values(playerStats).find(p => p && p.playerOrder === 1);
    const uiP2Data = Object.values(playerStats).find(p => p && p.playerOrder === 2);

    // === PLAYER 1 ===
    if (p1UsernameDisplay && p1MonstersEl && p1RemovedEl) {
        if (uiP1Data && uiP1Data.username) {
            p1UsernameDisplay.textContent = uiP1Data.username;
            p1MonstersEl.textContent = uiP1Data.monstersOnBoardCount || 0;
            p1RemovedEl.textContent = uiP1Data.removedCount || 0;
            if (uiP1Data.visualIdentity && p1UsernameDisplay.parentElement) {
                const h2 = p1UsernameDisplay.parentElement.querySelector('h2');
                if(h2) h2.className = `text-xl ${uiP1Data.visualIdentity.uiTextClass}`;
            }
            // Update global stats under player 1 box
            if (menuPlayerStats[uiP1Data.id]) {
                if(p1GlobalWinsEl) p1GlobalWinsEl.textContent = menuPlayerStats[uiP1Data.id].wins || 0;
                if(p1GlobalLossesEl) p1GlobalLossesEl.textContent = menuPlayerStats[uiP1Data.id].losses || 0;
                if(p1GlobalGamesEl) p1GlobalGamesEl.textContent = menuPlayerStats[uiP1Data.id].gamesPlayed || 0;
            } else {
                if(p1GlobalWinsEl) p1GlobalWinsEl.textContent = '0';
                if(p1GlobalLossesEl) p1GlobalLossesEl.textContent = '0';
                if(p1GlobalGamesEl) p1GlobalGamesEl.textContent = '0';
            }
        } else {
            // Default display if no data
            p1UsernameDisplay.textContent = "Player 1"; p1MonstersEl.textContent = "0"; p1RemovedEl.textContent = "0";
            if (p1UsernameDisplay.parentElement) {
                 const h2 = p1UsernameDisplay.parentElement.querySelector('h2');
                 if(h2) h2.className = `text-xl ${PLAYER_VISUAL_IDENTITIES[CONCEPTUAL_P1_VISUAL_ID].uiTextClass}`;
            }
            if(p1GlobalWinsEl) p1GlobalWinsEl.textContent = '0';
            if(p1GlobalLossesEl) p1GlobalLossesEl.textContent = '0';
            if(p1GlobalGamesEl) p1GlobalGamesEl.textContent = '0';
        }
    }

    // === PLAYER 2 ===
    if (p2UsernameDisplay && p2MonstersEl && p2RemovedEl) {
        if (uiP2Data && uiP2Data.username) {
            p2UsernameDisplay.textContent = uiP2Data.username;
            p2MonstersEl.textContent = uiP2Data.monstersOnBoardCount || 0;
            p2RemovedEl.textContent = uiP2Data.removedCount || 0;
            if (uiP2Data.visualIdentity && p2UsernameDisplay.parentElement) {
                const h2 = p2UsernameDisplay.parentElement.querySelector('h2');
                if(h2) h2.className = `text-xl ${uiP2Data.visualIdentity.uiTextClass}`;
            }
            if (menuPlayerStats[uiP2Data.id]) {
                if(p2GlobalWinsEl) p2GlobalWinsEl.textContent = menuPlayerStats[uiP2Data.id].wins || 0;
                if(p2GlobalLossesEl) p2GlobalLossesEl.textContent = menuPlayerStats[uiP2Data.id].losses || 0;
                if(p2GlobalGamesEl) p2GlobalGamesEl.textContent = menuPlayerStats[uiP2Data.id].gamesPlayed || 0;
            } else {
                if(p2GlobalWinsEl) p2GlobalWinsEl.textContent = '0';
                if(p2GlobalLossesEl) p2GlobalLossesEl.textContent = '0';
                if(p2GlobalGamesEl) p2GlobalGamesEl.textContent = '0';
            }
        } else {
            p2UsernameDisplay.textContent = "Player 2"; p2MonstersEl.textContent = "0"; p2RemovedEl.textContent = "0";
            if (p2UsernameDisplay.parentElement) {
                const h2 = p2UsernameDisplay.parentElement.querySelector('h2');
                if(h2) h2.className = `text-xl ${PLAYER_VISUAL_IDENTITIES[CONCEPTUAL_P2_VISUAL_ID].uiTextClass}`;
            }
            if(p2GlobalWinsEl) p2GlobalWinsEl.textContent = '0';
            if(p2GlobalLossesEl) p2GlobalLossesEl.textContent = '0';
            if(p2GlobalGamesEl) p2GlobalGamesEl.textContent = '0';
        }
    }
}

function updateTurnInfo() {
    // Controls the message above the game board that shows whose turn it is
    if (gameView.classList.contains('hidden') || !turnInfo) return;
    if (!currentPlayerId || !playerStats[currentPlayerId]) {
        turnInfo.textContent = "Waiting for game details..."; return;
    }

    const localPGameStats = playerStats[localPlayerInfo.id];
    const currentTurnPlayerGameStats = playerStats[currentPlayerId];
    const playerVisuals = currentTurnPlayerGameStats?.visualIdentity;
    const playerNameDisplay = getPlayerNameFromGameState(currentPlayerId, Object.values(playerStats));
    let turnMessage = `${playerNameDisplay}'s Turn`;

    if (currentTurnPlayerGameStats) {
        // Different message depending on game phase
        if (!allPlayersSetupComplete) {
            if (currentPlayerId === localPlayerInfo.id && !localPGameStats.setupComplete) {
                // You are placing your monsters
                turnMessage += ` (Setup: ${localPGameStats.monstersOnBoardCount || 0}/${INITIAL_MONSTERS_PER_PLAYER} monsters)`;
            } else if (currentPlayerId !== localPlayerInfo.id && localPGameStats.setupComplete && !currentTurnPlayerGameStats.setupComplete) {
                turnMessage = `${currentTurnPlayerGameStats.username || 'Opponent'} is placing monsters. Please wait...`;
            } else if (currentPlayerId !== localPlayerInfo.id && !localPGameStats.setupComplete && !currentTurnPlayerGameStats.setupComplete) {
                turnMessage = `${currentTurnPlayerGameStats.username || 'Opponent'} is placing monsters. Please wait for your turn to set up.`;
             } else if (localPGameStats.setupComplete && currentTurnPlayerGameStats.setupComplete && !allPlayersSetupComplete) {
                turnMessage = "Waiting for server to start the game..."; 
            }
        } else if (allPlayersSetupComplete) {
            // After setup, show how many monsters have moved
            turnMessage += ` (${currentTurnPlayerGameStats.monstersMovedThisTurn || 0}/${currentTurnPlayerGameStats.maxMonstersToMove || 5} monsters moved)`;
        }
    }

    turnInfo.textContent = turnMessage;
    turnInfo.className = `text-center mb-4 text-xl ${playerVisuals?.uiTextClass || ''}`;
}

function updateEndTurnButtonState() {
    // Enables or disables the "End Turn" button and monster buttons based on turn and game status
    if (gameView.classList.contains('hidden') || !endTurnBtn) return;

    const isMyTurn = currentPlayerId === localPlayerInfo.id;
    const localPStats = playerStats[localPlayerInfo.id];

    let gameIsEffectivelyOver = false;
    if(localPStats && localPStats.isEliminated) {
        gameIsEffectivelyOver = true;
    } else {
        const activePlayersInGame = Object.values(playerStats).filter(p=> p && !p.isEliminated);
        if (Object.keys(playerStats).length >= 1 && activePlayersInGame.length < 2 && allPlayersSetupComplete) {
             gameIsEffectivelyOver = true;
        }
    }

    // Disable "End Turn" button if not your turn, eliminated, or game is over
    if (gameIsEffectivelyOver || !isMyTurn || (localPStats && localPStats.isEliminated)){
         endTurnBtn.disabled = true;
    } else {
        endTurnBtn.disabled = false;
    }

    // Enable or disable monster selection buttons depending on turn and game phase
    monsterTypeButtons.forEach(btn => {
        if (!localPStats) { btn.disabled = true; return; }
        if (gameIsEffectivelyOver || !isMyTurn || localPStats.isEliminated) {
            btn.disabled = true;
        } else if (!allPlayersSetupComplete && !localPStats.setupComplete) {
            // Can only place monsters if still in setup and under limit
            btn.disabled = (localPStats.monstersOnBoardCount || 0) >= INITIAL_MONSTERS_PER_PLAYER || !!selectedMonsterOnBoard;
        } else if (allPlayersSetupComplete) {
            // Can only select monster if not already selected
            btn.disabled = !!selectedMonsterOnBoard;
        } else {
            btn.disabled = true;
        }
    });
}

// Checks if x and y are inside the board
function isCellValidForCoordinate(x, y) {
    return x >= 0 && x < GRID_SIZE && y >= 0 && y < GRID_SIZE;
}

// Checks if there's a clear path between origin and destination
function isPathClearClient(startX, startY, endX, endY, currentBoardState, movingPlayerId) {
    const dxNormalized = Math.sign(endX - startX);
    const dyNormalized = Math.sign(endY - startY);

    let currentX = startX + dxNormalized;
    let currentY = startY + dyNormalized;

    while (currentX !== endX || currentY !== endY) {
        if (!isCellValidForCoordinate(currentX, currentY)) {
            return false;
        }
        const monsterInPath = currentBoardState[currentY] ? currentBoardState[currentY][currentX] : null;
        // If there's a monster from the other player in the path, movement is blocked
        if (monsterInPath && monsterInPath.owner !== movingPlayerId) {
            return false;
        }
        currentX += dxNormalized;
        currentY += dyNormalized;
    }
    return true;
}

function isValidMove(monster, targetX, targetY, currentBoardState, movingPlayerId) {
    if (!monster || monster.owner !== movingPlayerId) return false; // Player can only move their own monster

    const startX = monster.x;
    const startY = monster.y;
    const dx = Math.abs(targetX - startX);
    const dy = Math.abs(targetY - startY);

    if (dx === 0 && dy === 0) return false; // Can't move to the same spot

    const targetCellContent = currentBoardState[targetY] ? currentBoardState[targetY][targetX] : null;
    if (targetCellContent && targetCellContent.owner === movingPlayerId) {
        return false; // Can't move to a cell already occupied by your own monster
    }

    let validMovementType = false;
    // Check if move is straight (up to 3) or diagonal (up to 2)
    if (((dx > 0 && dy === 0) || (dx === 0 && dy > 0)) && Math.max(dx, dy) <= MONSTER_MAX_MOVEMENT_RANGE) {
        validMovementType = true;
    } else if (dx > 0 && dy > 0 && dx === dy && dx <= MONSTER_DIAGONAL_MOVEMENT_RANGE) {
        validMovementType = true;
    }

    if (!validMovementType) {
        return false; // Not a valid direction or range
    }

    if ((dx > 1 || dy > 1)) {
        // If move is more than 1 cell, check if path is clear
        return isPathClearClient(startX, startY, targetX, targetY, currentBoardState, movingPlayerId);
    }

    return true;
}

function onCellClick(x, y) {
    if (!socket || !socket.connected) { showMessage("Not connected to server."); return; }

    const localGameStats = playerStats[localPlayerInfo.id];
    if (!localGameStats || localGameStats.isEliminated) { showMessage("You are eliminated or player data not found."); return; }

    if (currentPlayerId !== localPlayerInfo.id) { showMessage("Not your turn!"); return; }
    if (!gameId) { showMessage("Not in a game."); return; }

    // === Initial placement phase ===
    if (!allPlayersSetupComplete && !localGameStats.setupComplete) {
        if (placementMode && selectedMonsterType) {
            socket.emit('actionPlaceMonster', { gameId: gameId, type: selectedMonsterType, x, y }); // Place monster on board
        } else { showMessage("Select a monster type to place."); }

    // === Game phase: monster movement ===
    } else if (allPlayersSetupComplete) {
        const clickedCellMonsterData = boardState[y] ? boardState[y][x] : null;

        if (selectedMonsterOnBoard) {
            // Clicked same monster again? Deselect
            if (selectedMonsterOnBoard.x === x && selectedMonsterOnBoard.y === y) {
                clearSelection(); logMessage("Monster deselected.");
            } else if (isValidMove(selectedMonsterOnBoard, x, y, boardState, localPlayerInfo.id)) {
                // Valid move, emit action
                socket.emit('actionMoveMonster', {
                    gameId: gameId,
                    monsterId: selectedMonsterOnBoard.id,
                    newX: x, newY: y
                });
                clearSelection();
            } else {
                showMessage("Invalid move. Path may be blocked or target is out of range/occupied by an ally.");
            }

        } else {
            // Placing new monster on your edge during game
            if (placementMode && selectedMonsterType && localGameStats.isOnTheirEdge(x,y) && !clickedCellMonsterData) {
                socket.emit('actionPlaceMonster', { gameId: gameId, type: selectedMonsterType, x, y });

            // Selecting one of your own monsters to move
            } else if (clickedCellMonsterData && clickedCellMonsterData.owner === localPlayerInfo.id) {
                if (!clickedCellMonsterData.hasMovedThisTurn) {
                    if ((localGameStats.monstersMovedThisTurn || 0) < (localGameStats.maxMonstersToMove || 5)) {
                        selectedMonsterOnBoard = { ...clickedCellMonsterData, x, y, id: clickedCellMonsterData.id };
                        placementMode = false;
                        monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
                        selectedMonsterType = null;
                        logMessage(`Monster ${selectedMonsterOnBoard.type} (ID: ${selectedMonsterOnBoard.id}) selected. Click cell to move.`);
                        renderBoard();
                    } else {
                        showMessage("You have reached your monster move limit for this turn.");
                    }
                } else {
                    showMessage("This monster has already moved this turn.");
                }

            } else if (clickedCellMonsterData) {
                showMessage("You can only select your own monsters to move.");

            } else {
                if (placementMode && selectedMonsterType) showMessage("Place new monsters on your starting edge.");
                else showMessage("Select one of your monsters or a monster type to place.");
            }
        }

    } else {
        showMessage("Waiting for the other player to complete initial placement.");
    }
}

// When the player clicks a monster type button (🧛 🐺 👻)
monsterTypeButtons.forEach(button => {
    button.addEventListener('click', () => {
        const localGameStats = playerStats[localPlayerInfo.id];
        if (!localGameStats || currentPlayerId !== localPlayerInfo.id || localGameStats.isEliminated) return;

        if (selectedMonsterOnBoard) clearSelection(); // Deselect board monster if any

        const type = button.dataset.type;

        // === Initial placement phase ===
        if (!allPlayersSetupComplete && !localGameStats.setupComplete) {
            if ((localGameStats.monstersOnBoardCount || 0) < INITIAL_MONSTERS_PER_PLAYER) {
                if (selectedMonsterType === type && placementMode) {
                    clearSelection(); logMessage(`Type ${type} deselected.`);
                } else {
                    selectedMonsterType = type; placementMode = true;
                    monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
                    button.classList.add('selected-type');
                    logMessage(`Type ${type} selected. Click cell on your edge to place.`);
                }
            } else {
                showMessage(`Initial ${INITIAL_MONSTERS_PER_PLAYER} monsters placed. End turn.`);
            }

        // === Mid-game monster placement ===
        } else if (allPlayersSetupComplete) {
            if (selectedMonsterType === type && placementMode) {
                clearSelection(); logMessage(`Type ${type} deselected.`);
            } else {
                selectedMonsterType = type; placementMode = true; selectedMonsterOnBoard = null;
                monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
                button.classList.add('selected-type');
                logMessage(`Type ${type} selected. Click cell on your edge to place.`);
            }
        }

        updateEndTurnButtonState();
        renderBoard();
    });
});

// When player clicks the "End Turn" button
if (endTurnBtn) endTurnBtn.addEventListener('click', () => {
    if (!socket || !socket.connected) { showMessage("Not connected."); return; }
    const localGameStats = playerStats[localPlayerInfo.id];
    if (!localGameStats || currentPlayerId !== localPlayerInfo.id || localGameStats.isEliminated ) {
        showMessage("Not your turn or player data missing/eliminated."); return;
    }
    if (!gameId) { showMessage("Not in a game."); return; }

    // Can't end setup turn if not all monsters placed
    if (!localGameStats.setupComplete && (localGameStats.monstersOnBoardCount || 0) < INITIAL_MONSTERS_PER_PLAYER) {
        showMessage(`Place all ${INITIAL_MONSTERS_PER_PLAYER} monsters before ending setup.`); return;
    }

    socket.emit('actionEndTurn', { gameId: gameId });
    clearSelection();
});

// Updates game state and player info after receiving from server
function processGameData(data) {
    gameId = data.gameId || gameId;
    boardState = data.board || boardState;
    currentPlayerId = data.currentPlayerId || currentPlayerId;
    allPlayersSetupComplete = data.allPlayersSetupComplete !== undefined ? data.allPlayersSetupComplete : allPlayersSetupComplete;

    const newPlayerStats = {};
    if (data.players && data.players.length > 0) {
        // Sort players by order (1 or 2)
        const playersWithNumericOrder = data.players.map(p => ({...p, playerOrderNum: parseInt(p.playerOrder, 10) || 0 }));
        const sortedPlayers = playersWithNumericOrder.sort((a, b) => a.playerOrderNum - b.playerOrderNum);
        sortedPlayers.forEach(p_server => {
            if (p_server && p_server.id) {
                newPlayerStats[p_server.id] = { ...p_server };
                if (localPlayerInfo.id === p_server.id) {
                    localPlayerInfo.playerOrder = p_server.playerOrder;
                }
            }
        });
    }

    if (Object.keys(newPlayerStats).length > 0) {
        playerStats = newPlayerStats;
    }

    // Assign visual styles for each player
    const p1ForUI = Object.values(playerStats).find(p => p.playerOrder === 1);
    const p2ForUI = Object.values(playerStats).find(p => p.playerOrder === 2);
    if (p1ForUI && playerStats[p1ForUI.id]) {
        playerStats[p1ForUI.id].visualIdentity = PLAYER_VISUAL_IDENTITIES[CONCEPTUAL_P1_VISUAL_ID];
    }
    if (p2ForUI && playerStats[p2ForUI.id]) {
        playerStats[p2ForUI.id].visualIdentity = PLAYER_VISUAL_IDENTITIES[CONCEPTUAL_P2_VISUAL_ID];
    }

    return true;
}

document.addEventListener('DOMContentLoaded', () => {
    showMenuView(); // Show main menu when page loads

    if (connectBtn) connectBtn.addEventListener('click', () => {
        const enteredUsername = usernameInput.value.trim();
        if (enteredUsername === "") { showMessage("Please enter a username."); return; }

        connectBtn.disabled = true; connectBtn.textContent = "Connecting...";
        logMessage(`Attempting to connect as ${enteredUsername}...`);

        // Disconnect any previous socket connection
        if (socket && socket.connected) socket.disconnect();
        socket = io({ reconnectionAttempts: 3, timeout: 5000 }); // Try 3 times, wait up to 5 seconds

        socket.on('connect', () => {
            logMessage(`Connected! Registering as ${enteredUsername}.`);
            localPlayerInfo.username = enteredUsername;
            localPlayerInfo.socketId = socket.id;
            socket.emit('registerUser', { username: enteredUsername }); // Tell server who we are
        });

        socket.on('initialStats', (data) => {
            // Receive player stats and global stats from server
            if (data.totalGames !== undefined) menuPlayerStats.totalGamesPlayedGlobally = data.totalGames;
            localPlayerInfo.username = data.username;
            localPlayerInfo.id = data.username;
            if (!menuPlayerStats[data.username]) menuPlayerStats[data.username] = {};
            Object.assign(menuPlayerStats[data.username], data.userStats);
            updateMenuStatsUI(); // Refresh menu stats

            if (!gameView.classList.contains('hidden')) {
                updateInGamePlayerDisplays();
            }
        });

        socket.on('waitingForOpponent', (data) => {
            // Server says we're in the lobby, waiting for someone else
            showLobbyView(data.message);
        });

        socket.on('gameStarted', (data) => {
            // When the match starts
            const processedOk = processGameData(data);
            if (!processedOk) {
                showLobbyView("Error initializing game data. Please try reconnecting.");
                if(socket) socket.disconnect();
                return;
            }

            const opponentData = Object.values(playerStats).find(p => p.id !== localPlayerInfo.id);
            const opponentUsernameForLog = opponentData ? opponentData.username : "Opponent";

            logMessage(`Game ${gameId} started! Your opponent: ${opponentUsernameForLog}.`);
            logMessage(`It's ${getPlayerNameFromGameState(currentPlayerId, Object.values(playerStats))}'s turn.`);

            showGameView(); // Show board
            renderBoard(); // Draw initial board
            updateInGamePlayerDisplays();
            updateTurnInfo();
            updateEndTurnButtonState();
            clearSelection();
        });

        socket.on('gameStateUpdate', (data) => {
            // Server is sending updates (board, turn, stats, etc)
            if(!gameId || data.gameId !== gameId) return;
            const processedOk = processGameData(data);
            if (!processedOk) return;

            renderBoard();
            updateInGamePlayerDisplays();
            updateTurnInfo();
            updateEndTurnButtonState();

            if (currentPlayerId !== localPlayerInfo.id) {
                 clearSelection(); // Clear if it's not our turn
            } else {
                // If monster was removed or moved, clear selection
                if (selectedMonsterOnBoard &&
                    (!boardState[selectedMonsterOnBoard.y] ||
                     !boardState[selectedMonsterOnBoard.y][selectedMonsterOnBoard.x] ||
                      boardState[selectedMonsterOnBoard.y][selectedMonsterOnBoard.x]?.id !== selectedMonsterOnBoard.id )) {
                    clearSelection();
                }
            }

            // Print log messages from server if new
            if (data.gameLog && data.gameLog.length > 0) {
                data.gameLog.forEach(logEntry => {
                    const timestampMatch = logEntry.match(/^\[(.*?)\]/);
                    const entryTimestamp = timestampMatch ? timestampMatch[0] + logEntry.substring(logEntry.indexOf(']: ')+3, 30) : logEntry.substring(0,30);
                    if (!displayedLogTimestamps.has(entryTimestamp)) {
                        const logPrefixIndex = logEntry.indexOf(']: ');
                        const messageContent = logPrefixIndex !== -1 ? logEntry.substring(logPrefixIndex + 3).trim() : logEntry.trim();
                        logMessage(messageContent);
                        displayedLogTimestamps.add(entryTimestamp);
                    }
                });
                // Limit stored timestamps to avoid memory issues
                if (displayedLogTimestamps.size > 100) {
                    const oldTimestamps = Array.from(displayedLogTimestamps).slice(0, displayedLogTimestamps.size - 50);
                    oldTimestamps.forEach(ts => displayedLogTimestamps.delete(ts));
                }
            }
        });

        socket.on('gameOver', (data) => {
            allPlayersSetupComplete = true;
            const winnerId = data.winner;
            const playerIdsInGame = data.playersInGame || [];
            let loserId = null;
            let finalMessage = "Game Over! ";
            const finalPlayersList = (data.finalGameState && data.finalGameState.players) ? data.finalGameState.players : [];

            // Figure out who lost, based on winner
            if (winnerId) {
                if (playerIdsInGame.length > 0) {
                    loserId = playerIdsInGame.find(id => id !== winnerId);
                }
                if (!loserId && playerIdsInGame.length === 1 && winnerId === playerIdsInGame[0]) {
                    const opponentFromLocalCache = Object.values(playerStats).find(p => p.id !== winnerId);
                    if(opponentFromLocalCache) loserId = opponentFromLocalCache.id;
                }

                const winnerName = getPlayerNameFromGameState(winnerId, finalPlayersList) || winnerId;
                const loserNameText = loserId ? (getPlayerNameFromGameState(loserId, finalPlayersList) || "the opponent") : "the opponent";

                if (winnerId === localPlayerInfo.id) {
                    finalMessage += `You Won! Well done, you beat ${loserNameText}!`;
                } else {
                    finalMessage += `You Lost! ${winnerName} beat you this time.`;
                }

            } else {
                finalMessage += "It's a draw!";
            }

            if (data.reason) finalMessage += ` (${data.reason})`;

            showMessage(finalMessage); // Show result message

            if (endTurnBtn) endTurnBtn.disabled = true;
            monsterTypeButtons.forEach(btn => btn.disabled = true);

            // Update final player stats
            if (data.finalGameState && data.finalGameState.players) {
                data.finalGameState.players.forEach(p_stat => {
                    if (p_stat && p_stat.id) {
                        if (!menuPlayerStats[p_stat.id]) menuPlayerStats[p_stat.id] = {};
                        menuPlayerStats[p_stat.id].wins = p_stat.wins;
                        menuPlayerStats[p_stat.id].losses = p_stat.losses;
                        menuPlayerStats[p_stat.id].gamesPlayed = p_stat.gamesPlayed;
                    }
                });
            }

            if (data.finalGameState && data.finalGameState.totalGamesPlayed !== undefined) {
                menuPlayerStats.totalGamesPlayedGlobally = data.finalGameState.totalGamesPlayed;
            }

            updateMenuStatsUI();

            // After 7 seconds, reset everything and return to menu
            setTimeout(() => {
                if (gameView.classList.contains('hidden') && lobbyView.classList.contains('hidden')) {
                } else {
                    showMenuView();
                }

                gameId = null;
                playerStats = {};
                localPlayerInfo.playerOrder = null;
                selectedMonsterOnBoard = null;
                selectedMonsterType = null;
                placementMode = false;
                allPlayersSetupComplete = false;
                currentPlayerId = null;
                displayedLogTimestamps.clear();
                if (gameBoard) gameBoard.innerHTML = '';
                if (gameLog) gameLog.innerHTML = '';
            }, 7000);
        });

        socket.on('globalStatsUpdate', (data) => {
            if (data.totalGames !== undefined) {
                menuPlayerStats.totalGamesPlayedGlobally = data.totalGames;
            }
            if (data.username && data.userStats) {
                if (!menuPlayerStats[data.username]) menuPlayerStats[data.username] = {};
                Object.assign(menuPlayerStats[data.username], data.userStats);
            }

            // Update in-game or menu stats depending on where we are
            if (!gameView.classList.contains('hidden')) {
                updateInGamePlayerDisplays();
            }
            if (!menuView.classList.contains('hidden') || (data.username === localPlayerInfo.username)) {
                updateMenuStatsUI();
            }
        });

        socket.on('actionSuccess', (data) => {
            if (data.message) {
                logMessage(`${data.message}`, true); // Green log
            }
        });

        socket.on('actionError', (data) => {
            showMessage(data.message);
            logMessage(`ERROR: ${data.message}`, false, true); // Red log

            if (data.message.toLowerCase().includes("not your turn") || data.message.toLowerCase().includes("game not found")) {
                clearSelection(); // Clear just in case
            }
        });

        socket.on('matchmakingError', (data) => {
            showMessage(`Matchmaking Error: ${data.message}`);
            if(connectBtn) { connectBtn.disabled = false; connectBtn.textContent = "Join / Start Game"; }
            showMenuView();
        });

        socket.on('registrationError', (data) => {
            showMessage(`Registration Error: ${data.message}`);
            if(connectBtn) { connectBtn.disabled = false; connectBtn.textContent = "Join / Start Game"; }
            showMenuView();
            if(socket) socket.disconnect();
        });

        socket.on('disconnect', (reason) => {
            logMessage(`Disconnected: ${reason}.`);
            if (reason !== "io server disconnect" && reason !== "io client disconnect") {
                if (!gameView.classList.contains('hidden') || !lobbyView.classList.contains('hidden')) {
                    showMessage(`Disconnected from server. Please rejoin if needed.`);
                }
            }

            // Reset everything on disconnect
            showMenuView();
            gameId = null; currentPlayerId = null; playerStats = {};
            localPlayerInfo.playerOrder = null; allPlayersSetupComplete = false;
            displayedLogTimestamps.clear();
            if (connectBtn) { connectBtn.disabled = false; connectBtn.textContent = "Join / Start Game"; }
            clearSelection();
        });

        socket.on('connect_error', (err) => {
            logMessage(`Connection Error: ${err.message}.`);
            showMessage(`Could not connect to the server. Check connection and game server status.`);
            showMenuView();
            if(socket) socket.disconnect();
            if (connectBtn) { connectBtn.disabled = false; connectBtn.textContent = "Join / Start Game"; }
        });
    });

    // === Initial client setup ===
    initializeBoard(); // Build board UI (empty grid)
    updateMenuStatsUI(); // Show any cached stats
    updateTurnInfo(); // Show turn info
    updateEndTurnButtonState(); // Enable/disable button
    logMessage("Welcome to Monster Mayhem! Enter username to join or start.");
});