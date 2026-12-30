import { getHelpConfig } from '@/api/helpApi';
import { createPublicListReader } from '../publicList';
import type { HelpArticle } from './helpCatalog';

export const usePublishedHelp = createPublicListReader<HelpArticle>(async () => {
  const { status, data } = await getHelpConfig();
  if (status !== 200 || !Array.isArray(data)) throw new Error('INVALID_HELP_CONFIG_RESPONSE');
  return data;
});
