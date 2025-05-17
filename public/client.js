const GRID_SIZE = 10;
const CONCEPTUAL_P1_VISUAL_ID = 'p1Visual'; // Used as a key for player 1's visual identity
const CONCEPTUAL_P2_VISUAL_ID = 'p2Visual'; // Used as a key for player 2's visual identity

// Defines UI styling classes for players based on their conceptual order (P1 vs P2)
const PLAYER_VISUAL_IDENTITIES = {
    [CONCEPTUAL_P1_VISUAL_ID]: { name: "P1", uiTextClass: 'player1-text-style', cellBgClass: 'occupied-by-player1', monsterTextClass: 'monster-text-player1', edgeZoneClass: 'player1-edge-zone' },
    [CONCEPTUAL_P2_VISUAL_ID]: { name: "P2", uiTextClass: 'player2-text-style', cellBgClass: 'occupied-by-player2', monsterTextClass: 'monster-text-player2', edgeZoneClass: 'player2-edge-zone' },
};
const MONSTER_EMOJIS = { vampire: '🧛', werewolf: '🐺', ghost: '👻' };
const MONSTER_MAX_MOVEMENT_RANGE = 3; // For client-side validation hints, server is authoritative
const INITIAL_MONSTERS_PER_PLAYER = 10;

// Game state variables (client-side representation)
let currentPlayerId = null; // ID of the player whose turn it is
let selectedMonsterType = null; // e.g., 'vampire', for placement
let selectedMonsterOnBoard = null; // { id, type, owner, x, y, hasMovedThisTurn } for moving an existing monster
let boardState = Array(GRID_SIZE).fill(null).map(() => Array(GRID_SIZE).fill(null)); // Represents the game grid [y][x]
let playerStats = {}; // In-game stats: { playerId: { id, username, monstersOnBoardCount, removedCount, ..., visualIdentity } }
let menuPlayerStats = { totalGamesPlayedGlobally: 0 }; // Stats for menu: { username: { wins, losses, gamesPlayed }, totalGamesPlayedGlobally }
let placementMode = false; // True if a monster type is selected for placement
let allPlayersSetupComplete = false; // True when both players finished initial monster placement
let localPlayerInfo = { id: null, username: null, socketId: null, playerOrder: null }; // Info about the client's own player
let gameId = null; // Current game ID

// DOM Element References
const menuView = document.getElementById('menu-view');
const lobbyView = document.getElementById('lobby-view');
const gameView = document.getElementById('game-view');
const usernameInput = document.getElementById('username-input');
const connectBtn = document.getElementById('connect-btn');
const totalGamesDisplay = document.getElementById('total-games-display');
const playerStatsDisplay = document.getElementById('player-stats-display'); // For local player's stats in menu
const lobbyMessage = document.getElementById('lobby-message');
const gameBoard = document.getElementById('game-board');
const turnInfo = document.getElementById('turn-info');
const p1UsernameDisplay = document.getElementById('p1-username-display');
const p1MonstersEl = document.getElementById('p1-monsters');
const p1RemovedEl = document.getElementById('p1-removed');
const p2UsernameDisplay = document.getElementById('p2-username-display');
const p2MonstersEl = document.getElementById('p2-monsters');
const p2RemovedEl = document.getElementById('p2-removed');
const gameLog = document.getElementById('game-log');
const monsterTypeButtons = [
    document.getElementById('vampire-btn'),
    document.getElementById('werewolf-btn'),
    document.getElementById('ghost-btn')
].filter(btn => btn != null); // Filter out nulls if any button is missing
const endTurnBtn = document.getElementById('end-turn-btn');
const messageBox = document.getElementById('message-box');
const messageText = document.getElementById('message-text');
const messageOkBtn = document.getElementById('message-ok-btn');

let socket; // To be initialized on connect

// --- View Management ---
function showMenuView() {
    menuView.classList.remove('hidden');
    lobbyView.classList.add('hidden');
    gameView.classList.add('hidden');
    if (connectBtn) { connectBtn.disabled = false; connectBtn.textContent = "Join / Start Game"; }
    updateMenuStatsUI(); // Update stats display whenever menu is shown
    // console.log(`[Client - ${localPlayerInfo.username || 'Core'}] Showing Menu View`);
}
function showLobbyView(message = "Looking for an opponent...") {
    menuView.classList.add('hidden');
    lobbyView.classList.remove('hidden');
    gameView.classList.add('hidden');
    if (lobbyMessage) lobbyMessage.textContent = message;
    // console.log(`[Client - ${localPlayerInfo.username || 'Core'}] Showing Lobby View`);
}
function showGameView() {
    menuView.classList.add('hidden');
    lobbyView.classList.add('hidden');
    gameView.classList.remove('hidden');
    // console.log(`[Client - ${localPlayerInfo.username || 'Core'}] Showing Game View`);
    initializeBoard(); // Re-initialize board for new game if needed
}

