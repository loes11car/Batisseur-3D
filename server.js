const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const path = require('path');
const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const rooms = new Map();
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_req, res) => res.json({ ok: true, service: 'Batisseur-3D' }));
app.get('/rooms', (_req, res) => {
  const list = [];
  for (const [code, room] of rooms) {
    if (!room.clients.size) { rooms.delete(code); continue; }
    list.push({ code, players: room.clients.size });
  }
  res.json(list);
});
wss.on('connection', ws => {
  let roomCode = null;
  let playerName = 'Joueur';
  const send = data => { if (ws.readyState === 1) ws.send(JSON.stringify(data)); };
  ws.on('message', raw => {
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    if (msg.type === 'create' || msg.type === 'join') {
      const code = String(msg.code || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
      if (!code) return send({ type: 'error', message: 'Code invalide' });
      if (roomCode && rooms.has(roomCode)) rooms.get(roomCode).clients.delete(ws);
      let room = rooms.get(code);
      if (!room) { room = { clients: new Set() }; rooms.set(code, room); }
      if (room.clients.size >= 12) return send({ type: 'error', message: 'Partie complète' });
      roomCode = code; playerName = String(msg.name || 'Joueur').slice(0, 12);
      room.clients.add(ws);
      send({ type: 'joined', code, players: room.clients.size });
      for (const peer of room.clients) if (peer !== ws && peer.readyState === 1) peer.send(JSON.stringify({ type: 'player-joined', name: playerName }));
      return;
    }
    if (msg.type === 'state' && roomCode && rooms.has(roomCode)) {
      for (const peer of rooms.get(roomCode).clients) if (peer !== ws && peer.readyState === 1) peer.send(JSON.stringify({ type: 'state', name: playerName, state: msg.state }));
    }
  });
  ws.on('close', () => {
    if (!roomCode || !rooms.has(roomCode)) return;
    const room = rooms.get(roomCode); room.clients.delete(ws);
    for (const peer of room.clients) if (peer.readyState === 1) peer.send(JSON.stringify({ type: 'player-left', name: playerName }));
    if (!room.clients.size) rooms.delete(roomCode);
  });
});
const port = process.env.PORT || 3000;
server.listen(port, '0.0.0.0', () => console.log(`Batisseur 3D listening on ${port}`));
