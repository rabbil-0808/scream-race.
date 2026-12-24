
const express = require("express");
const http = require("http");
const QRCode = require("qrcode");
const crypto = require("crypto");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" },
  pingInterval: 25000,
  pingTimeout: 60000
});

const PORT = process.env.PORT || 3000;
const ROUND = 55000;
const MAX_PLAYERS = 150;

const rooms = new Map();

app.get("/healthz", (req, res) => {
  res.status(200).send("ok");
});

app.use(express.static("public"));

function makeCode() {
  return crypto.randomBytes(3)
    .toString("hex")
    .toUpperCase();
}

function getRoom(code) {
  return rooms.get(String(code || "").trim().toUpperCase());
}

function snapshot(room) {
  return {
    code: room.code,
    status: room.status,
    remaining: room.remaining,
    winner: room.winner,
    players: [...room.players.values()].map(p => ({
      id: p.id,
      name: p.name,
      power: p.power,
      progress: p.progress,
      color: p.color,
      drift: p.drift
    }))
  };
}

function broadcast(room) {
  io.to(room.code).emit("state", snapshot(room));
}

function stopTimer(room) {
  if (room.timer) {
    clearInterval(room.timer);
    room.timer = null;
  }
}

function resetPlayers(room) {
  for (const p of room.players.values()) {
    p.progress = 0;
    p.power = 0;
    p.drift = 0;
  }
}

function finishRace(room) {
  if (room.status !== "racing") return;

  stopTimer(room);
  room.status = "finished";

  const players = [...room.players.values()];
  const winner =
    players.find(p => p.progress >= 1) ||
    players.sort((a, b) => b.progress - a.progress)[0];

  room.winner = winner
    ? { id: winner.id, name: winner.name }
    : null;

  broadcast(room);
}

io.on("connection", socket => {

  // СОЗДАНИЕ КОМНАТЫ
  socket.on("create-room", async (_, cb) => {
    try {
      let code;

      do {
        code = makeCode();
      } while (rooms.has(code));

      const room = {
        code,
        host: socket.id,
        players: new Map(),
        status: "lobby",
        remaining: ROUND,
        winner: null,
        timer: null
      };

      rooms.set(code, room);

      socket.data.room = code;
      socket.data.role = "host";
      socket.join(code);

      const base = (
        process.env.PUBLIC_URL ||
        `${socket.handshake.headers["x-forwarded-proto"] || "https"}://${socket.handshake.headers.host}`
      ).replace(/\/$/, "");

      const joinUrl = `${base}/join.html?room=${code}`;

      const qr = await QRCode.toDataURL(joinUrl, {
        width: 300,
        margin: 1
      });

      if (typeof cb === "function") {
        cb({ code, joinUrl, qr });
      }

      broadcast(room);

    } catch (error) {
      console.error("CREATE ROOM ERROR:", error);

      if (typeof cb === "function") {
        cb({ error: "Не удалось создать комнату." });
      }
    }
  });

  // ПОДКЛЮЧЕНИЕ ИГРОКА
  socket.on("join-room", ({ code, name } = {}, cb) => {
    try {
      const room = getRoom(code);

      if (!room) {
        return cb?.({
          ok: false,
          error: "Комната не найдена. Попросите ведущего обновить QR-код."
        });
      }

      if (room.status !== "lobby") {
        return cb?.({
          ok: false,
          error: "Заезд уже начался. Подождите следующего раунда."
        });
      }

      if (room.players.size >= MAX_PLAYERS) {
        return cb?.({
          ok: false,
          error: "Максимум 150 участников."
        });
      }

      const colors = [
        "#31d9ff",
        "#ff3fba",
        "#a56bff",
        "#59ed91",
        "#ffae42",
        "#ff5d55",
        "#f5e84b",
        "#65a0ff"
      ];

      const player = {
        id: socket.id,
        name: String(name || "Игрок")
          .trim()
          .slice(0, 18) || "Игрок",
        power: 0,
        progress: 0,
        color: colors[room.players.size % colors.length],
        drift: 0
      };

      room.players.set(socket.id, player);

      socket.data.room = room.code;
      socket.data.role = "player";
      socket.join(room.code);

      if (typeof cb === "function") {
        cb({
          ok: true,
          player: {
            id: player.id,
            name: player.name,
            color: player.color
          }
        });
      }

      broadcast(room);

    } catch (error) {
      console.error("JOIN ROOM ERROR:", error);

      cb?.({
        ok: false,
        error: "Ошибка подключения. Попробуйте ещё раз."
      });
    }
  });

  // УПРАВЛЕНИЕ МОЩНОСТЬЮ
  socket.on("power", value => {
    const room = getRoom(socket.data.room);
    const player = room?.players.get(socket.id);

    if (!room || !player || room.status !== "racing") {
      return;
    }

    const power = Number(value);

    player.power = Number.isFinite(power)
      ? Math.max(0, Math.min(1, power))
      : 0;
  });

  // ЗАПУСК ГОНКИ
  socket.on("start-race", () => {
    const room = [...rooms.values()]
      .find(r => r.host === socket.id);

    if (!room || room.status !== "lobby") return;
    if (room.players.size === 0) return;

    room.status = "racing";
    room.remaining = ROUND;
    room.winner = null;

    resetPlayers(room);

    let last = Date.now();

    broadcast(room);

    room.timer = setInterval(() => {
      if (room.status !== "racing") {
        stopTimer(room);
        return;
      }

      const now = Date.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;

      room.remaining = Math.max(
        0,
        room.remaining - dt * 1000
      );

      for (const player of room.players.values()) {
        player.progress = Math.min(
          1,
          player.progress + (0.012 + player.power * 0.12) * dt
        );

        player.drift = player.power > 0.82 &&
          Math.random() < 0.018
          ? 1
          : Math.max(0, player.drift - 0.035);
      }

      const winner = [...room.players.values()]
        .find(p => p.progress >= 1);

      if (winner || room.remaining <= 0) {
        finishRace(room);
        return;
      }

      broadcast(room);

    }, 80);
  });

  // НОВЫЙ РАУНД
  socket.on("new-round", () => {
    const room = [...rooms.values()]
      .find(r => r.host === socket.id);

    if (!room || room.status !== "finished") return;

    stopTimer(room);

    room.status = "lobby";
    room.remaining = ROUND;
    room.winner = null;

    resetPlayers(room);
    broadcast(room);
  });

  // ОТКЛЮЧЕНИЕ
  socket.on("disconnect", () => {
    const room = getRoom(socket.data.room);

    if (!room) return;

    if (room.host === socket.id) {
      stopTimer(room);
      rooms.delete(room.code);
      return;
    }

    room.players.delete(socket.id);
    broadcast(room);
  });

});

// ЗАПУСК СЕРВЕРА
server.listen(PORT, "0.0.0.0", () => {
  console.log(`Scream Race server running on port ${PORT}`);
});
