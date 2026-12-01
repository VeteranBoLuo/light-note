export const AGENT_ROUTE = '/agent/v1';

export function isAgentIntegrationPath(value) {
  return /^\/(?:api\/)?agent\/v1(?:[/#?]|$)/iu.test(String(value || ''));
}

export function agentLogPath(value) {
  const path = String(value || '')
    .split(/[?#]/u, 1)[0]
    .replace(/^\/api(?=\/)/iu, '')
    .replace(/\/$/u, '')
    .toLowerCase();
  if (/^\/agent\/v1\/(?:mcp|guide|redeem|grants|catalog)$/u.test(path)) return path;
  if (/^\/agent\/v1\/grants\/(?:clear-inactive|manual)$/u.test(path)) return path;
  if (/^\/agent\/v1\/grants\/[^/]+\/revoke$/u.test(path)) return AGENT_ROUTE + '/grants/:id/revoke';
  if (/^\/agent\/v1\/grants\/[^/]+\/name$/u.test(path)) return AGENT_ROUTE + '/grants/:id/name';
  if (/^\/agent\/v1\/grants\/[^/]+\/instruction$/u.test(path)) return AGENT_ROUTE + '/grants/:id/instruction';
  if (/^\/agent\/v1\/catalog\/[^/]+\/contract$/u.test(path)) return AGENT_ROUTE + '/catalog/:name/contract';
  if (/^\/agent\/v1\/files\/[^/]+\/content$/u.test(path)) return AGENT_ROUTE + '/files/:id/content';
  if (/^\/agent\/v1\/note-imports\/[^/]+\/upload$/u.test(path)) return AGENT_ROUTE + '/note-imports/:id/upload';
  return AGENT_ROUTE;
}
