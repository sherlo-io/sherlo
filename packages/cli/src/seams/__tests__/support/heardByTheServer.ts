import type WebSocket from 'ws';

/**
 * Resolves once the server has heard what this socket sent before: a server reads its messages in
 * the order they came, so it has dispatched them all when it answers the ping behind them.
 */
export default function heardByTheServer(socket: WebSocket): Promise<void> {
  return new Promise((answered) => {
    socket.once('pong', () => answered());
    socket.ping();
  });
}
