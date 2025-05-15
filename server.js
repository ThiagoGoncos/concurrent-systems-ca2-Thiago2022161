const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');

const Game = require('./gameLogic/game');
const Player = require('./gameLogic/player');
const Board = require('./gameLogic/board'); 
const Monster = require('./gameLogic/monster'); 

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
        const username = data.username;
        if (!username || username.trim() === "") {
            socket.emit('registrationError', { message: "Username cannot be empty." });
            return;
        }

        if (socket.username) {
            socket.emit('registrationError', { message: "Already registered with this session."});
            return;
        }
        
        for (const game of Object.values(activeGames)) {
            if (game.players.some(p => p.id === username && p.socketId !== socket.id && playerStats[username]?.socketId !== null)) {
                 socket.emit('registrationError', { message: `Username '${username}' is already in an active game. Please choose a different username or wait.` });
                 console.log(`Registration attempt for existing active user '${username}' from new socket ${socket.id}`);
                 return;
            }
        }

        socket.username = username;
        connectedUsers[socket.id] = username;

        if (!playerStats[username]) {
            playerStats[username] = { wins: 0, losses: 0, gamesPlayed: 0, socketId: socket.id };
            console.log(`New player registered: ${username}. Initializing stats.`);
        } else {
            playerStats[username].socketId = socket.id;
            console.log(`Player ${username} reconnected/new session. SocketId updated.`);
        }

        socket.emit('initialStats', {
            totalGames: totalGamesPlayed,
            userStats: {
                wins: playerStats[username].wins,
                losses: playerStats[username].losses,
                gamesPlayed: playerStats[username].gamesPlayed,
            },
            username: username,
            playerId: socket.id 
        });
        console.log(`Player '${username}' (ID: ${socket.id}) registered. Sent initial stats.`);

        if (waitingPlayer) {
            if (waitingPlayer.id === socket.id) {
                console.log("Same player tried to match with themselves. Ignoring.");
                return;
            }
            if (waitingPlayer.username === socket.username) {
                socket.emit('matchmakingError', { message: "You are already in the waiting queue from another session." });
                console.log(`Player ${socket.username} tried to join queue again while already waiting.`);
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

            console.log(`Game ${gameId} created. Players ${player1Socket.username} and ${player2Socket.username} joined room ${gameId}.`);
            totalGamesPlayed++;
            if(playerStats[player1Socket.username]) playerStats[player1Socket.username].gamesPlayed++;
            if(playerStats[player2Socket.username]) playerStats[player2Socket.username].gamesPlayed++;

            const initialGameState = newGame.getGameState();
            io.to(gameId).emit('gameStarted', initialGameState);
            console.log(`Emitted 'gameStarted' for ${gameId}. Current player: ${initialGameState.currentPlayerId}`);

            Object.keys(connectedUsers).forEach(s_id => {
                const clientUsername = connectedUsers[s_id];
                const clientSocketInstance = io.sockets.sockets.get(s_id);
                if (clientSocketInstance && playerStats[clientUsername]) {
                    clientSocketInstance.emit('globalStatsUpdate', {
                        totalGames: totalGamesPlayed,
                        userStats: {
                            wins: playerStats[clientUsername].wins,
                            losses: playerStats[clientUsername].losses,
                            gamesPlayed: playerStats[clientUsername].gamesPlayed,
                        },
                        username: clientUsername
                    });
                }
            });
             console.log(`Emitted 'globalStatsUpdate' to all clients. Total games: ${totalGamesPlayed}`);

        } else {
            waitingPlayer = socket;
            socket.emit('waitingForOpponent', { message: `Hi ${username}, you are in the queue. Waiting for another player...` });
            console.log(`Player ${username} (ID: ${socket.id}) is now waiting for an opponent.`);
        }
    });

    socket.on('disconnect', (reason) => {
        const username = connectedUsers[socket.id]; 
        const gameIdPlayerWasIn = socket.gameId;

        if (username) {
            console.log(`Player '${username}' (ID: ${socket.id}) disconnected. Reason: ${reason}`);
            if (playerStats[username] && playerStats[username].socketId === socket.id) {
                playerStats[username].socketId = null;
            }
            delete connectedUsers[socket.id];

            if (waitingPlayer && waitingPlayer.id === socket.id) {
                waitingPlayer = null;
                console.log(`Player ${username} removed from waiting queue due to disconnect.`);
            } else if (gameIdPlayerWasIn && activeGames[gameIdPlayerWasIn]) {
                const game = activeGames[gameIdPlayerWasIn];
                const remainingPlayer = game.players.find(p => p.socketId !== socket.id);

                if (remainingPlayer && playerStats[remainingPlayer.id]) {
                    console.log(`Player ${username} disconnected from game ${gameIdPlayerWasIn}. ${remainingPlayer.id} wins by default.`);
                    playerStats[remainingPlayer.id].wins++;
                    if(playerStats[username]) playerStats[username].losses++; 

                    game.isOver = true;
                    game.winner = remainingPlayer.id; 

                    const opponentSocket = io.sockets.sockets.get(remainingPlayer.socketId);
                    if (opponentSocket) {
                        opponentSocket.emit('gameOver', {
                            winner: remainingPlayer.id,
                            reason: `${username} disconnected. You win by default!`,
                            finalGameState: game.getGameState()
                        });
                    }
                    Object.keys(connectedUsers).forEach(s_id => {
                        const clientUsername = connectedUsers[s_id];
                        const clientSocketInstance = io.sockets.sockets.get(s_id);
                        if (clientSocketInstance && playerStats[clientUsername]) {
                            clientSocketInstance.emit('globalStatsUpdate', {
                                totalGames: totalGamesPlayed,
                                userStats: {
                                    wins: playerStats[clientUsername].wins,
                                    losses: playerStats[clientUsername].losses,
                                    gamesPlayed: playerStats[clientUsername].gamesPlayed,
                                },
                                username: clientUsername
                            });
                        }
                    });
                }
                delete activeGames[gameIdPlayerWasIn];
                console.log(`Game ${gameIdPlayerWasIn} ended and removed due to player disconnect.`);
            }
        } else {
            console.log(`Client ${socket.id} disconnected (was not registered or already cleaned up). Reason: ${reason}`);
        }
    });
});

server.listen(PORT, () => {
    console.log(`Monster Mayhem server running on http://localhost:${PORT}`);
});
