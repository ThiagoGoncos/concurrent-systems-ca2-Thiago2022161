const GRID_SIZE = 10;
const PLAYER_PLACEHOLDER_ID_1 = 'player1_placeholder'; 
const PLAYER_PLACEHOLDER_ID_2 = 'player2_placeholder'; 

const PLAYER_VISUAL_IDENTITIES = {
    [PLAYER_PLACEHOLDER_ID_1]: { name: "P1", uiTextClass: 'player1-text-style', cellBgClass: 'occupied-by-player1', monsterTextClass: 'monster-text-player1', edgeZoneClass: 'player1-edge-zone' },
    [PLAYER_PLACEHOLDER_ID_2]: { name: "P2", uiTextClass: 'player2-text-style', cellBgClass: 'occupied-by-player2', monsterTextClass: 'monster-text-player2', edgeZoneClass: 'player2-edge-zone' },
};
const MONSTER_EMOJIS = { vampire: '🧛', werewolf: '🐺', ghost: '👻' };
const MONSTER_MAX_MOVEMENT_RANGE = 3;
const INITIAL_MONSTERS_PER_PLAYER = 10;

let currentPlayerId = null; 
let selectedMonsterType = null;
let selectedMonsterOnBoard = null; 
let boardState = Array(GRID_SIZE).fill(null).map(() => Array(GRID_SIZE).fill(null));
let playerStats = {};
let menuPlayerStats = {}; 
let placementMode = false;
let allPlayersSetupComplete = false;
let localPlayerInfo = { id: null, username: null, socketId: null }; 
let gameId = null;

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
].filter(btn => btn != null);
const endTurnBtn = document.getElementById('end-turn-btn');
const messageBox = document.getElementById('message-box');
const messageText = document.getElementById('message-text');
const messageOkBtn = document.getElementById('message-ok-btn');

let socket;

function showMenuView() {
    menuView.classList.remove('hidden');
    lobbyView.classList.add('hidden');
    gameView.classList.add('hidden');
    if (connectBtn) { connectBtn.disabled = false; connectBtn.textContent = "Join / Start Game"; }
    updateMenuStatsUI();
    console.log("Showing Menu View");
}
function showLobbyView(message = "Looking for an opponent...") {
    menuView.classList.add('hidden');
    lobbyView.classList.remove('hidden');
    gameView.classList.add('hidden');
    if (lobbyMessage) lobbyMessage.textContent = message;
    console.log("Showing Lobby View");
}
function showGameView() {
    menuView.classList.add('hidden');
    lobbyView.classList.add('hidden');
    gameView.classList.remove('hidden');
    console.log("Showing Game View");
    initializeBoard();
}

function getPlayerName(pId) { 
    if (playerStats[pId] && playerStats[pId].username) {
        return playerStats[pId].username;
    }
    if (localPlayerInfo && localPlayerInfo.id === pId) {
        return localPlayerInfo.username;
    }
    return pId || "Unknown Player";
}
function logMessage(message) {
    if (!gameLog) return;
    const p = document.createElement('p'); p.textContent = message;
    gameLog.appendChild(p); gameLog.scrollTop = gameLog.scrollHeight;
}
function showMessage(text) {
    if (!messageBox || !messageText) return;
    messageText.textContent = text; messageBox.classList.remove('hidden');
}
if (messageOkBtn) messageOkBtn.addEventListener('click', () => { if (messageBox) messageBox.classList.add('hidden'); });

function clearSelection() {
    selectedMonsterType = null; selectedMonsterOnBoard = null; placementMode = false;
    monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
    if (!gameView.classList.contains('hidden')) renderBoard();
}

function initializeBoard() {
    if (!gameBoard) return;
    gameBoard.innerHTML = '';
    for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
            const cell = document.createElement('div');
            cell.classList.add('cell'); cell.dataset.x = x; cell.dataset.y = y;
            cell.addEventListener('click', () => onCellClick(x, y));
            gameBoard.appendChild(cell);
        }
    }
    renderBoard();
}