// --- UI Update Functions ---
function getPlayerNameFromGameState(pId, playersArray) {
    // First, try to get from the provided playersArray (which should be current game state)
    if (playersArray && Array.isArray(playersArray)) {
        const player = playersArray.find(pl => pl.id === pId);
        if (player && player.username) return player.username;
    }
    // Fallback to client's cached playerStats (might be slightly stale for opponents in some edge cases)
    if (playerStats[pId] && playerStats[pId].username) {
        return playerStats[pId].username;
    }
    // Fallback to local info if it's the local player
    if (localPlayerInfo && localPlayerInfo.id === pId) {
        return localPlayerInfo.username;
    }
    return pId || "Opponent"; // Generic fallback
}

function logMessage(message) {
    if (!gameLog) return;
    const p = document.createElement('p'); p.textContent = message;
    // Keep log from growing too large
    while (gameLog.childNodes.length > 50) {
        gameLog.removeChild(gameLog.firstChild);
    }
    gameLog.appendChild(p); gameLog.scrollTop = gameLog.scrollHeight; // Auto-scroll
}

function showMessage(text) {
    if (messageBox && messageText && messageOkBtn) {
        messageText.textContent = text;
        messageBox.classList.remove('hidden');
    } else {
        alert(text); // Fallback if modal elements aren't found
        // console.warn("Message box elements not found, used alert(). Text: " + text);
    }
}
if (messageOkBtn) messageOkBtn.addEventListener('click', () => { if (messageBox) messageBox.classList.add('hidden'); });

function clearSelection() {
    selectedMonsterType = null; selectedMonsterOnBoard = null; placementMode = false;
    monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
    if (!gameView.classList.contains('hidden')) { // Only re-render if game view is active
        renderBoard();
    }
}

function initializeBoard() {
    if (!gameBoard) return;
    gameBoard.innerHTML = ''; // Clear previous board
    for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
            const cell = document.createElement('div');
            cell.classList.add('cell'); cell.dataset.x = x; cell.dataset.y = y;
            cell.addEventListener('click', () => onCellClick(x, y));
            gameBoard.appendChild(cell);
        }
    }
}

function renderBoard() {
    if (gameView.classList.contains('hidden') || !gameBoard) return;
    const cells = gameBoard.querySelectorAll('.cell');
    // Determine which player is P1 and P2 for consistent UI styling, based on playerOrder
    const uiP1DataForBoard = Object.values(playerStats).find(p => p && p.playerOrder === 1);
    const uiP2DataForBoard = Object.values(playerStats).find(p => p && p.playerOrder === 2);

    cells.forEach(cell => {
        const x = parseInt(cell.dataset.x); const y = parseInt(cell.dataset.y);
        const monsterData = boardState[y] ? boardState[y][x] : null; // boardState has { id, type, owner, hasMovedThisTurn }
        cell.innerHTML = ''; cell.className = 'cell'; // Reset cell

        // Highlight edge zones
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

        if (monsterData && monsterData.type && monsterData.owner) {
            const monsterEmojiSpan = document.createElement('span');
            monsterEmojiSpan.textContent = MONSTER_EMOJIS[monsterData.type] || '?';

            const ownerDisplayData = playerStats[monsterData.owner]; // Get owner's data from playerStats
            if (ownerDisplayData && ownerDisplayData.visualIdentity) {
                cell.classList.add(ownerDisplayData.visualIdentity.cellBgClass); // Cell background by owner
                monsterEmojiSpan.classList.add(ownerDisplayData.visualIdentity.monsterTextClass); // Monster text style by owner
            } else { cell.classList.add('occupied-by-default'); } // Fallback style
            cell.appendChild(monsterEmojiSpan);

            if (monsterData.hasMovedThisTurn && allPlayersSetupComplete) {
                cell.classList.add('monster-moved'); // Style for monsters that moved this turn
            }
        }

        // Highlight selected monster and valid moves
        if (selectedMonsterOnBoard && selectedMonsterOnBoard.x === x && selectedMonsterOnBoard.y === y) {
            cell.classList.add('selected');
        } else if (selectedMonsterOnBoard && isValidMove(selectedMonsterOnBoard, x, y)) {
            cell.classList.add('valid-move');
        }
    });
}

function updateMenuStatsUI() {
    if (totalGamesDisplay) {
        totalGamesDisplay.textContent = menuPlayerStats.totalGamesPlayedGlobally || 0;
    }
    if (playerStatsDisplay && localPlayerInfo.username) {
        const stats = menuPlayerStats[localPlayerInfo.username]; // Read from dedicated menuPlayerStats
        if (stats) {
            const gamesPlayedText = stats.gamesPlayed !== undefined ? ` / Played: ${stats.gamesPlayed}` : '';
            playerStatsDisplay.innerHTML = `<span class="font-bold text-teal-400">${localPlayerInfo.username}</span> (Wins: ${stats.wins || 0} / Losses: ${stats.losses || 0}${gamesPlayedText})`;
        } else { // Fallback if no stats for user yet
            playerStatsDisplay.innerHTML = `<span class="font-bold text-teal-400">${localPlayerInfo.username}</span> (Wins: 0 / Losses: 0 / Played: 0)`;
        }
    } else if (playerStatsDisplay) { // If username not yet set
        playerStatsDisplay.innerHTML = `<span class="font-bold text-teal-400">N/A</span> (Wins: 0 / Losses: 0 / Played: 0)`;
    }
}

