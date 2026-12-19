// Calls on Gemini send their audio over a WebSocket. Next.js can't answer one, so this hands it to
// the worker, which checks the one-time token in the address and refuses everything else.
const http = require("node:http");
const net = require("node:net");
const PUBLIC_PATH = "/api/voice/live/socket?";
const worker = new URL(process.env.WORKER_INTERNAL_URL || `http://127.0.0.1:${process.env.WORKER_PORT || 3002}`);

function passOn(req, socket, head) {
  const lines = [
    `GET /internal/live/socket?${req.url.slice(PUBLIC_PATH.length)} HTTP/1.1`,
    `Host: ${worker.host}`,
    "Connection: Upgrade",
    "Upgrade: websocket",
    `Sec-WebSocket-Key: ${req.headers["sec-websocket-key"] || ""}`,
    `Sec-WebSocket-Version: ${req.headers["sec-websocket-version"] || ""}`,
  ];
  const upstream = net.connect(Number(worker.port) || 80, worker.hostname, () => {
    upstream.write(`${lines.join("\r\n")}\r\n\r\n`);
    if (head.length) upstream.write(head);
    socket.pipe(upstream);
    upstream.pipe(socket);
  });
  for (const [side, other] of [[socket, upstream], [upstream, socket]]) {
    side.setNoDelay(true);
    side.setTimeout(0);
    side.on("error", () => other.destroy());
    side.on("close", () => other.destroy());
  }
}

const emit = http.Server.prototype.emit;
http.Server.prototype.emit = function (event, req, ...rest) {
  if (event === "upgrade" && req?.url?.startsWith(PUBLIC_PATH)) {
    passOn(req, rest[0], rest[1]);
    return true;
  }
  return emit.call(this, event, req, ...rest);
};
