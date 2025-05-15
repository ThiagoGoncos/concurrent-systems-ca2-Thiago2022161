const GRID_SIZE = 10;
const CONCEPTUAL_P1_VISUAL_ID = 'p1Visual';
const CONCEPTUAL_P2_VISUAL_ID = 'p2Visual';

const PLAYER_VISUAL_IDENTITIES = {
    [CONCEPTUAL_P1_VISUAL_ID]: { name: "P1", uiTextClass: 'player1-text-style', cellBgClass: 'occupied-by-player1', monsterTextClass: 'monster-text-player1', edgeZoneClass: 'player1-edge-zone' },
    [CONCEPTUAL_P2_VISUAL_ID]: { name: "P2", uiTextClass: 'player2-text-style', cellBgClass: 'occupied-by-player2', monsterTextClass: 'monster-text-player2', edgeZoneClass: 'player2-edge-zone' },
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
let localPlayerInfo = { id: null, username: null, socketId: null, playerOrder: null }; 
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
    console.log(`[Client - ${localPlayerInfo.username || 'Core'}] Showing Menu View`);
}
function showLobbyView(message = "Looking for an opponent...") {
    menuView.classList.add('hidden');
    lobbyView.classList.remove('hidden');
    gameView.classList.add('hidden');
    if (lobbyMessage) lobbyMessage.textContent = message;
    console.log(`[Client - ${localPlayerInfo.username || 'Core'}] Showing Lobby View`);
}
function showGameView() {
    menuView.classList.add('hidden');
    lobbyView.classList.add('hidden');
    gameView.classList.remove('hidden');
    console.log(`[Client - ${localPlayerInfo.username || 'Core'}] Showing Game View`);
    initializeBoard(); 
}

function getPlayerName(pId) { 
    if (playerStats[pId] && playerStats[pId].username) {
        return playerStats[pId].username;
    }
    if (localPlayerInfo && localPlayerInfo.id === pId) {
        return localPlayerInfo.username;
    }
    return pId || "Player Desconhecido";
}
function logMessage(message) {
    if (!gameLog) return;
    const p = document.createElement('p'); p.textContent = message;
    while (gameLog.childNodes.length > 50) { 
        gameLog.removeChild(gameLog.firstChild);
    }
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
    }}

function renderBoard() {
    if (gameView.classList.contains('hidden') || !gameBoard) return;
    const cells = gameBoard.querySelectorAll('.cell');

    const uiP1DataForBoard = Object.values(playerStats).find(p => p && p.playerOrder === 1);
    const uiP2DataForBoard = Object.values(playerStats).find(p => p && p.playerOrder === 2);

    cells.forEach(cell => {
        const x = parseInt(cell.dataset.x); const y = parseInt(cell.dataset.y);
        const monsterData = boardState[y] ? boardState[y][x] : null;
        cell.innerHTML = ''; cell.className = 'cell'; 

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
            playerStatsDisplay.innerHTML = `<span class="font-bold text-teal-400">${localPlayerInfo.username}</span> (Vitórias: ${stats.wins || 0} / Derrotas: ${stats.losses || 0})`;
        } else { 
            playerStatsDisplay.innerHTML = `<span class="font-bold text-teal-400">${localPlayerInfo.username}</span> (Vitórias: 0 / Derrotas: 0)`;
        }
    } else if (playerStatsDisplay) { 
        playerStatsDisplay.innerHTML = `<span class="font-bold text-teal-400">N/A</span> (Vitórias: 0 / Derrotas: 0)`;
    }
}