function updateInGamePlayerDisplays() {
    if (gameView.classList.contains('hidden')) return;
    // Find players based on their assigned playerOrder for consistent UI P1/P2 display
    const uiP1Data = Object.values(playerStats).find(p => p && p.playerOrder === 1);
    const uiP2Data = Object.values(playerStats).find(p => p && p.playerOrder === 2);

    if (p1UsernameDisplay && p1MonstersEl && p1RemovedEl) {
        if (uiP1Data && uiP1Data.username) {
            p1UsernameDisplay.textContent = uiP1Data.username;
            p1MonstersEl.textContent = uiP1Data.monstersOnBoardCount || 0;
            p1RemovedEl.textContent = uiP1Data.removedCount || 0;
            if (uiP1Data.visualIdentity && p1UsernameDisplay.parentElement) {
                const h2 = p1UsernameDisplay.parentElement.querySelector('h2');
                if(h2) h2.className = `text-xl ${uiP1Data.visualIdentity.uiTextClass}`; // Apply P1 text style
            }
        } else { // Default display if P1 data isn't fully available yet
            p1UsernameDisplay.textContent = "Player 1"; p1MonstersEl.textContent = "0"; p1RemovedEl.textContent = "0";
            if (p1UsernameDisplay.parentElement) {
                 const h2 = p1UsernameDisplay.parentElement.querySelector('h2');
                 if(h2) h2.className = `text-xl ${PLAYER_VISUAL_IDENTITIES[CONCEPTUAL_P1_VISUAL_ID].uiTextClass}`;
            }
        }
    }

    if (p2UsernameDisplay && p2MonstersEl && p2RemovedEl) {
        if (uiP2Data && uiP2Data.username) {
            p2UsernameDisplay.textContent = uiP2Data.username;
            p2MonstersEl.textContent = uiP2Data.monstersOnBoardCount || 0;
            p2RemovedEl.textContent = uiP2Data.removedCount || 0;
            if (uiP2Data.visualIdentity && p2UsernameDisplay.parentElement) {
                const h2 = p2UsernameDisplay.parentElement.querySelector('h2');
                if(h2) h2.className = `text-xl ${uiP2Data.visualIdentity.uiTextClass}`; // Apply P2 text style
            }
        } else { // Default display for P2
            p2UsernameDisplay.textContent = "Player 2"; p2MonstersEl.textContent = "0"; p2RemovedEl.textContent = "0";
            if (p2UsernameDisplay.parentElement) {
                const h2 = p2UsernameDisplay.parentElement.querySelector('h2');
                if(h2) h2.className = `text-xl ${PLAYER_VISUAL_IDENTITIES[CONCEPTUAL_P2_VISUAL_ID].uiTextClass}`;
            }
        }
    }
}

function updateTurnInfo() {
    if (gameView.classList.contains('hidden') || !turnInfo) return;
    if (!currentPlayerId || !playerStats[currentPlayerId]) {
        turnInfo.textContent = "Waiting for game details..."; return;
    }

    const currentTurnPlayerGameStats = playerStats[currentPlayerId]; // From in-game playerStats
    const playerVisuals = currentTurnPlayerGameStats?.visualIdentity; // Get visual identity (includes text class)
    const playerNameDisplay = getPlayerNameFromGameState(currentPlayerId, Object.values(playerStats));
    let turnMessage = `${playerNameDisplay}'s Turn`;

    if (currentTurnPlayerGameStats) {
        if (!allPlayersSetupComplete && !currentTurnPlayerGameStats.setupComplete) {
            turnMessage += ` (Setup: ${currentTurnPlayerGameStats.monstersOnBoardCount || 0}/${INITIAL_MONSTERS_PER_PLAYER} monsters)`;
        } else if (allPlayersSetupComplete) { // Main game phase
            turnMessage += ` (${currentTurnPlayerGameStats.monstersMovedThisTurn || 0}/${currentTurnPlayerGameStats.maxMonstersToMove || 5} monsters moved)`;
        } else if (currentTurnPlayerGameStats.setupComplete && !allPlayersSetupComplete) { // Local player done setup, waiting for opponent
            turnMessage += ` (Placement complete. Waiting for opponent...)`;
        }
    }
    turnInfo.textContent = turnMessage;
    turnInfo.className = `text-center mb-4 text-xl ${playerVisuals?.uiTextClass || ''}`; // Apply turn player's text style
}