function renderBoard() {
    if (gameView.classList.contains('hidden') || !gameBoard) return;
    const cells = gameBoard.querySelectorAll('.cell');
    cells.forEach(cell => {
        const x = parseInt(cell.dataset.x); const y = parseInt(cell.dataset.y);
        const monsterData = boardState[y] ? boardState[y][x] : null;
        cell.innerHTML = ''; cell.className = 'cell';

        Object.values(playerStats).forEach(pData => {
            if (pData && pData.edge && pData.edge.type === 'row' && y === pData.edge.index && pData.visualIdentity) {
                 cell.classList.add(pData.visualIdentity.edgeZoneClass);
            }
        });

        if (monsterData && monsterData.type && monsterData.owner) { 
            const monsterEmojiSpan = document.createElement('span');
            monsterEmojiSpan.textContent = MONSTER_EMOJIS[monsterData.type] || '?';
            const ownerDisplayData = playerStats[monsterData.owner]; 
            if (ownerDisplayData && ownerDisplayData.visualIdentity) {
                cell.classList.add(ownerDisplayData.visualIdentity.cellBgClass);
                monsterEmojiSpan.classList.add(ownerDisplayData.visualIdentity.monsterTextClass);
            } else { cell.classList.add('occupied-by-default'); }
            cell.appendChild(monsterEmojiSpan);
        }
        if (selectedMonsterOnBoard && selectedMonsterOnBoard.x === x && selectedMonsterOnBoard.y === y) cell.classList.add('selected');
        else if (selectedMonsterOnBoard && isValidMove(selectedMonsterOnBoard, x, y)) cell.classList.add('valid-move');
    });
}

function updateMenuStatsUI() {
    if (totalGamesDisplay) totalGamesDisplay.textContent = menuPlayerStats.totalGamesPlayedGlobally || 0;
    if (playerStatsDisplay && localPlayerInfo.username) {
        const stats = menuPlayerStats[localPlayerInfo.username];
        if (stats) {
            playerStatsDisplay.innerHTML = `<span class="font-bold text-teal-400">${localPlayerInfo.username}</span> (Wins: ${stats.wins || 0} / Losses: ${stats.losses || 0})`;
        } else {
            playerStatsDisplay.innerHTML = `<span class="font-bold text-teal-400">${localPlayerInfo.username}</span> (Wins: 0 / Losses: 0)`;
        }
    } else if (playerStatsDisplay) {
        playerStatsDisplay.innerHTML = `<span class="font-bold text-teal-400">N/A</span> (Wins: 0 / Losses: 0)`;
    }
}

function updateInGamePlayerDisplays() {
    if (gameView.classList.contains('hidden')) return;

    const localPData = playerStats[localPlayerInfo.id]; 
    const opponentPData = Object.values(playerStats).find(p => p && p.id !== localPlayerInfo.id);

    const p1Display = localPData || { username: localPlayerInfo.username || "Player 1", monstersOnBoardCount: 0, removedCount: 0, visualIdentity: PLAYER_VISUAL_IDENTITIES[PLAYER_PLACEHOLDER_ID_1] };
    const p2Display = opponentPData || { username: "Opponent", monstersOnBoardCount: 0, removedCount: 0, visualIdentity: PLAYER_VISUAL_IDENTITIES[PLAYER_PLACEHOLDER_ID_2] };
  
    if (localPData && !localPData.visualIdentity) localPData.visualIdentity = PLAYER_VISUAL_IDENTITIES[PLAYER_PLACEHOLDER_ID_1];
    if (opponentPData && !opponentPData.visualIdentity) opponentPData.visualIdentity = PLAYER_VISUAL_IDENTITIES[PLAYER_PLACEHOLDER_ID_2];


    if (p1UsernameDisplay && p1MonstersEl && p1RemovedEl) {
        p1UsernameDisplay.textContent = p1Display.username;
        p1MonstersEl.textContent = p1Display.monstersOnBoardCount || 0;
        p1RemovedEl.textContent = p1Display.removedCount || 0;
        if(p1Display.visualIdentity && p1UsernameDisplay.parentElement) p1UsernameDisplay.parentElement.querySelector('h2').className = `text-xl ${p1Display.visualIdentity.uiTextClass}`;
    }
    if (p2UsernameDisplay && p2MonstersEl && p2RemovedEl) {
        p2UsernameDisplay.textContent = p2Display.username;
        p2MonstersEl.textContent = p2Display.monstersOnBoardCount || 0;
        p2RemovedEl.textContent = p2Display.removedCount || 0;
         if(p2Display.visualIdentity && p2UsernameDisplay.parentElement) p2UsernameDisplay.parentElement.querySelector('h2').className = `text-xl ${p2Display.visualIdentity.uiTextClass}`;
    }
}

