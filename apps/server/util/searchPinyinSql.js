import mysql from 'mysql2';
import { pinyinQuery } from '@lightnote/shared/search-pinyin';

// Aliases come from static search definitions. The prefix is a validated ASCII query,
// escaped as a literal so fragments can also be reused in seek projections and ORDER BY.
export function pinyinConditions(column, keyword) {
  const query = pinyinQuery(keyword);
  if (!query) return [];
  const alias = column.split('.')[0];
  const prefix = mysql.escape(query + '%');
  return ['search_pinyin', 'search_initials'].map((field) => `${alias}.${field} LIKE ${prefix}`);
}

export function pinyinAlternatives(column, keyword) {
  return pinyinConditions(column, keyword)
    .map((condition) => ' OR ' + condition)
    .join('');
}

export function pinyinRank(column, keyword, full, initials) {
  return pinyinConditions(column, keyword)
    .map((condition, index) => ` WHEN ${condition} THEN ${index ? initials : full}`)
    .join('');
}
