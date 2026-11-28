#!/usr/bin/env node
// Único lugar donde se puede crear un administrador — a propósito no hay
// pantalla web de "crear cuenta" (ver ARQUITECTURA.md sección 8.3).
//
// Todo el input se lee a mano (sin `readline.createInterface`) porque hace
// falta mezclar preguntas normales con una pregunta enmascarada (la
// contraseña) sobre el mismo stdin, y crear más de una Interface sobre el
// mismo stream pisa el buffer entre preguntas.
const users = require('../src/store/users');

// --- Caso con terminal real: lectura carácter por carácter en modo raw,
// así se puede tapar la contraseña con asteriscos. ---
const ENTER_CHARS = ['\n', '\r', String.fromCharCode(4)]; // el último es Ctrl-D
const CTRL_C = String.fromCharCode(3);
const BACKSPACE_CHARS = [String.fromCharCode(8), String.fromCharCode(127)];

function askTty(question, { mask }) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    const { stdin } = process;
    stdin.resume();
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    let value = '';

    function cleanup() {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener('data', onData);
      process.stdout.write('\n');
    }

    function onData(char) {
      if (ENTER_CHARS.includes(char)) {
        cleanup();
        resolve(value);
      } else if (char === CTRL_C) {
        cleanup();
        process.exit(1);
      } else if (BACKSPACE_CHARS.includes(char)) {
        if (value.length > 0) {
          value = value.slice(0, -1);
          process.stdout.write('\b \b');
        }
      } else {
        value += char;
        process.stdout.write(mask ? '*' : char);
      }
    }

    stdin.on('data', onData);
  });
}

// --- Caso sin terminal real (stdin redirigido desde un archivo o una
// tubería): no hay como enmascarar, pero sigue siendo útil para probar el
// script o para aprovisionamiento automatizado. Un único buffer persistente
// evita perder datos cuando varias líneas llegan juntas en el mismo chunk. ---
let pipeBuffer = '';
let pipeReaderAttached = false;
const pipeQueue = [];

function drainPipeQueue() {
  while (pipeQueue.length) {
    const newlineIndex = pipeBuffer.indexOf('\n');
    if (newlineIndex === -1) break;
    const line = pipeBuffer.slice(0, newlineIndex).replace(/\r$/, '');
    pipeBuffer = pipeBuffer.slice(newlineIndex + 1);
    pipeQueue.shift()(line);
  }
}

function askPiped(question) {
  process.stdout.write(question);
  if (!pipeReaderAttached) {
    pipeReaderAttached = true;
    process.stdin.on('data', (chunk) => {
      pipeBuffer += chunk.toString();
      drainPipeQueue();
    });
    process.stdin.on('end', () => {
      while (pipeQueue.length) {
        pipeQueue.shift()(pipeBuffer);
        pipeBuffer = '';
      }
    });
  }
  process.stdin.resume();
  return new Promise((resolve) => {
    pipeQueue.push(resolve);
    drainPipeQueue();
  });
}

function ask(question) {
  return (process.stdin.isTTY ? askTty(question, { mask: false }) : askPiped(question)).then((v) => v.trim());
}

function askPassword(question) {
  return process.stdin.isTTY ? askTty(question, { mask: true }) : askPiped(question);
}

async function main() {
  console.log('=== Crear administrador — Hub Local de LanCast ===\n');

  if (users.hasAnyAdmin()) {
    const confirm = await ask('Ya existe al menos un administrador. ¿Crear otro de todas formas? (s/N): ');
    if (confirm.toLowerCase() !== 's') {
      console.log('Cancelado.');
      process.exit(0);
    }
  }

  const username = await ask('Usuario: ');
  if (!username) {
    console.error('El usuario no puede estar vacío.');
    process.exit(1);
  }
  if (users.findByUsername(username)) {
    console.error(`Ya existe un usuario "${username}".`);
    process.exit(1);
  }

  const password = await askPassword('Contraseña: ');
  const password2 = await askPassword('Repetir contraseña: ');
  if (password !== password2) {
    console.error('Las contraseñas no coinciden.');
    process.exit(1);
  }
  if (password.length < 8) {
    console.error('La contraseña tiene que tener al menos 8 caracteres.');
    process.exit(1);
  }

  users.createUser({ username, password, role: 'administrador' });
  console.log(`\nListo. "${username}" ya puede iniciar sesión como administrador en /admin.`);
  process.exit(0);
}

main();
