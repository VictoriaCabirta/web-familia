// Bloquea cualquier conexión de red del proceso. Se carga antes que el script con
//   node --import ./scripts/sin-red.ts ...
// para que los scripts que tratan datos privados (fotos) funcionen siempre sin conexión:
// si algo (el script o una dependencia) intenta conectarse, falla en vez de enviar datos.
//
// Node 24 no tiene un permiso de red (--allow-net llega en Node 25); cuando se actualice,
// conviene añadir también --permission sin --allow-net, que lo bloquea desde el propio Node.
import dgram from 'node:dgram';
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';

function bloqueada(que: string): never {
  throw new Error(`Red bloqueada (${que}): este script trabaja con datos privados y funciona sin conexión.`);
}

const sustituir = (obj: object, nombres: string[], que: string) => {
  for (const n of nombres) Object.defineProperty(obj, n, { value: () => bloqueada(que), writable: false });
};

sustituir(net.Socket.prototype, ['connect'], 'socket');
sustituir(net, ['connect', 'createConnection'], 'net');
sustituir(tls, ['connect'], 'tls');
sustituir(http, ['request', 'get'], 'http');
sustituir(https, ['request', 'get'], 'https');
sustituir(dns, ['lookup', 'resolve', 'resolve4', 'resolve6'], 'dns');
sustituir(dns.promises, ['lookup', 'resolve', 'resolve4', 'resolve6'], 'dns');
sustituir(dgram, ['createSocket'], 'udp');
sustituir(globalThis, ['fetch', 'WebSocket', 'EventSource'], 'fetch');