function updateInGamePlayerDisplays() {
    if (gameView.classList.contains('hidden')) return;

    const uiP1Data = Object.values(playerStats).find(p => p && p.playerOrder === 1);
    const uiP2Data = Object.values(playerStats).find(p => p && p.playerOrder === 2);

    console.log(`[Client - ${localPlayerInfo.username}] updateInGamePlayerDisplays - Dados para slot UI P1 (playerOrder 1):`, uiP1Data ? JSON.parse(JSON.stringify(uiP1Data)) : "NÃO ENCONTRADO");
    console.log(`[Client - ${localPlayerInfo.username}] updateInGamePlayerDisplays - Dados para slot UI P2 (playerOrder 2):`, uiP2Data ? JSON.parse(JSON.stringify(uiP2Data)) : "NÃO ENCONTRADO");

    if (p1UsernameDisplay && p1MonstersEl && p1RemovedEl) {
        if (uiP1Data && uiP1Data.username) {
            p1UsernameDisplay.textContent = uiP1Data.username;
            p1MonstersEl.textContent = uiP1Data.monstersOnBoardCount || 0;
            p1RemovedEl.textContent = uiP1Data.removedCount || 0;
            if (uiP1Data.visualIdentity && p1UsernameDisplay.parentElement) {
                const h2 = p1UsernameDisplay.parentElement.querySelector('h2');
                if(h2) h2.className = `text-xl ${uiP1Data.visualIdentity.uiTextClass}`;
            }
        } else { 
            p1UsernameDisplay.textContent = "Jogador 1";
            p1MonstersEl.textContent = "0";
            p1RemovedEl.textContent = "0";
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
                if(h2) h2.className = `text-xl ${uiP2Data.visualIdentity.uiTextClass}`;
            }
        } else { 
            p2UsernameDisplay.textContent = "Jogador 2"; 
            p2MonstersEl.textContent = "0";
            p2RemovedEl.textContent = "0";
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
        turnInfo.textContent = "Aguardando detalhes do jogo..."; return;
    }
    const currentTurnPlayerGameStats = playerStats[currentPlayerId]; 
    const playerVisuals = currentTurnPlayerGameStats?.visualIdentity;

    const playerNameDisplay = getPlayerName(currentPlayerId);
    let turnMessage = `${playerNameDisplay}, é sua vez`;

    if (currentTurnPlayerGameStats) {
        if (!allPlayersSetupComplete && !currentTurnPlayerGameStats.setupComplete) {
            turnMessage += ` (Setup: ${currentTurnPlayerGameStats.monstersOnBoardCount || 0}/${INITIAL_MONSTERS_PER_PLAYER} monstros)`;
        } else if (allPlayersSetupComplete) {
            turnMessage += ` (${currentTurnPlayerGameStats.monstersMovedThisTurn || 0}/${currentTurnPlayerGameStats.maxMonstersToMove || 5} monstros movidos)`;
        } else if (currentTurnPlayerGameStats.setupComplete && !allPlayersSetupComplete) {
            turnMessage += ` (Posicionamento completo. Aguardando oponente...)`;
        }
    }
    turnInfo.textContent = turnMessage;
    turnInfo.className = `text-center mb-4 text-xl ${playerVisuals?.uiTextClass || ''}`;
}


function updateEndTurnButtonState() {
    if (gameView.classList.contains('hidden') || !endTurnBtn) return;
    const isMyTurn = currentPlayerId === localPlayerInfo.id;
    endTurnBtn.disabled = !isMyTurn;

    const localGameStats = playerStats[localPlayerInfo.id];
    monsterTypeButtons.forEach(btn => {
        if (!localGameStats) { btn.disabled = true; return; } 

        if (!isMyTurn || (localGameStats.setupComplete && allPlayersSetupComplete)) {
            btn.disabled = true; 
        } else if (!localGameStats.setupComplete) { 
            btn.disabled = (localGameStats.monstersOnBoardCount || 0) >= INITIAL_MONSTERS_PER_PLAYER || !!selectedMonsterOnBoard;
        } else { 
            btn.disabled = true;
        }
    });
}

