const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');

const Game = require('./gameLogic/game');
const Player = require('./gameLogic/player');

const PORT = process.env.PORT || 3000;
const GRID_SIZE = 10;

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

let totalGamesPlayed = 0;
let playerStats = {};
let connectedUsers = {};

let activeGames = {};
let waitingPlayer = null;
let gameIdCounter = 0;

const PLAYER_EDGE_DEFINITIONS = [
    { type: 'row', index: 0, name: 'Player 1 Edge (Top)' },
    { type: 'row', index: GRID_SIZE - 1, name: 'Player 2 Edge (Bottom)' }
];

app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'), (err) => {
        if (err) {
            console.error("Error sending index.html:", err);
            res.status(500).send("Error loading the game. Ensure index.html is in the 'public' folder.");
        }
    });
});

function broadcastGameState(gameInstance) {
    if (!gameInstance) return;
    gameInstance.players.forEach(player => {
        const playerSocket = io.sockets.sockets.get(player.socketId);
        if (playerSocket) {
            playerSocket.emit('gameStateUpdate', gameInstance.getGameState(player.id));
        }
    });
}

function broadcastGlobalStatsUpdate() {
    console.log("[Server] Broadcasting global stats update to all clients.");
    Object.values(io.sockets.sockets).forEach(clientSocket => {
        if (clientSocket.username && playerStats[clientSocket.username]) {
            clientSocket.emit('globalStatsUpdate', {
                totalGames: totalGamesPlayed,
                userStats: {
                    wins: playerStats[clientSocket.username].wins,
                    losses: playerStats[clientSocket.username].losses,
                    gamesPlayed: playerStats[clientSocket.username].gamesPlayed
                },
                username: clientSocket.username
            });
        } else if (clientSocket.username) {
             clientSocket.emit('globalStatsUpdate', {
                totalGames: totalGamesPlayed,
                userStats: { wins: 0, losses: 0, gamesPlayed: 0 },
                username: clientSocket.username
            });
        }
    });
}

function handleGameOver(gameInstance) {
    if (!gameInstance || !gameInstance.isOver) {
        console.log(`[Server] handleGameOver called for game ${gameInstance?.gameId} but game is not actually over or gameInstance is null.`);
        return;
    }
    if (activeGames[gameInstance.gameId] === undefined) {
        console.log(`[Server] Game ${gameInstance.gameId} already cleaned up or processed for game over.`);
        return;
    }

    console.log(`[Server] Processing Game Over for ${gameInstance.gameId}. Winner: ${gameInstance.winner}`);

    const gamePlayers = gameInstance.players;
    const playerIdsInGame = gamePlayers.map(p => p.id);

    if (gameInstance.winner) {
        const winnerUsername = gameInstance.winner;
        if (playerStats[winnerUsername]) {
            playerStats[winnerUsername].wins++;
        } else {
            console.warn(`[Server] Winner ${winnerUsername} not found in global playerStats.`);
        }
        playerIdsInGame.forEach(playerId => {
            if (playerId !== winnerUsername && playerStats[playerId]) {
                playerStats[playerId].losses++;
            }
        });
    }

    const finalPlayersDataForClient = gamePlayers.map(p_instance => {
        const currentGlobalStats = playerStats[p_instance.id] || { wins: 0, losses: 0, gamesPlayed: 0 };
        return {
            ...p_instance.getPublicData(),
            wins: currentGlobalStats.wins,
            losses: currentGlobalStats.losses,
            gamesPlayed: currentGlobalStats.gamesPlayed
        };
    });

    const finalGameStateForClient = {
        ...gameInstance.getGameState(null), // For gameOver, send full board state to all
        players: finalPlayersDataForClient,
        totalGamesPlayed: totalGamesPlayed
    };

    io.to(gameInstance.gameId).emit('gameOver', {
        winner: gameInstance.winner,
        playersInGame: playerIdsInGame,
        finalGameState: finalGameStateForClient,
        reason: gameInstance.winner ? `${gameInstance.winner} won!` : (gameInstance.players.every(p=>p.isEliminated) ? "Mutual elimination or draw!" : "The game ended.")
    });

    broadcastGlobalStatsUpdate();

    delete activeGames[gameInstance.gameId];
    console.log(`[Server] Game ${gameInstance.gameId} removed from active games.`);

    gamePlayers.forEach(p => {
        const playerSocket = p.socketId ? io.sockets.sockets.get(p.socketId) : null;
        if (playerSocket) {
            playerSocket.leave(gameInstance.gameId);
        }
    });
}


