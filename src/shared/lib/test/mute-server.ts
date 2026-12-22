import { once } from 'node:events';
import { type AddressInfo, createServer, type Socket } from 'node:net';

// Borda de rede para os testes de prazo: aceita a conexão e nunca responde.
export async function muteServer() {
  const sockets: Socket[] = [];
  const server = createServer((socket) => {
    sockets.push(socket);
    socket.on('error', () => {});
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const close = () => {
    for (const socket of sockets) socket.destroy();
    server.close();
  };
  return { port: (server.address() as AddressInfo).port, close };
}
