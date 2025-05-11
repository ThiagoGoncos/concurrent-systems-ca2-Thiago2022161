const express = require('express');
const http = require('http');
const socketIo = require('socket.io');

const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

io.on('connection', (socket) => {
    console.log(`New player connected: ${socket.id}`);
    socket.on('placeMonsterRequest', (data) => {
        console.log('Monster placement request received:', data);
        socket.emit('gameStateUpdate_placeholder', { message: `Server received placeMonster for ${data.type}`});
    });

    socket.on('moveMonsterRequest', (data) => {
        console.log('Monster move request received:', data);
        socket.emit('gameStateUpdate_placeholder', { message: `Server received moveMonster for ${data.monsterId}`});
    });

    socket.on('endTurnRequest', (data) => {
        console.log('End turn request received:', data);
        const nextPlayerId = data.playerId === 'player1' ? 'player2' : 'player1';
        io.emit('playerTurn_placeholder', { playerId: nextPlayerId, message: `Server: It's ${nextPlayerId}'s turn` });
    });


    socket.on('disconnect', () => {
        console.log(`Player disconnected: ${socket.id}`);
    });
});


server.listen(PORT, () => {
    console.log(`Monster Mayhem server running on port ${PORT}`);
});