function updateTurnInfo() {
    if (gameView.classList.contains('hidden') || !turnInfo) return;
    if (!currentPlayerId || !playerStats[currentPlayerId]) {
        turnInfo.textContent = "Waiting for game details..."; return;
    }
    const currentTurnPlayerGameStats = playerStats[currentPlayerId]; 
    const playerVisuals = currentTurnPlayerGameStats?.visualIdentity;
    
    const playerNameDisplay = getPlayerName(currentPlayerId);
    let turnMessage = `${playerNameDisplay}'s Turn`;

    if (currentTurnPlayerGameStats) {
        if (!allPlayersSetupComplete && !currentTurnPlayerGameStats.setupComplete) turnMessage += ` (Setup: ${currentTurnPlayerGameStats.monstersOnBoardCount || 0}/${INITIAL_MONSTERS_PER_PLAYER} monsters)`;
        else if (allPlayersSetupComplete) turnMessage += ` (${currentTurnPlayerGameStats.monstersMovedThisTurn || 0}/${currentTurnPlayerGameStats.maxMonstersToMove || 5} monsters moved)`;
        else if (currentTurnPlayerGameStats.setupComplete && !allPlayersSetupComplete) turnMessage += ` (Placement complete. Waiting for opponent...)`;
    }
    turnInfo.textContent = turnMessage;
    turnInfo.className = `text-center mb-4 text-xl ${playerVisuals?.uiTextClass || ''}`;
}

function updateEndTurnButtonState() {
    if (gameView.classList.contains('hidden') || !endTurnBtn) return;
    const isMyTurn = currentPlayerId === localPlayerInfo.id;
    endTurnBtn.disabled = !isMyTurn;
    monsterTypeButtons.forEach(btn => {
        const localGameStats = playerStats[localPlayerInfo.id];
        if (!isMyTurn || (localGameStats?.setupComplete && allPlayersSetupComplete)) btn.disabled = true;
        else if (localGameStats && !localGameStats.setupComplete) btn.disabled = (localGameStats.monstersOnBoardCount || 0) >= INITIAL_MONSTERS_PER_PLAYER || !!selectedMonsterOnBoard;
        else btn.disabled = true;
    });
}

function onCellClick(x, y) {
    if (!socket || !socket.connected) { showMessage("Not connected."); return; }
    if (currentPlayerId !== localPlayerInfo.id) { showMessage("It's not your turn!"); return; }
    if (!gameId) { showMessage("Not in a game."); return; }
    const currentLocalPlayerGameStats = playerStats[localPlayerInfo.id];
    if (!allPlayersSetupComplete && currentLocalPlayerGameStats && !currentLocalPlayerGameStats.setupComplete) {
        if (placementMode && selectedMonsterType) {
            socket.emit('actionPlaceMonster', { gameId: gameId, type: selectedMonsterType, x, y });
            selectedMonsterType = null; placementMode = false;
            monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
        } else { showMessage("Select a monster type to place."); }
    } else if (allPlayersSetupComplete) {
        const clickedCellMonsterData = boardState[y] ? boardState[y][x] : null;
        if (clickedCellMonsterData && clickedCellMonsterData.owner === localPlayerInfo.id) {

            const monsterFullClientData = selectedMonsterOnBoard; 
            
            if (currentLocalPlayerGameStats && (currentLocalPlayerGameStats.monstersMovedThisTurn || 0) < (currentLocalPlayerGameStats.maxMonstersToMove || 5)) {
                selectedMonsterOnBoard = { ...clickedCellMonsterData, x, y}; 
                placementMode = false;
                logMessage(`Selected ${selectedMonsterOnBoard.type} at (${x},${y}).`); renderBoard();
            } else { showMessage("Move limit reached.");}
        } else if (selectedMonsterOnBoard) {
            socket.emit('actionMoveMonster', { gameId: gameId, monsterId: selectedMonsterOnBoard.id, newX: x, newY: y });
            selectedMonsterOnBoard = null; renderBoard();
        }
    }
}

