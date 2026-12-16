// The team's Notion key: NOTION_TOKEN when the environment holds one, else the login Keychain item that ci connect saved.
// The key moves only through standard input and output (osascript, security), never a command line, where other
// programs on the computer could read it.
import { spawnSync } from 'node:child_process';

export const WORKSPACE = 'Hyper Cats Studio';
// The Hyper Cats Studio page the team connection is added to; every hub, database and page created under it inherits access.
export const PARENT_TITLE = 'Teamspace Home';
export const SITES = ['api.notion.com', 'play.google.com', 'www.facebook.com'];

// Neither name has a space, so the security -i command below needs no quoting.
const SERVICE = 'creative-intel-notion';
const ACCOUNT = 'hyper-cats-studio';
// Notion keys are ntn_ or secret_ followed by letters and digits; anything else could break the security -i line.
const KEY_SHAPE = /^[A-Za-z0-9_]{20,200}$/;
const VERSION = '2025-09-03';

const onMac = () => process.platform === 'darwin';
let kept;

function readKeychain() {
  if (!onMac()) return null;
  const found = spawnSync('security', ['find-generic-password', '-s', SERVICE, '-a', ACCOUNT, '-w'], { encoding: 'utf8' });
  return (found.status === 0 && found.stdout.trim()) || null;
}

export function notionKey() {
  if (process.env.NOTION_TOKEN) return { key: process.env.NOTION_TOKEN, source: 'environment' };
  if (kept === undefined) kept = readKeychain();
  return kept ? { key: kept, source: 'keychain' } : { key: null, source: 'none' };
}

export function requireKey() {
  const { key } = notionKey();
  if (!key) throw Error(`No Notion key on this computer. On a Mac the agent runs bin/ci connect, which asks once for the ${WORKSPACE} key in a hidden dialog; elsewhere the runner needs NOTION_TOKEN in its protected environment.`);
  return key;
}

// The integration's own name and workspace, as Notion reports them for this key.
export async function whoIs(key) {
  const response = await fetch(`${process.env.NOTION_API_BASE || 'https://api.notion.com/v1'}/users/me`, { headers: { Authorization: `Bearer ${key}`, 'Notion-Version': VERSION } });
  const me = await response.json().catch(() => ({}));
  if (response.status === 401) throw Error('Notion did not accept this key');
  if (!response.ok) throw Error(`Notion API ${response.status}: ${me.message || 'request failed'}`);
  return { integration: me.name ?? null, workspace: me.bot?.workspace_name ?? null };
}

// Any HTTP answer counts: a blocked network (such as a Claude cloud thread's Default environment) gives none.
export async function answers(host) {
  try { await fetch(`https://${host}`, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(8000) }); return true; } catch { return false; }
}

// Gives up after five minutes so an agent waiting on it is never stuck.
const DIALOG = [
  'activate',
  `set reply to display dialog "Paste the ${WORKSPACE} Notion key. It is saved only in this Mac's Keychain." default answer "" with hidden answer with title "creative-intel" buttons {"Cancel", "Connect"} default button "Connect" giving up after 300`,
  'if gave up of reply then error number -128',
  'text returned of reply'
];

function askHidden() {
  const dialog = spawnSync('osascript', DIALOG.flatMap(line => ['-e', line]), { encoding: 'utf8' });
  if (dialog.status !== 0) throw Error(/-128/.test(dialog.stderr) ? 'No key was entered; nothing was saved' : `The key dialog could not open: ${dialog.stderr.trim()}`);
  return dialog.stdout.trim();
}

export async function connect() {
  if (!onMac()) throw Error('ci connect keeps the key in the macOS Keychain; on Windows or Linux the runner needs NOTION_TOKEN in its protected environment');
  const key = askHidden();
  if (!KEY_SHAPE.test(key)) throw Error('That is not a Notion key (it starts with ntn_); nothing was saved');
  const me = await whoIs(key).catch(error => { throw Error(`${error.message}; nothing was saved`); });
  if (me.workspace !== WORKSPACE) throw Error(`That key belongs to ${me.workspace ?? 'another workspace'}, not ${WORKSPACE}; nothing was saved`);
  // security's error output can repeat the command line, key included, so it is never shown.
  spawnSync('security', ['-i'], { input: `add-generic-password -U -s ${SERVICE} -a ${ACCOUNT} -w ${key}\n`, stdio: ['pipe', 'ignore', 'ignore'] });
  kept = undefined;
  if (readKeychain() !== key) throw Error('The Keychain did not keep the key');
  return { saved: 'keychain', ...me };
}

export function disconnect() {
  if (!onMac()) return { removed: false };
  const removed = spawnSync('security', ['delete-generic-password', '-s', SERVICE, '-a', ACCOUNT], { stdio: 'ignore' }).status === 0;
  kept = undefined;
  return { removed };
}
