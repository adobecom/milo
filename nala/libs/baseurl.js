/* eslint-disable import/no-extraneous-dependencies, max-len, no-console */
import { head } from 'axios';

export async function isBranchURLValid(url) {
  try {
    const response = await head(url);
    if (response.status === 200) {
      console.info(`\nURL (${url}) returned a 200 status code. It is valid.`);
      return true;
    }
    console.info(`\nURL (${url}) returned a non-200 status code (${response.status}). It is invalid.`);
    return false;
  } catch (error) {
    console.info(`\nError checking URL (${url}): returned a non-200 status code (${error.message})`);
    return false;
  }
}

// A freshly pushed branch serves its content (200) before AEM Code Sync has published
// its code, so pages render undecorated until /libs/scripts/scripts.js is available.
export async function waitForBranchCode(url, { timeout = 180000, interval = 5000 } = {}) {
  const codeUrl = `${url}/libs/scripts/scripts.js`;
  const deadline = Date.now() + timeout;
  let status;
  while (Date.now() < deadline) {
    try {
      ({ status } = await head(`${codeUrl}?nala-code-sync=${Date.now()}`, {
        validateStatus: () => true,
        timeout: Math.max(1000, Math.min(interval * 2, deadline - Date.now())),
      }));
      if (status === 200) {
        console.info(`\nBranch code is available (${codeUrl}).`);
        return true;
      }
    } catch (error) {
      status = error.message;
    }
    console.info(`Waiting for branch code to sync (${codeUrl} => ${status})...`);
    await new Promise((resolve) => { setTimeout(resolve, interval); });
  }
  console.warn(`\nBranch code not available after ${timeout / 1000}s (${codeUrl} => ${status}). Running tests anyway.`);
  return false;
}