function updateEndTurnButtonState() {
    if (gameView.classList.contains('hidden') || !endTurnBtn) return;
    const isMyTurn = currentPlayerId === localPlayerInfo.id;
    const localPStats = playerStats[localPlayerInfo.id]; // Current game stats for local player

    let gameIsEffectivelyOver = false; // Check if game is over from client's perspective
    if(localPStats && localPStats.isEliminated) {
        gameIsEffectivelyOver = true;
    } else {
        // If only one non-eliminated player remains among all players in playerStats
        const activePlayersInGame = Object.values(playerStats).filter(p=> p && !p.isEliminated);
        if (Object.keys(playerStats).length >= 1 && activePlayersInGame.length < 2 && allPlayersSetupComplete) { // Needs at least 1 player, <2 active means game ends
             gameIsEffectivelyOver = true;
        }
    }

    // Disable End Turn button if not my turn, or I'm eliminated, or game is over
    if (gameIsEffectivelyOver || !isMyTurn || (localPStats && localPStats.isEliminated)){
         endTurnBtn.disabled = true;
    } else {
        endTurnBtn.disabled = false;
    }

    // Monster placement buttons logic
    monsterTypeButtons.forEach(btn => {
        if (!localPStats) { btn.disabled = true; return; } // No local player data

        if (gameIsEffectivelyOver || !isMyTurn || localPStats.isEliminated) {
            btn.disabled = true; // Cannot place if not my turn, or eliminated, or game over
        } else if (!allPlayersSetupComplete && !localPStats.setupComplete) { // Setup phase for local player
            // Enable if not yet placed all initial monsters AND no monster is currently selected for movement
            btn.disabled = (localPStats.monstersOnBoardCount || 0) >= INITIAL_MONSTERS_PER_PLAYER || !!selectedMonsterOnBoard;
        } else if (allPlayersSetupComplete) { // Main game phase
            // Enable placement if it's my turn and I'm not eliminated (original game rule allows placing new monsters)
            btn.disabled = !!selectedMonsterOnBoard; // Disable if a monster is selected for moving
        } else { // My setup is complete, but opponent's is not OR some other state
            btn.disabled = true;
        }
    });
}

// --- Game Logic (Client-Side Actions & Event Handling) ---
function onCellClick(x, y) {
    if (!socket || !socket.connected) { showMessage("Not connected to server."); return; }
    const localGameStats = playerStats[localPlayerInfo.id];
    if (!localGameStats || localGameStats.isEliminated) { showMessage("You are eliminated or player data not found."); return; }
    if (currentPlayerId !== localPlayerInfo.id) { showMessage("Not your turn!"); return; }
    if (!gameId) { showMessage("Not in a game."); return; }

    // Phase 1: Initial Monster Setup (if not all players have completed setup AND local player hasn't)
    if (!allPlayersSetupComplete && !localGameStats.setupComplete) {
        if (placementMode && selectedMonsterType) {
            // Server will validate if it's on the edge and cell is empty
            socket.emit('actionPlaceMonster', { gameId: gameId, type: selectedMonsterType, x, y });
            // Don't clearSelection here, wait for gameStateUpdate or actionError
        } else { showMessage("Select a monster type to place."); }
    }
    // Phase 2: Main Game (all players have completed setup)
    else if (allPlayersSetupComplete) {
        const clickedCellMonsterData = boardState[y] ? boardState[y][x] : null; // Monster data from client's boardState

        if (selectedMonsterOnBoard) { // A monster is already selected for moving
            if (selectedMonsterOnBoard.x === x && selectedMonsterOnBoard.y === y) { // Clicked on the selected monster again
                clearSelection(); logMessage("Monster deselected.");
            } else if (isValidMove(selectedMonsterOnBoard, x, y)) { // Clicked on a valid move target cell
                socket.emit('actionMoveMonster', {
                    gameId: gameId,
                    monsterId: selectedMonsterOnBoard.id,
                    newX: x, newY: y
                });
                // clearSelection(); // Clear after action is sent, or wait for gameStateUpdate
            } else { showMessage("Invalid move for the selected monster. Target may be out of range or occupied by an ally."); }
        } else { // No monster selected for moving; try to select or place
            if (placementMode && selectedMonsterType && localGameStats.isOnTheirEdge(x,y) && !clickedCellMonsterData) {
                // Placing a NEW monster during the main game (if allowed by rules/turn limits)
                socket.emit('actionPlaceMonster', { gameId: gameId, type: selectedMonsterType, x, y });
            } else if (clickedCellMonsterData && clickedCellMonsterData.owner === localPlayerInfo.id) { // Clicked on one of my own monsters
                if (!clickedCellMonsterData.hasMovedThisTurn) { // Check if it can still move
                    if ((localGameStats.monstersMovedThisTurn || 0) < (localGameStats.maxMonstersToMove || 5)) {
                        selectedMonsterOnBoard = { ...clickedCellMonsterData, x, y, id: clickedCellMonsterData.id }; // Select it
                        placementMode = false; // Exit placement mode
                        monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type')); selectedMonsterType = null;
                        logMessage(`Monster ${selectedMonsterOnBoard.type} (ID: ${selectedMonsterOnBoard.id}) selected at (${x},${y}). Click a valid cell to move.`);
                        renderBoard(); // Re-render to show selection and valid moves
                    } else { showMessage("You have reached your monster move limit for this turn."); }
                } else { showMessage("This monster has already moved this turn."); }
            } else if (clickedCellMonsterData) { // Clicked on an opponent's monster
                showMessage("You can only select your own monsters to move. Click an empty valid cell or opponent's monster cell to attack with a selected monster.");
            } else { // Clicked an empty cell without a monster selected or type for placement
                if (placementMode && selectedMonsterType) showMessage("Place new monsters on your starting edge.");
                else showMessage("Select one of your monsters or a monster type to place.");
            }
        }
    } else { // Local player setup complete, but waiting for opponent
        showMessage("Waiting for the other player to complete initial placement.");
    }
}

