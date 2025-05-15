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

io.on('connection', (socket) => {
    console.log(`New client connected: ${socket.id}`);

    socket.on('registerUser', (data) => {
        const username = data.username ? data.username.trim() : "";
        if (!username) {
            socket.emit('registrationError', { message: "Username cannot be empty." });
            return;
        }
        if (socket.username) {
            socket.emit('registrationError', { message: "You are already registered." });
            return;
        }
        const existingPlayerStats = playerStats[username];
        if (existingPlayerStats && existingPlayerStats.socketId && existingPlayerStats.socketId !== socket.id) {
            const isInActiveGame = Object.values(activeGames).some(game => game.players.some(p => p.id === username));
            if (isInActiveGame) {
                socket.emit('registrationError', { message: `User '${username}' is in an active game.` });
                return;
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
            userStats: playerStats[username], 
            username: username,
        });
        console.log(`Player '${username}' (Socket ID: ${socket.id}) registered.`);

        if (waitingPlayer) {
            if (waitingPlayer.id === socket.id || waitingPlayer.username === socket.username) {
                socket.emit('matchmakingError', { message: "Already in queue or attempting to match with self." });
                return;
            }
            const player1Socket = waitingPlayer;
            const player2Socket = socket;
            waitingPlayer = null;
            gameIdCounter++;
            const gameId = 'game_' + gameIdCounter;
            console.log(`Pairing ${player1Socket.username} (P1) with ${player2Socket.username} (P2) for game ${gameId}`);
            const p1 = new Player(player1Socket.id, player1Socket.username, PLAYER_EDGE_DEFINITIONS[0]);
            const p2 = new Player(player2Socket.id, player2Socket.username, PLAYER_EDGE_DEFINITIONS[1]);
            const newGame = new Game([p1, p2], gameId);
            activeGames[gameId] = newGame;
            player1Socket.gameId = gameId;
            player2Socket.gameId = gameId;
            player1Socket.join(gameId);
            player2Socket.join(gameId);
            console.log(`Game ${gameId} created. Players ${p1.username} and ${p2.username} joined room.`);
            totalGamesPlayed++;
            if(playerStats[p1.username]) playerStats[p1.username].gamesPlayed++;
            if(playerStats[p2.username]) playerStats[p2.username].gamesPlayed++;
            const initialGameState = newGame.getGameState();
            io.to(gameId).emit('gameStarted', initialGameState);
            console.log(`Emitted 'gameStarted' for ${gameId}. Current player: ${initialGameState.currentPlayerId}`);
            Object.keys(io.sockets.sockets).forEach(s_id => {
                const clientSocketInstance = io.sockets.sockets.get(s_id);
                const clientUsername = clientSocketInstance.username;
                if (clientSocketInstance && clientUsername && playerStats[clientUsername]) {
                    clientSocketInstance.emit('globalStatsUpdate', {
                        totalGames: totalGamesPlayed, userStats: playerStats[clientUsername], username: clientUsername
                    });
                }
            });
        } else {
            waitingPlayer = socket;
            socket.emit('waitingForOpponent', { message: `Hi ${username}, waiting for another player...` });
            console.log(`Player ${username} (Socket ID: ${socket.id}) is waiting.`);
        }
    });

    socket.on('disconnect', (reason) => {
        const username = socket.username;
        const gameIdPlayerWasIn = socket.gameId;
        if (username) {
            console.log(`Player '${username}' (Socket ID: ${socket.id}) disconnected. Reason: ${reason}`);
            if (playerStats[username] && playerStats[username].socketId === socket.id) playerStats[username].socketId = null;
            delete connectedUsers[socket.id];
            if (waitingPlayer && waitingPlayer.id === socket.id) {
                waitingPlayer = null; console.log(`Player ${username} removed from waiting queue.`);
            } else if (gameIdPlayerWasIn && activeGames[gameIdPlayerWasIn]) {
                const game = activeGames[gameIdPlayerWasIn];
                console.log(`Player ${username} disconnected from active game ${gameIdPlayerWasIn}.`);
                if (game && Array.isArray(game.players)) {
                    const remainingPlayer = game.players.find(p => p.id !== username);
                    if (remainingPlayer && playerStats[remainingPlayer.id]) {
                        console.log(`${remainingPlayer.id} wins game ${gameIdPlayerWasIn} by default.`);
                        playerStats[remainingPlayer.id].wins++;
                        if(playerStats[username]) playerStats[username].losses++;
                        game.isOver = true; game.winner = remainingPlayer.id;
                        const opponentSocket = playerStats[remainingPlayer.id].socketId ? io.sockets.sockets.get(playerStats[remainingPlayer.id].socketId) : null;
                        if (opponentSocket) opponentSocket.emit('gameOver', { winner: remainingPlayer.id, reason: `${username} disconnected.`, finalGameState: game.getGameState() });
                        Object.keys(io.sockets.sockets).forEach(s_id => {
                            const cSocket = io.sockets.sockets.get(s_id);
                            const cUsername = cSocket.username;
                            if (cSocket && cUsername && playerStats[cUsername]) cSocket.emit('globalStatsUpdate', { totalGames: totalGamesPlayed, userStats: playerStats[cUsername], username: cUsername });
                        });
                    }
                }
                delete activeGames[gameIdPlayerWasIn]; console.log(`Game ${gameIdPlayerWasIn} removed.`);
            }
        } else { console.log(`Client ${socket.id} disconnected (was not registered). Reason: ${reason}`); }
    });

    socket.on('actionPlaceMonster', (data) => {
        const game = activeGames[data.gameId];
        const playerId = socket.username; 
        if (game && playerId === game.currentPlayerId) {
            const result = game.placeMonster(playerId, data.type, data.x, data.y);
            if (result.success) {
                io.to(data.gameId).emit('gameStateUpdate', game.getGameState());
            } else {
                socket.emit('actionError', { message: result.message || "Invalid placement." });
            }
        } else {
            socket.emit('actionError', { message: "Not your turn, game not found, or action not allowed." });
        }
    });

    socket.on('actionMoveMonster', (data) => {
        const game = activeGames[data.gameId];
        const playerId = socket.username;
         if (game && playerId === game.currentPlayerId && game.allPlayersSetupComplete) {
            const result = game.moveMonster(playerId, data.monsterId, data.newX, data.newY);

            io.to(data.gameId).emit('gameStateUpdate', game.getGameState());
            if (result && result.message && !result.success) { 
                socket.emit('actionError', { message: result.message });
            }
        } else {
            socket.emit('actionError', { message: "Not your turn, setup not complete, or game not found." });
        }
    });

    socket.on('actionEndTurn', (data) => {
        const game = activeGames[data.gameId];
        const playerId = socket.username;
        if (game && playerId === game.currentPlayerId) {
            const result = game.endTurn(playerId);
            if (result.success) {
                io.to(data.gameId).emit('gameStateUpdate', game.getGameState());
                console.log(`Turn ended for ${playerId}. New turn for ${game.currentPlayerId} in game ${data.gameId}`);
            } else {
                 socket.emit('actionError', { message: result.message || "Could not end turn." });
            }
        } else {
            socket.emit('actionError', { message: "Not your turn or game not found." });
        }
    });
});

server.listen(PORT, () => {
    console.log(`Monster Mayhem server running on http://localhost:${PORT}`);
});
