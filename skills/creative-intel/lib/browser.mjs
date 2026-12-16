import { chromium } from 'playwright-core';
import { access } from 'node:fs/promises';

const CANDIDATES = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'];

// Every launch is a fresh profile with no cookies: no Facebook or Google sign-in can ever be used.
export async function launch() {
  let executablePath = process.env.CHROME_PATH;
  for (const path of executablePath ? [] : CANDIDATES) { try { await access(path); executablePath = path; break; } catch {} }
  if (!executablePath) throw Error('Chrome not found; set CHROME_PATH');
  return chromium.launch({ executablePath, headless: true });
}

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// TikTok's Creative Center refuses the "HeadlessChrome" agent with a 403 but serves the same page to the same browser
// under its ordinary name, so the agent is Chrome's own version string without the headless marker.
export const ordinaryUserAgent = browser => `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browser.version()} Safari/537.36`;
