// Remove the tab-local code saved by older versions of the authorization page.
export function clearPendingAgentInstruction() {
  try {
    window.sessionStorage.removeItem('light-note:agent-pending-instruction');
  } catch {
    // Storage can be blocked by the browser.
  }
}