function onCellClick(x, y) {
    if (!socket || !socket.connected) { showMessage("Não conectado ao servidor."); return; }
    const localGameStats = playerStats[localPlayerInfo.id];
    if (!localGameStats) { showMessage("Dados do jogador local não encontrados."); return; }
    if (currentPlayerId !== localPlayerInfo.id) { showMessage("Não é sua vez!"); return; }
    if (!gameId) { showMessage("Não está em um jogo."); return; }

    if (!allPlayersSetupComplete && !localGameStats.setupComplete) { 
        if (placementMode && selectedMonsterType) {
            socket.emit('actionPlaceMonster', { gameId: gameId, type: selectedMonsterType, x, y });
        } else { showMessage("Selecione um tipo de monstro para posicionar."); }
    } else if (allPlayersSetupComplete) { 
        const clickedCellMonsterData = boardState[y] ? boardState[y][x] : null;

        if (selectedMonsterOnBoard) { 
            if (selectedMonsterOnBoard.x === x && selectedMonsterOnBoard.y === y) { 
                clearSelection();
                logMessage("Monstro deselecionado.");
            } else if (isValidMove(selectedMonsterOnBoard, x, y)) {
                socket.emit('actionMoveMonster', {
                    gameId: gameId,
                    monsterId: selectedMonsterOnBoard.id,
                    newX: x, newY: y
                });
            } else {
                showMessage("Movimento inválido para o monstro selecionado.");
            }
        } else { 
            if (clickedCellMonsterData && clickedCellMonsterData.owner === localPlayerInfo.id) {
                if (!clickedCellMonsterData.hasMovedThisTurn) {
                    if (localGameStats.monstersMovedThisTurn < localGameStats.maxMonstersToMove) {
                        selectedMonsterOnBoard = { ...clickedCellMonsterData, x, y, id: clickedCellMonsterData.id };
                        placementMode = false; 
                        logMessage(`Monstro ${selectedMonsterOnBoard.type} (ID: ${selectedMonsterOnBoard.id}) selecionado em (${x},${y}). Clique em uma célula válida para mover.`);
                        renderBoard(); 
                    } else {
                        showMessage("Você atingiu o limite de movimentos de monstros para este turno.");
                    }
                } else {
                    showMessage("Este monstro já se moveu neste turno.");
                }
            } else if (clickedCellMonsterData) {
                showMessage("Você só pode selecionar seus próprios monstros.");
            } else {
            }
        }
    } else { 
        showMessage("Aguardando o outro jogador completar o posicionamento inicial.");
    }
}

function isValidMove(monster, targetX, targetY) {

    if (!monster || monster.owner !== localPlayerInfo.id) return false;
    const dx = Math.abs(targetX - monster.x);
    const dy = Math.abs(targetY - monster.y);
    if (dx === 0 && dy === 0) return false;

    const targetCellContent = boardState[targetY] ? boardState[targetY][targetX] : null;

    if (targetCellContent && targetCellContent.owner === localPlayerInfo.id) { 
        return false;
    }
    
    if ((dx > 0 && dy === 0) || (dx === 0 && dy > 0)) { 
        return Math.max(dx, dy) <= MONSTER_MAX_MOVEMENT_RANGE;
    }
    if (dx === dy && dx >= 1 && dx <= 2) { 
        return true;
    }
    return false;
}


monsterTypeButtons.forEach(button => {
    button.addEventListener('click', () => {
        const localGameStats = playerStats[localPlayerInfo.id];
        if (!localGameStats || currentPlayerId !== localPlayerInfo.id || (localGameStats.setupComplete && allPlayersSetupComplete)) {
            return;
        }
        if (selectedMonsterOnBoard) clearSelection();

        if (!localGameStats.setupComplete && (localGameStats.monstersOnBoardCount || 0) < INITIAL_MONSTERS_PER_PLAYER) {
            const type = button.dataset.type;
            if (selectedMonsterType === type) { 
                clearSelection();
                logMessage(`Tipo ${type} deselecionado.`);
            } else {
                selectedMonsterType = type;
                placementMode = true;
                monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
                button.classList.add('selected-type');
                logMessage(`Tipo ${type} selecionado para posicionamento. Clique em uma casa válida na sua borda.`);
            }
        } else if (!localGameStats.setupComplete) {
             showMessage(`Você já posicionou os ${INITIAL_MONSTERS_PER_PLAYER} monstros iniciais.`);
        } else {}
        updateEndTurnButtonState(); 
    });
});