// Client-side hint for valid moves. Server is authoritative.
function isValidMove(monster, targetX, targetY) {
    if (!monster || monster.owner !== localPlayerInfo.id) return false; // Not my monster
    const dx = Math.abs(targetX - monster.x);
    const dy = Math.abs(targetY - monster.y);
    if (dx === 0 && dy === 0) return false; // Cannot move to same cell

    // Cannot move to a cell occupied by another of MY monsters
    const targetCellContent = boardState[targetY] ? boardState[targetY][targetX] : null;
    if (targetCellContent && targetCellContent.owner === localPlayerInfo.id) {
        return false;
    }

    // Check movement range (horizontal/vertical)
    if ((dx > 0 && dy === 0) || (dx === 0 && dy > 0)) { // Straight move
        return Math.max(dx, dy) <= MONSTER_MAX_MOVEMENT_RANGE;
    }
    // Check movement range (diagonal)
    if (dx === dy && dx >= 1 && dx <= 2) { // Diagonal move (up to 2 squares)
        return true;
    }
    return false; // Not a valid move type or out of range
}

monsterTypeButtons.forEach(button => {
    button.addEventListener('click', () => {
        const localGameStats = playerStats[localPlayerInfo.id];
        if (!localGameStats || currentPlayerId !== localPlayerInfo.id || localGameStats.isEliminated) {
            return; // Not my turn or no valid local player state
        }

        if (selectedMonsterOnBoard) clearSelection(); // Deselect any monster selected for movement

        const type = button.dataset.type;
        if (!allPlayersSetupComplete && !localGameStats.setupComplete) { // Setup Phase
            if ((localGameStats.monstersOnBoardCount || 0) < INITIAL_MONSTERS_PER_PLAYER) {
                if (selectedMonsterType === type && placementMode) { // Clicked same type again
                    clearSelection(); logMessage(`Type ${type} deselected for placement.`);
                } else {
                    selectedMonsterType = type; placementMode = true;
                    monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
                    button.classList.add('selected-type');
                    logMessage(`Type ${type} selected for placement. Click a valid cell on your edge.`);
                }
            } else {
                showMessage(`You have already placed the initial ${INITIAL_MONSTERS_PER_PLAYER} monsters. End your turn to confirm.`);
            }
        } else if (allPlayersSetupComplete) { // Main Game Phase
            if (selectedMonsterType === type && placementMode) { // Clicked same type again
                clearSelection(); logMessage(`Type ${type} deselected for new placement.`);
            } else {
                selectedMonsterType = type; placementMode = true; selectedMonsterOnBoard = null; // Ensure no monster is selected for move
                monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
                button.classList.add('selected-type');
                logMessage(`Type ${type} selected for new placement on your edge (if turn allows).`);
            }
        }
        updateEndTurnButtonState(); // Reflect change in button states
    });
});

if (endTurnBtn) endTurnBtn.addEventListener('click', () => {
    if (!socket || !socket.connected) { showMessage("Not connected to server."); return; }
    const localGameStats = playerStats[localPlayerInfo.id];
    if (!localGameStats || currentPlayerId !== localPlayerInfo.id || localGameStats.isEliminated ) {
        showMessage("Cannot end turn: Not your turn, or player data missing/eliminated."); return;
    }
    if (!gameId) { showMessage("Not in a game."); return; }

    // During setup, ensure all initial monsters are placed before ending turn
    if (localGameStats && !localGameStats.setupComplete && (localGameStats.monstersOnBoardCount || 0) < INITIAL_MONSTERS_PER_PLAYER) {
        showMessage(`You must place all ${INITIAL_MONSTERS_PER_PLAYER} monsters before ending the setup turn.`); return;
    }

    socket.emit('actionEndTurn', { gameId: gameId });
    clearSelection(); // Clear any selections when turn ends
});

