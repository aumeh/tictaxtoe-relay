const { WebSocketServer } = require('ws');
const http = require('http');

const PORT = process.env.PORT || 3000;

// Lobbies: code -> { host: ws, joiner: ws }
const lobbies = {};

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('tictaxtoe relay running');
});

const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (data) => {
    let msg;
    try {
      msg = JSON.parse(data);
    } catch (e) {
      return;
    }

    if (msg.type === 'host') {
      // Host creates a lobby with a code
      const code = msg.code;
      lobbies[code] = { host: ws, joiner: null };
      ws.lobbyCode = code;
      ws.role = 'host';
      ws.send(JSON.stringify({ type: 'hosted', code }));
    }
    else if (msg.type === 'join') {
      // Joiner connects to an existing lobby
      const code = msg.code;
      if (!lobbies[code] || !lobbies[code].host) {
        ws.send(JSON.stringify({ type: 'error', message: 'Lobby not found' }));
        return;
      }
      if (lobbies[code].joiner) {
        ws.send(JSON.stringify({ type: 'error', message: 'Lobby full' }));
        return;
      }
      lobbies[code].joiner = ws;
      ws.lobbyCode = code;
      ws.role = 'joiner';
      ws.send(JSON.stringify({ type: 'joined', code }));
      // Notify host that joiner connected
      lobbies[code].host.send(JSON.stringify({ type: 'opponent_joined' }));
    }
    else if (msg.type === 'game') {
      // Relay game messages to the other player
      const code = ws.lobbyCode;
      if (!code || !lobbies[code]) return;
      const lobby = lobbies[code];
      const target = ws.role === 'host' ? lobby.joiner : lobby.host;
      if (target && target.readyState === 1) {
        target.send(JSON.stringify(msg));
      }
    }
  });

  ws.on('close', () => {
    const code = ws.lobbyCode;
    if (code && lobbies[code]) {
      const lobby = lobbies[code];
      const other = ws.role === 'host' ? lobby.joiner : lobby.host;
      if (other && other.readyState === 1) {
        other.send(JSON.stringify({ type: 'opponent_disconnected' }));
      }
      delete lobbies[code];
    }
  });
});

// Ping/pong to keep connections alive and clean dead ones
const interval = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

wss.on('close', () => clearInterval(interval));

server.listen(PORT, () => {
  console.log(`Relay server running on port ${PORT}`);
});