if (endTurnBtn) endTurnBtn.addEventListener('click', () => {
    if (!socket || !socket.connected) { showMessage("Não conectado."); return; }
    const localGameStats = playerStats[localPlayerInfo.id];
    if (!localGameStats || currentPlayerId !== localPlayerInfo.id ) { showMessage("Não é sua vez ou dados do jogador ausentes."); return; }
    if (!gameId) { showMessage("Não está em um jogo."); return; }

    if (!localGameStats.setupComplete && (localGameStats.monstersOnBoardCount || 0) < INITIAL_MONSTERS_PER_PLAYER) {
        showMessage(`Você deve posicionar todos os ${INITIAL_MONSTERS_PER_PLAYER} monstros antes de finalizar o turno de setup.`); return;
    }
    socket.emit('actionEndTurn', { gameId: gameId });
    clearSelection(); 
});

function processGameData(data) {
    const clientId = localPlayerInfo.username || 'Desconhecido';
    console.log(`[Client - ${clientId}] processGameData - Dados BRUTOS recebidos do servidor:`, JSON.parse(JSON.stringify(data)));

    if (!data || !Array.isArray(data.players) || data.players.length === 0) { 
        console.error(`[Client - ${clientId}] processGameData - Dados de jogadores inválidos ou ausentes:`, data.players);
        if (data.players && data.players.length === 1 && data.players[0].id === localPlayerInfo.id) {
        } else if (data.players && data.players.length >= 2) {
        } else {
        }
    }

    gameId = data.gameId || gameId; 
    boardState = data.board || boardState;
    currentPlayerId = data.currentPlayerId || currentPlayerId;
    allPlayersSetupComplete = data.allPlayersSetupComplete !== undefined ? data.allPlayersSetupComplete : allPlayersSetupComplete;

    const newPlayerStats = {}; 

    if (data.players && data.players.length > 0) {
        const playersWithNumericOrder = data.players.map(p => ({...p, playerOrderNum: parseInt(p.playerOrder, 10) || 0 }));
        const sortedPlayers = playersWithNumericOrder.sort((a, b) => a.playerOrderNum - b.playerOrderNum);
        console.log(`[Client - ${clientId}] processGameData - Jogadores ORDENADOS por playerOrderNum:`, JSON.parse(JSON.stringify(sortedPlayers)));

        sortedPlayers.forEach(p_server => {
            if (p_server && p_server.id) { 
                newPlayerStats[p_server.id] = {
                    ...p_server,
                };
                if (localPlayerInfo.id === p_server.id) {
                    localPlayerInfo.playerOrder = p_server.playerOrder; 
                }
            } else {
                console.warn(`[Client - ${clientId}] processGameData - Jogador inválido recebido do servidor:`, p_server);
            }
        });
    }

    if (Object.keys(newPlayerStats).length > 0) {
        playerStats = newPlayerStats;
    } else if (data.players && data.players.length > 0) {
        console.warn(`[Client - ${clientId}] processGameData - newPlayerStats ficou vazio apesar de data.players ter conteúdo. Mantendo playerStats antigo.`);
    }


    console.log(`[Client - ${clientId}] processGameData - playerOrder LOCAL atualizado para:`, localPlayerInfo.playerOrder);
    console.log(`[Client - ${clientId}] processGameData - playerStats FINAL para o jogo:`, JSON.parse(JSON.stringify(playerStats)));

    const p1ForUI = Object.values(playerStats).find(p => p.playerOrder === 1);
    const p2ForUI = Object.values(playerStats).find(p => p.playerOrder === 2);

    if (p1ForUI) {
        playerStats[p1ForUI.id].visualIdentity = PLAYER_VISUAL_IDENTITIES[CONCEPTUAL_P1_VISUAL_ID];
        console.log(`[Client - ${clientId}] processGameData - Atribuído P1 Visual a:`, p1ForUI.id);
    }
    if (p2ForUI) {
        playerStats[p2ForUI.id].visualIdentity = PLAYER_VISUAL_IDENTITIES[CONCEPTUAL_P2_VISUAL_ID];
        console.log(`[Client - ${clientId}] processGameData - Atribuído P2 Visual a:`, p2ForUI.id);
    }

    return true;
}