// --- Socket.IO Event Handlers ---
function processGameData(data) {
    const clientIdForLog = localPlayerInfo.username || 'Processing';
    // console.log(`[Client - ${clientIdForLog}] processGameData - RAW data received:`, JSON.parse(JSON.stringify(data)));

    if (!data || !Array.isArray(data.players)) {
        // console.warn(`[Client - ${clientIdForLog}] processGameData - Invalid or missing players array:`, data);
        // Potentially show error or disconnect if data is critically malformed
        return false;
    }

    gameId = data.gameId || gameId; // Persist gameId
    boardState = data.board || boardState; // Update board state
    currentPlayerId = data.currentPlayerId || currentPlayerId; // Update current turn player
    allPlayersSetupComplete = data.allPlayersSetupComplete !== undefined ? data.allPlayersSetupComplete : allPlayersSetupComplete;

    const newPlayerStats = {};
    if (data.players.length > 0) {
        // Ensure playerOrder is numeric for correct sorting and UI assignment
        const playersWithNumericOrder = data.players.map(p => ({...p, playerOrderNum: parseInt(p.playerOrder, 10) || 0 }));
        // Sort by playerOrder to consistently assign P1/P2 visuals in UI
        const sortedPlayers = playersWithNumericOrder.sort((a, b) => a.playerOrderNum - b.playerOrderNum);

        sortedPlayers.forEach(p_server => {
            if (p_server && p_server.id) {
                newPlayerStats[p_server.id] = { ...p_server }; // Store all received player data
                if (localPlayerInfo.id === p_server.id) { // Update local player's own order
                    localPlayerInfo.playerOrder = p_server.playerOrder;
                }
            }
        });
    }

    if (Object.keys(newPlayerStats).length > 0) {
        playerStats = newPlayerStats; // Replace old in-game stats with new
    }

    // Assign visual identities (P1/P2 styles) based on playerOrder
    const p1ForUI = Object.values(playerStats).find(p => p.playerOrder === 1);
    const p2ForUI = Object.values(playerStats).find(p => p.playerOrder === 2);
    if (p1ForUI && playerStats[p1ForUI.id]) {
        playerStats[p1ForUI.id].visualIdentity = PLAYER_VISUAL_IDENTITIES[CONCEPTUAL_P1_VISUAL_ID];
    }
    if (p2ForUI && playerStats[p2ForUI.id]) {
        playerStats[p2ForUI.id].visualIdentity = PLAYER_VISUAL_IDENTITIES[CONCEPTUAL_P2_VISUAL_ID];
    }
    // console.log(`[Client - ${clientIdForLog}] processGameData - Updated playerStats:`, JSON.parse(JSON.stringify(playerStats)));
    return true;
}


