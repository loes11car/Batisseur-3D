
const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

const rooms = new Map();

// Hébergement du jeu : index.html est à la racine
app.use(express.static(__dirname));

app.get('/health', (req, res) => {
  res.json({ ok: true, service: 'Batisseur-3D' });
});

app.get('/rooms', (req, res) => {
  const list = [];

  for (const [code, room] of rooms) {
    if (room.clients.size === 0) {
      rooms.delete(code);
      continue;
    }

    list.push({
      code,
      players: room.clients.size
    });
  }

  res.json(list);
});

function send(ws, data) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(data));
  }
}

function broadcast(room, data, except = null) {
  for (const client of room.clients) {
    if (client !== except) send(client, data);
  }
}

wss.on('connection', ws => {
  let roomCode = null;
  let playerName = 'Joueur';

  send(ws, { type: 'connected' });

  ws.on('message', raw => {
    let msg;

    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (msg.type === 'create' || msg.type === 'join') {
      const code = String(msg.code || '')
        .trim()
        .toUpperCase();

      if (!code) {
        send(ws, { type: 'error', message: 'Code manquant' });
        return;
      }

      if (roomCode) {
        const oldRoom = rooms.get(roomCode);
        if (oldRoom) {
          oldRoom.clients.delete(ws);
          broadcast(oldRoom, {
            type: 'players',
            players: oldRoom.clients.size
          });
        }
      }

      if (!rooms.has(code)) {
        if (msg.type === 'join') {
          send(ws, { type: 'error', message: 'Salle introuvable' });
          return;
        }

        rooms.set(code, { clients: new Set() });
      }

      const room = rooms.get(code);
      roomCode = code;
      playerName = String(msg.name || 'Joueur').slice(0, 24);

      room.clients.add(ws);

      send(ws, {
        type: 'joined',
        code,
        name: playerName,
        players: room.clients.size
      });

      broadcast(room, {
        type: 'players',
        players: room.clients.size
      });

      return;
    }

    if (!roomCode) return;

    const room = rooms.get(roomCode);
    if (!room) return;

    if (msg.type === 'state' || msg.type === 'update') {
      broadcast(room, {
        ...msg,
        name: playerName
      }, ws);
    }
  });

  ws.on('close', () => {
    if (!roomCode) return;

    const room = rooms.get(roomCode);
    if (!room) return;

    room.clients.delete(ws);

    broadcast(room, {
      type: 'players',
      players: room.clients.size
    });

    if (room.clients.size === 0) {
      rooms.delete(roomCode);
    }
  });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Batisseur-3D lancé sur le port ${PORT}`);
});
