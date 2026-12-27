import type { IncomingMessage, Server } from 'node:http';
import type { Socket } from 'node:net';
import type { Duplex } from 'node:stream';
import { SOCKET_PATH } from '@wts/net';
import { Lobby } from '@wts/net/server';
import { TICK } from '@wts/sim';
import type { Accounts } from './accounts';
import { readConfig } from './config';
import { WebSocketServer, type WebSocket } from 'ws';

/** Serves online matches on an HTTP server that may also be doing other things. Returns how to stop. */
export function attachOnline(http: Pick<Server, 'on' | 'off'>, config = readConfig(), accounts?: Accounts): () => void {
  const lobby = new Lobby({ ...config, ...accounts });
  // A map made by a player takes some hundreds of kilobytes.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });
  const alive = new WeakSet<WebSocket>();

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    // Other addresses belong to somebody else (the development server has its own).
    if ((req.url ?? '/').split('?')[0] !== SOCKET_PATH) return;
    wss.handleUpgrade(req, socket, head, (ws) => {
      // Small messages often: waiting to fill a packet would only add delay.
      (socket as Socket).setNoDelay(true);
      const peer = lobby.connect(
        // Whoever can't keep up loses snapshots instead of falling further and further behind.
        (text) => {
          if (ws.readyState === ws.OPEN && (ws.bufferedAmount < 512 * 1024 || !text.startsWith('{"t":"s"'))) ws.send(text);
        },
        () => ws.terminate(),
      );
      alive.add(ws);
      ws.on('pong', () => alive.add(ws));
      ws.on('message', (data) => {
        try {
          peer.receive(data.toString());
        } catch (e) {
          console.error('Mensaje fallido:', e);
        }
      });
      ws.on('error', () => ws.terminate());
      ws.on('close', () => peer.close());
    });
  };
  http.on('upgrade', onUpgrade);

  // Connections that died without saying so.
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.has(ws)) ws.terminate();
      else {
        alive.delete(ws);
        ws.ping();
      }
    }
  }, 10_000);

  // Timers are imprecise: as many steps as the clock says.
  let last = performance.now();
  let acc = 0;
  const loop = setInterval(() => {
    const now = performance.now();
    acc = Math.min(0.25, acc + (now - last) / 1000);
    last = now;
    while (acc >= TICK) {
      acc -= TICK;
      lobby.step();
    }
  }, 4);

  return () => {
    clearInterval(beat);
    clearInterval(loop);
    http.off('upgrade', onUpgrade);
    for (const ws of wss.clients) ws.terminate();
    wss.close();
  };
}
