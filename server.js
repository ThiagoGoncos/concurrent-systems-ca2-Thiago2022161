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
            res.status(500).send("Error loading the game. Ensure index.html is in 'public' folder.");
        }
    });
});

function broadcastGlobalStatsUpdate() {
    Object.values(io.sockets.sockets).forEach(clientSocket => {
        if (clientSocket.username && playerStats[clientSocket.username]) {
            clientSocket.emit('globalStatsUpdate', {
                totalGames: totalGamesPlayed,
                userStats: playerStats[clientSocket.username],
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
    if (!gameInstance || !gameInstance.isOver) return;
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
            console.log(`[Server] Stats updated: ${winnerUsername} wins incremented.`);
        }
        playerIdsInGame.forEach(playerId => {
            if (playerId !== winnerUsername && playerStats[playerId]) {
                playerStats[playerId].losses++;
                console.log(`[Server] Stats updated: ${playerId} losses incremented.`);
            }
        });
    } else {
        playerIdsInGame.forEach(playerId => {
            if (playerStats[playerId]) {
                console.log(`[Server] Game ${gameInstance.gameId} was a draw. No win/loss stats changed for ${playerId}.`);
            }
        });
    }

    io.to(gameInstance.gameId).emit('gameOver', {
        winner: gameInstance.winner, 
        playersInGame: playerIdsInGame, 
        finalGameState: gameInstance.getGameState(),
        reason: gameInstance.winner ? `${gameInstance.winner} won!` : "The game ended in a draw or by elimination."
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
            const gameInstancePlayerIsIn = Object.values(activeGames).find(game => game.players.some(p => p.id === username && game.getPlayerById(p.id)?.socketId === existingPlayerDetails.socketId));
            if (gameInstancePlayerIsIn && !gameInstancePlayerIsIn.isOver) {
                socket.emit('registrationError', { message: `User '${username}' is already in an active game.` }); return;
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
            totalGames: totalGamesPlayed, userStats: playerStats[username], username: username,
        });
        console.log(`[Server] Player '${username}' (Socket ID: ${socket.id}) registered.`);

        if (waitingPlayer) {
            if (waitingPlayer.id === socket.id || waitingPlayer.username === socket.username) {
                socket.emit('matchmakingError', { message: "Cannot match with self or already in queue." });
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
            player1Socket.gameId = gameId; player2Socket.gameId = gameId;
            player1Socket.join(gameId); player2Socket.join(gameId);
            console.log(`[Server] Game ${gameId} created. Players ${p1.username} & ${p2.username} joined room.`);
            totalGamesPlayed++;
            if(playerStats[p1.username]) playerStats[p1.username].gamesPlayed++;
            if(playerStats[p2.username]) playerStats[p2.username].gamesPlayed++;
            const initialGameState = newGame.getGameState();
            io.to(gameId).emit('gameStarted', initialGameState);
            console.log(`[Server] Emitted 'gameStarted' for ${gameId}. Current player: ${initialGameState.currentPlayerId}`);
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
                console.log(`[Server] Player ${username} removed from waiting queue.`);
            } else if (gameIdPlayerWasIn && activeGames[gameIdPlayerWasIn]) {
                const game = activeGames[gameIdPlayerWasIn];
                console.log(`[Server] Player ${username} disconnected from active game ${gameIdPlayerWasIn}.`);
                if (game && !game.isOver) {
                    game.isOver = true;
                    const remainingPlayerObject = game.players.find(p => p.id !== username);
                    if (remainingPlayerObject) {
                        game.winner = remainingPlayerObject.id;
                    } else {
                        game.winner = null;
                    }
                    handleGameOver(game);
                } else if (game && game.isOver) {
                    console.log(`[Server] Player ${username} disconnected from already concluded game ${gameIdPlayerWasIn}.`);
                    if(activeGames[gameIdPlayerWasIn]) delete activeGames[gameIdPlayerWasIn];
                } else if (!game) {
                    console.log(`[Server] Player ${username} disconnected, but game ${gameIdPlayerWasIn} not found in activeGames.`);
                }
            }
        } else {
            console.log(`[Server] Client ${socket.id} disconnected (was not fully registered). Reason: ${reason}`);
        }
        delete socket.gameId;
        delete socket.username;
    });

    socket.on('actionPlaceMonster', (data) => {
        const game = activeGames[data.gameId];
        const playerId = socket.username;
        if (game && !game.isOver && playerId === game.currentPlayerId) {
            const result = game.placeMonster(playerId, data.type, data.x, data.y);
            io.to(data.gameId).emit('gameStateUpdate', game.getGameState());
            if (!result.success && result.message) {
                socket.emit('actionError', { message: result.message });
            }
            if (game.isOver) { 
                handleGameOver(game);
            }
        } else if (game && game.isOver) {
             socket.emit('actionError', { message: "The game is over." });
        } else {
            socket.emit('actionError', { message: "Cannot place monster: Not your turn, game not found, or action not allowed." });
        }
    });

    socket.on('actionMoveMonster', (data) => {
        const game = activeGames[data.gameId];
        const playerId = socket.username;
         if (game && !game.isOver && playerId === game.currentPlayerId && game.allPlayersSetupComplete) {
            const result = game.moveMonster(playerId, data.monsterId, data.newX, data.newY);
            io.to(data.gameId).emit('gameStateUpdate', game.getGameState());
            if (game.isOver) {
                handleGameOver(game);
            } else if (result && result.message && !result.success) {
                socket.emit('actionError', { message: result.message });
            }
        } else if (game && game.isOver) {
            socket.emit('actionError', { message: "The game is over." });
        } else {
            let errorMsg = "Cannot move monster.";
            if (!game) errorMsg = "Game not found.";
            else if (playerId !== game.currentPlayerId) errorMsg = "Not your turn.";
            else if (!game.allPlayersSetupComplete) errorMsg = "Setup not complete for all players.";
            socket.emit('actionError', { message: errorMsg });
        }
    });

    socket.on('actionEndTurn', (data) => {
        const game = activeGames[data.gameId];
        const playerId = socket.username;
        if (game && !game.isOver && playerId === game.currentPlayerId) {
            const result = game.endTurn(playerId);
            io.to(data.gameId).emit('gameStateUpdate', game.getGameState());
            if (game.isOver) {
                handleGameOver(game);
            } else if (!result.success && result.message) {
                 socket.emit('actionError', { message: result.message });
            } else if (result.success) {
                 console.log(`[Server] Turn ended for ${playerId}. New turn for ${game.currentPlayerId} in game ${data.gameId}`);
            }
        } else if (game && game.isOver) {
            socket.emit('actionError', { message: "The game is over." });
        } else {
            socket.emit('actionError', { message: "Not your turn or game not found." });
        }
    });
});

server.listen(PORT, () => {
    console.log(`Monster Mayhem server running on http://localhost:${PORT}`);
});