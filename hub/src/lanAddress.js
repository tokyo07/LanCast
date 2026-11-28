// Direcciones IPv4 de esta computadora en la red local, para decirle al
// usuario qué escribir en la TV cuando la búsqueda automática (mDNS) no
// encuentra el Hub. Se usa en el panel (/api/admin/hub-info) y en el menú del
// ícono del programa de escritorio.
const os = require('os');

// Adaptadores virtuales que no son la red donde están las TVs: VPN, Docker,
// máquinas virtuales, WSL/Hyper-V. Mostrar su IP confundiría al usuario.
const VIRTUAL_IFACE = /^(utun|tun|tap|ppp|ipsec|docker|br-|veth|vmnet|vbox|virbr|zt|tailscale|wg|awdl|llw|bridge)|vethernet|virtual|vmware|hyper-v|loopback|wsl|tailscale|zerotier|vpn/i;

function isPrivate(ip) {
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** Las redes caseras usan casi siempre 192.168.x.x; esas van primero. */
function rank(ip) {
  if (ip.startsWith('192.168.')) return 0;
  if (ip.startsWith('10.')) return 1;
  return 2;
}

/** Lista ordenada (la más probable primero); vacía si no hay red. */
function lanAddresses() {
  const found = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    if (VIRTUAL_IFACE.test(name)) continue;
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal || !isPrivate(a.address)) continue;
      if (!found.includes(a.address)) found.push(a.address);
    }
  }
  return found.sort((x, y) => rank(x) - rank(y));
}

module.exports = { lanAddresses };