document.addEventListener('DOMContentLoaded', () => {
    showMenuView(); // Start at the menu

    if (connectBtn) connectBtn.addEventListener('click', () => {
        const enteredUsername = usernameInput.value.trim();
        if (enteredUsername === "") { showMessage("Please enter a username."); return; }
        connectBtn.disabled = true; connectBtn.textContent = "Connecting...";
        logMessage(`Attempting to connect as ${enteredUsername}...`);

        if (socket && socket.connected) socket.disconnect(); // Disconnect previous if any
        socket = io({ reconnectionAttempts: 3, timeout: 5000 }); // Attempt to connect

        socket.on('connect', () => {
            // console.log(`[Client - ${enteredUsername}] Connected to server:`, socket.id);
            logMessage(`Connected! Registering as ${enteredUsername}.`);
            localPlayerInfo.username = enteredUsername; // Tentatively set username
            localPlayerInfo.socketId = socket.id;
            socket.emit('registerUser', { username: enteredUsername });
        });

        socket.on('initialStats', (data) => {
            // console.log(`[Client - ${localPlayerInfo.username || 'N/A'}] Received initialStats:`, JSON.parse(JSON.stringify(data)));
            if (data.totalGames !== undefined) menuPlayerStats.totalGamesPlayedGlobally = data.totalGames;
            localPlayerInfo.username = data.username; // Server confirms/sets username
            localPlayerInfo.id = data.username;       // Use username as ID for local player tracking
            if (!menuPlayerStats[data.username]) menuPlayerStats[data.username] = {};
            Object.assign(menuPlayerStats[data.username], data.userStats); // Store/update user's global stats
            updateMenuStatsUI();
        });

        socket.on('waitingForOpponent', (data) => {
            // console.log(`[Client - ${localPlayerInfo.username}] Waiting for opponent:`, data.message);
            showLobbyView(data.message);
        });

        socket.on('gameStarted', (data) => {
            const clientIdForLog = localPlayerInfo.username || 'Starting...';
            // console.log(`[Client - ${clientIdForLog}] Game started! RAW Data:`, JSON.parse(JSON.stringify(data)));
            const processedOk = processGameData(data);
            if (!processedOk) {
                // console.error(`[Client - ${clientIdForLog}] Failed to process gameStarted data.`);
                showLobbyView("Error initializing game data. Please try reconnecting.");
                if(socket) socket.disconnect(); // Disconnect on critical error
                return;
            }
            const opponentData = Object.values(playerStats).find(p => p.id !== localPlayerInfo.id);
            const opponentUsernameForLog = opponentData ? opponentData.username : "Opponent";
            logMessage(`Game ${gameId} started! Your opponent: ${opponentUsernameForLog}.`);
            logMessage(`It's ${getPlayerNameFromGameState(currentPlayerId, Object.values(playerStats))}'s turn.`);
            showGameView();
            renderBoard();
            updateInGamePlayerDisplays();
            updateTurnInfo();
            updateEndTurnButtonState();
            clearSelection(); // Ensure no selections carry over
        });

        socket.on('gameStateUpdate', (data) => {
            const clientIdForLog = localPlayerInfo.username || 'In-Game';
            if(!gameId || data.gameId !== gameId) { // Ensure update is for current game
                // console.warn(`[Client - ${clientIdForLog}] Received gameStateUpdate for wrong game ID. Expected ${gameId}, got ${data.gameId}`);
                return;
            }
            // console.log(`[Client - ${clientIdForLog}] Game state update received:`, JSON.parse(JSON.stringify(data)));
            const processedOk = processGameData(data);
            if (!processedOk) { /* console.error(`[Client - ${clientIdForLog}] Failed to process gameStateUpdate.`); */ return; }

            renderBoard();
            updateInGamePlayerDisplays();
            updateTurnInfo();
            updateEndTurnButtonState();

            // If it's no longer my turn, clear my selections
            if (currentPlayerId !== localPlayerInfo.id) {
                 clearSelection();
            } else {
                // If it is my turn, check if my selected monster was removed or moved by opponent (should not happen)
                // or if it was removed by my own action (e.g. combat loss)
                if (selectedMonsterOnBoard &&
                    (!boardState[selectedMonsterOnBoard.y] || // Cell is empty
                     !boardState[selectedMonsterOnBoard.y][selectedMonsterOnBoard.x] || // Monster is gone
                      boardState[selectedMonsterOnBoard.y][selectedMonsterOnBoard.x]?.id !== selectedMonsterOnBoard.id )) { // Different monster
                    clearSelection(); // Selected monster is no longer there or valid
                }
            }
            // If a monster type was selected for placement and player has completed setup (now in main game),
            // and it's still selected, implies placement didn't happen or was for setup.
            // Generally, after a gameStateUpdate in main game, if placement was intended, it should clear.
            if (selectedMonsterType && playerStats[localPlayerInfo.id]?.setupComplete && allPlayersSetupComplete) {
                // If action was placement, it would likely be cleared by server or new state.
                // If still selected, might mean player just clicked type button.
            }

            // Log last message from server game log if new
            if (data.gameLog && data.gameLog.length > 0) {
                const latestRawLogFromServer = data.gameLog[data.gameLog.length - 1];
                const logPrefixIndex = latestRawLogFromServer.indexOf(']: '); // Find end of "[timestamp][Game ID]: "
                const latestLogMessage = logPrefixIndex !== -1 ? latestRawLogFromServer.substring(logPrefixIndex + 3).trim() : latestRawLogFromServer.trim();
                if (gameLog.lastChild?.textContent !== latestLogMessage) { // Avoid duplicate logs
                     logMessage(latestLogMessage);
                }
            }
        });

        socket.on('gameOver', (data) => {
            const clientIdForLog = localPlayerInfo.username || 'GameEnded';
            // console.log(`[Client - ${clientIdForLog}] Game Over received:`, JSON.parse(JSON.stringify(data)));
            allPlayersSetupComplete = true; // To prevent setup-related messages

            const winnerId = data.winner;
            const playerIdsInGame = data.playersInGame || []; // IDs of players who were in this game
            let loserId = null;
            let finalMessage = "Game Over! ";

            // Use finalGameState from data for names, as it's the most definitive at game end
            const finalPlayersList = (data.finalGameState && data.finalGameState.players) ? data.finalGameState.players : [];

            if (winnerId) {
                // Try to find a loser among the players in the game
                if (playerIdsInGame.length > 0) {
                    loserId = playerIdsInGame.find(id => id !== winnerId);
                }
                // If only winner is in playerIdsInGame (e.g. opponent disconnected and was removed from game's player list by server),
                // try to find opponent from client's cached playerStats as a fallback for name display.
                if (!loserId && playerIdsInGame.length === 1 && winnerId === playerIdsInGame[0]) {
                    const opponentFromLocalCache = Object.values(playerStats).find(p => p.id !== winnerId);
                    if(opponentFromLocalCache) loserId = opponentFromLocalCache.id;
                }

                const winnerName = getPlayerNameFromGameState(winnerId, finalPlayersList) || winnerId; // Fallback to ID if name not found
                const loserNameText = loserId ? (getPlayerNameFromGameState(loserId, finalPlayersList) || "the opponent") : "the opponent";

                if (winnerId === localPlayerInfo.id) {
                    finalMessage += `You Won! Well done, you beat ${loserNameText}!`;
                } else {
                    finalMessage += `You Lost! ${winnerName} beat you this time.`;
                }
            } else { // No winner (draw)
                finalMessage += "It's a draw!";
            }

            // Append server reason if it's specifically about disconnection or other specific reason
            if (data.reason) { // Server provides a reason string
                finalMessage += ` (${data.reason})`;
            }
            showMessage(finalMessage);

            if (endTurnBtn) endTurnBtn.disabled = true; // Disable game controls
            monsterTypeButtons.forEach(btn => btn.disabled = true);

            // CRUCIAL: Update menuPlayerStats with the definitive stats from finalGameState.
            // This ensures the menu shows the correct W/L/P numbers for the game just ended.
            if (data.finalGameState && data.finalGameState.players) {
                data.finalGameState.players.forEach(p_stat => {
                    if (p_stat && p_stat.id) { // Ensure player data and ID exist
                        if (!menuPlayerStats[p_stat.id]) menuPlayerStats[p_stat.id] = {}; // Initialize if new
                        // These stats (wins, losses, gamesPlayed) should be the LATEST from the server
                        menuPlayerStats[p_stat.id].wins = p_stat.wins;
                        menuPlayerStats[p_stat.id].losses = p_stat.losses;
                        menuPlayerStats[p_stat.id].gamesPlayed = p_stat.gamesPlayed;
                    }
                });
            }
            // Also update total games played for the menu from finalGameState if available
            if (data.finalGameState && data.finalGameState.totalGamesPlayed !== undefined) {
                 menuPlayerStats.totalGamesPlayedGlobally = data.finalGameState.totalGamesPlayed;
            }
            updateMenuStatsUI(); // Update menu stats UI immediately with these latest figures

            // Transition back to menu after a delay
            setTimeout(() => {
                if (gameView.classList.contains('hidden') && lobbyView.classList.contains('hidden')) {
                    // Already in menu view, do nothing further for view transition
                } else {
                    showMenuView(); // This calls updateMenuStatsUI again, ensuring consistency
                }
                // Reset client-side game state for a potential new game
                gameId = null;
                playerStats = {}; // Clear current game's player stats
                localPlayerInfo.playerOrder = null; // Reset conceptual player order
                selectedMonsterOnBoard = null;
                selectedMonsterType = null;
                placementMode = false;
                allPlayersSetupComplete = false; // Reset for next game
                currentPlayerId = null;
                if (gameBoard) gameBoard.innerHTML = ''; // Clear the board display
                if (gameLog) gameLog.innerHTML = '';   // Clear the game log display
            }, 7000); // 7-second delay
        });

        socket.on('globalStatsUpdate', (data) => {
            // console.log(`[Client - ${localPlayerInfo.username || 'Unknown'}] Global stats update received:`, JSON.parse(JSON.stringify(data)));
            if (data.totalGames !== undefined) {
                menuPlayerStats.totalGamesPlayedGlobally = data.totalGames;
            }
            if (data.username && data.userStats) { // Stats for a specific user
                 if (!menuPlayerStats[data.username]) menuPlayerStats[data.username] = {};
                 Object.assign(menuPlayerStats[data.username], data.userStats); // Update with server's authoritative stats
            }
            // Update menu UI if it's currently visible OR if the stats are for the local player
            // This handles updates from OTHER games finishing while this client is on the menu.
            if (!menuView.classList.contains('hidden') || (data.username === localPlayerInfo.username)) {
                updateMenuStatsUI();
            }
        });

        // Error Handling and Disconnects
        socket.on('actionError', (data) => {
            showMessage(data.message);
            // console.warn(`[Client - ${localPlayerInfo.username || 'N/A'}] Action Error:`, data.message);
            // If error implies desync or invalid state, clear selections
            if (data.message.toLowerCase().includes("not your turn") || data.message.toLowerCase().includes("game not found")) {
                clearSelection();
            }
        });
        socket.on('matchmakingError', (data) => {
            // console.error(`[Client - ${localPlayerInfo.username || 'N/A'}] Matchmaking Error:`, data.message);
            showMessage(`Matchmaking Error: ${data.message}`);
            if(connectBtn) { connectBtn.disabled = false; connectBtn.textContent = "Join / Start Game"; }
            showMenuView(); // Go back to menu
        });
        socket.on('registrationError', (data) => {
            // console.error(`[Client - ${localPlayerInfo.username || 'N/A'}] Registration Error:`, data.message);
            showMessage(`Registration Error: ${data.message}`);
            if(connectBtn) { connectBtn.disabled = false; connectBtn.textContent = "Join / Start Game"; }
            showMenuView(); // Go back to menu
            if(socket) socket.disconnect(); // Disconnect on critical registration error
        });
        socket.on('disconnect', (reason) => {
            // console.log(`[Client - ${localPlayerInfo.username || 'Disconnected'}] Disconnected from server:`, reason);
            logMessage(`Disconnected: ${reason}.`);
            // Avoid showing generic "Disconnected" message if it was a clean disconnect (e.g., navigating away)
            // or if a specific gameOver message was already shown.
            if (reason !== "io server disconnect" && reason !== "io client disconnect") {
                 // Only show this if it wasn't a client-initiated disconnect or server kicking for game end
                if (!gameView.classList.contains('hidden') || !lobbyView.classList.contains('hidden')) { // If was in game or lobby
                    showMessage(`Disconnected from server. Please rejoin if needed.`);
                }
            }
            showMenuView(); // Always return to menu on disconnect
            // Reset game state variables
            gameId = null; currentPlayerId = null; playerStats = {}; localPlayerInfo.playerOrder = null; allPlayersSetupComplete = false;
            if (connectBtn) { connectBtn.disabled = false; connectBtn.textContent = "Join / Start Game"; }
            clearSelection();
        });
        socket.on('connect_error', (err) => {
            // console.error(`[Client - ${localPlayerInfo.username || 'Connecting'}] Connection error:`, err);
            logMessage(`Connection Error: ${err.message}.`);
            showMessage(`Could not connect to the server. Check connection and game server status.`);
            showMenuView();
            if(socket) socket.disconnect(); // Ensure any partial connection is closed
            if (connectBtn) { connectBtn.disabled = false; connectBtn.textContent = "Join / Start Game"; }
        });
    });

    // Initial UI setup
    initializeBoard(); // Prepare board structure
    updateMenuStatsUI(); // Display any cached stats (likely 0 initially)
    updateTurnInfo();    // Set default turn info text
    updateEndTurnButtonState(); // Set initial button states
    logMessage("Welcome to Monster Mayhem! Enter your username to join or start a game.");
});