document.addEventListener('DOMContentLoaded', () => {
    showMenuView();
    if (connectBtn) connectBtn.addEventListener('click', () => {
        const enteredUsername = usernameInput.value.trim();
        if (enteredUsername === "") { showMessage("Por favor, insira um nome de usuário."); return; }
        connectBtn.disabled = true; connectBtn.textContent = "Conectando...";
        logMessage(`Tentando conectar como ${enteredUsername}...`);

        if (socket && socket.connected) socket.disconnect();
        socket = io({ reconnectionAttempts: 3, timeout: 5000 });

        socket.on('connect', () => {
            console.log(`[Client - ${enteredUsername}] Conectado ao servidor:`, socket.id);
            logMessage(`Conectado! Registrando como ${enteredUsername}.`);
            localPlayerInfo.username = enteredUsername; 
            localPlayerInfo.socketId = socket.id;
            socket.emit('registerUser', { username: enteredUsername });
        });

        socket.on('initialStats', (data) => {
            console.log(`[Client - ${localPlayerInfo.username}] Received initialStats:`, JSON.parse(JSON.stringify(data)));
            menuPlayerStats.totalGamesPlayedGlobally = data.totalGames || 0;
            localPlayerInfo.username = data.username;
            localPlayerInfo.id = data.username;

            if (!menuPlayerStats[data.username]) menuPlayerStats[data.username] = {};
            Object.assign(menuPlayerStats[data.username], data.userStats);
            updateMenuStatsUI();
        });

        socket.on('waitingForOpponent', (data) => {
            console.log(`[Client - ${localPlayerInfo.username}] Aguardando oponente:`, data.message);
            showLobbyView(data.message);
        });

        socket.on('gameStarted', (data) => {
            console.log(`[Client - ${localPlayerInfo.username}] Jogo iniciado! Dados BRUTOS:`, JSON.parse(JSON.stringify(data)));
            const processedOk = processGameData(data);
            if (!processedOk) {
                console.error(`[Client - ${localPlayerInfo.username}] Falha ao processar dados de gameStarted.`);
                showLobbyView("Erro ao inicializar o jogo. Por favor, tente novamente.");
                return;
            }

            const opponentData = Object.values(playerStats).find(p => p.id !== localPlayerInfo.id);
            const opponentUsernameForLog = opponentData ? opponentData.username : "Oponente";

            logMessage(`Jogo ${gameId} iniciado! Seu oponente: ${opponentUsernameForLog}.`);
            logMessage(`É a vez de ${getPlayerName(currentPlayerId)}.`);

            showGameView();
            renderBoard();
            updateInGamePlayerDisplays();
            updateTurnInfo();
            updateEndTurnButtonState();
            clearSelection();
        });

        socket.on('gameStateUpdate', (data) => {
            console.log(`[Client - ${localPlayerInfo.username}] GameState Update Recebido. Dados BRUTOS:`, JSON.parse(JSON.stringify(data)));
            if(!gameId || data.gameId !== gameId) {
                console.warn(`[Client - ${localPlayerInfo.username}] gameStateUpdate para jogo irrelevante ou gameId não corresponde. Ignorado.`); return;
            }
            const processedOk = processGameData(data);
            if (!processedOk) {
                 console.error(`[Client - ${localPlayerInfo.username}] Falha ao processar dados de gameStateUpdate.`);
                 return;
            }

            renderBoard();
            updateInGamePlayerDisplays();
            updateTurnInfo();
            updateEndTurnButtonState();

            if (currentPlayerId !== localPlayerInfo.id) {
                 clearSelection();
            } else {
                if (selectedMonsterOnBoard &&
                    (!boardState[selectedMonsterOnBoard.y] ||
                     !boardState[selectedMonsterOnBoard.y][selectedMonsterOnBoard.x] ||
                      boardState[selectedMonsterOnBoard.y][selectedMonsterOnBoard.x]?.id !== selectedMonsterOnBoard.id )) {
                    clearSelection();
                }
            }
            if (selectedMonsterType && playerStats[localPlayerInfo.id]?.setupComplete) {
                clearSelection();
            }

            if (data.gameLog && data.gameLog.length > 0) {
                const latestRawLogFromServer = data.gameLog[data.gameLog.length - 1];
                const logPrefixIndex = latestRawLogFromServer.indexOf(']: ');
                const latestLogMessage = logPrefixIndex !== -1 ? latestRawLogFromServer.substring(logPrefixIndex + 3).trim() : latestRawLogFromServer.trim();
                if (gameLog.lastChild?.textContent !== latestLogMessage) {
                     logMessage(latestLogMessage);
                }
            }
        });

        socket.on('globalStatsUpdate', (data) => {
            console.log(`[Client - ${localPlayerInfo.username}] Atualização de estatísticas globais:`, JSON.parse(JSON.stringify(data)));
            if (data.totalGames !== undefined) {
                menuPlayerStats.totalGamesPlayedGlobally = data.totalGames;
            }
            if (data.username && data.userStats) { 
                 if (!menuPlayerStats[data.username]) menuPlayerStats[data.username] = {};
                 Object.assign(menuPlayerStats[data.username], data.userStats);
            }
            updateMenuStatsUI();
        });

        socket.on('gameOver', (data) => {
            console.log(`[Client - ${localPlayerInfo.username}] Fim de Jogo:`, JSON.parse(JSON.stringify(data)));
            allPlayersSetupComplete = true;
            let message = `Fim de Jogo! `;
            if (data.winner) {
                message += (data.winner === localPlayerInfo.id) ? "Você venceu!" : `${getPlayerName(data.winner)} venceu!`;
            } else {
                message += "Empate ou terminou inesperadamente.";
            }
            if (data.reason) message += ` (${data.reason})`;

            showMessage(message);
            updateEndTurnButtonState();
            setTimeout(() => {
                if (gameView.classList.contains('hidden')) return;
                showMenuView();
                gameId = null;
                playerStats = {}; 
                localPlayerInfo.playerOrder = null; 
            }, 7000);
        });

        socket.on('actionError', (data) => {
            showMessage(data.message);
            console.warn(`[Client - ${localPlayerInfo.username}] Erro de Ação:`, data.message);
            if (data.message.toLowerCase().includes("não é sua vez") || data.message.toLowerCase().includes("jogo não encontrado")) {
                clearSelection();
            }
        });
        socket.on('matchmakingError', (data) => {
             console.error(`[Client - ${localPlayerInfo.username}] Erro de Matchmaking:`, data.message);
             showMessage(`Erro de Matchmaking: ${data.message}`);
             if(connectBtn) { connectBtn.disabled = false; connectBtn.textContent = "Join / Start Game"; }
             showMenuView();
        });
        socket.on('registrationError', (data) => {
            console.error(`[Client - ${localPlayerInfo.username}] Erro de Registro:`, data.message);
            showMessage(`Erro de Registro: ${data.message}`);
            if(connectBtn) { connectBtn.disabled = false; connectBtn.textContent = "Join / Start Game"; }
            showMenuView();
            if(socket) socket.disconnect();
        });

        socket.on('disconnect', (reason) => {
            console.log(`[Client - ${localPlayerInfo.username || 'Desconectado'}] Desconectado do servidor:`, reason);
            logMessage(`Desconectado: ${reason}.`);
            if (reason !== "io server disconnect" && reason !== "io client disconnect") { 
                 showMessage(`Desconectado do servidor. Por favor, reconecte se necessário.`);
            }
            showMenuView();
            gameId = null;
            currentPlayerId = null;
            playerStats = {};
            localPlayerInfo.playerOrder = null;
            allPlayersSetupComplete = false;
            if (connectBtn) { connectBtn.disabled = false; connectBtn.textContent = "Join / Start Game"; }
            clearSelection();
        });
        socket.on('connect_error', (err) => {
            console.error(`[Client - ${localPlayerInfo.username || 'Conectando'}] Erro de conexão:`, err);
            logMessage(`Erro de Conexão: ${err.message}.`);
            showMessage(`Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.`);
            showMenuView();
            if(socket) socket.disconnect();
            if (connectBtn) { connectBtn.disabled = false; connectBtn.textContent = "Join / Start Game"; }
        });
    });

    initializeBoard();
    updateMenuStatsUI();
    updateTurnInfo();
    updateEndTurnButtonState();
    logMessage("Bem-vindo ao Monster Mayhem! Insira seu nome de usuário para entrar ou iniciar um jogo.");
});