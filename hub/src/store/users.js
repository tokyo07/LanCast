const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { getOwn } = require('../ids');

const { DATA_DIR } = require('../paths');
const USERS_PATH = path.join(DATA_DIR, 'users.json');

function load() {
  if (!fs.existsSync(USERS_PATH)) return { users: {} };
  return JSON.parse(fs.readFileSync(USERS_PATH, 'utf8'));
}

function save(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${USERS_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2));
  fs.renameSync(tmpPath, USERS_PATH);
}

function findByUsername(username) {
  // getOwn: "__proto__"/"constructor" como usuario no deben resolver al prototipo.
  return getOwn(load().users, username) || null;
}

function hasAnyAdmin() {
  return Object.values(load().users).some((u) => u.role === 'administrador');
}

// Asíncrono: compareSync bloqueaba el event loop (~100 ms por intento) y
// varios intentos de login en paralelo congelaban el Hub para las TVs.
async function verifyPassword(username, password) {
  const user = findByUsername(username);
  if (!user) return null;
  return (await bcrypt.compare(password, user.password_hash)) ? user : null;
}

function createUser({ username, password, role }) {
  const data = load();
  if (getOwn(data.users, username) || username === '__proto__') {
    throw new Error(`Ya existe un usuario "${username}"`);
  }
  data.users[username] = {
    username,
    password_hash: bcrypt.hashSync(password, 10),
    role,
    created_at: new Date().toISOString(),
  };
  save(data);
  return data.users[username];
}

function listUsers() {
  return Object.values(load().users).map(({ password_hash, ...safe }) => safe);
}

function deleteUser(username) {
  const data = load();
  if (!getOwn(data.users, username)) return false;
  delete data.users[username];
  save(data);
  return true;
}

function changePassword(username, newPassword) {
  const data = load();
  if (!getOwn(data.users, username)) {
    throw new Error(`El usuario "${username}" no existe`);
  }
  data.users[username].password_hash = bcrypt.hashSync(newPassword, 10);
  // requireAuth compara esta marca con la de la sesión: cambiar la contraseña
  // cierra las sesiones abiertas con la contraseña vieja.
  data.users[username].password_changed_at = new Date().toISOString();
  save(data);
}

module.exports = {
  findByUsername,
  hasAnyAdmin,
  verifyPassword,
  createUser,
  listUsers,
  deleteUser,
  changePassword,
};