io.on('connection', (socket) => {
    console.log(`[Server] New client connected: ${socket.id}`);

    socket.on('registerUser', (data) => {
        const username = data.username ? data.username.trim() : "";
        if (!username) {
            socket.emit('registrationError', { message: "Username cannot be empty." }); return;
        }
        if (socket.username) {
            socket.emit('registrationError', { message: "You are already registered with this connection." }); return;
        }

        const existingPlayerDetails = playerStats[username];
        if (existingPlayerDetails && existingPlayerDetails.socketId && existingPlayerDetails.socketId !== socket.id) {
            const gamePlayerIsIn = Object.values(activeGames).find(game =>
                game.players.some(p => p.id === username && game.getPlayerById(p.id)?.socketId === existingPlayerDetails.socketId && !game.isOver)
            );
            if (gamePlayerIsIn) {
                socket.emit('registrationError', { message: `User '${username}' is already in an active game. Please use a different username or wait.` }); return;
            }
        }

        socket.username = username;
        connectedUsers[socket.id] = username;

        if (!playerStats[username]) {
            playerStats[username] = { wins: 0, losses: 0, gamesPlayed: 0, socketId: socket.id };
        } else {
            playerStats[username].socketId = socket.id;
        }

        socket.emit('initialStats', {
            totalGames: totalGamesPlayed,
            userStats: {
                wins: playerStats[username].wins,
                losses: playerStats[username].losses,
                gamesPlayed: playerStats[username].gamesPlayed
            },
            username: username,
        });
        console.log(`[Server] Player '${username}' (Socket ID: ${socket.id}) registered.`);

        if (waitingPlayer) {
            if (waitingPlayer.id === socket.id || waitingPlayer.username === socket.username) {
                socket.emit('matchmakingError', { message: "Cannot match with self or already in queue with this name." });
                return;
            }

            const player1Socket = waitingPlayer;
            const player2Socket = socket;
            waitingPlayer = null;

            gameIdCounter++;
            const gameId = 'game_' + gameIdCounter;
            console.log(`[Server] Pairing ${player1Socket.username} (P1) with ${player2Socket.username} (P2) for game ${gameId}`);

            const p1 = new Player(player1Socket.id, player1Socket.username, PLAYER_EDGE_DEFINITIONS[0], 1);
            const p2 = new Player(player2Socket.id, player2Socket.username, PLAYER_EDGE_DEFINITIONS[1], 2);

            const newGame = new Game([p1, p2], gameId);
            activeGames[gameId] = newGame;

            player1Socket.gameId = gameId;
            player2Socket.gameId = gameId;

            player1Socket.join(gameId);
            player2Socket.join(gameId);
            console.log(`[Server] Game ${gameId} created. Players ${p1.username} & ${p2.username} joined room.`);

            totalGamesPlayed++;
            if(playerStats[p1.username]) playerStats[p1.username].gamesPlayed++; else console.warn("P1 stats missing on game start");
            if(playerStats[p2.username]) playerStats[p2.username].gamesPlayed++; else console.warn("P2 stats missing on game start");

            newGame.players.forEach(player => {
                const currentSocket = io.sockets.sockets.get(player.socketId);
                if (currentSocket) {
                    currentSocket.emit('gameStarted', newGame.getGameState(player.id));
                }
            });
            console.log(`[Server] Emitted 'gameStarted' for ${gameId}. Current player: ${newGame.currentPlayerId}`);
            broadcastGlobalStatsUpdate();

        } else {
            waitingPlayer = socket;
            socket.emit('waitingForOpponent', { message: `Hi ${username}, waiting for another player...` });
            console.log(`[Server] Player ${username} (Socket ID: ${socket.id}) is waiting.`);
        }
    });

    socket.on('disconnect', (reason) => {
        const username = socket.username;
        const gameIdPlayerWasIn = socket.gameId;

        if (username) {
            console.log(`[Server] Player '${username}' (ID: ${socket.id}) disconnected. Reason: ${reason}`);
            if (playerStats[username] && playerStats[username].socketId === socket.id) {
                playerStats[username].socketId = null;
            }
            delete connectedUsers[socket.id];

            if (waitingPlayer && waitingPlayer.id === socket.id) {
                waitingPlayer = null;
                console.log(`[Server] Player ${username} removed from waiting queue due to disconnection.`);
            } else if (gameIdPlayerWasIn && activeGames[gameIdPlayerWasIn]) {
                const game = activeGames[gameIdPlayerWasIn];
                console.log(`[Server] Player ${username} disconnected from active game ${gameIdPlayerWasIn}.`);
                if (game && !game.isOver) {
                    game.isOver = true;
                    const remainingPlayerObject = game.players.find(p => p.id !== username);
                    if (remainingPlayerObject) {
                        game.winner = remainingPlayerObject.id;
                        if(typeof game.logEvent === 'function') game.logEvent(`Player ${remainingPlayerObject.id} wins by default due to opponent ${username} disconnection.`);
                    } else {
                        game.winner = null;
                         if(typeof game.logEvent === 'function') game.logEvent(`Game ends due to ${username}'s disconnection, no clear winner remaining or error.`);
                    }
                    handleGameOver(game);
                } else if (game && game.isOver) {
                    console.log(`[Server] Player ${username} disconnected from already concluded game ${gameIdPlayerWasIn}. No further action needed on game state.`);
                } else if (!game) {
                    console.log(`[Server] Player ${username} disconnected, game ${gameIdPlayerWasIn} was not found in activeGames (likely already cleaned up).`);
                }
            }
        } else {
            console.log(`[Server] Client ${socket.id} disconnected (was not fully registered). Reason: ${reason}`);
        }
        delete socket.gameId;
    });

    socket.on('actionPlaceMonster', (data) => {
        const game = activeGames[data.gameId];
        const playerId = socket.username;
        if (game && !game.isOver && playerId && playerId === game.currentPlayerId) {
            const result = game.placeMonster(playerId, data.type, data.x, data.y);
            if (result.success) {
                socket.emit('actionSuccess', { message: result.message });
            } else if (result.message) {
                socket.emit('actionError', { message: result.message });
            }
            broadcastGameState(game);
            if (game.isOver) {
                handleGameOver(game);
            }
        } else if (game && game.isOver) {
             socket.emit('actionError', { message: "The game is over. No more actions allowed." });
        } else {
            let errorMsg = "Cannot place monster.";
            if(!game) errorMsg = "Game not found.";
            else if (!playerId) errorMsg = "Player ID not found on socket.";
            else if (playerId !== game.currentPlayerId) errorMsg = "Not your turn.";
            socket.emit('actionError', { message: errorMsg });
        }
    });

    socket.on('actionMoveMonster', (data) => {
        const game = activeGames[data.gameId];
        const playerId = socket.username;
         if (game && !game.isOver && playerId && playerId === game.currentPlayerId && game.allPlayersSetupComplete) {
            const result = game.moveMonster(playerId, data.monsterId, data.newX, data.newY);
            if (result.success) {
                socket.emit('actionSuccess', { message: result.message, combatResult: result.combatResult });
            } else if (result.message) {
                socket.emit('actionError', { message: result.message });
            }
            broadcastGameState(game);
            if (game.isOver) {
                handleGameOver(game);
            }
        } else if (game && game.isOver) {
            socket.emit('actionError', { message: "The game is over. No more actions allowed." });
        } else {
            let errorMsg = "Cannot move monster.";
            if (!game) errorMsg = "Game not found.";
            else if (!playerId) errorMsg = "Player ID not found on socket.";
            else if (playerId !== game.currentPlayerId) errorMsg = "Not your turn.";
            else if (!game.allPlayersSetupComplete) errorMsg = "Setup not complete for all players.";
            socket.emit('actionError', { message: errorMsg });
        }
    });

    socket.on('actionEndTurn', (data) => {
        const game = activeGames[data.gameId];
        const playerId = socket.username;
        if (game && !game.isOver && playerId && playerId === game.currentPlayerId) {
            const result = game.endTurn(playerId);
            if (result.success) {
                console.log(`[Server] Turn ended for ${playerId}. New turn for ${game.currentPlayerId} in game ${data.gameId}`);
            } else if (result.message) {
                 socket.emit('actionError', { message: result.message });
            }
            broadcastGameState(game);
            if (game.isOver) {
                handleGameOver(game);
            }
        } else if (game && game.isOver) {
            socket.emit('actionError', { message: "The game is over. No more actions allowed." });
        } else {
            let errorMsg = "Cannot end turn.";
            if(!game) errorMsg = "Game not found.";
            else if (!playerId) errorMsg = "Player ID not found on socket.";
            else if (playerId !== game.currentPlayerId) errorMsg = "Not your turn.";
            socket.emit('actionError', { message: errorMsg });
        }
    });
});

server.listen(PORT, () => {
    console.log(`Monster Mayhem server running on http://localhost:${PORT}`);
});