function isValidMove(monster, targetX, targetY) {
    if (!monster || monster.owner !== localPlayerInfo.id) return false;
    const dx = Math.abs(targetX - monster.x); const dy = Math.abs(targetY - monster.y);
    if (dx === 0 && dy === 0) return false;
    const targetCellContent = boardState[targetY] ? boardState[targetY][targetX] : null;
    if (targetCellContent && targetCellContent.owner === monster.owner) return false;
    if ((dx > 0 && dy === 0) || (dx === 0 && dy > 0)) return Math.max(dx, dy) <= MONSTER_MAX_MOVEMENT_RANGE;
    if (dx === dy && dx >= 1 && dx <= 2) return true;
    return false;
}

monsterTypeButtons.forEach(button => {
    button.addEventListener('click', () => {
        const localGameStats = playerStats[localPlayerInfo.id];
        if (currentPlayerId !== localPlayerInfo.id || !localGameStats || (localGameStats.setupComplete && allPlayersSetupComplete)) return;
        if (selectedMonsterOnBoard) clearSelection();
        if (!localGameStats.setupComplete && (localGameStats.monstersOnBoardCount || 0) < INITIAL_MONSTERS_PER_PLAYER) {
            const type = button.dataset.type;
            selectedMonsterType = (selectedMonsterType === type) ? null : type;
            placementMode = !!selectedMonsterType;
            monsterTypeButtons.forEach(btn => btn.classList.toggle('selected-type', btn === button && placementMode));
            if(placementMode) logMessage(`Selected ${type} for placement.`);
        } else { showMessage("Cannot select monster type now."); }
        updateEndTurnButtonState();
    });
});

if (endTurnBtn) endTurnBtn.addEventListener('click', () => {
    if (!socket || !socket.connected) { showMessage("Not connected."); return; }
    if (currentPlayerId !== localPlayerInfo.id) { showMessage("Not your turn."); return; }
    if (!gameId) { showMessage("Not in a game."); return; }
    const localGameStats = playerStats[localPlayerInfo.id];
    if (localGameStats && !localGameStats.setupComplete && (localGameStats.monstersOnBoardCount || 0) < INITIAL_MONSTERS_PER_PLAYER) {
        showMessage(`Place all ${INITIAL_MONSTERS_PER_PLAYER} monsters first.`); return;
    }
    socket.emit('actionEndTurn', { gameId: gameId });
});

document.addEventListener('DOMContentLoaded', () => {
    showMenuView();
    if (connectBtn) connectBtn.addEventListener('click', () => {
        const enteredUsername = usernameInput.value.trim();
        if (enteredUsername === "") { showMessage("Please enter a username."); return; }
        connectBtn.disabled = true; connectBtn.textContent = "Connecting...";
        logMessage(`Attempting to connect as ${enteredUsername}...`);
        socket = io({ reconnectionAttempts: 3, timeout: 5000 });

        socket.on('connect', () => {
            console.log('Connected to server:', socket.id);
            logMessage(`Connected! Registering as ${enteredUsername}.`);
            localPlayerInfo.username = enteredUsername;
            localPlayerInfo.socketId = socket.id;
            socket.emit('registerUser', { username: enteredUsername });
        });

        socket.on('initialStats', (data) => {
            console.log('Received initialStats:', data);
            menuPlayerStats.totalGamesPlayedGlobally = data.totalGames || 0;
            localPlayerInfo.username = data.username;
            localPlayerInfo.id = data.username; 

            menuPlayerStats[data.username] = {
                wins: data.userStats.wins, losses: data.userStats.losses, gamesPlayed: data.userStats.gamesPlayed
            };
            updateMenuStatsUI();
        });

        socket.on('waitingForOpponent', (data) => {
            console.log('Waiting for opponent:', data.message);
            showLobbyView(data.message);
        });

        socket.on('gameStarted', (data) => {
            console.log('Game started! Data:', JSON.parse(JSON.stringify(data)));
            if (!data || !Array.isArray(data.players) || data.players.length < 2 || !data.currentPlayerId) {
                console.error("Invalid data for gameStarted:", data);
                logMessage("Error: Invalid game data from server.");
                showLobbyView("Error starting game. Try again."); return;
            }

            gameId = data.gameId;
            boardState = data.board || Array(GRID_SIZE).fill(null).map(() => Array(GRID_SIZE).fill(null));
            playerStats = {}; 

            data.players.forEach(p_server => { 
                const isLocal = p_server.id === localPlayerInfo.id; 
                playerStats[p_server.id] = { 
                    ...p_server, 
                    visualIdentity: isLocal ? PLAYER_VISUAL_IDENTITIES[PLAYER_PLACEHOLDER_ID_1] : PLAYER_VISUAL_IDENTITIES[PLAYER_PLACEHOLDER_ID_2],
                    edge: p_server.edge
                };
            });
            
            currentPlayerId = data.currentPlayerId;
            allPlayersSetupComplete = data.allPlayersSetupComplete || data.players.every(p => p.setupComplete);

            const opponent = Object.values(playerStats).find(p => p.id !== localPlayerInfo.id);
            const opponentUsername = opponent ? opponent.username : 'Opponent';
            logMessage(`Game ${gameId} started! Opponent: ${opponentUsername}. It's ${getPlayerName(currentPlayerId)}'s turn.`);
            
            showGameView();
            renderBoard();
            updateInGamePlayerDisplays();
            updateTurnInfo();
            updateEndTurnButtonState();
        });

        socket.on('gameStateUpdate', (data) => {
            console.log('GameState Update Received:', JSON.parse(JSON.stringify(data)));
            if(!gameId || data.gameId !== gameId) {
                console.warn("gameStateUpdate for irrelevant game ignored."); return;
            }

            boardState = data.board || boardState; 
            if (Array.isArray(data.players)) {
                data.players.forEach(p_server => {
                    if (playerStats[p_server.id]) { 
                        const existingVisuals = playerStats[p_server.id].visualIdentity;
                        const existingEdge = playerStats[p_server.id].edge;
                        Object.assign(playerStats[p_server.id], p_server);
                        if(existingVisuals && !playerStats[p_server.id].visualIdentity) playerStats[p_server.id].visualIdentity = existingVisuals;
                        if(existingEdge && !playerStats[p_server.id].edge) playerStats[p_server.id].edge = existingEdge;
                    } else { 
                        const isLocal = p_server.id === localPlayerInfo.id;
                        playerStats[p_server.id] = { ...p_server, visualIdentity: isLocal ? PLAYER_VISUAL_IDENTITIES[PLAYER_PLACEHOLDER_ID_1] : PLAYER_VISUAL_IDENTITIES[PLAYER_PLACEHOLDER_ID_2] };
                    }
                });
            }
            currentPlayerId = data.currentPlayerId;
            allPlayersSetupComplete = data.allPlayersSetupComplete || (data.players && data.players.every(p => p.setupComplete));

            renderBoard(); 
            updateInGamePlayerDisplays();
            updateTurnInfo();
            updateEndTurnButtonState();
            if (data.gameLog && data.gameLog.length > 0) {
                const latestLogFromServer = data.gameLog[data.gameLog.length - 1];
                if (gameLog.lastChild?.textContent !== latestLogFromServer) logMessage(latestLogFromServer);
            }
        });

        socket.on('globalStatsUpdate', (data) => {});
        socket.on('gameOver', (data) => {});
        socket.on('actionError', (data) => { showMessage(data.message); });
        socket.on('matchmakingError', (data) => { console.error('Matchmaking Error:', data.message); showMessage(`Error: ${data.message}`); showMenuView(); });
        socket.on('registrationError', (data) => { console.error('Registration Error:', data.message); showMessage(`Error: ${data.message}`); showMenuView(); });
        socket.on('disconnect', (reason) => { console.log('Disconnected:', reason); logMessage(`Disconnected: ${reason}.`); showMessage(`Disconnected. Please rejoin.`); showMenuView(); gameId = null; currentPlayerId = null; playerStats = {}; });
        socket.on('connect_error', (err) => { console.error('Connection error:', err); logMessage(`Connection Error: ${err.message}.`); showMessage(`Connection Error.`); showMenuView(); if(socket) socket.disconnect(); });
    });
    initializeBoard(); updateMenuStatsUI(); updateTurnInfo(); updateEndTurnButtonState();
    logMessage("Welcome! Enter username to join.");
});
