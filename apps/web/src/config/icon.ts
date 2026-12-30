const achievementGlyph = (content: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><g fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${content}</g></svg>`;

// 文件图标的上半部区分用途，下半部保留格式简称。所有图形和文字均来自下方静态配置。
const fileMarks = {
  document: 'M7 5h8M7 8.5h10M7 12h6',
  sheet: 'M7 5h10v7H7zM7 8.5h10M11 5v7',
  slides: 'M7 5h10v6H7zM12 11v2M6 5h12',
  code: 'm9 5.5-3 3 3 3m6-6 3 3-3 3M13 5l-2 7',
  data: 'M10 5H9q-1 0-1 1v1q0 1.5-2 1.5 2 0 2 1.5v1q0 1 1 1h1M14 5h1q1 0 1 1v1q0 1.5 2 1.5-2 0-2 1.5v1q0 1-1 1h-1',
  settings: 'M7 6h10M7 11h10M10 4.5v3M14 9.5v3',
  terminal: 'm7 5 3.5 3.5L7 12m5 0h5',
  archive: 'M9 4h2m0 2.5h2M9 9h2m0 2.5h2',
  image: 'M6 12l4-4 3 3 2-2 3 3M15 5.5h.1',
  vector: 'M7 5l10 2-5 6zM7 5l5.5 4',
  audio: 'M6 8v1M9 6v5M12 4v9M15 6v5M18 8v1',
  video: 'M9 4.5v8l7-4z',
  book: 'M6 5q3-1 6 1 3-2 6-1v7q-3-1-6 1-3-2-6-1zM12 6v7',
  font: 'M8 7V5h8v2M12 5v7M10 12h4',
  mail: 'M6.5 5h11v7h-11zM7 5.5l5 4 5-4',
  calendar: 'M7 6h10v7H7zM10 4v3M14 4v3M7 9h10',
  database: 'M7 6a5 2 0 1 0 10 0 5 2 0 1 0-10 0v5a5 2 0 0 0 10 0V6',
  package: 'M6 6l6-2.5L18 6v5l-6 2.5L6 11zM6 6l6 2.5L18 6M12 8.5v5',
};

function createFileFormatIcons(): ReadonlyMap<string, () => string> {
  const icons = new Map<string, () => string>();
  // 简称只负责绘制，不把它当作额外的扩展名。
  const shortLabels: Record<string, string> = {
    NUMBERS: 'NUM',
    GEOJSON: 'GEO',
    PROPERTIES: 'PROP',
    SQLITE: 'LITE',
    SVELTE: 'SVEL',
    GRADLE: 'GRDL',
    SKETCH: 'SK',
    DRAWIO: 'DRAW',
    CPP: 'C++',
    HPP: 'H++',
  };
  const page = 'M4 4a3 3 0 0 1 3-3h13l8 8v19a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3Z';

  function render(mark: keyof typeof fileMarks, color: string, extension: string) {
    const label = shortLabels[extension] || extension;
    const width = Math.min(25, label.length * 7.3);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="${color}">
        <path d="${page}"/>
        <path fill="#fff" opacity=".81" d="${page}"/>
        <path opacity=".6" d="M20 1v6a2 2 0 0 0 2 2h6Z"/>
        <path d="${fileMarks[mark]}" stroke="${color}" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" fill="none"/>
        <rect x="1.5" y="15" width="29" height="14" rx="3"/>
        <text x="16" y="26" font-family="Arial,sans-serif" font-weight="bold" font-size="11" text-anchor="middle" textLength="${width}" lengthAdjust="spacingAndGlyphs" fill="white">${label}</text>
      </svg>`;
  }

  // 主扩展名、别名与 MIME 共用一份缓存，首次取用时同步生成 SVG。
  function add(mark: keyof typeof fileMarks, color: string, ...formats: (string | [string, ...string[]])[]) {
    for (const format of formats) {
      const [extension, ...aliases] = typeof format === 'string' ? [format] : format;
      let svg: string | undefined;
      const getIcon = () => (svg ??= render(mark, color, extension));
      icons.set(extension.toLowerCase(), getIcon);
      for (const alias of aliases) icons.set(alias, getIcon);
    }
  }

  // 文档、表格、演示与电子书
  add('document', '#db3946', ['PDF', 'application/pdf'], 'OFD');
  add(
    'document',
    '#2664c9',
    ['DOC', 'application/msword', 'application/vnd.ms-word'],
    ['DOCX', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    'DOCM',
    'DOT',
    'DOTX',
    'WPS',
  );
  add(
    'document',
    '#167eaf',
    ['ODT', 'application/vnd.oasis.opendocument.text'],
    ['RTF', 'application/rtf', 'text/rtf'],
  );
  add('document', '#db6227', 'PAGES');
  add(
    'sheet',
    '#168054',
    ['XLS', 'application/vnd.ms-excel'],
    ['XLSX', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    'XLSM',
    'XLSB',
    'XLTX',
    'ET',
  );
  add('sheet', '#37843d', ['ODS', 'application/vnd.oasis.opendocument.spreadsheet'], 'NUMBERS');
  add(
    'sheet',
    '#008675',
    ['CSV', 'text/csv', 'application/csv', 'text/x-csv', 'application/x-csv'],
    ['TSV', 'text/tab-separated-values'],
  );
  add(
    'slides',
    '#d44d26',
    ['PPT', 'application/vnd.ms-powerpoint'],
    ['PPTX', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
    'PPTM',
    'PPS',
    'PPSX',
    'DPS',
  );
  add('slides', '#ba6114', ['ODP', 'application/vnd.oasis.opendocument.presentation']);
  add('slides', '#2870c0', 'KEY');
  add('book', '#5b8434', ['EPUB', 'application/epub+zip'], 'MOBI', 'AZW', 'AZW3', 'FB2', 'DJVU', 'CBZ', 'CBR');

  // 文本、网页、数据与配置
  add('document', '#687587', ['TXT', 'text/plain'], 'LOG');
  add(
    'document',
    '#3364bd',
    ['MD', 'markdown', 'mdown', 'mkd', 'text/markdown', 'text/x-markdown'],
    'MDX',
    'RST',
    'TEX',
  );
  add('code', '#de501d', ['HTML', 'htm', 'xhtml', 'text/html', 'application/xhtml+xml'], ['MHT', 'mhtml']);
  add('code', '#2464c6', ['CSS', 'text/css'], 'LESS');
  add('code', '#bc477f', 'SCSS', 'SASS');
  add('data', '#aa6705', ['JSON', 'application/json'], 'JSON5', ['JSONL', 'ndjson', 'application/x-ndjson'], 'GEOJSON');
  add('data', '#b65724', ['XML', 'text/xml', 'application/xml'], 'XSL', 'XSD', 'RSS');
  add('settings', '#9453aa', ['YAML', 'yml', 'application/yaml', 'application/x-yaml'], ['TOML', 'application/toml']);
  add('settings', '#536986', 'INI', 'CFG', 'CONF', 'ENV', 'PROPERTIES', 'PLIST', 'LOCK');
  add('database', '#2274aa', ['SQL', 'application/sql'], ['DB', 'db3'], 'MDB', 'DBF');
  add('database', '#50608f', ['SQLITE', 'sqlite3', 'application/vnd.sqlite3']);
  add('calendar', '#cc3d67', ['ICS', 'text/calendar'], ['VCF', 'text/vcard', 'text/x-vcard']);
  add('mail', '#3276b8', ['EML', 'message/rfc822'], 'MSG', 'MBOX');

  // 编程语言与脚本
  add('code', '#a76c00', ['JS', 'mjs', 'cjs', 'text/javascript', 'application/javascript'], 'JSX');
  add('code', '#276bc1', ['TS', 'cts', 'text/typescript'], 'TSX');
  add('code', '#14845d', 'VUE');
  add('code', '#d44a18', 'SVELTE', 'ASTRO');
  add('code', '#336fa1', ['PY', 'pyw', 'pyi', 'text/x-python'], 'IPYNB');
  add('code', '#c8492c', 'JAVA', ['SWIFT', 'swiftinterface']);
  add('code', '#7554c5', 'KT', 'KTS', 'CS', 'FS', 'PHP', 'LUA', 'PL');
  add('code', '#077c98', 'GO', 'DART', 'R', 'GRADLE');
  add('code', '#365cac', 'C', 'H', ['CPP', 'cc', 'c++', 'cxx'], ['HPP', 'h++', 'hxx'], 'M', 'MM');
  add('code', '#ac5034', 'RS', 'RB', 'SCALA');
  add(
    'terminal',
    '#42516e',
    ['SH', 'application/x-sh'],
    'BASH',
    'ZSH',
    'FISH',
    ['BAT', 'application/x-bat'],
    'CMD',
    'PS1',
  );
  add('terminal', '#227d66', ['DIFF', 'patch']);

  // 图片与设计源文件
  add('image', '#098790', ['PNG', 'image/png'], 'APNG', ['BMP', 'image/bmp']);
  add('image', '#2973c9', ['JPG', 'jpeg', 'jpe', 'jfif', 'image/jpeg'], ['TIF', 'tiff', 'image/tiff']);
  add('image', '#b63e8c', ['GIF', 'image/gif']);
  add('image', '#168960', ['WEBP', 'image/webp'], ['AVIF', 'image/avif']);
  add(
    'image',
    '#6861bd',
    ['HEIC', 'image/heic'],
    ['HEIF', 'image/heif'],
    ['ICO', 'image/x-icon', 'image/vnd.microsoft.icon'],
  );
  add('image', '#5a6379', 'RAW', 'DNG', 'CR2', 'CR3', 'NEF', 'ARW', 'RAF', 'ORF');
  add('vector', '#bc6806', ['SVG', 'svgz', 'image/svg+xml'], 'AI', 'EPS', 'SKETCH');
  add('image', '#1365ad', ['PSD', 'image/vnd.adobe.photoshop'], 'PSB', 'XCF');
  add('vector', '#8a41c6', 'FIG', 'XD', 'CDR', 'INDD', 'DRAWIO');
  add('vector', '#3b6695', 'DWG', 'DXF', 'STL', 'OBJ', 'FBX', 'GLB', 'GLTF', 'BLEND');
  add(
    'font',
    '#754daf',
    ['TTF', 'font/ttf'],
    ['OTF', 'font/otf'],
    'TTC',
    ['WOFF', 'font/woff'],
    ['WOFF2', 'font/woff2'],
    'EOT',
  );

  // 音乐、视频与字幕
  add(
    'audio',
    '#cd3763',
    ['MP3', 'audio/mpeg', 'audio/mp3'],
    ['AAC', 'audio/aac'],
    ['M4A', 'audio/mp4', 'audio/x-m4a'],
    'WMA',
    'AMR',
  );
  add('audio', '#9f4199', ['WAV', 'audio/wav', 'audio/x-wav'], ['FLAC', 'audio/flac'], 'APE', 'ALAC', ['AIF', 'aiff']);
  add('audio', '#8654bd', ['OGG', 'oga', 'audio/ogg'], ['OPUS', 'audio/opus'], ['MID', 'midi'], 'M4B', 'M3U', 'M3U8');
  add(
    'video',
    '#5157cc',
    ['MP4', 'video/mp4'],
    ['MOV', 'video/quicktime'],
    ['M4V', 'video/x-m4v'],
    ['AVI', 'video/x-msvideo'],
    ['WMV', 'video/x-ms-wmv'],
  );
  add(
    'video',
    '#7744bf',
    ['MKV', 'video/x-matroska'],
    ['WEBM', 'video/webm'],
    ['FLV', 'video/x-flv'],
    ['OGV', 'video/ogg'],
    ['MPG', 'mpeg', 'video/mpeg'],
    '3GP',
    'MTS',
    'M2TS',
  );
  add('document', '#5967ad', 'SRT', ['VTT', 'text/vtt'], 'LRC', 'ASS', 'SSA', 'SUB');

  // 压缩包、磁盘镜像与安装包
  add(
    'archive',
    '#b26a09',
    ['ZIP', 'zipx', 'application/zip', 'application/x-zip-compressed'],
    ['7Z', 'application/x-7z-compressed'],
  );
  add('archive', '#834abb', ['RAR', 'application/vnd.rar', 'application/x-rar-compressed']);
  add(
    'archive',
    '#93602b',
    ['TAR', 'application/x-tar'],
    ['GZ', 'tgz', 'application/gzip', 'application/x-gzip'],
    ['BZ2', 'tbz', 'tbz2', 'application/x-bzip2'],
    ['XZ', 'txz', 'application/x-xz'],
    'ZST',
    'LZ4',
    'CAB',
  );
  add('package', '#516686', 'ISO', 'IMG', 'DMG', 'PKG', 'DEB', 'RPM', 'EXE', 'MSI', 'IPA', 'JAR', 'WAR');
  add('package', '#25815c', ['APK', 'application/vnd.android.package-archive'], 'AAB', 'XAPK');
  return icons;
}

export default {
  account: {
    mail: achievementGlyph('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m3 6 9 7 9-7"/>'),
    lock: achievementGlyph('<rect x="4" y="10" width="16" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 15v2"/>'),
    hide: achievementGlyph('<path d="m3 3 18 18M9 7.5a10 10 0 0 1 3-.5c5.4 0 8.5 5 8.5 5a14 14 0 0 1-2.4 2.8M6 9a15 15 0 0 0-2.5 3s3.1 5 8.5 5a10 10 0 0 0 3-.5M10.4 10.4a2.3 2.3 0 0 0 3.2 3.2"/>'),
  },
  payment: { alipay: '/payment-brands/alipay.png', afdian: '/payment-brands/afdian.png' },
  garden: {
    view: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><path d="M3.5 12s3.1-5 8.5-5s8.5 5 8.5 5s-3.1 5-8.5 5s-8.5-5-8.5-5Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.15" stroke="currentColor" stroke-width="1.7"/></svg>',
  },
  pagination: {
    chevron:
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="6" viewBox="0 0 10 6" fill="none"><path d="M1 1L5 5L9 1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  },
  todoWorkspace: {
    emblem: `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" fill="none">
      <defs>
        <linearGradient id="board" x1="4" y1="3" x2="30" y2="35" gradientUnits="userSpaceOnUse">
          <stop stop-color="#61D7FF"/><stop offset=".55" stop-color="#0EA5E9"/><stop offset="1" stop-color="#1472DF"/>
        </linearGradient>
        <linearGradient id="clip" x1="18" y1="1" x2="18" y2="9" gradientUnits="userSpaceOnUse">
          <stop stop-color="#89E4FF"/><stop offset="1" stop-color="#DDF8FF"/>
        </linearGradient>
      </defs>
      <rect x="3" y="4" width="30" height="31" rx="6" fill="url(#board)"/>
      <path fill="#087BD2" fill-opacity=".55" d="M10 4h16v4a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3z"/>
      <rect x="11" y="1" width="14" height="8" rx="2.5" fill="url(#clip)"/>
      <path stroke="#1584D8" stroke-width="2" stroke-linecap="round" d="M16 5h4"/>
      <path stroke="#FFF" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" d="m10.5 21 5 5 10-11"/>
    </svg>`,
    calendar: achievementGlyph(
      '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 11h18M7 15h2M15 15h2M7 18h2"/>',
    ),
    clock: achievementGlyph('<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>'),
    checkSquare: achievementGlyph('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m7 12 3.5 3.5L17 8"/>'),
    square: achievementGlyph('<rect x="3" y="3" width="18" height="18" rx="3"/>'),
    star: achievementGlyph('<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>'),
    quick: achievementGlyph('<path d="m13 2-8 12h6l-1 8 9-13h-7Z"/>'),
    focus: achievementGlyph('<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 17v.1"/>'),
  },
  organize: {
    priority: achievementGlyph('<path d="M12 5v9M12 18v.2"/>'),
    manual: achievementGlyph('<path d="M8.5 8a3.5 3.5 0 1 1 6 2.45C13 11.5 12 12 12 14M12 18v.2"/>'),
    clock: achievementGlyph('<path d="M12 5v7l4 2"/>'),
    check: achievementGlyph('<path d="m6 12l4 4 8-9"/>'),
    spark: achievementGlyph(
      '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z"/><path d="M20 2v4M18 4h4"/>',
    ),
    file: achievementGlyph('<path d="M6 3h8l4 4v14H6ZM14 3v5h4M9 12h6M9 16h4"/>'),
  },
  resource: {
    // 页头使用彩色标识，列表和操作入口沿用下方的线性图标。
    workbenchEmblem: `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" fill="none">
      <defs>
        <linearGradient id="panel" x1="0" y1="0" x2=".65" y2="1">
          <stop stop-color="#9385FF"/><stop offset=".55" stop-color="#665CFB"/><stop offset="1" stop-color="#4A40DA"/>
        </linearGradient>
        <linearGradient id="tile" x1=".1" y1="0" x2=".8" y2="1">
          <stop stop-color="#ACBFFF"/><stop offset="1" stop-color="#6B80FF"/>
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="15.5" height="19" rx="4" fill="url(#panel)"/>
      <rect x="19.5" y="1" width="15.5" height="12" rx="4" fill="url(#tile)"/>
      <rect x="1" y="23" width="15.5" height="12" rx="4" fill="url(#tile)"/>
      <rect x="19.5" y="16" width="15.5" height="19" rx="4" fill="url(#panel)"/>
      <path fill="#FFF" d="M8.75 5.5Q9.5 9.75 13.75 10.5Q9.5 11.25 8.75 15.5Q8 11.25 3.75 10.5Q8 9.75 8.75 5.5Z"/>
    </svg>`,
    centerEmblem: `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" fill="none">
      <defs>
        <linearGradient id="top" x1="6" y1="3" x2="28" y2="21" gradientUnits="userSpaceOnUse">
          <stop stop-color="#A28BFF"/><stop offset=".55" stop-color="#7768FF"/><stop offset="1" stop-color="#5845EB"/>
        </linearGradient>
        <linearGradient id="base" x1="2" y1="19" x2="34" y2="32" gradientUnits="userSpaceOnUse">
          <stop stop-color="#7566F6"/><stop offset="1" stop-color="#4334CD"/>
        </linearGradient>
      </defs>
      <path fill="url(#base)" d="m1.9 23.1 16.1-8 16.1 8a1.7 1.7 0 0 1 0 3L20 33.5a4.4 4.4 0 0 1-4 0L1.9 26.1a1.7 1.7 0 0 1 0-3Z"/>
      <path fill="#ABA2FF" d="m1.9 16.3 16.1-8 16.1 8a1.7 1.7 0 0 1 0 3L20 26.7a4.4 4.4 0 0 1-4 0L1.9 19.3a1.7 1.7 0 0 1 0-3Z"/>
      <path fill="url(#top)" d="M16 2a4.4 4.4 0 0 1 4 0l14.1 7.4a1.7 1.7 0 0 1 0 3L20 19.8a4.4 4.4 0 0 1-4 0L1.9 12.4a1.7 1.7 0 0 1 0-3Z"/>
      <path fill="#FFF" d="M17 7.4a2.2 2.2 0 0 1 2 0l5 2.6a1 1 0 0 1 0 1.8l-5 2.6a2.2 2.2 0 0 1-2 0l-5-2.6a1 1 0 0 1 0-1.8Z"/>
    </svg>`,
    bookmarkEmblem: `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" fill="none">
      <defs>
        <linearGradient id="back" x1="10" y1="0" x2="34" y2="6" gradientUnits="userSpaceOnUse">
          <stop stop-color="#9387FF"/><stop offset="1" stop-color="#C7C0FF"/>
        </linearGradient>
        <linearGradient id="front" x1="3" y1="3" x2="24" y2="34" gradientUnits="userSpaceOnUse">
          <stop stop-color="#9485FF"/><stop offset=".5" stop-color="#665CFB"/><stop offset="1" stop-color="#5040E6"/>
        </linearGradient>
      </defs>
      <path fill="url(#back)" transform="rotate(9 21 26)" d="M10 6a5 5 0 0 1 5-5h12a5 5 0 0 1 5 5v25l-11-6.5L10 31Z"/>
      <path fill="url(#front)" d="M1 8a5 5 0 0 1 5-5h14a5 5 0 0 1 5 5v27l-12-7-12 7Z"/>
      <rect x="7.5" y="10.5" width="11" height="2.2" rx="1.1" fill="#FFF"/>
    </svg>`,
    tagEmblem: `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" fill="none">
      <defs>
        <linearGradient id="back" x1="10" y1="1" x2="35" y2="18" gradientUnits="userSpaceOnUse">
          <stop stop-color="#FFC0DD"/><stop offset="1" stop-color="#FA86B9"/>
        </linearGradient>
        <linearGradient id="front" x1="3" y1="4" x2="24" y2="32" gradientUnits="userSpaceOnUse">
          <stop stop-color="#FF8BC3"/><stop offset=".52" stop-color="#EC4899"/><stop offset="1" stop-color="#D92877"/>
        </linearGradient>
      </defs>
      <path fill="url(#back)" d="M9 5a4 4 0 0 1 4-4h7.5a5 5 0 0 1 3.54 1.46l9.5 9.5a5 5 0 0 1 0 7.08L23 29.58 9 15Z"/>
      <path fill="url(#front)" d="M1 9a5 5 0 0 1 5-5h8a5 5 0 0 1 3.54 1.46l12.5 12.5a4.5 4.5 0 0 1 0 6.36l-8.72 8.72a4.5 4.5 0 0 1-6.36 0l-12.5-12.5A5 5 0 0 1 1 17Z"/>
      <circle cx="9" cy="12" r="3" fill="#FFF"/>
      <path d="m14.5 24.5 7-7" stroke="#FFF" stroke-width="2.3" stroke-linecap="round"/>
    </svg>`,
    cloudEmblem: `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40" fill="none">
      <defs>
        <linearGradient id="body" x1="4" y1="9" x2="36" y2="41" gradientUnits="userSpaceOnUse">
          <stop stop-color="#FFDA69"/><stop offset="1" stop-color="#FF9B10"/>
        </linearGradient>
        <linearGradient id="sheet" x1="20" y1="7.7" x2="20" y2="14.4" gradientUnits="userSpaceOnUse">
          <stop stop-color="#FFD36A"/><stop offset=".71" stop-color="#FFEFBF"/><stop offset=".77" stop-color="#FFF"/>
        </linearGradient>
      </defs>
      <path fill="#FFAE1B" d="M0 8.7A5.7 5.7 0 0 1 5.7 3h9.1a7.2 7.2 0 0 1 7.2 7.2V14H0Z"/>
      <path fill="url(#body)" d="M0 12.8h40v17a7.2 7.2 0 0 1-7.2 7.2H7.2A7.2 7.2 0 0 1 0 29.8Z"/>
      <path fill="url(#sheet)" d="M0 11.8a4.1 4.1 0 0 1 4.1-4.1h31.8a4.1 4.1 0 0 1 4.1 4.1v2.6H0Z"/>
      <path transform="translate(9.6 14.5) scale(.87)" stroke="#FFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M7 19h10a5 5 0 0 0 .5-10 6.5 6.5 0 0 0-12.4 1.1A4.5 4.5 0 0 0 7 19Z"/>
    </svg>`,
    trashEmblem: `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40" fill="none">
      <defs>
        <linearGradient id="body" x1="7" y1="13" x2="31" y2="40" gradientUnits="userSpaceOnUse"><stop stop-color="#8FA6FF"/><stop offset=".55" stop-color="#6676F7"/><stop offset="1" stop-color="#4A51DB"/></linearGradient>
        <linearGradient id="lid" x1="4" y1="8" x2="36" y2="16" gradientUnits="userSpaceOnUse"><stop stop-color="#C6D2FF"/><stop offset="1" stop-color="#93A4FF"/></linearGradient>
      </defs>
      <path fill="#FFC58A" d="M21.5 1.9 31 4.3a2 2 0 0 1 1.45 2.43L30 16H17.5l2.6-12.7a1.8 1.8 0 0 1 1.4-1.4Z"/>
      <path fill="#E3E8FF" d="M10.2 3.6a2 2 0 0 1 2-2h9.6a2 2 0 0 1 2 2V16H10.2Z"/>
      <path stroke="#8C9BFF" stroke-width="1.8" stroke-linecap="round" d="M13.6 5.8h6.8M13.6 9.2h4.6"/>
      <path fill="url(#body)" d="M6 15h28l-2 18.7A5 5 0 0 1 27 38.2H13a5 5 0 0 1-5-4.5Z"/>
      <rect x="3" y="11.5" width="34" height="6.4" rx="3.2" fill="url(#lid)"/>
      <path transform="translate(10.6 18.2) scale(0.98)" fill="none" stroke="#fff" stroke-opacity="1" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M4.5 6.5h8a4.6 4.6 0 0 1 0 9.2H7M7.6 3 4 6.5 7.6 10"/>
    </svg>`,
    // 轻笺自研资源图标：统一 24 × 24、圆角线性轮廓，颜色由资源语义色控制。
    cloud: achievementGlyph('<path d="M7 19h10a5 5 0 0 0 .5-10 6.5 6.5 0 0 0-12.4 1.1A4.5 4.5 0 0 0 7 19Z"/>'),
    bookmark:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M7 4.75A2.25 2.25 0 0 1 9.25 2.5h5.5A2.25 2.25 0 0 1 17 4.75V20.5l-5-3.1l-5 3.1V4.75Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.5 7h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" opacity=".55"/></svg>',
    note: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4.25" y="2.75" width="15.5" height="18.5" rx="2.75"/><path d="M8.5 3v18"/><path opacity=".67" d="M12 7.25h4.25"/></svg>',
    noteHtml:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="2.75" y="5" width="18.5" height="14" rx="2.5" stroke="currentColor" stroke-width="1.8"/><path d="m7.25 9.5l-2.5 2.5l2.5 2.5M16.75 9.5l2.5 2.5l-2.5 2.5M10 9v6M14 9v6M10 12h4" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    noteMarkdown:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="2.75" y="5" width="18.5" height="14" rx="2.5" stroke="currentColor" stroke-width="1.8"/><path d="M6 15V9l3 3l3-3v6M16.25 9v6m-2.1-2.15l2.1 2.15l2.1-2.15" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    noteDrawing:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M12 3.25a8.75 8.75 0 1 0 0 17.5h1.15c1.15 0 1.72-.74 1.38-1.68c-.38-1.05.39-2.12 1.55-2.12h1.45c2.33 0 4.22-1.88 4.22-4.2c0-5.25-4.35-9.5-9.75-9.5Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8.1" cy="9.1" r="1.15" fill="currentColor"/><circle cx="12" cy="6.9" r="1.15" fill="currentColor"/><circle cx="16" cy="8.7" r="1.15" fill="currentColor"/><path d="M7.7 14.4c1.25-1.45 2.55-1.32 3.55-.1c.9 1.1 1.83 1.22 2.75.25" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"/></svg>',
    file: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M7.15 18.5h9.7a3.75 3.75 0 0 0 .62-7.45A5.8 5.8 0 0 0 6.25 9.5a4.5 4.5 0 0 0 .9 9Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.25 14.75h5.5M10.25 11.75h3.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" opacity=".72"/></svg>',
    tag: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M4 5.75A1.75 1.75 0 0 1 5.75 4h5.1l8.65 8.65a2.25 2.25 0 0 1 0 3.18l-3.67 3.67a2.25 2.25 0 0 1-3.18 0L4 10.85v-5.1Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8" cy="8" r="1.25" stroke="currentColor" stroke-width="1.7"/><path d="m12.25 10.75l4.25 4.25" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" opacity=".55"/></svg>',
  },
  // 庄园游戏入口：立体菜园、小屋与海湾；小尺寸保留清晰的彩色轮廓。
  manor: {
    fertilizer: achievementGlyph('<path d="M8 8 6 3h12l-2 5m-8 0h8m-8 0C5 11 3 14 3 17q0 4 5 4h8q5 0 5-4c0-3-2-6-5-9"/><path d="M12 18v-6m0 4c-3 0-4-2-4-3m4 3c3 0 4-2 4-3"/>'),
    journalGuide: achievementGlyph('<path d="M12 6c-3-2.3-6.3-2.8-9-2v14c3-.8 6-.5 9 2 3-2.5 6-2.8 9-2V4c-2.7-.8-6-.3-9 2Zm0 0v14"/>'),
    sceneMusic: achievementGlyph('<path d="M10 17V5l9-2v12M10 8l9-2"/><ellipse cx="7" cy="17.5" rx="3" ry="2.5"/><ellipse cx="16" cy="15.5" rx="3" ry="2.5"/>'),
    water: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M12 3s-6.5 7.1-6.5 11.5a6.5 6.5 0 0 0 13 0C18.5 10.1 12 3 12 3Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9 14.5a3 3 0 0 0 3 3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    entry: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 32 32" fill="none"><path d="m2 20 13-7.5 15 7.8v4L17 31 2 24Z" fill="#A66B37" stroke="#744927" stroke-width="1.1" stroke-linejoin="round"/><path d="m2 20 13-7.5 15 7.8L17 27Z" fill="#93CB65" stroke="#4E833B" stroke-width="1.1" stroke-linejoin="round"/><path d="m17 27 13-6.7v4L17 31Z" fill="#815330"/><path d="m16.8 20.6 6.6-2.5 4.2 2.2-7.2 3.5Z" fill="#54BDCA"/><path d="m18.9 21 3.6-1.4m-1.9 3 3.8-1.7" stroke="#C3F4EE" stroke-width=".9" stroke-linecap="round"/><path d="M6.6 18V11l7-4.2L21 11v7.2l-7.2 3.9Z" fill="#FFF0C4" stroke="#9A6238" stroke-width="1.1" stroke-linejoin="round"/><path d="m13.8 21.9 7.2-3.7V11l-7.2 3.5Z" fill="#E8C188"/><path d="m5.1 11.3 8.4-6.8L22 9.6l-8.1 5.2Z" fill="#F78B42" stroke="#A9512E" stroke-width="1.1" stroke-linejoin="round"/><path d="m5.1 11.3 8.4-6.8L14 7l-7.4 5.4Z" fill="#FFC45A"/><path d="M9 19.2v-4.7l3 1.5v4.8" fill="#AA663A"/><path d="m16.6 15.8 2.5-1.3v2.9l-2.5 1.3Z" fill="#55B8D0" stroke="#FFF4D9" stroke-width=".8" stroke-linejoin="round"/><path d="M24 13V7.1" stroke="#557C32" stroke-width="1.5" stroke-linecap="round"/><path d="M24 8C19.8 7.7 18.8 4.7 19.5 2 23.8 2 25 4.4 24 8Z" fill="#79BA49" stroke="#4C8437" stroke-width="1"/><path d="M24 7.8c-.1-4 2.1-6.3 6.1-6.3.3 3.8-1.5 6.4-6.1 6.3Z" fill="#AFD858" stroke="#4C8437" stroke-width="1"/><path d="m4.5 22 4-2m-.6 3.8 3.4-1.7" stroke="#5E993D" stroke-width="1.1" stroke-linecap="round"/></svg>',
  },
  // 笔记导入的来源，多色图形，按 48×48 绘制。
  noteImport: {
    obsidian: `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48" fill="none"><path d="M5 13a5 5 0 0 1 5-5h9.500c1.700 0 3 .7 4 2l2.200 3H38a5 5 0 0 1 5 5v18a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5Z" fill="#5a50d8"/><rect x="11" y="13.500" width="26" height="16" rx="2.500" fill="#fff"/><path d="M15 18h12M15 22h16" stroke="#cfc9fb" stroke-width="2" stroke-linecap="round"/><path d="M3.500 23a4 4 0 0 1 4-4.500h33a4 4 0 0 1 4 4.500l-1.800 14a5 5 0 0 1-5 4.500H10.300a5 5 0 0 1-5-4.500Z" fill="#8a80f6"/><path d="m24 23.500 5 4-1.500 8h-7l-1.500-8Z" fill="#fff" opacity=".95"/><path d="m24 23.500-1 12M19 27.500l4 2.500 6-2.500" stroke="#8a80f6" stroke-width="1.300" fill="none"/></svg>`,
    notion: `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48" fill="none"><path d="M10 4h19l10 10v25a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V9a5 5 0 0 1 5-5Z" fill="#ffa94d" transform="translate(2)"/><path d="M31 4l10 10h-7a3 3 0 0 1-3-3Z" fill="#ffd8a8"/><path d="M20 4v4h-3v4h3v4h-3v4h3v3" fill="none" stroke="#fff" stroke-width="2.600"/><path d="M20 8h3v4h-3v4h3v4h-3" fill="none" stroke="#fff" stroke-width="2.600"/><rect x="14.500" y="24" width="11" height="13" rx="3" fill="#fff"/><rect x="18" y="30" width="4" height="4" rx="1" fill="#f58a1f"/></svg>`,
    word: `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48" fill="none"><path d="M12 4h19l10 10v25a5 5 0 0 1-5 5H12a5 5 0 0 1-5-5V9a5 5 0 0 1 5-5Z" fill="#dbe8ff"/><path d="M31 4l10 10h-7a3 3 0 0 1-3-3Z" fill="#a9c7fb"/><path d="M20 12h7M28 33h8M28 38h8" stroke="#a9c7fb" stroke-width="2.200" stroke-linecap="round"/><rect x="3" y="17" width="25" height="22" rx="5" fill="#2f6fdc"/><path d="m9 23 3.200 10L15.500 25l3.300 8L22 23" fill="none" stroke="#fff" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    lightnote: `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48" fill="none"><rect x="8" y="5" width="33" height="38" rx="5" fill="#0a8d71"/><rect x="11" y="37" width="30" height="5" rx="2" fill="#e9fbf5"/><path d="M8 10a5 5 0 0 1 5-5h24a4 4 0 0 1 4 4v27H13a5 5 0 0 0-5 4Z" fill="#1fbd99"/><path d="M8 10a5 5 0 0 1 5-5h1v31h-1a5 5 0 0 0-5 4Z" fill="#0a8d71"/><g transform="translate(18 11) scale(.075)"><g fill="#fff"><path d="M132 24h48c28.720 0 52 23.280 52 52v48h-48l-52-52V24z"/><path d="M132 24h48c28.720 0 52 23.280 52 52v48h-48l-52-52V24z" transform="rotate(90 128 128)"/><path d="M132 24h48c28.720 0 52 23.280 52 52v48h-48l-52-52V24z" transform="rotate(180 128 128)"/><path d="M132 24h48c28.720 0 52 23.280 52 52v48h-48l-52-52V24z" transform="rotate(270 128 128)"/></g></g></svg>`,
    files: `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48" fill="none"><path d="M17 3h15l9 9v21a4 4 0 0 1-4 4H17a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4Z" fill="#d6d2fb"/><path d="M11 9h16l9 9v23a4 4 0 0 1-4 4H11a4 4 0 0 1-4-4V13a4 4 0 0 1 4-4Z" fill="#8177f3"/><path d="M27 9l9 9h-6a3 3 0 0 1-3-3Z" fill="#c3bcfa"/><path d="M14 25h15M14 31h15M14 37h9" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/></svg>`,
  },
  noteTree: {
    libraryEmblem: `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40" fill="none">
      <defs>
        <linearGradient id="cover" x1="8" y1="3" x2="31" y2="32" gradientUnits="userSpaceOnUse">
          <stop stop-color="#60E3BE"/><stop offset="1" stop-color="#00AD88"/>
        </linearGradient>
        <linearGradient id="spine" x1="5" y1="4" x2="5" y2="34" gradientUnits="userSpaceOnUse">
          <stop stop-color="#1FCAA1"/><stop offset="1" stop-color="#049A7D"/>
        </linearGradient>
      </defs>
      <path fill="#068C73" d="M3 10a6 6 0 0 1 6-6h24a3 3 0 0 1 3 3v28a2 2 0 0 1-2 2H9a6 6 0 0 1-6-6z"/>
      <path fill="#D0F8ED" d="M10 25h25v9.5H10a4.75 4.75 0 0 1 0-9.5"/>
      <path fill="#FFF" d="M9 28h26v4H9a2 2 0 0 1 0-4"/>
      <path fill="url(#cover)" d="M3 8a6 6 0 0 1 6-6h24a4 4 0 0 1 4 4v20a3 3 0 0 1-3 3H9a6 6 0 0 0-6 6z"/>
      <path fill="url(#spine)" d="M3 8a6 6 0 0 1 6-6v27a6 6 0 0 0-6 6z"/>
      <path stroke="#FFF" stroke-opacity=".36" d="M9.5 2v27"/>
      <path stroke="#FFF" stroke-width="2.4" stroke-linecap="round" d="M15.5 11h14M15.5 17h8"/>
      <path fill="#FFBF42" d="M24 29h7v10l-3.5-2.6L24 39z"/>
      <path fill="#FFDA72" d="M24 29h7v3h-7z"/>
    </svg>`,
    root: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M12 20.5v-7.25M12 13.25c0-3.6 2.15-5.75 6.45-6.45c-.15 4.2-2.3 6.35-6.45 6.45ZM12 15.5c0-3.1-1.85-4.95-5.55-5.55c.1 3.65 1.95 5.5 5.55 5.55Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.5 20.5h9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" opacity=".62"/></svg>',
    stopShare: achievementGlyph('<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>'),
    // 添加已有页面：文档加号；导入到此页面：箭头进入文档。
    attachPage: achievementGlyph(
      '<path d="M11 20.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5h6L18.5 9v2.5M13 3.5V9h5.5M17.5 14.5v6M14.5 17.5h6"/>',
    ),
    importPage: achievementGlyph(
      '<path d="M5.5 9V5A1.5 1.5 0 0 1 7 3.5h6L18.5 9v10a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19v-1M13 3.5V9h5.5M2.5 13.5h9M8.5 10.5l3 3-3 3"/>',
    ),
    chevron:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="m6.5 9l5.5 5.5L17.5 9" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    openPage:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M13 5h6v6M19 5l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M18 14v4.25A1.75 1.75 0 0 1 16.25 20H5.75A1.75 1.75 0 0 1 4 18.25V7.75A1.75 1.75 0 0 1 5.75 6H10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    move: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M12 3v18M3 12h18M12 3l-2.5 2.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    sidebarOpen:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="18" height="16" rx="3" stroke="currentColor" stroke-width="1.7"/><path d="M8.5 4v16" stroke="currentColor" stroke-width="1.7"/><path d="M5.5 8h.5M5.5 11h.5M11.5 8h6M11.5 12h6M11.5 16h4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    sidebarClosed:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="18" height="16" rx="3" stroke="currentColor" stroke-width="1.7"/><path d="M8.5 4v16" stroke="currentColor" stroke-width="1.7" stroke-dasharray="2 2" opacity=".6"/><path d="m12 9l3 3l-3 3M16.5 8v8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',

    // 收起侧栏：方框里竖线隔出侧栏，箭头指向收起方向；与「返回」箭头区分。
    panelLeftClose:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="18" height="16" rx="3" stroke="currentColor" stroke-width="1.7"/><path d="M9 4v16" stroke="currentColor" stroke-width="1.7"/><path d="m15.5 9.5l-2.5 2.5l2.5 2.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    panelRightClose:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="18" height="16" rx="3" stroke="currentColor" stroke-width="1.7"/><path d="M15 4v16" stroke="currentColor" stroke-width="1.7"/><path d="m8.5 9.5l2.5 2.5l-2.5 2.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    // 编辑页右侧「参考」：右栏放一份只读内容。
    reference:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="18" height="16" rx="3" stroke="currentColor" stroke-width="1.7"/><path d="M13 4v16" stroke="currentColor" stroke-width="1.7"/><path d="M15.75 9h2.75M15.75 12h2.75M15.75 15h1.75" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  },
  drawingNote: {
    pen: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="m4 20l1.2-4.7L16.5 4a2.1 2.1 0 0 1 3 3L8.2 18.3L4 20Z" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="m14.7 5.8l3.5 3.5M5.2 15.3l3 3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    eraser:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="m4.2 14.3l8.8-9a2 2 0 0 1 2.8 0l3 3a2 2 0 0 1 0 2.8L10 20H6.7l-2.5-2.5a2.3 2.3 0 0 1 0-3.2Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="m9.2 9.2l5.6 5.6M10 20h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    text: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M5 5h14M12 5v14M8.5 19h7" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    shape:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="3.5" y="4" width="8" height="7" rx="1.5" stroke="currentColor" stroke-width="1.7"/><circle cx="16.5" cy="15.5" r="4" stroke="currentColor" stroke-width="1.7"/><path d="m5 19l4-5l3 5H5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
    fill: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="m4.25 13.25l7.9-7.9l6.5 6.5l-7.9 7.9H6.9l-2.65-2.65a2.72 2.72 0 0 1 0-3.85Z" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/><path d="m8.15 9.35l6.5 6.5M4.8 18.1h6.8" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/><path d="M18.85 14.3s2.15 2.45 2.15 4a2.15 2.15 0 0 1-4.3 0c0-1.55 2.15-4 2.15-4Z" fill="currentColor" opacity=".22"/><path d="M18.85 14.3s2.15 2.45 2.15 4a2.15 2.15 0 0 1-4.3 0c0-1.55 2.15-4 2.15-4Z" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/></svg>',
    shapeTypes: {
      line: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M4 19L20 5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
      arrow:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M4 19L19 5M12.5 5H19v6.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      rectangle:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="3.5" y="5" width="17" height="14" stroke="currentColor" stroke-width="1.8"/></svg>',
      roundedRectangle:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="3.5" y="5" width="17" height="14" rx="3.5" stroke="currentColor" stroke-width="1.8"/></svg>',
      ellipse:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><ellipse cx="12" cy="12" rx="8.5" ry="6.5" stroke="currentColor" stroke-width="1.8"/></svg>',
      triangle:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="m12 4l9 16H3L12 4Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
      diamond:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="m12 3.5l8.5 8.5L12 20.5L3.5 12L12 3.5Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    },
    select:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M5 3.5v13.8l3.7-3.2l2.7 6.4l2.5-1.1l-2.7-6.2l5-.3L5 3.5Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    hand: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M7 11V6.5a1.5 1.5 0 0 1 3 0V10V4.8a1.5 1.5 0 0 1 3 0V10V5.8a1.5 1.5 0 0 1 3 0V11V8.2a1.5 1.5 0 0 1 3 0v5.3c0 4.4-2.7 7-7 7h-.5c-2.5 0-4.3-1.1-5.7-3L3.3 14a1.6 1.6 0 0 1 2.4-2.1L7 13.2" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    style:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M4 7h10M18 7h2M4 17h2M10 17h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="16" cy="7" r="2" stroke="currentColor" stroke-width="1.8"/><circle cx="8" cy="17" r="2" stroke="currentColor" stroke-width="1.8"/></svg>',
    help: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M9.6 9.1a2.55 2.55 0 1 1 3.4 2.4c-.8.35-1 .85-1 1.65v.35M12 17.35h.01" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  },
  // 笔记模板：统一为轻量线性图标，通过卡片的笔记语义色建立系列感。
  noteTemplate: {
    project:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M5.5 20.5V4M5.5 4h10l-1.7 3.35L15.5 10h-10"/><path d="M9.5 15h8M9.5 19h8"/><circle cx="7.5" cy="15" r=".9"/><circle cx="7.5" cy="19" r=".9"/></g></svg>',
    review:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M19 8.5A7.75 7.75 0 1 0 19.6 15"/><path d="M19 4.5v4h-4"/><path d="m8.5 15.5l2.2-2.2l2 1.5l3-3"/></g></svg>',
    knowledge:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><circle cx="6.5" cy="12" r="2.1"/><circle cx="16.75" cy="6.4" r="2.1"/><circle cx="16.75" cy="17.6" r="2.1"/><path d="m8.35 10.95l6.55-3.5M8.35 13.05l6.55 3.5"/></g></svg>',
    // 中心主题向两侧放射:与 knowledge(三点关系图)拉开区分,两张卡片在选择器里是并排的
  },
  // 待办总览：对应原型中的「逾期 / 今日 / 本周」三个紫色概览符号。
  communityChat: {
    directMessage:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><circle cx="8" cy="9" r="3.5"/><path d="M2 20a6 6 0 0 1 12 0M14 4h5.5A2.5 2.5 0 0 1 22 6.5v4a2.5 2.5 0 0 1-2.5 2.5H18l-2.75 2.5V13H14"/></svg>',
    reply:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="m10 5-6 6 6 6M4 11h9a7 7 0 0 1 7 7v1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    defaultAvatar:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#615ced"/><circle cx="20" cy="15" r="7" fill="#fff"/><path d="M8.5 35c1.15-7.25 5-10.9 11.5-10.9S30.35 27.75 31.5 35" fill="#fff"/></svg>',
    poll: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v14H3.5V6A1.5 1.5 0 0 1 5 4.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8 4.5V2.75h8V4.5M7.5 10h9M7.5 14h6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="m15.2 15.2l1.25 1.25l2.35-2.55" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    readReceipt:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M3.5 12s3.1-5 8.5-5s8.5 5 8.5 5s-3.1 5-8.5 5s-8.5-5-8.5-5Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.15" stroke="currentColor" stroke-width="1.7"/><path d="m16.5 18.25l1.15 1.15l2.35-2.55" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    profileEdit:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="3.5" y="4" width="17" height="16" rx="2.4" stroke="currentColor" stroke-width="1.7"/><circle cx="8.4" cy="9" r="2.1" stroke="currentColor" stroke-width="1.6"/><path d="M5.8 15c.55-1.75 1.65-2.65 3.3-2.65c1.05 0 1.9.36 2.52 1.06M14.2 16.8l.55-2.5l3.55-3.55a1.45 1.45 0 0 1 2.05 2.05l-3.55 3.55l-2.6.45Z" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },
  message: {
    success:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.8" opacity=".45"/><path d="m8.25 12.15l2.35 2.35l5.15-5.25" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    error:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.8" opacity=".45"/><path d="m9 9l6 6m0-6l-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    warning:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="m12 3.75l9 16H3l9-16Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" opacity=".55"/><path d="M12 9v4.5M12 17v.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    info: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.8" opacity=".45"/><path d="M12 11v5M12 8v.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    loading:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M20 12a8 8 0 0 1-8 8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4 12a8 8 0 0 1 8-8" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".35"/></svg>',
  },
  growth: {
    showcaseCard: achievementGlyph('<path d="M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 15q2-4 5 0M10.5 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM15 10h4M15 14h3"/>'),
    claimedCheck: achievementGlyph('<path d="M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM8 12l2.7 2.8 5.5-5.5"/>'),
    rewardCoin: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true"><defs><linearGradient id="lncoin1" x2=".4" y2="1"><stop stop-color="#fff4a6"/><stop offset=".38" stop-color="#ffcf53"/><stop offset=".72" stop-color="#ed8d16"/><stop offset="1" stop-color="#be610a"/></linearGradient><linearGradient id="lncoin2" x2=".55" y2="1"><stop stop-color="#ffd047"/><stop offset=".5" stop-color="#fff3a6"/><stop offset=".51" stop-color="#ffe27c"/><stop offset="1" stop-color="#ffb62c"/></linearGradient></defs><circle cx="24" cy="25" r="20.7" fill="url(#lncoin1)" stroke="#e59421" stroke-width=".7"/><circle cx="24" cy="22.8" r="19.8" fill="url(#lncoin2)" stroke="#ffcf59" stroke-width="1.4"/><circle cx="24" cy="23" r="16" fill="url(#lncoin1)" stroke="#fff4b4" stroke-width="1.2"/><path d="M24 10.9 27.8 19 36 22.8 27.8 26.5 24 35 20.1 26.5 12 22.8 20.1 19Z" fill="#c47617"/><path d="M24 9.4 27.8 17.7 36 21.5 27.8 25.2 24 33.4 20.1 25.2 12 21.5 20.1 17.7Z" fill="#fff6b8"/></svg>',
    trophy: achievementGlyph('<path d="M8 3h8v6a4 4 0 0 1-8 0V3ZM8 5H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v5m-4 3h8m-6-3h4v3"/>'),
    medal: achievementGlyph('<path d="m6 3 3 6m9-6-3 6M6 3h4l2 4 2-4h4"/><circle cx="12" cy="14" r="5"/><path d="m10.5 14 1 1 2-2"/>'),
    guarantee: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="currentColor" d="M12 1.5c1.1 6.3 4.2 9.4 10.5 10.5C16.2 13.1 13.1 16.2 12 22.5 10.9 16.2 7.8 13.1 1.5 12 7.8 10.9 10.9 7.8 12 1.5Z"/></svg>',
    skip: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="m4 5 11 7L4 19V5ZM19 5v14" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    backpack: achievementGlyph('<path d="M8 8V6a4 4 0 0 1 8 0v2M5 8h14l2 13H3L5 8Z"/><path d="M8 8v3M16 8v3"/>'),
    lock: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="currentColor" d="M12 1a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V6a5 5 0 0 0-5-5zm3 8H9V6a3 3 0 0 1 6 0v3z"/></svg>',
    rank: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M6 20V11m6 9V4m6 16v-6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M3.5 20.5h17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    reward:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M4 10h16v10H4V10Zm-1-4h18v4H3V6Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 6v14M12 6C9.5 6 7.5 5 7.5 3.75C7.5 2.8 8.3 2 9.25 2C10.8 2 12 4.1 12 6Zm0 0c2.5 0 4.5-1 4.5-2.25c0-.95-.8-1.75-1.75-1.75C13.2 2 12 4.1 12 6Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    coin: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.8"/><path d="M14.75 8.75c-.65-.5-1.5-.75-2.55-.75c-1.45 0-2.45.7-2.45 1.75c0 2.75 5 1.15 5 4c0 1.3-1.1 2.25-2.8 2.25c-1.1 0-2.1-.35-2.95-1.05M12 6.5v11" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"/></svg>',
    ai: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="m13.25 2.5l-7 10h5l-.5 9l7-11h-5l.5-8Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    storage:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M12 3C7 3 3 4.35 3 6s4 3 9 3s9-1.35 9-3s-4-3-9-3Z" stroke="currentColor" stroke-width="1.7"/><path d="M3 6v6c0 1.65 4 3 9 3s9-1.35 9-3V6M3 12v6c0 1.65 4 3 9 3s9-1.35 9-3v-6" stroke="currentColor" stroke-width="1.7"/></svg>',
    checkin:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M6 3.5v3M18 3.5v3M4 8h16M5.5 5h13A1.5 1.5 0 0 1 20 6.5v13H4v-13A1.5 1.5 0 0 1 5.5 5Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="m8 14l2.2 2.2L16 10.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    create:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M5 19h4l10-10l-4-4L5 15v4Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="m13.5 6.5l4 4M4 21h16" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    action:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.7"/><path d="m8 12.25l2.6 2.6L16.5 9" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    organize:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M4 5h6v6H4V5Zm10 0h6v6h-6V5ZM4 15h6v4H4v-4Zm10 0h6v4h-6v-4Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
    level:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="m12 3l2.2 4.45l4.9.7l-3.55 3.45l.85 4.9L12 14.2L7.6 16.5l.85-4.9L4.9 8.15l4.9-.7L12 3Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8 20h8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    crown:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="m4 7l4.2 4L12 5l3.8 6L20 7l-1.5 11h-13L4 7Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 15h12" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    tenure:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M12 20v-7m0 0c0-3.5 2.1-5.6 6.25-6.25C18.1 10.8 16 12.9 12 13Zm0 2c0-2.9-1.75-4.65-5.25-5.25c.1 3.45 1.85 5.2 5.25 5.25Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.5 20h9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    // 连签天数：火焰轮廓，与「七日不辍」成就同一语义，单色跟随 currentColor。
    streak:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M12 21c-3.9 0-6.5-2.6-6.5-6.1c0-3.4 2.4-5.4 3.6-8.4c.4 1.9 1.4 3 2.6 3.6C11.5 7 12.6 4.6 14.6 3c-.2 3 1.7 4.6 2.9 6.6c.8 1.3 1 2.5 1 3.9c0 4.7-2.6 7.5-6.5 7.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 21c-1.7 0-2.75-1.15-2.75-2.6c0-1.6 1.3-2.4 2.1-3.9c.5 1 1.1 1.5 1.7 1.8c.55.3 1.7 1.05 1.7 2.25C14.75 19.9 13.6 21 12 21Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
    // 成就徽记：每个成就拥有独立图形，统一由 AchievementEmblem 组合成同一套徽章视觉。
    achievement: {
      rank_podium_streak: achievementGlyph('<path d="m2 20 6-10 3 5 4-8 7 13H2Zm9-5-2 5M12 3H6v4l3-1 3 1V3ZM6 3v10"/>'),
      public_resource_1: achievementGlyph('<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c-5 4-5 12 0 16M12 4c5 4 5 12 0 16"/>'),
      public_resource_10: achievementGlyph('<path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1v14M6 9h3M15 9h3"/>'),
      public_resource_50: achievementGlyph('<path d="M9 11h6v8H9zM8 11h8M10 8h4M12 8V4M7 21h10M5 7l-2-2M19 7l2-2"/><path d="M12 15v1"/>'),
      public_resource_200: achievementGlyph('<path d="M12 10v10M3 11c4-2 6-1 9 1 3-2 5-3 9-1v9c-4-2-6-1-9 1-3-2-5-3-9-1z"/><path d="M12 3c-5 4-3 7 0 6 3 1 5-2 0-6Z"/>'),
      public_resource_500: achievementGlyph('<path d="m9 21 1-12h4l1 12M8 21h8M9 9h6V5H9v4ZM12 2v3M3 5l3 2-3 2M21 5l-3 2 3 2M10 14h4M11 18h2"/>'),

      community_post_1: achievementGlyph('<path d="M5 4h14v13H9l-4 4V4Z"/><path d="M8 8h8M8 11h5"/>'),
      community_post_10: achievementGlyph(
        '<path d="M7 4h13v12h-4l-4 4v-4H7V4Z"/><path d="M4 7H2v13h5M10 8h7M10 11h4"/>',
      ),
      community_post_50: achievementGlyph(
        '<path d="M3 7c3-1.5 6-1.5 9 0c3-1.5 6-1.5 9 0v13c-3-1.5-6-1.5-9 0c-3-1.5-6-1.5-9 0V7ZM12 7v13"/><path d="m12 2l1 2l2.2.3l-1.6 1.5M6 11h3M15 11h3"/>',
      ),
      community_answer_1: achievementGlyph('<path d="M4 4h16v13h-6l-4 4v-4H4V4Z"/><path d="m8 10l2.5 2.5L16 7"/>'),

      streak_1: achievementGlyph(
        '<rect x="3.5" y="5.5" width="13.5" height="14" rx="3"/><path d="M7 3.5v4M13.5 3.5v4M3.5 9.5H17m-9 4l2 2l3.5-4"/><path d="m19.25 4l.55 1.45L21.25 6l-1.45.55L19.25 8l-.55-1.45L17.25 6l1.45-.55L19.25 4Z" fill="currentColor" stroke="none"/>',
      ),
      streak_7: achievementGlyph(
        '<path d="M12.25 3.25c.5 3-2.75 4.15-2.75 7.15c0 1.35.8 2.3 1.85 2.8c-.15-1.75.75-2.75 2.15-3.8c.1 1.7 2.25 2.55 2.25 5.15A4.75 4.75 0 0 1 11 19.3a4.75 4.75 0 0 1-4.75-4.75c0-4.75 4.65-6.25 6-11.3Z"/><path d="M5 21h14M5.5 5.5h.01M18.5 8h.01M18 15.5h.01"/>',
      ),
      streak_30: achievementGlyph(
        '<path d="M5 10.25h14v9.25H5zM8 4v3M16 4v3M5 8h14"/><path d="M12 11.5a3.25 3.25 0 1 0 3.25 3.25A2.8 2.8 0 0 1 12 11.5Z"/><path d="M3 4.5h.01M21 4.5h.01M12 2h.01"/>',
      ),
      streak_100: achievementGlyph(
        '<path d="M9 20h6l-1.1-10H10.1L9 20Z"/><path d="M10.5 10l.75-5h1.5l.75 5M7 20h10M6 7l2.25 1M18 7l-2.25 1M5 3.75l3 1.5M19 3.75l-3 1.5M12 13.25v3.5"/>',
      ),
      streak_365: achievementGlyph(
        '<circle cx="12" cy="12" r="3.25"/><path d="M12 2.75v2M12 19.25v2M2.75 12h2M19.25 12h2M5.45 5.45l1.4 1.4M17.15 17.15l1.4 1.4M18.55 5.45l-1.4 1.4M6.85 17.15l-1.4 1.4"/><path d="M4.25 15.5c1.55 3 4.35 4.75 7.75 4.75c4.55 0 8.25-3.7 8.25-8.25S16.55 3.75 12 3.75"/>',
      ),
      checkin_50: achievementGlyph(
        '<circle cx="12" cy="10.5" r="6.5"/><path d="m8.75 10.5l2.1 2.1l4.4-4.45M8.5 16l-1 5l4.5-2.25L16.5 21l-1-5"/>',
      ),
      checkin_100: achievementGlyph(
        '<path d="M6 6.5h12v12H6zM9 3.5v5M15 3.5v5M6 10h12"/><path d="m9.25 14l1.75 1.75l3.75-3.75M4 8H2.75v12.25H15"/><path d="m19.5 3l.45 1.2l1.2.45l-1.2.45l-.45 1.2l-.45-1.2l-1.2-.45l1.2-.45L19.5 3Z" fill="currentColor" stroke="none"/>',
      ),
      bookmark_10: achievementGlyph(
        '<path d="M7.5 3.5h9v17L12 17.25L7.5 20.5v-17Z"/><path d="m12 6.5l.75 1.55l1.7.25l-1.2 1.2l.3 1.7L12 10.4l-1.55.8l.3-1.7l-1.2-1.2l1.7-.25L12 6.5Z"/>',
      ),
      bookmark_20: achievementGlyph(
        '<path d="M7 3.5h9.5v17L11.75 17L7 20.5v-17Z"/><path d="M9.75 7h4M9.75 10h2.5"/><path d="m18.75 5l.45 1.2l1.2.45l-1.2.45l-.45 1.2l-.45-1.2l-1.2-.45l1.2-.45l.45-1.2Z" fill="currentColor" stroke="none"/>',
      ),
      bookmark_50: achievementGlyph(
        '<path d="M5 5h8v15.5l-4-3l-4 3V5Z"/><path d="M10 3.5h8v15.5l-4-3l-1 .75M8 8h2M8 11h2"/>',
      ),
      bookmark_200: achievementGlyph(
        '<path d="M4 19.5h16M5.5 5v11M9 7v9M12.5 4v12M16 6v10M19 4.75V16"/><path d="M12.5 4h3.5l-1.75 2l1.75 2h-3.5"/>',
      ),
      bookmark_500: achievementGlyph(
        '<path d="M3.5 6.5c3-1.5 5.85-1.5 8.5 0v12c-2.65-1.5-5.5-1.5-8.5 0v-12ZM20.5 6.5c-3-1.5-5.85-1.5-8.5 0v12c2.65-1.5 5.5-1.5 8.5 0v-12Z"/><path d="m17.75 2.75l.55 1.45l1.45.55l-1.45.55l-.55 1.45l-.55-1.45l-1.45-.55l1.45-.55l.55-1.45ZM6.5 10h2.75M14.75 10h2.75"/>',
      ),
      note_10: achievementGlyph(
        '<path d="M5.5 3.5h9l3 3v14h-12v-17Z"/><path d="M14.5 3.5v3h3M8.5 15.5l6-6l2 2l-6 6l-2.75.75l.75-2.75Z"/>',
      ),
      note_20: achievementGlyph(
        '<path d="M5 19.5c3.5-7.5 7.25-12 14-15c-.6 6.7-4.5 10.9-11.5 12.5L5 19.5Z"/><path d="M8 16c2.5-2.65 5.15-4.9 8-6.75M5 21h14"/>',
      ),
      note_30: achievementGlyph(
        '<path d="M4.5 18.5c3.25-1 5.75-3.25 7.5-6.75c1.75 3.5 4.25 5.75 7.5 6.75M6 20.5h12"/><path d="M12 3.5v8.25M8.75 7.5L12 3.5l3.25 4M7 14l-2-2m12 2l2-2"/>',
      ),
      note_50: achievementGlyph(
        '<path d="M3.5 5.5c2.85-1.35 5.7-1.35 8.5 0v14c-2.8-1.35-5.65-1.35-8.5 0v-14ZM20.5 5.5c-2.85-1.35-5.7-1.35-8.5 0v14c2.8-1.35 5.65-1.35 8.5 0v-14Z"/><path d="M6.5 9h2.75M6.5 12h2M14.75 9h2.75M14.75 12h2"/>',
      ),
      note_200: achievementGlyph(
        '<path d="m12 3l3.5 7.25L12 20l-3.5-9.75L12 3Z"/><circle cx="12" cy="11" r="1.4"/><path d="M12 12.5V17M5 5l1.5 1.5M19 5l-1.5 1.5M4 11h2M18 11h2"/>',
      ),
      note_500: achievementGlyph(
        '<path d="M5 8h14v11.5H5V8ZM7 5.5h10M9 3h6"/><path d="M9 12h6M9 15h4"/><path d="m12 4.5l1.1 1.15l1.6.2l-1.15 1.1l.3 1.55L12 7.75L10.15 8.5l.3-1.55l-1.15-1.1l1.6-.2L12 4.5Z"/>',
      ),
      file_5: achievementGlyph(
        '<path d="M6.5 18.5h11a3 3 0 0 0 .3-5.98A5.5 5.5 0 0 0 7.3 11a3.75 3.75 0 0 0-.8 7.5Z"/><path d="M9 11.5h6v7H9zM12 8.5v6M10 10.5l2-2l2 2"/>',
      ),
      file_10: achievementGlyph(
        '<path d="M8 5h5l3 3v9.5H8V5Z"/><path d="M13 5v3h3M6.25 18.5h10.5a3.25 3.25 0 0 0 .45-6.45A5.25 5.25 0 0 0 7 10.75a3.9 3.9 0 0 0-.75 7.75Z"/>',
      ),
      file_30: achievementGlyph(
        '<path d="M4 8h6l1.5 2H20v9.5H4V8Z"/><path d="M7 5h5l1.5 2H18v3M8 14h8M10 17h4"/><path d="m18.5 3l.45 1.2l1.2.45l-1.2.45l-.45 1.2l-.45-1.2l-1.2-.45l1.2-.45L18.5 3Z" fill="currentColor" stroke="none"/>',
      ),
      file_50: achievementGlyph(
        '<path d="M3.5 7h6l1.5 2h9.5v10.5h-17V7Z"/><path d="M6 4.5h6l1.5 2H19V9M7 13h10M7 16h7"/>',
      ),
      file_200: achievementGlyph('<path d="M4 5h16v4H4V5ZM5.5 9h13v10.5h-13V9Z"/><path d="M9 13h6M10.5 16h3M8 3h8"/>'),
      file_500: achievementGlyph(
        '<path d="M6.5 18.5h11a3.25 3.25 0 0 0 .35-6.45A5.75 5.75 0 0 0 6.5 10.5a4 4 0 0 0 0 8Z"/><path d="m12 8.5l2.75 2.75L12 15.5l-2.75-4.25L12 8.5ZM12 15.5v3M8 21h8"/>',
      ),
      todo_20: achievementGlyph(
        '<rect x="4" y="4" width="4" height="4" rx="1"/><rect x="4" y="10" width="4" height="4" rx="1"/><rect x="4" y="16" width="4" height="4" rx="1"/><path d="m4.75 5.75l1 1l2-2M11 6h9M11 12h7M11 18h5"/>',
      ),
      todo_100: achievementGlyph(
        '<path d="m4 6l2 2l3.5-4M4 12l2 2l3.5-4M4 18l2 2l3.5-4M12 6h8M12 12h8M12 18h8"/><path d="M18 3.5l2 2l-2 2"/>',
      ),
      todo_500: achievementGlyph(
        '<path d="M5 20V5h10l-2 3l2 3H5M8 15l2 2l4-4"/><path d="M18.5 5.5v10M16.5 13.5l2 2l2-2"/>',
      ),
      todo_1000: achievementGlyph(
        '<path d="M7 4h10v4.5c0 3.5-2 5.5-5 5.5s-5-2-5-5.5V4ZM9 20h6M12 14v6M7 6H4.5v2c0 2 1.2 3 3.2 3M17 6h2.5v2c0 2-1.2 3-3.2 3"/><path d="m9.5 8.5l1.6 1.6l3.4-3.35"/>',
      ),
      organize_20: achievementGlyph(
        '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/><path d="M7 10v4M17 10v4M10 7h4M10 17h4"/>',
      ),
      organize_100: achievementGlyph(
        '<path d="M4 4h16l-6 7v6l-4 3v-9L4 4Z"/><path d="M7 7h10M16 16h4M16 19h4M4 20h3"/>',
      ),
      organize_500: achievementGlyph(
        '<circle cx="12" cy="12" r="2.25"/><circle cx="5" cy="5" r="1.5"/><circle cx="19" cy="5" r="1.5"/><circle cx="5" cy="19" r="1.5"/><circle cx="19" cy="19" r="1.5"/><path d="m6.1 6.1l4.3 4.3m3.2 0l4.3-4.3m-7.5 7.5l-4.3 4.3m7.5-4.3l4.3 4.3"/>',
      ),
      organize_1000: achievementGlyph(
        '<path d="m12 3.5l4 4.25l-4 4.25l-4-4.25L12 3.5Zm0 8.5l4 4.25l-4 4.25l-4-4.25L12 12Z"/><path d="M3.5 12h4.25M16.25 12h4.25M5 7.75h3M16 7.75h3M5 16.25h3M16 16.25h3"/>',
      ),
      level_5: achievementGlyph(
        '<path d="M4 19h5v-5h5V9h6"/><path d="m17.5 3l1.1 2.2l2.4.35l-1.75 1.7l.4 2.4l-2.15-1.15l-2.15 1.15l.4-2.4L14 5.55l2.4-.35L17.5 3Z"/><path d="M4 15l3-3"/>',
      ),
      level_10: achievementGlyph(
        '<path d="M12 3l7 3v5c0 4.5-2.65 7.65-7 10c-4.35-2.35-7-5.5-7-10V6l7-3Z"/><path d="m12 7l1.25 2.55l2.8.4l-2 1.95l.45 2.75L12 13.35l-2.5 1.3l.45-2.75l-2-1.95l2.8-.4L12 7Z"/>',
      ),
      level_15: achievementGlyph(
        '<path d="M5 9l3 3l4-7l4 7l3-3l-1.5 9h-11L5 9ZM7 21h10"/><path d="M9 15h6M12 2.5v2M3.5 5l2 1M20.5 5l-2 1"/>',
      ),
      join_7: achievementGlyph(
        '<path d="M12 20v-8M12 12c0-3.5 2.15-5.65 6.5-6.5c-.2 4.2-2.35 6.35-6.5 6.5ZM12 15c0-2.9-1.8-4.7-5.5-5.5c.15 3.55 1.95 5.4 5.5 5.5ZM7 20h10"/><path d="M6 5h.01"/>',
      ),
      join_30: achievementGlyph(
        '<path d="M15.5 4.25a7.5 7.5 0 1 0 4.25 13.5A8.25 8.25 0 0 1 15.5 4.25Z"/><path d="M8 8.5c0 2.5 1.25 3.75 3.75 3.75C11.75 9.75 10.5 8.5 8 8.5ZM11.75 12.25v5M8.5 18h6.5"/><path d="m18.75 5l.45 1.15l1.15.45l-1.15.45l-.45 1.15l-.45-1.15l-1.15-.45l1.15-.45l.45-1.15Z" fill="currentColor" stroke="none"/>',
      ),
      join_100: achievementGlyph(
        '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5.25"/><circle cx="12" cy="12" r="2"/><path d="M12 3.5V1.75M12 22.25V20.5M3.5 12H1.75M22.25 12H20.5"/>',
      ),
      join_365: achievementGlyph(
        '<path d="M12 20v-9M12 11c-2.7-3.2-5.6-3.8-8.5-1.75C5.6 12.7 8.45 13.3 12 11Zm0 2c2.8-3.4 5.65-4.05 8.5-2c-2.05 3.5-4.9 4.15-8.5 2Z"/><path d="M7 20h10M8.5 16.5l-2 2M15.5 16.5l2 2"/><circle cx="12" cy="5" r="2.25"/><path d="M12 1.5V2M8.5 2.5l.5.5M15.5 2.5l-.5.5"/>',
      ),
      // 年度回望：日历页上一枚逆时针回望箭头。
      annual_review_2026: achievementGlyph(
        '<rect x="3.75" y="5" width="16.5" height="15" rx="2.5"/><path d="M3.75 9.5h16.5M8 3v3.5M16 3v3.5"/><path d="M9.35 13.1a3.25 3.25 0 1 1-.55 2.65"/><path d="M8.7 11.6l.65 1.5l1.6-.4"/>',
      ),
    },
  },
  // 空白图片
  nullImg:
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIwLjhlbSIgaGVpZ2h0PSIwLjhlbSIgdmlld0JveD0iMCAwIDIwIDIwIj48cGF0aCBmaWxsPSIjNWI1YjViIiBkPSJNMTAgMjBhMTAgMTAgMCAxIDEgMC0yMGExMCAxMCAwIDAgMSAwIDIwbTcuNzUtOGE4IDggMCAwIDAgMC00aC0zLjgyYTI5IDI5IDAgMCAxIDAgNHptLS44MiAyaC0zLjIyYTE0LjQgMTQuNCAwIDAgMS0uOTUgMy41MUE4LjAzIDguMDMgMCAwIDAgMTYuOTMgMTRtLTguODUtMmgzLjg0YTI0LjYgMjQuNiAwIDAgMCAwLTRIOC4wOGEyNC42IDI0LjYgMCAwIDAgMCA0bS4yNSAyYy40MSAyLjQgMS4xMyA0IDEuNjcgNHMxLjI2LTEuNiAxLjY3LTR6bS02LjA4LTJoMy44MmEyOSAyOSAwIDAgMSAwLTRIMi4yNWE4IDggMCAwIDAgMCA0bS44MiAyYTguMDMgOC4wMyAwIDAgMCA0LjE3IDMuNTFjLS40Mi0uOTYtLjc0LTIuMTYtLjk1LTMuNTF6bTEzLjg2LThhOC4wMyA4LjAzIDAgMCAwLTQuMTctMy41MWMuNDIuOTYuNzQgMi4xNi45NSAzLjUxem0tOC42IDBoMy4zNGMtLjQxLTIuNC0xLjEzLTQtMS42Ny00UzguNzQgMy42IDguMzMgNk0zLjA3IDZoMy4yMmMuMi0xLjM1LjUzLTIuNTUuOTUtMy41MUE4LjAzIDguMDMgMCAwIDAgMy4wNyA2Ii8+PC9zdmc+',
  language:
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPgoJPHBhdGggZD0iTTAgMGgyNHYyNEgweiIgZmlsbD0ibm9uZSIgLz4KCTxwYXRoIGZpbGw9Im5vbmUiIHN0cm9rZT0iY3VycmVudENvbG9yIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS13aWR0aD0iMiIgZD0iTTIgNWgxNE05IDJ2M200IDBxLTIgOC05IDExbTItN3EyIDQgNiA2bTEgN2w1LTExbDUgMTFtLTEuNC0zaC03LjIiIC8+Cjwvc3ZnPgo=',
  github:
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMTYgMTYiPgoJPHJlY3Qgd2lkdGg9IjE2IiBoZWlnaHQ9IjE2IiBmaWxsPSJub25lIiAvPgoJPHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBkPSJNOCAwQzMuNTggMCAwIDMuNTggMCA4YzAgMy41NCAyLjI5IDYuNTMgNS40NyA3LjU5Yy40LjA3LjU1LS4xNy41NS0uMzhjMC0uMTktLjAxLS44Mi0uMDEtMS40OWMtMi4wMS4zNy0yLjUzLS40OS0yLjY5LS45NGMtLjA5LS4yMy0uNDgtLjk0LS44Mi0xLjEzYy0uMjgtLjE1LS42OC0uNTItLjAxLS41M2MuNjMtLjAxIDEuMDguNTggMS4yMy44MmMuNzIgMS4yMSAxLjg3Ljg3IDIuMzMuNjZjLjA3LS41Mi4yOC0uODcuNTEtMS4wN2MtMS43OC0uMi0zLjY0LS44OS0zLjY0LTMuOTVjMC0uODcuMzEtMS41OS44Mi0yLjE1Yy0uMDgtLjItLjM2LTEuMDIuMDgtMi4xMmMwIDAgLjY3LS4yMSAyLjIuODJjLjY0LS4xOCAxLjMyLS4yNyAyLS4yN3MxLjM2LjA5IDIgLjI3YzEuNTMtMS4wNCAyLjItLjgyIDIuMi0uODJjLjQ0IDEuMS4xNiAxLjkyLjA4IDIuMTJjLjUxLjU2LjgyIDEuMjcuODIgMi4xNWMwIDMuMDctMS44NyAzLjc1LTMuNjUgMy45NWMuMjkuMjUuNTQuNzMuNTQgMS40OGMwIDEuMDctLjAxIDEuOTMtLjAxIDIuMmMwIC4yMS4xNS40Ni41NS4zOEE4LjAxIDguMDEgMCAwIDAgMTYgOGMwLTQuNDItMy41OC04LTgtOCIgLz4KPC9zdmc+',
  toolkit:
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgNDggNDgiPgoJPHBhdGggZD0iTTAgMGg0OHY0OEgweiIgZmlsbD0ibm9uZSIgLz4KCTxwYXRoIGZpbGw9ImN1cnJlbnRDb2xvciIgZmlsbC1ydWxlPSJldmVub2RkIiBkPSJNMjQgNi4wMDJjLTIuMTk1IDAtMy44OTMuMTM3LTUuMDYxLjI3OWMtLjY5My4wODMtMS4yOC41MjMtMS43NjcgMS42OWE4LjIgOC4yIDAgMCAwLS40NjQgMS41OUE4OSA4OSAwIDAgMSAyNCA5LjI3MmE4OSA4OSAwIDAgMSA3LjI5Mi4yOWE4LjIgOC4yIDAgMCAwLS40NjMtMS41OWMtLjQ4OS0xLjE2Ny0xLjA3NS0xLjYwNy0xLjc2Ny0xLjY5Yy0xLjE2OS0uMTQyLTIuODY3LS4yNzktNS4wNjItLjI3OW0tMTAuOTguMjM0Yy0uNTIyIDEuMjQ4LS44MDIgMi42MDUtLjkzNyAzLjg1Yy0yLjA0OC4zLTMuNzYyLjY0Ny01LjE0Mi45OGMtMy4zODQuODE1LTUuNjY4IDMuNjYyLTUuOTk3IDcuMDE2Yy0uMjMgMi4zNi0uNDQ0IDUuNjYtLjQ0NCA5LjgwM2MwIDQuNTUuMjU3IDguNTguNTEgMTEuNDQzYTcuMjQgNy4yNCAwIDAgMCA2LjY4NiA2LjYyYzMuNDUxLjI2NSA4Ljg4Ni41NSAxNi4zMDQuNTVzMTIuODUzLS4yODUgMTYuMzA0LS41NWE3LjI0IDcuMjQgMCAwIDAgNi42ODYtNi42MmMuMjUzLTIuODYzLjUxLTYuODk0LjUxLTExLjQ0NGMwLTQuMTQyLS4yMTMtNy40NDItLjQ0NC05LjgwM2MtLjMyOS0zLjM1NC0yLjYxMy02LjItNS45OTctNy4wMTZhNTggNTggMCAwIDAtNS4xNDItLjk4Yy0uMTM1LTEuMjQ1LS40MTUtMi42MDItLjkzNy0zLjg1Yy0uODMtMS45ODgtMi40NjUtNC4wNy01LjM3Ny00LjQyM2MtMS4zNDEtLjE2Mi0zLjIyLS4zMTEtNS42MDMtLjMxMXMtNC4yNjIuMTQ5LTUuNjAzLjMxMWMtMi45MTIuMzUzLTQuNTQ2IDIuNDM1LTUuMzc3IDQuNDIzTTI0IDEzLjI3MmMtNy41MyAwLTEyLjkwNC45MDctMTYuMTIyIDEuNjgzYy0xLjYyMi4zOS0yLjc4IDEuNzQ3LTIuOTUzIDMuNTE3QTg3IDg3IDAgMCAwIDQuNiAyMy4xNnExLjAzNy4wOTggMi42MjEuMjE1YzIuNTk2LjE4OSA2LjI3NC4zOTQgMTAuOTE1LjQ5NHEuMDIyLS40NjYuMDUyLS44NTRjLjE4Mi0yLjM4OCAyLjExNi0zLjkxNSA0LjI4OS0zLjk1NmE4MSA4MSAwIDAgMSAzLjA0NiAwYzIuMTczLjA0IDQuMTA3IDEuNTY4IDQuMjg5IDMuOTU2cS4wMy4zODkuMDUyLjg1NGM0LjY0LS4xIDguMzItLjMwNSAxMC45MTUtLjQ5NGExMzcgMTM3IDAgMCAwIDIuNjItLjIxNWE4NyA4NyAwIDAgMC0uMzI0LTQuNjg4Yy0uMTc0LTEuNzctMS4zMzEtMy4xMjYtMi45NTMtMy41MTdjLTMuMjE4LS43NzYtOC41OTEtMS42ODMtMTYuMTIyLTEuNjgzbS01Ljg3IDE0LjU5N3EuMDI0LjU0LjA1OC45OGMuMTgyIDIuMzg3IDIuMTE2IDMuOTE1IDQuMjg5IDMuOTU2YTgxIDgxIDAgMCAwIDMuMDQ2IDBjMi4xNzMtLjA0MSA0LjEwNy0xLjU2OSA0LjI4OS0zLjk1N3EuMDMzLS40NC4wNTgtLjk3OWM0Ljc1LS4xIDguNTI1LS4zMSAxMS4yLS41MDVxMS40MjYtLjEwNSAyLjQyOC0uMTk2bC4wMDIuNzE4YzAgNC40MDQtLjI1IDguMzE0LS40OTQgMTEuMDkxYy0uMTQ0IDEuNjI2LTEuMzkgMi44NTktMy4wMDkgMi45ODNjLTMuMzUuMjU4LTguNjgyLjU0LTE1Ljk5Ny41NHMtMTIuNjQ4LS4yODItMTUuOTk3LS41NGMtMS42Mi0uMTI0LTIuODY2LTEuMzU3LTMuMDA5LTIuOTgzYTEyOCAxMjggMCAwIDEtLjQ5Mi0xMS44MXExLjAwMi4wOTIgMi40MjkuMTk3YzIuNjc0LjE5NSA2LjQ0OS40MDQgMTEuMTk5LjUwNSIgY2xpcC1ydWxlPSJldmVub2RkIiAvPgo8L3N2Zz4K',
  common: {
    batchSelect:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3.5" width="7" height="7" rx="1.6"/><path d="m4.8 7 1.2 1.2 2.2-2.4M14 7h7"/><rect x="3" y="13.5" width="7" height="7" rx="1.6"/><path d="m4.8 17 1.2 1.2 2.2-2.4M14 17h7"/></svg>',
    close:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPjxyZWN0IHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgZmlsbD0ibm9uZSIvPjxwYXRoIGZpbGw9ImN1cnJlbnRDb2xvciIgZD0ibTEyIDEzLjRsLTQuOSA0LjlxLS4yNzUuMjc1LS43LjI3NXQtLjctLjI3NXQtLjI3NS0uN3QuMjc1LS43bDQuOS00LjlsLTQuOS00LjlxLS4yNzUtLjI3NS0uMjc1LS43dC4yNzUtLjd0LjctLjI3NXQuNy4yNzVsNC45IDQuOWw0LjktNC45cS4yNzUtLjI3NS43LS4yNzV0LjcuMjc1dC4yNzUuN3QtLjI3NS43TDEzLjQgMTJsNC45IDQuOXEuMjc1LjI3NS4yNzUuN3QtLjI3NS43dC0uNy4yNzV0LS43LS4yNzV6Ii8+PC9zdmc+',
    calendar:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><rect width="17" height="16" x="3.5" y="5" rx="2.25"/><path d="M7.5 3v4M16.5 3v4M3.5 9.25h17M7.5 13h.01M12 13h.01M16.5 13h.01M7.5 17h.01M12 17h.01"/></g></svg>',
    time: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/></g></svg>',
    stop: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor"/></svg>',
    add: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPjxyZWN0IHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgZmlsbD0ibm9uZSIvPjxwYXRoIGZpbGw9ImN1cnJlbnRDb2xvciIgZD0iTTE5IDNINWEyIDIgMCAwIDAtMiAydjE0YTIgMiAwIDAgMCAyIDJoMTRjMS4xIDAgMi0uOSAyLTJWNWMwLTEuMS0uOS0yLTItMm0wIDE2SDVWNWgxNHptLTgtMmgydi00aDR2LTJoLTRWN2gtMnY0SDd2Mmg0eiIvPjwvc3ZnPg==',
    plus: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.9" d="M12 5v14M5 12h14"/></svg>',
    folderOutline:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><path d="M3 7V5.5A1.5 1.5 0 0 1 4.5 4h5l2 3h8A1.5 1.5 0 0 1 21 8.5v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5V7Zm0 0h8.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    folder:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgNDggNDgiPjxyZWN0IHdpZHRoPSI0OCIgaGVpZ2h0PSI0OCIgZmlsbD0ibm9uZSIvPjxwYXRoIGZpbGw9IiNmZmEwMDAiIGQ9Ik00MCAxMkgyMmwtNC00SDhjLTIuMiAwLTQgMS44LTQgNHY4aDQwdi00YzAtMi4yLTEuOC00LTQtNCIvPjxwYXRoIGZpbGw9IiNmZmNhMjgiIGQ9Ik00MCAxMkg4Yy0yLjIgMC00IDEuOC00IDR2MjBjMCAyLjIgMS44IDQgNCA0aDMyYzIuMiAwIDQtMS44IDQtNFYxNmMwLTIuMi0xLjgtNC00LTQiLz48L3N2Zz4=',
    more: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPjxyZWN0IHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgZmlsbD0ibm9uZSIvPjxwYXRoIGZpbGw9ImN1cnJlbnRDb2xvciIgZD0iTTUgMTBjLTEuMSAwLTIgLjktMiAycy45IDIgMiAyczItLjkgMi0ycy0uOS0yLTItMm0xNCAwYy0xLjEgMC0yIC45LTIgMnMuOSAyIDIgMnMyLS45IDItMnMtLjktMi0yLTJtLTcgMGMtMS4xIDAtMiAuOS0yIDJzLjkgMiAyIDJzMi0uOSAyLTJzLS45LTItMi0yIi8+PC9zdmc+',
    magicWand:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48ZyBmaWxsPSJub25lIiBzdHJva2U9ImN1cnJlbnRDb2xvciIgc3Ryb2tlLXdpZHRoPSIxIj48cGF0aCBkPSJtMTQuNzUgMTIuNzQ2bC03IDcuMDA0YTIuNDc1IDIuNDc1IDAgMSAxLTMuNS0zLjVsNy4wMDItNy4wMDJhMi40NzQgMi40NzQgMCAwIDEgMy40OTkgMy40OThabS00LjcxNy0yLjIzbDMuNDUxIDMuNDUiLz48cGF0aCBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIGQ9Ik0xOCAxMy4yNXYzLjVNMTkuNzUgMTVoLTMuNU0xNyA0LjI1djMuNU0xOC43NSA2aC0zLjVNNyA1LjI1djMuNU04Ljc1IDdoLTMuNSIvPjwvZz48L3N2Zz4=',
    question:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNHB4IiBoZWlnaHQ9IjI0cHgiIHZpZXdCb3g9IjAgMCA2NCA2NCI+PGcgZmlsbD0iI2ZmNWE3OSI+PHBhdGggZD0iTTMwLjIgMi4xQzE4LjYgMi44IDEyLjUgOS40IDEyIDIxLjNoMTEuN2MuMS00LjEgMi41LTcuMiA2LjctNy43YzQuMi0uNCA4LjIuNiA5LjQgMy40YzEuMyAzLjEtMS42IDYuNy0zIDguMmMtMi42IDIuOC02LjggNC45LTkgNy45Yy0yLjEgMy0yLjUgNi45LTIuNyAxMS43aDEwLjNjLjEtMy4xLjMtNiAxLjctNy45YzIuMy0zLjEgNS43LTQuNSA4LjUtN2MyLjctMi4zIDUuNi01LjEgNi05LjVDNTMuMyA3LjUgNDIuNyAxLjMgMzAuMiAyLjEiLz48ZWxsaXBzZSBjeD0iMzAuNSIgY3k9IjU1LjYiIHJ4PSI2LjUiIHJ5PSI2LjQiLz48L2c+PC9zdmc+',
    important:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMTIgMTIiPgoJPHBhdGggZD0iTTAgMGgxMnYxMkgweiIgZmlsbD0ibm9uZSIgLz4KCTxwYXRoIGZpbGw9ImN1cnJlbnRDb2xvciIgZD0iTTQuMjgzIDIuOThhMS43MzUgMS43MzUgMCAxIDEgMy40MzQgMGwtLjU3NiA0LjAzYTEuMTUzIDEuMTUzIDAgMCAxLTIuMjgyIDB6TTcgMTBhMSAxIDAgMSAxLTIgMGExIDEgMCAwIDEgMiAwIiAvPgo8L3N2Zz4K',
  },

  // 右键/更多菜单通用图标：统一使用轻量线性轮廓，避免同类菜单图标有无不一。
  contextMenu: {
    pin: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M8 3.75h8l-1.35 5.1l2.6 2.6v1.8H6.75v-1.8l2.6-2.6L8 3.75Z"/><path d="M12 13.25v7M9.5 20.25h5"/></g></svg>',
    unpin:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M9 3.75h7l-1.2 4.55l2.45 2.45v1.8h-4.7M9.1 12.55H6.75v-1.8l1.65-1.65M12 15.5v4.75M9.5 20.25h5M4 4l16 16"/></g></svg>',
    archive:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M4 8.25h16v11.25H4V8.25Z"/><path d="M3.25 4.5h17.5v3.75H3.25V4.5ZM9 12h6"/></g></svg>',
    inbox:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M4 13.25h4.1l1.35 2.25h5.1l1.35-2.25H20v6H4v-6Z"/><path d="M12 3.75v7M9.25 8l2.75 2.75L14.75 8"/></g></svg>',
  },

  settings: {
    agent: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 3.5v5m7-5v5M6.5 8.5h11v3a5.5 5.5 0 0 1-11 0zm5.5 8.5v3.5M4.5 8.5h15"/></g></svg>',
    /** 外观与语言:半明半暗的圆,表达主题明暗切换 */
    appearance:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/></svg>',
    /** 内容与交互:带滑块的列表行,表达打开方式与视图偏好 */
    general:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.6"><path d="M5 7h14M5 12h14M5 17h14"/></g><g fill="currentColor"><circle cx="10" cy="7" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="8" cy="17" r="1.7"/></g></svg>',
    /** 账号与安全:盾牌(与 privacy 的「盾+勾」区分,这里是纯盾) */
    account:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6"/></svg>',
    shortcuts:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><rect width="19" height="13.5" x="2.5" y="5.25" rx="2.5"/><path d="M6.5 9h.01M10.15 9h.01M13.8 9h.01M17.45 9h.01M6.5 12.75h.01M10.15 12.75h.01M13.8 12.75h3.65M7.25 16.25h9.5"/></g></svg>',
    ai: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6"><circle cx="12" cy="12" r="3.5"/><path d="M12 3v2M12 19v2M5 12H3M21 12h-2M6 6l1.5 1.5M16.5 16.5L18 18M18 6l-1.5 1.5M7.5 16.5L6 18"/></g></svg>',
    privacy:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M12 3.25 19 6v5.1c0 4.45-2.85 7.45-7 9.65-4.15-2.2-7-5.2-7-9.65V6z"/><path d="M9 11.5l2 2 4-4"/></g></svg>',
    notification:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M18 9a6 6 0 0 0-12 0c0 6-2.5 8-2.5 8h17S18 15 18 9Z"/><path d="M14.25 20a2.5 2.5 0 0 1-4.5 0"/></g></svg>',
    notificationFilled:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 4.8-1.7 7-2.2 7.5A1 1 0 0 0 3.5 18h17a1 1 0 0 0 .7-1.5C20.7 16 19 13.8 19 9a7 7 0 0 0-7-7Zm-2.8 18a3 3 0 0 0 5.6 0Z"/></svg>',
    notificationReadAll:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="m5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"/></svg>',
    notificationMarkRead:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><g stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="m3 10 9 6 9-6"/></g></svg>',
    notificationMarkUnread:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><g stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></g></svg>',
  },
  todo: {
    priorityNormal: achievementGlyph('<path d="M6.5 9.5h11m-11 5h11"/>'),
    priorityHigh: achievementGlyph('<path d="m6.5 11 5.5-5 5.5 5m-11 7 5.5-5 5.5 5"/>'),
    drag: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="currentColor"><circle cx="8" cy="6" r="1.5"/><circle cx="16" cy="6" r="1.5"/><circle cx="8" cy="12" r="1.5"/><circle cx="16" cy="12" r="1.5"/><circle cx="8" cy="18" r="1.5"/><circle cx="16" cy="18" r="1.5"/></g></svg>',
    repeat:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M6.5 7.5h10a3.5 3.5 0 0 1 3.5 3.5v.5M7.5 16.5h10A3.5 3.5 0 0 0 21 13"/><path d="m6.5 4.5l-3 3l3 3M17.5 13.5l3 3l-3 3"/></g></svg>',
  },

  pwa: {
    install:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M12 7v7m0 0l-3-3m3 3l3-3M9 18h6"/></g></svg>',
    device:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><rect x="3" y="4" width="18" height="13" rx="2.5"/><path d="M8 21h8M12 17v4M8 9h8M12 6v6"/></g></svg>',
    ios: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><rect x="6.2" y="2.5" width="11.6" height="19" rx="3"/><path d="M10 5h4M11.2 18.8h1.6"/></g></svg>',
    android:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M6.5 9.2h11v8.3a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V9.2Z"/><path d="M8 9.2a4 4 0 0 1 8 0M9 5.5L7.7 3.7M15 5.5l1.3-1.8M9.3 12.5h.01M14.7 12.5h.01M9.5 19.5V22M14.5 19.5V22M6.5 11.5H4.8v5M17.5 11.5h1.7v5"/></g></svg>',
    desktop:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><rect x="2.8" y="3.8" width="18.4" height="13.2" rx="2.4"/><path d="M8.5 20.5h7M12 17v3.5"/></g></svg>',
    check:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="m5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"/></svg>',
    // iOS 的「共享」：方框加向上箭头，与分享节点图标不是同一个。
    iosShare: achievementGlyph('<path d="M8.5 9h-2v11.5h11V9h-2"/><path d="M12 14.5V3.2M8.6 6.4 12 3l3.4 3.4"/>'),
    // Chrome / Edge 地址栏里的安装图标。
    installDesktop: achievementGlyph(
      '<path d="M12.5 4H4.2v12h15.6v-3.5"/><path d="M9 20h6"/><path d="M17 3.2v6.6M14 7l3 3 3-3"/>',
    ),
  },

  // 登录页面图标
  login: {
    password:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNCIgaGVpZ2h0PSIxNCIgdmlld0JveD0iMCAwIDE0IDE0Ij48ZyBmaWxsPSJub25lIiBzdHJva2U9IiM0MTQ3ZDUiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLXdpZHRoPSIxIj48cGF0aCBkPSJNNS42MiA3LjM4TDExLjUgMS41bDIgMm0tNC4yNS4yNUwxMSA1LjUiLz48cGF0aCBkPSJNMy41IDEyLjVhMyAzIDAgMSAwIDAtNmEzIDMgMCAwIDAgMCA2Ii8+PC9nPjwvc3ZnPg==',
    email:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMiIgaGVpZ2h0PSIzMiIgdmlld0JveD0iMCAwIDMyIDMyIj48cGF0aCBmaWxsPSIjNDJhNWY1IiBkPSJNMjggNkg0YTIgMiAwIDAgMC0yIDJ2MTZhMiAyIDAgMCAwIDIgMmgyNGEyIDIgMCAwIDAgMi0yVjhhMiAyIDAgMCAwLTItMm0wIDZsLTEyIDZsLTEyLTZWOGwxMiA2bDEyLTZaIi8+PC9zdmc+',
    code: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48ZyBmaWxsPSJub25lIiBzdHJva2U9IiNjZThmMjciIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLXdpZHRoPSIxLjUiPjxwYXRoIGQ9Ik0xNSAyMS41YzEuMzk1IDAgMi4wOTIgMCAyLjY2Ny0uMTM4YTUgNSAwIDAgMCAzLjY5NS0zLjY5NWMuMTM4LS41NzUuMTM4LTEuMjcyLjEzOC0yLjY2N005IDIxLjVjLTEuMzk1IDAtMi4wOTIgMC0yLjY2Ny0uMTM4YTUgNSAwIDAgMS0zLjY5NS0zLjY5NUMyLjUgMTcuMDkyIDIuNSAxNi4zOTUgMi41IDE1TTkgMi41Yy0xLjM5NSAwLTIuMDkyIDAtMi42NjcuMTM4YTUgNSAwIDAgMC0zLjY5NSAzLjY5NUMyLjUgNi45MDggMi41IDcuNjA2IDIuNSA5TTE1IDIuNWMxLjM5NSAwIDIuMDkyIDAgMi42NjcuMTM4YTUgNSAwIDAgMSAzLjY5NSAzLjY5NWMuMTM4LjU3NS4xMzggMS4yNzMuMTM4IDIuNjY3bS02LjUuNWEzIDMgMCAxIDAtNiAwYTMgMyAwIDAgMCA2IDAiLz48cGF0aCBkPSJNMTcgMTcuNWE1IDUgMCAwIDAtMTAgMCIvPjwvZz48L3N2Zz4=',
  },

  // 导航栏图标
  extensionDemo: {
    panel: achievementGlyph('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M10 9v11"/>'),
    pointer: achievementGlyph('<path d="M9 3v2M3 9h2M5 5l1.4 1.4M14 5l-1 1M5 14l1-1M9 9l12 4-5 2 4 4-1 1-4-4-2 5z"/>'),
    enlarge: achievementGlyph('<path d="M4 9V4h5M4 4l6 6m10-1V4h-5m5 0-6 6M4 15v5h5m-5 0 6-6m10 1v5h-5m5 0-6-6"/>'),
    journal: achievementGlyph('<path d="M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14"/>'),
  },
  navigation: {
    browserExtension: achievementGlyph(
      '<path d="M9 3H5a2 2 0 0 0-2 2v4h2a3 3 0 0 1 0 6H3v4a2 2 0 0 0 2 2h4v-2a3 3 0 0 1 6 0v2h4a2 2 0 0 0 2-2v-4h-2a3 3 0 0 1 0-6h2V5a2 2 0 0 0-2-2h-4v2a3 3 0 0 1-6 0V3Z"/>',
    ),
    search:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPgoJPHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiBmaWxsPSJub25lIiAvPgoJPHBhdGggZmlsbD0ibm9uZSIgc3Ryb2tlPSJjdXJyZW50Q29sb3IiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLXdpZHRoPSIyIiBkPSJtMjAgMjBsLTQuMDUtNC4wNW0wIDBhNyA3IDAgMSAwLTkuOS05LjlhNyA3IDAgMCAwIDkuOSA5LjkiIC8+Cjwvc3ZnPg==',
    phone_search:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" fill-rule="evenodd"><path d="m12.593 23.258l-.011.002l-.071.035l-.02.004l-.014-.004l-.071-.035q-.016-.005-.024.005l-.004.01l-.017.428l.005.02l.01.013l.104.074l.015.004l.012-.004l.104-.074l.012-.016l.004-.017l-.017-.427q-.004-.016-.017-.018m.265-.113l-.013.002l-.185.093l-.01.01l-.003.011l.018.43l.005.012l.008.007l.201.093q.019.005.029-.008l.004-.014l-.034-.614q-.005-.018-.02-.022m-.715.002a.02.02 0 0 0-.027.006l-.006.014l-.034.614q.001.018.017.024l.015-.002l.201-.093l.01-.008l.004-.011l.017-.43l-.003-.012l-.01-.01z"/><path fill="currentColor" d="M10.5 2a8.5 8.5 0 1 0 5.262 15.176l3.652 3.652a1 1 0 0 0 1.414-1.414l-3.652-3.652A8.5 8.5 0 0 0 10.5 2M4 10.5a6.5 6.5 0 1 1 13 0a6.5 6.5 0 0 1-13 0"/></g></svg>',
    sun: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPgoJPHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiBmaWxsPSJub25lIiAvPgoJPHBhdGggZmlsbD0ibm9uZSIgc3Ryb2tlPSJjdXJyZW50Q29sb3IiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLXdpZHRoPSIyIiBkPSJNMTIgNFYybTAgMTh2Mk02LjQxNCA2LjQxNEw1IDVtMTIuNzI4IDEyLjcyOGwxLjQxNCAxLjQxNE00IDEySDJtMTggMGgybS00LjI3MS01LjU4NkwxOS4xNDMgNU02LjQxNSAxNy43MjhMNSAxOS4xNDJNMTIgMTdhNSA1IDAgMSAxIDAtMTBhNSA1IDAgMCAxIDAgMTAiIC8+Cjwvc3ZnPg==',
    moon: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgNDggNDgiPjxyZWN0IHdpZHRoPSI0OCIgaGVpZ2h0PSI0OCIgZmlsbD0ibm9uZSIvPjxwYXRoIGZpbGw9ImN1cnJlbnRDb2xvciIgZmlsbC1ydWxlPSJldmVub2RkIiBkPSJNMzEuNSAzLjVhMiAyIDAgMSAwLTQgMHYxaC0xYTIgMiAwIDEgMCAwIDRoMXYxYTIgMiAwIDEgMCA0IDB2LTFoMWEyIDIgMCAxIDAgMC00aC0xem0tMTMuMDE1IDguMjAzQzExLjEyMSAxMi45MDMgNS41IDE5LjI5NiA1LjUgMjdjMCA4LjU2IDYuOTQgMTUuNSAxNS41IDE1LjVjNS43MzMgMCAxMC43NDMtMy4xMTMgMTMuNDI1LTcuNzQ3cS0uODkzLjEwMS0xLjgxMi4xMDJjLTguNzczIDAtMTUuODg1LTcuMTEyLTE1Ljg4NS0xNS44ODRjMC0yLjYxNy42MzQtNS4wOSAxLjc1Ny03LjI2OG0xLjc4Ny00LjE5YTIuOTcgMi45NyAwIDAgMSAyLjgyMSAxLjc3MmEzLjA1IDMuMDUgMCAwIDEtLjI4NCAyLjk2NWExMS44IDExLjggMCAwIDAtMi4wOCA2LjcyYzAgNi41NjQgNS4zMiAxMS44ODUgMTEuODg0IDExLjg4NXExLjA2Ni0uMDAxIDIuMDgtLjE4MWMxLjEtLjE5NCAyLjMyNS4xMTIgMy4xOTcgMS4wMTFjLjk1NS45ODQgMS4yOTggMi41MTguNjM5IDMuODY4QzM1LjM2MyA0Mi4wMyAyOC43MDUgNDYuNSAyMSA0Ni41QzEwLjIzIDQ2LjUgMS41IDM3Ljc3IDEuNSAyN2MwLTEwLjUyNiA4LjMzOS0xOS4xMDMgMTguNzcyLTE5LjQ4N20xOC41MjcgMy40MjdjLS40MTItMS4yNTMtMi4xODYtMS4yNTMtMi41OTggMGwtMS42MTUgNC45MTJhLjM3LjM3IDAgMCAxLS4yMzQuMjM0TDI5LjQ0IDE3LjdjLTEuMjUzLjQxMi0xLjI1MyAyLjE4NiAwIDIuNTk4bDQuOTExIDEuNjE1YS4zNy4zNyAwIDAgMSAuMjM1LjIzNWwxLjYxNSA0LjkxYy40MTIgMS4yNTQgMi4xODYgMS4yNTQgMi41OTggMGwxLjYxNS00LjkxYS4zNy4zNyAwIDAgMSAuMjM0LS4yMzVMNDUuNTYgMjAuM2MxLjI1My0uNDEyIDEuMjUzLTIuMTg2IDAtMi41OThsLTQuOTEyLTEuNjE1YS4zNy4zNyAwIDAgMS0uMjM0LS4yMzR6IiBjbGlwLXJ1bGU9ImV2ZW5vZGQiLz48L3N2Zz4=',
    system:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPjxyZWN0IHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgZmlsbD0ibm9uZSIvPjxwYXRoIGZpbGw9Im5vbmUiIHN0cm9rZT0iY3VycmVudENvbG9yIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS13aWR0aD0iMS41IiBkPSJNOSAxNy4yNXYxLjAwN2EzIDMgMCAwIDEtLjg3OSAyLjEyMkw3LjUgMjFoOWwtLjYyMS0uNjIxQTMgMyAwIDAgMSAxNSAxOC4yNTdWMTcuMjVtNi0xMlYxNWEyLjI1IDIuMjUgMCAwIDEtMi4yNSAyLjI1SDUuMjVBMi4yNSAyLjI1IDAgMCAxIDMgMTVWNS4yNW0xOCAwQTIuMjUgMi4yNSAwIDAgMCAxOC43NSAzSDUuMjVBMi4yNSAyLjI1IDAgMCAwIDMgNS4yNW0xOCAwVjEyYTIuMjUgMi4yNSAwIDAgMS0yLjI1IDIuMjVINS4yNUEyLjI1IDIuMjUgMCAwIDEgMyAxMlY1LjI1Ii8+PC9zdmc+',
    user: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPgoJPHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiBmaWxsPSJub25lIiAvPgoJPGcgZmlsbD0ibm9uZSIgc3Ryb2tlPSJjdXJyZW50Q29sb3IiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLXdpZHRoPSIyIj4KCQk8Y2lyY2xlIGN4PSIxMiIgY3k9IjgiIHI9IjUiIC8+CgkJPHBhdGggZD0iTTIwIDIxYTggOCAwIDAgMC0xNiAwIiAvPgoJPC9nPgo8L3N2Zz4=',
    menu: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPgoJPHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiBmaWxsPSJub25lIiAvPgoJPHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBkPSJNMyAxOHYtMmgxOHYyem0wLTV2LTJoMTh2MnptMC01VjZoMTh2MnoiIC8+Cjwvc3ZnPg==',
    portal:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.8"><rect width="7" height="7" x="3" y="3" rx="2"/><rect width="7" height="7" x="14" y="3" rx="2"/><rect width="7" height="7" x="3" y="14" rx="2"/><rect width="7" height="7" x="14" y="14" rx="2"/></g></svg>',
    close:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPgoJPHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiBmaWxsPSJub25lIiAvPgoJPHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBkPSJtMTIgMTMuNGwtNC45IDQuOXEtLjI3NS4yNzUtLjcuMjc1dC0uNy0uMjc1dC0uMjc1LS43dC4yNzUtLjdsNC45LTQuOWwtNC45LTQuOXEtLjI3NS0uMjc1LS4yNzUtLjd0LjI3NS0uN3QuNy0uMjc1dC43LjI3NWw0LjkgNC45bDQuOS00LjlxLjI3NS0uMjc1LjctLjI3NXQuNy4yNzV0LjI3NS43dC0uMjc1LjdMMTMuNCAxMmw0LjkgNC45cS4yNzUuMjc1LjI3NS43dC0uMjc1Ljd0LS43LjI3NXQtLjctLjI3NXoiIC8+Cjwvc3ZnPg==',
    exit: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPgoJPHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiBmaWxsPSJub25lIiAvPgoJPHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBkPSJNNCAyMHEtLjgyNSAwLTEuNDEyLS41ODdUMiAxOHYtN2gydjdoMTZWNmgtOVY0aDlxLjgyNSAwIDEuNDEzLjU4OFQyMiA2djEycTAgLjgyNS0uNTg3IDEuNDEzVDIwIDIwem0xMy4wNzUtMy41bDEuNDI1LTEuNDI1TDE1LjQgMTJIMTh2LTJoLTZ2Nmgydi0yLjU3NXpNMiA5VjRoN3Y1em0xMCAzIiAvPgo8L3N2Zz4=',
    permissions:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgNDggNDgiPgoJPHJlY3Qgd2lkdGg9IjQ4IiBoZWlnaHQ9IjQ4IiBmaWxsPSJub25lIiAvPgoJPGcgZmlsbD0ibm9uZSIgc3Ryb2tlPSJjdXJyZW50Q29sb3IiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLXdpZHRoPSI0Ij4KCQk8cGF0aCBzdHJva2UtbGluZWpvaW49InJvdW5kIiBkPSJNMjAgMTBINmEyIDIgMCAwIDAtMiAydjI2YTIgMiAwIDAgMCAyIDJoMzZhMiAyIDAgMCAwIDItMnYtMi41IiAvPgoJCTxwYXRoIGQ9Ik0xMCAyM2g4bS04IDhoMjQiIC8+CgkJPGNpcmNsZSBjeD0iMzQiIGN5PSIxNiIgcj0iNiIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgLz4KCQk8cGF0aCBzdHJva2UtbGluZWpvaW49InJvdW5kIiBkPSJNNDQgMjguNDE5QzQyLjA0NyAyNC42MDIgMzggMjIgMzQgMjJzLTUuOTkzIDEuMTMzLTguMDUgMyIgLz4KCTwvZz4KPC9zdmc+',
  },

  // 知识工坊：与外链开发者工具 `toolkit` 分域，避免产品能力与开发者资源误用同一语义。
  toolbox: {
    // 加入项目：项目看板；放大镜留给「调研」类工具。
    joinProject: achievementGlyph(
      '<rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="M8 8v8M12 8v4.5M16 8v6.5"/>',
    ),
    // 图案绕中心缩小 10%，描边补偿缩放以保持原有粗细；外层尺寸仍由 SvgIcon 控制。
    home: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g transform="translate(1.2 1.2) scale(0.9)" fill="none" stroke="currentColor" stroke-width="1.888889" stroke-linecap="round" stroke-linejoin="round"><path d="m14.2 5.2 3.6-3.6a1.4 1.4 0 0 1 2 0l2.6 2.6a1.4 1.4 0 0 1 0 2L9.2 19.4l-5.3 1.3 1.3-5.3 5.6-5.6M16 3.4l4.6 4.6M5.2 15.4l4 4"/><path d="M7.8 10.8a5 5 0 0 1-5.7-6.5l3 3 2.8-2.8-3-3a5 5 0 0 1 6.5 5.7M14.7 13.7l6 6a1.5 1.5 0 0 1-2.1 2.1l-6-6"/></g></svg>',
    materialNote:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M6 3.25h8l4 4V20.5H6V3.25Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M14 3.25V7.5h4M9 12h6M9 15.5h4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="m19.2 12l.65 1.75L21.5 14.4l-1.65.65l-.65 1.75l-.65-1.75l-1.65-.65l1.65-.65l.65-1.75Z" fill="currentColor"/></svg>',
    research:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><circle cx="10.5" cy="10.5" r="6.25" stroke="currentColor" stroke-width="1.75"/><path d="m15.25 15.25l4.5 4.5M8 9h5M8 12h3.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/><path d="m18.5 3l.55 1.45L20.5 5l-1.45.55L18.5 7l-.55-1.45L16.5 5l1.45-.55L18.5 3Z" fill="currentColor"/></svg>',
    study:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="3.5" y="5" width="13" height="14" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M7 9h6M7 12h4M7 15h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M16.5 8.25h2A2.25 2.25 0 0 1 20.75 10.5v8.25M18.5 3.25v3M17 4.75h3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    conceptMap:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="3" y="9.25" width="6" height="5.5" rx="1.5" stroke="currentColor" stroke-width="1.7"/><rect x="15" y="3" width="6" height="5.5" rx="1.5" stroke="currentColor" stroke-width="1.7"/><rect x="15" y="15.5" width="6" height="5.5" rx="1.5" stroke="currentColor" stroke-width="1.7"/><path d="M9 12h2.25A1.75 1.75 0 0 0 13 10.25v-2.5A1.75 1.75 0 0 1 14.75 6H15M9 12h2.25A1.75 1.75 0 0 1 13 13.75v2.5A1.75 1.75 0 0 0 14.75 18H15" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    actionPlan:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="4" y="3" width="16" height="18" rx="2.25" stroke="currentColor" stroke-width="1.7"/><path d="m7.5 8.5l1.25 1.25l2-2.25M12.75 8.75h3.75m-9 5.75l1.25 1.25l2-2.25m2 1.25h3.75" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    audit:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M5 3.5h10l4 4V12" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 3.5v4h4M12 20.5H5V3.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 9h5M8 12.5h3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="16.25" cy="16.25" r="3.25" stroke="currentColor" stroke-width="1.7"/><path d="m18.65 18.65l2.1 2.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    pdf: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M6 2.75h8l4 4v14.5H6V2.75Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M14 2.75V7h4M8.5 16.5v-5h1.6a1.6 1.6 0 0 1 0 3.2H8.5m5.2 1.8v-5h1.2c1.7 0 2.6.9 2.6 2.5s-.9 2.5-2.6 2.5h-1.2Z" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    image:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="3.25" y="4" width="17.5" height="16" rx="2.5" stroke="currentColor" stroke-width="1.7"/><circle cx="8.25" cy="9" r="1.45" stroke="currentColor" stroke-width="1.6"/><path d="m4.5 17l4.1-4.15a1.8 1.8 0 0 1 2.55 0l2 2l1.45-1.45a1.8 1.8 0 0 1 2.55 0L20 16.25" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    imageToPdf:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="3.25" y="4" width="10.5" height="9.5" rx="2" stroke="currentColor" stroke-width="1.7"/><circle cx="6.75" cy="7.5" r="1" fill="currentColor"/><path d="m4.5 11l2.4-2.4a1.2 1.2 0 0 1 1.7 0l3.9 3.9M9 18h2.75m0 0l-2-2m2 2l-2 2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 7h3l2.75 2.75V20H15V7Zm3 0v3h2.75" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
    pdfToImages:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M4 3.25h8l3.5 3.5V14H4V3.25Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 3.25V7h3.5M7 10h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M12.25 10.5h7.5v10.25h-7.5V10.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="15" cy="13.5" r=".85" fill="currentColor"/><path d="m13.25 18.75l1.9-2a1 1 0 0 1 1.45 0l2.15 2.15" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    markdown:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M5 3.25h10l4 4V20.5H5V3.25Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M15 3.25V7.5h4M8 15v-4l2 2l2-2v4m2-2.25L16 15l2-2.25M16 11v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    table:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="3.25" y="4" width="17.5" height="16" rx="2.25" stroke="currentColor" stroke-width="1.7"/><path d="M3.25 9h17.5M9 4v16m6-11v11M3.25 14.5h17.5" stroke="currentColor" stroke-width="1.7"/></svg>',
    comparison:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><rect x="3.5" y="4" width="7" height="16" rx="2" stroke="currentColor" stroke-width="1.7"/><rect x="13.5" y="4" width="7" height="16" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M6.5 9h1M6.5 13h1M16.5 9h1M16.5 13h1M10.5 17h3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    ocr: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M8 3.5H4.5V7M16 3.5h3.5V7M8 20.5H4.5V17M16 20.5h3.5V17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.5 9h9M7.5 12h9M7.5 15h6" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"/></svg>',
    local:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M12 3l7 3v5c0 4.4-2.75 7.4-7 9.75C7.75 18.4 5 15.4 5 11V6l7-3Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="m8.75 12l2.1 2.1l4.4-4.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    coin: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.75" stroke="currentColor" stroke-width="1.7"/><path d="M15 8.75c-.75-.5-1.7-.75-2.8-.75c-1.5 0-2.55.7-2.55 1.75c0 2.75 5.1 1.15 5.1 4c0 1.35-1.15 2.25-2.9 2.25c-1.15 0-2.15-.35-3-1.05M12 6.5v11" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"/></svg>',
    upload:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M12 16V4m0 0L7.75 8.25M12 4l4.25 4.25M4 15.5v3.25A2.25 2.25 0 0 0 6.25 21h11.5A2.25 2.25 0 0 0 20 18.75V15.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    download:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M12 4v12m0 0l-4.25-4.25M12 16l4.25-4.25M4 19.5h16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    copy: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.7"><rect width="11" height="12" x="9" y="8" rx="2"/><path d="M15 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></g></svg>',
    swap: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M4 8h14m0 0l-3-3m3 3l-3 3M20 16H6m0 0l3-3m-3 3l3 3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    rotate:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M20 11a8 8 0 1 0-2.35 5.65" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M20 5v6h-6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    delete:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M4 6.5h16M9 3.5h6l.75 3H8.25l.75-3ZM6.5 6.5l.75 14h9.5l.75-14M10 10.5v6M14 10.5v6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    task: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.7"/><path d="M12 7.5V12l3 2M8.5 3.75L7 2.25M15.5 3.75 17 2.25" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    arrow:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M5 12h14m0 0l-5-5m5 5l-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    back: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="m15 5l-7 7l7 7" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    locate:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="6.5" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  },

  support: {
    server:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M4 2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm0 11h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2Z"/><path d="M6 6.5h6M6 17.5h6" stroke="white" stroke-width="1.5" stroke-linecap="round"/></svg>',
    backup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M6 20a5 5 0 0 1-1-9.9A7 7 0 0 1 18.6 8a6 6 0 0 1-.6 12H6Z"/><path d="M12 17v-6m-2 2 2-2 2 2" fill="none" stroke="white" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    security:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="m12 1 10 4v6c0 5-4 9-10 12C6 20 2 16 2 11V5l10-4Z"/><path d="m7 11 3 3 7-7" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    development:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><rect x="2" y="13" width="5" height="9" rx="2"/><rect x="9.5" y="7" width="5" height="15" rx="2"/><rect x="17" y="1" width="5" height="21" rx="2"/></svg>',

    coffee: achievementGlyph(
      '<path d="M4 4h12v8a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V4Z"/><path d="M16 5h2a3 3 0 0 1 0 6h-2M3 20h16"/>',
    ),
    autumn: achievementGlyph(
      '<path d="M20 3c-1 8-1 15-9 16C3 20 2 12 6 8c3-3 8-2 14-5Z"/><path d="M4 21 15 10M9 16v-5M9 16h5"/>',
    ),
    heart:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M12 20.25S4 15.7 4 9.5A4.25 4.25 0 0 1 12 7.55A4.25 4.25 0 0 1 20 9.5c0 6.2-8 10.75-8 10.75Z" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M17.5 3.75v3M16 5.25h3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    store:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M4 9.5V20h16V9.5M5 4h14l2 5.5a3 3 0 0 1-5 2.2a3 3 0 0 1-4 0a3 3 0 0 1-4 0a3 3 0 0 1-5-2.2L5 4Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 20v-5h6v5" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  },

  userCenter: {
    // 个人中心导航统一采用 24px 线性图标。菜单项会共用固定图标槽位，
    // 不能再混用实心图标、带 LOG 小字图标和不同画布占比的旧资源。
    menu: {
      growth:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M6 4.25h12v3.5a6 6 0 0 1-12 0v-3.5Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 6H3.75v1.75A3.75 3.75 0 0 0 7.5 11.5M18 6h2.25v1.75a3.75 3.75 0 0 1-3.75 3.75M12 13.75v4M8.5 20h7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      settings:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.7"/><path d="M12 3.25v2M12 18.75v2M20.75 12h-2M5.25 12h-2M18.2 5.8l-1.42 1.42M7.22 16.78 5.8 18.2M18.2 18.2l-1.42-1.42M7.22 7.22 5.8 5.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="12" r="7" stroke="currentColor" stroke-width="1.7"/></svg>',
      coBuild:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M8.25 15.2A6.25 6.25 0 1 1 15.75 15.2c-.95.7-1.5 1.55-1.5 2.55h-4.5c0-1-.55-1.85-1.5-2.55Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.75 20.25h4.5M12 2V.75M4.95 4.95 3.7 3.7M19.05 4.95 20.3 3.7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
      feedback:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M5.5 4.25h13A2.25 2.25 0 0 1 20.75 6.5v8.25A2.25 2.25 0 0 1 18.5 17h-7l-4.75 3v-3H5.5a2.25 2.25 0 0 1-2.25-2.25V6.5A2.25 2.25 0 0 1 5.5 4.25Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 10.5h.01M12 10.5h.01M16 10.5h.01" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
      help: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.75" stroke="currentColor" stroke-width="1.7"/><path d="M9.6 9.25a2.55 2.55 0 0 1 4.9 1c0 1.85-2.5 2.15-2.5 4M12 17.5v.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
      trash:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M3.5 6.75h17M8.5 3.75h7l.75 3H7.75l.75-3ZM6.25 6.75l.8 13h9.9l.8-13M9.5 10.25v6M14.5 10.25v6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      logout:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M10.25 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20h4.75M14.5 7.5 19 12l-4.5 4.5M8.5 12H19" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    },
    growth:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="currentColor" d="M18 2H6v2H2v4a4 4 0 0 0 4 4h.29A6 6 0 0 0 11 17.9V20H7v2h10v-2h-4v-2.1a6 6 0 0 0 4.71-5.9H18a4 4 0 0 0 4-4V4h-4zM6 10a2 2 0 0 1-2-2V6h2zm14-2a2 2 0 0 1-2 2V6h2z"/></svg>',
    settingsGear:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="currentColor" d="M19.14 12.94a7.5 7.5 0 0 0 0-1.88l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.61-.22l-2.39.96a7 7 0 0 0-1.62-.94l-.36-2.54A.5.5 0 0 0 13.9 2h-3.8a.5.5 0 0 0-.5.42l-.36 2.54a7 7 0 0 0-1.62.94l-2.39-.96a.5.5 0 0 0-.61.22L2.7 8.84a.5.5 0 0 0 .12.64l2.03 1.58a7.5 7.5 0 0 0 0 1.88L2.82 14.5a.5.5 0 0 0-.12.64l1.92 3.32a.5.5 0 0 0 .61.22l2.39-.96q.75.6 1.62.94l.36 2.54a.5.5 0 0 0 .5.42h3.8a.5.5 0 0 0 .5-.42l.36-2.54a7 7 0 0 0 1.62-.94l2.39.96a.5.5 0 0 0 .61-.22l1.92-3.32a.5.5 0 0 0-.12-.64zM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7"/></svg>',
    info: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMTYgMTYiPgoJPHJlY3Qgd2lkdGg9IjE2IiBoZWlnaHQ9IjE2IiBmaWxsPSJub25lIiAvPgoJPHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBkPSJNMTUgM3YxMEgxVjN6bTEtMUgwdjEyaDE2eiIgLz4KCTxwYXRoIGZpbGw9ImN1cnJlbnRDb2xvciIgZD0iTTggNWg2djFIOHptMCAyaDZ2MUg4em0wIDJoM3YxSDh6TTUuNCA3SDV2LS4xYy42LS4yIDEtLjggMS0xLjRDNiA0LjcgNS4zIDQgNC41IDRTMyA0LjcgMyA1LjVjMCAuNy40IDEuMiAxIDEuNFY3aC0uNEMyLjcgNyAyIDcuNyAyIDguNlYxMWg1VjguNkM3IDcuNyA2LjMgNyA1LjQgNyIgLz4KPC9zdmc+',
    log: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgNTEyIDUxMiI+Cgk8cmVjdCB3aWR0aD0iNTEyIiBoZWlnaHQ9IjUxMiIgZmlsbD0ibm9uZSIgLz4KCTxwYXRoIGZpbGw9ImN1cnJlbnRDb2xvciIgZmlsbC1ydWxlPSJldmVub2RkIiBkPSJNMzIxLjkyMyA0Mi42NjdIODcuMjU2djIzNC42NjdoNDIuNjY3di0xOTJoMTc0LjI5M2w4MS43MDcgODEuNzA2djExMC4yOTRoNDIuNjY2di0xMjh6TTg1LjU3MyA0NDhWMzIwLjAyOGgyOC44MXYxMDUuMzk0aDU1VjQ0OHptMTUzLjE3LTEzMC4yM3EzMC4xNjUgMCA0Ni4yNCAxOS4xNDZxMTUuNDQ0IDE4LjMzNCAxNS40NDMgNDcuMTQzcTAgMzEuNTE5LTE4LjI0MyA1MC4xMjRxLTE1LjcxNCAxNi4wNzUtNDMuNDQgMTYuMDc1cS0zMC4xNjUgMC00Ni4yNC0xOS4xNDZxLTE1LjQ0My0xOC4zMzQtMTUuNDQzLTQ3Ljg2NnEwLTMwLjg4NyAxOC4yNDMtNDkuNDkxcTE1LjgwNC0xNS45ODUgNDMuNDQtMTUuOTg1bS0uMDkgMjIuNTc4cS0xNS42MjQgMC0yNC4xMTQgMTMuMDA1cS03LjY3NiAxMS43NC03LjY3NiAzMC4xNjRxMCAyMS4zMTUgOS4xMjEgMzMuMDU1cTguNTggMTEuMTA4IDIyLjc1OSAxMS4xMDhxMTUuNTM0IDAgMjQuMjA0LTEzLjA5NXE3LjY3Ni0xMS41NiA3LjY3Ni0zMC41MjZxMC0yMC44NjItOS4xMjEtMzIuNjAzcS04LjU4LTExLjEwOC0yMi44NS0xMS4xMDhtMTkwLjgzIDM2LjAzNXY2NS4yOTVxLTExLjAxOCAzLjcwNC0xNS41MzQgNC44NzdxLTEzLjk5OCAzLjcwMy0zMC4wNzQgMy43MDNxLTMxLjYxIDAtNDguMTM2LTE1Ljg5NXEtMTguMzM0LTE3LjUyLTE4LjMzNC00OC44NTlxMC0zNi4wMzUgMjIuNzU5LTU0LjM2OHExNi41MjctMTMuMzY1IDQ0LjYxNC0xMy4zNjZxMjQuMDI0IDAgNDQuNzA1IDguNzZsLTkuODQ0IDIyLjQ4OHEtOS43NTQtNC44NzYtMTcuMDctNi44MTlxLTcuMzE1LTEuOTQxLTE2LjA3NS0xLjk0MXEtMjAuOTUyIDAtMzAuODg3IDEzLjYzN3EtOC4zOTkgMTEuNTU5LTguMzk5IDMwLjQzNXEwIDIyLjY2OSAxMi42NDQgMzQuMTM4cTEwLjExNSA5LjIxMiAyNS4xMDcgOS4yMTJxOC43NiAwIDE2LjYxNy0yLjk4di0yNS43NEgzNzkuNTR2LTIyLjU3N3oiIC8+Cjwvc3ZnPg==',
    home: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPgoJPHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiBmaWxsPSJub25lIiAvPgoJPHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBkPSJNMTEuMzM2IDIuMjUzYTEgMSAwIDAgMSAxLjMyOCAwbDkgOGExIDEgMCAwIDEtMS4zMjggMS40OTRMMjAgMTEuNDVWMTlhMiAyIDAgMCAxLTIgMkg2YTIgMiAwIDAgMS0yLTJ2LTcuNTVsLS4zMzYuMjk3YTEgMSAwIDAgMS0xLjMyOC0xLjQ5NHpNNiA5LjY3VjE5aDN2LTVhMSAxIDAgMCAxIDEtMWg0YTEgMSAwIDAgMSAxIDF2NWgzVjkuNjcxbC02LTUuMzMzek0xMyAxOXYtNGgtMnY0eiIgLz4KPC9zdmc+',
    operationLog:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI1MTIiIGhlaWdodD0iNTEyIiB2aWV3Qm94PSIwIDAgNTEyIDUxMiI+PHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBkPSJNNDU5LjE1IDI2OS43NWExMzMuMTk3IDEzMy4xOTcgMCAwIDEtNTUuODYyIDE3OS45NzVsLTQyLjc4MiAyMi41NDFsLTEwLjUyIDUuNTMzYTcxLjI4IDcxLjI4IDAgMCAxLTYyLjk2NiAxLjY4NWwtMTY3LjA3Ny03MS4zOGwxNS43MzMtNDYuNjc2bDk5LjM2MyAxOS4xOTRsLTUxLjQ1OC05Ny43OGwtODIuODQzLTE1Ny40MTFsNDAuMzU3LTIxLjIzMmw4Mi44NDQgMTU3LjQ1N2wxOS45MzQtMTAuNDg1bC0zNi41MjEtNjkuNDQ1bDQwLjMzNS0yMS4yMmwzNi41MiA2OS40NDVsMTkuOTM1LTEwLjQ4NWwtMjguMi01My41OThsNDAuMzU4LTIxLjIzMmwyOC4yIDUzLjU5OGwxOS45NDUtMTAuNTc2bC0xOS4zNTQtMzYuODg2bDQwLjM0Ni0yMS4xNzRsMTkuMzU0IDM2Ljg4NWw1NC4zNDggMTAzLjMwMXpNNzMuMjY4IDE0Ni42NzRhNjAuMDMgNjAuMDMgMCAwIDEgNDIuMzYxLTEwMi40NTlhNjAuMDk4IDYwLjA5OCAwIDAgMSA1Ni41OCA4MC4xNjlsMTAuNTg4IDIwLjAxM0E3OC4yOSA3OC4yOSAwIDAgMCAxMTUuNzA4IDI2YTc4LjIzMyA3OC4yMzMgMCAwIDAtNS42MzUgMTU2LjI2Mkw5OS40MjggMTYyLjAyYTU5LjcgNTkuNyAwIDAgMS0yNi4xNi0xNS4zNDYiLz48L3N2Zz4=',
    sql: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPgoJPHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiBmaWxsPSJub25lIiAvPgoJPGcgZmlsbD0ibm9uZSIgc3Ryb2tlPSJjdXJyZW50Q29sb3IiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLXdpZHRoPSIxLjUiIGNvbG9yPSJjdXJyZW50Q29sb3IiPgoJCTxwYXRoIGQ9Ik0yLjUgMTJjMC00LjQ3OCAwLTYuNzE4IDEuMzkxLTguMTA5UzcuNTIxIDIuNSAxMiAyLjVjNC40NzggMCA2LjcxOCAwIDguMTA5IDEuMzkxUzIxLjUgNy41MjEgMjEuNSAxMmMwIDQuNDc4IDAgNi43MTgtMS4zOTEgOC4xMDlTMTYuNDc5IDIxLjUgMTIgMjEuNWMtNC40NzggMC02LjcxOCAwLTguMTA5LTEuMzkxUzIuNSAxNi40NzkgMi41IDEyIiAvPgoJCTxwYXRoIGQ9Ik04LjQxNSAxMEExLjUgMS41IDAgMSAwIDcgMTJhMS41IDEuNSAwIDEgMS0xLjQxNSAybTYuOTE1IDFhMS41IDEuNSAwIDAgMS0xLjUtMS41di0zYTEuNSAxLjUgMCAwIDEgMyAwdjNhMS41IDEuNSAwIDAgMS0xLjUgMS41bTAgMGwxLjUgMS41TTE2LjUgOXY0YzAgLjk0MyAwIDEuNDE0LjI5MyAxLjcwN1MxNy41NTcgMTUgMTguNSAxNSIgLz4KCTwvZz4KPC9zdmc+',
    workbenches:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48cGF0aCBmaWxsPSJjdXJyZW50Q29sb3IiIGQ9Ik0xMCAyaDRhMiAyIDAgMCAxIDIgMnYyaDRhMiAyIDAgMCAxIDIgMnYxMWEyIDIgMCAwIDEtMiAySDRhMiAyIDAgMCAxLTItMlY4YzAtMS4xMS44OS0yIDItMmg0VjRjMC0xLjExLjg5LTIgMi0ybTQgNFY0aC00djJ6Ii8+PC9zdmc+',
  },

  opinion: {
    bug: achievementGlyph(
      '<path d="M10.3 4.3 3.1 17a2 2 0 0 0 1.7 3h14.4a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0ZM12 9v4M12 16.5h.01"/>',
    ),
    send: achievementGlyph('<path d="M20.5 3.5 10 14M20.5 3.5 14 20.5 10 14l-6.5-4 17-6.5Z"/>'),
  },

  coBuild: {
    board:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="currentColor" d="M9 21h6v-1.5H9zm3-19a7 7 0 0 0-4.3 12.52c.8.62 1.3 1.38 1.3 2.23V18h6v-1.25c0-.85.5-1.61 1.3-2.23A7 7 0 0 0 12 2m3.08 11.34C13.98 14.2 13.5 15.3 13.5 16.5h-3c0-1.2-.48-2.3-1.58-3.16A5.5 5.5 0 1 1 15.08 13.34"/></svg>',
    voteOutline: achievementGlyph(
      '<path d="M8 10H4v10h4M8 10l5-7c2 0 3 2 2 5l-.4 2H20a1 1 0 0 1 1 1.3l-2 8A1 1 0 0 1 18 20H8V10Z"/>',
    ),
    // 暂不考虑、未公开等没有继续推进的状态。
    stopped: achievementGlyph('<path d="M6 12h12"/>'),
    vote: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="currentColor" d="M9 21H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h4zm2 0V9.74l3.12-6.24c.23-.46.8-.65 1.27-.42a3.5 3.5 0 0 1 1.84 4.08L16.7 9H20a2 2 0 0 1 1.94 2.49l-2 8A2 2 0 0 1 18 21z"/></svg>',
    official:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="currentColor" d="m12 2l2.09 4.26L18.8 7l-3.4 3.31l.8 4.69L12 12.77L7.8 15l.8-4.69L5.2 7l4.71-.74zm-7 9.5l2 1.06V20l5-2l5 2v-7.44l2-1.06V23l-7-2.8L5 23z"/></svg>',
  },

  filterPanel: {
    list: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPjxyZWN0IHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgZmlsbD0ibm9uZSIvPjxwYXRoIGZpbGw9Im5vbmUiIHN0cm9rZT0iY3VycmVudENvbG9yIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS13aWR0aD0iMiIgZD0iTTkgNmgxMU05IDEyaDExTTkgMThoMTFNNSA2di4wMU01IDEydi4wMU01IDE4di4wMSIvPjwvc3ZnPg==',
    check:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPgoJPHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiBmaWxsPSJub25lIiAvPgoJPHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBkPSJtOS41NSAxOGwtNS43LTUuN2wxLjQyNS0xLjQyNUw5LjU1IDE1LjE1bDkuMTc1LTkuMTc1TDIwLjE1IDcuNHoiIC8+Cjwvc3ZnPg==',
    noTag:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M4 5.75A1.75 1.75 0 0 1 5.75 4h5.1l8.65 8.65a2.25 2.25 0 0 1 0 3.18l-3.67 3.67a2.25 2.25 0 0 1-3.18 0L4 10.85v-5.1Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" opacity=".62"/><circle cx="8" cy="8" r="1.25" stroke="currentColor" stroke-width="1.7"/><path d="M3.6 3.6l16.8 16.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  },
  infrastructure: {
    overview:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></g></svg>',
    diagnostics:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5h16M4 12h5m6 0h5M4 18.5h9"/><circle cx="12" cy="12" r="3"/><path d="m14.2 14.2 2.3 2.3"/><path d="M7 3v5M17 9.5v5M10 16v5"/></g></svg>',
    server:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3.5" width="18" height="7" rx="2"/><rect x="3" y="13.5" width="18" height="7" rx="2"/><path d="M7 7h.01M7 17h.01M11 7h6M11 17h6"/></g></svg>',
    cpu: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2.5v3M15 2.5v3M9 18.5v3M15 18.5v3M2.5 9h3M2.5 15h3M18.5 9h3M18.5 15h3"/></g></svg>',
    memory:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 10v4M11 10v4M15 10v4M19 10v4M6 4v3M10 4v3M14 4v3M18 4v3M6 17v3M10 17v3M14 17v3M18 17v3"/></g></svg>',
    disk: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h14l2 5v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9z"/><path d="M3 9h18M7 15h.01M11 15h6"/></g></svg>',
    network:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 8.5 3.5 12 7 15.5M17 8.5l3.5 3.5-3.5 3.5M4 12h7M20 12h-7M9 4l3-2 3 2M12 2v7M9 20l3 2 3-2M12 22v-7"/></g></svg>',
    service:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4.5 7v10L12 21l7.5-4V7z"/><path d="m4.5 7 7.5 4 7.5-4M12 11v10"/></g></svg>',
    security:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.8 20 6v5.8c0 4.6-3.2 7.8-8 9.4-4.8-1.6-8-4.8-8-9.4V6z"/><path d="m8.5 12 2.2 2.2 4.8-5"/></g></svg>',
    storage:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v7c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12v7c0 1.7 3.6 3 8 3s8-1.3 8-3v-7"/></g></svg>',
    events:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2M7 4.5 4.5 7"/></g></svg>',
    logs: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3.5h10l4 4v13H5z"/><path d="M15 3.5v4h4M8.5 12h7M8.5 16h7"/></g></svg>',
    refresh:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M18.4 9A7 7 0 0 0 6.2 6.8L4 9m16 6-2.2 2.2A7 7 0 0 1 5.6 15"/></g></svg>',
    copy: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.7"><rect width="11" height="12" x="9" y="8" rx="2"/><path d="M15 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></g></svg>',
    export:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M5 15.5v3A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5v-3"/></g></svg>',
    restart:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6v5h-5"/><path d="M18.7 9A7.5 7.5 0 1 0 19 15"/></g></svg>',
  },
  user_admin:
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+Cgk8ZyBmaWxsPSJub25lIiBzdHJva2U9ImN1cnJlbnRDb2xvciIgc3Ryb2tlLXdpZHRoPSIxLjUiPgoJCTxwYXRoIHN0cm9rZS1saW5lam9pbj0icm91bmQiIGQ9Ik0xNS42OCAxNC41ODdjMy40OSAwIDYuMzItMi44MTggNi4zMi02LjI5NFMxOS4xNyAyIDE1LjY4IDJTOS4zNjMgNC44MTggOS4zNjMgOC4yOTNjMCAxLjYxLjczNCAyLjc4MS43MzQgMi43ODFsLTcuNjQyIDcuNjFjLS4zNDMuMzQyLS44MjMgMS4yMyAwIDIuMDVsLjg4Mi44NzhjLjM0My4yOTMgMS4yMDUuNzAzIDEuOTEgMGwxLjAzLTEuMDI0YzEuMDI4IDEuMDI0IDIuMjA0LjQzOSAyLjY0NS0uMTQ3Yy43MzQtMS4wMjQtLjE0Ny0yLjA0OS0uMTQ3LTIuMDQ5bC4yOTQtLjI5M2MxLjQxIDEuNDA2IDIuNjQ1LjU4NiAzLjA4NiAwYy43MzUtMS4wMjQgMC0yLjA0OSAwLTIuMDQ5Yy0uMjk0LS41ODUtLjg4Mi0uNTg1LS4xNDctMS4zMTdsLjg4Mi0uODc4Yy43MDUuNTg1IDIuMTU1LjczMiAyLjc5Mi43MzJaIiAvPgoJCTxwYXRoIGQ9Ik0xNy44ODUgOC4yOTRhMi4yIDIuMiAwIDAgMS0yLjIwNCAyLjE5NWEyLjIgMi4yIDAgMCAxLTIuMjA0LTIuMTk1YTIuMiAyLjIgMCAwIDEgMi4yMDQtMi4xOTZhMi4yIDIuMiAwIDAgMSAyLjIwNCAyLjE5NloiIC8+Cgk8L2c+Cjwvc3ZnPg==',
  card_edit:
    '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 21h18M12.222 5.828L15.05 3L20 7.95l-2.828 2.828m-4.95-4.95l-5.607 5.607a1 1 0 0 0-.293.707v4.536h4.536a1 1 0 0 0 .707-.293l5.607-5.607m-4.95-4.95l4.95 4.95"/></svg>',
  noteMath: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M19 4H5l7 8-7 8h14M19 4v3M19 20v-3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  // 笔记里的 mermaid 图表(思维导图/流程图…):一个根节点分出两个子节点，与脑图的语义一致
  noteDiagram:
    '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><rect x="2.75" y="9.75" width="6" height="4.5" rx="1.5"/><rect x="15.25" y="3.75" width="6" height="4.5" rx="1.5"/><rect x="15.25" y="15.75" width="6" height="4.5" rx="1.5"/><path d="M8.75 12h2.75a1.5 1.5 0 0 0 1.5-1.5V7.5A1.5 1.5 0 0 1 14.5 6h.75M8.75 12h2.75a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 0 1.5 1.5h.75"/></g></svg>',
  manage_categoryBtn_tag:
    '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M4.5 7.2V5.8A2.8 2.8 0 0 1 7.3 3h4.4c.74 0 1.45.29 1.98.82l5.5 5.5a2.8 2.8 0 0 1 0 3.96l-4.9 4.9a2.8 2.8 0 0 1-3.96 0l-5.5-5.5A2.8 2.8 0 0 1 4 10.7V9.9"/><path d="M8.2 7.8h.01M8.2 7.8a1.25 1.25 0 1 0 0 .01"/><path d="M13.25 7.55h2.9M12 10.4h5.35M10.75 13.25h4.45"/></g></svg>',
  manage_categoryBtn_bookmark:
    '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M7.25 4.25h9.5A2.25 2.25 0 0 1 19 6.5v13.1a.85.85 0 0 1-1.31.71L12 16.65l-5.69 3.66A.85.85 0 0 1 5 19.6V6.5a2.25 2.25 0 0 1 2.25-2.25Z"/><path d="M8.7 8.15h6.6M8.7 11.15h4.4"/><path d="M15.25 4.25v5.1l-1.65-1.05-1.6 1.05v-5.1"/></g></svg>',
  table_edit:
    '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><g stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.75 19.25h3.4L18.6 8.8a2.15 2.15 0 0 0 0-3.05l-.35-.35a2.15 2.15 0 0 0-3.05 0L4.75 15.85v3.4Z"/><path d="m13.8 6.8 3.4 3.4M13.25 19.25h6"/></g></svg>',
  table_delete:
    '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M4.5 7.25h15M9.25 4.25h5.5l.75 3H8.5l.75-3ZM7 7.25l.7 12h8.6l.7-12M9.75 10.5v5.75M14.25 10.5v5.75" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  table_sort_up:
    '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 10 6" fill="none"><path d="M1 5l4-4l4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  table_sort_down:
    '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 10 6" fill="none"><path d="M1 1l4 4l4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  help_document:
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPgoJPHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiBmaWxsPSJub25lIiAvPgoJPHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBkPSJNMTUuNzUgMTNhLjc1Ljc1IDAgMCAwLS43NS0uNzVIOWEuNzUuNzUgMCAwIDAgMCAxLjVoNmEuNzUuNzUgMCAwIDAgLjc1LS43NW0wIDRhLjc1Ljc1IDAgMCAwLS43NS0uNzVIOWEuNzUuNzUgMCAwIDAgMCAxLjVoNmEuNzUuNzUgMCAwIDAgLjc1LS43NSIgLz4KCTxwYXRoIGZpbGw9ImN1cnJlbnRDb2xvciIgZmlsbC1ydWxlPSJldmVub2RkIiBkPSJNNyAyLjI1QTIuNzUgMi43NSAwIDAgMCA0LjI1IDV2MTRBMi43NSAyLjc1IDAgMCAwIDcgMjEuNzVoMTBBMi43NSAyLjc1IDAgMCAwIDE5Ljc1IDE5VjcuOTY4YzAtLjM4MS0uMTI0LS43NTEtLjM1NC0xLjA1NWwtMi45OTgtMy45NjhhMS43NSAxLjc1IDAgMCAwLTEuMzk2LS42OTV6TTUuNzUgNWMwLS42OS41Ni0xLjI1IDEuMjUtMS4yNWg3LjI1djQuMzk3YzAgLjQxNC4zMzYuNzUuNzUuNzVoMy4yNVYxOWMwIC42OS0uNTYgMS4yNS0xLjI1IDEuMjVIN2MtLjY5IDAtMS4yNS0uNTYtMS4yNS0xLjI1eiIgY2xpcC1ydWxlPSJldmVub2RkIiAvPgo8L3N2Zz4=',
  file_upload:
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+Cgk8ZyBmaWxsPSJub25lIj4KCQk8cGF0aCBkPSJtMTIuNTkzIDIzLjI1OGwtLjAxMS4wMDJsLS4wNzEuMDM1bC0uMDIuMDA0bC0uMDE0LS4wMDRsLS4wNzEtLjAzNXEtLjAxNi0uMDA1LS4wMjQuMDA1bC0uMDA0LjAxbC0uMDE3LjQyOGwuMDA1LjAybC4wMS4wMTNsLjEwNC4wNzRsLjAxNS4wMDRsLjAxMi0uMDA0bC4xMDQtLjA3NGwuMDEyLS4wMTZsLjAwNC0uMDE3bC0uMDE3LS40MjdxLS4wMDQtLjAxNi0uMDE3LS4wMThtLjI2NS0uMTEzbC0uMDEzLjAwMmwtLjE4NS4wOTNsLS4wMS4wMWwtLjAwMy4wMTFsLjAxOC40M2wuMDA1LjAxMmwuMDA4LjAwN2wuMjAxLjA5M3EuMDE5LjAwNS4wMjktLjAwOGwuMDA0LS4wMTRsLS4wMzQtLjYxNHEtLjAwNS0uMDE4LS4wMi0uMDIybS0uNzE1LjAwMmEuMDIuMDIgMCAwIDAtLjAyNy4wMDZsLS4wMDYuMDE0bC0uMDM0LjYxNHEuMDAxLjAxOC4wMTcuMDI0bC4wMTUtLjAwMmwuMjAxLS4wOTNsLjAxLS4wMDhsLjAwNC0uMDExbC4wMTctLjQzbC0uMDAzLS4wMTJsLS4wMS0uMDF6IiAvPgoJCTxwYXRoIGZpbGw9ImN1cnJlbnRDb2xvciIgZD0iTTggOXYySDV2OWgxNHYtOWgtM1Y5aDNhMiAyIDAgMCAxIDIgMnY5YTIgMiAwIDAgMS0yIDJINWEyIDIgMCAwIDEtMi0ydi05YTIgMiAwIDAgMSAyLTJ6bTQuODg0LTYuNTMxbDMuMzU5IDMuMzU4YTEgMSAwIDEgMS0xLjQxNSAxLjQxNUwxMyA1LjQxM1YxNWExIDEgMCAxIDEtMiAwVjUuNDEzTDkuMTcyIDcuMjQyYTEgMSAwIDEgMS0xLjQxNS0xLjQxNWwzLjM2LTMuMzU4YTEuMjUgMS4yNSAwIDAgMSAxLjc2NyAwIiAvPgoJPC9nPgo8L3N2Zz4=',
  theme:
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI1MTIiIGhlaWdodD0iNTEyIiB2aWV3Qm94PSIwIDAgMjQgMjQiPjxnIGZpbGw9Im5vbmUiPjxwYXRoIGZpbGw9ImN1cnJlbnRDb2xvciIgZD0iTTIuNzUgMTJBOS4yNSA5LjI1IDAgMCAwIDEyIDIxLjI1VjIuNzVBOS4yNSA5LjI1IDAgMCAwIDIuNzUgMTIiLz48cGF0aCBzdHJva2U9ImN1cnJlbnRDb2xvciIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2Utd2lkdGg9IjEuNSIgZD0iTTEyIDIxLjI1YTkuMjUgOS4yNSAwIDAgMCAwLTE4LjVtMCAxOC41YTkuMjUgOS4yNSAwIDAgMSAwLTE4LjVtMCAxOC41VjIuNzUiLz48L2c+PC9zdmc+',
  arrow_left:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  arrow_right:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
  storage:
    'data:image/svg+xml;base64,PHN2ZyB0PSIxNzcyNzc4MTU2OTQxIiBjbGFzcz0iaWNvbiIgdmlld0JveD0iMCAwIDEwMjQgMTAyNCIgdmVyc2lvbj0iMS4xIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHAtaWQ9Ijc2MzMyIiB3aWR0aD0iMjAwIiBoZWlnaHQ9IjIwMCI+PHBhdGggZD0iTTU1OC40OTYgNDcxLjEzNmMtMjUuNjk2IDExLjg0LTY3LjMyOCAxMS44NC05Mi45OTIgMEwxMTUuMjY0IDMwOS41MDRjLTI1LjY2NC0xMS44NzItMjUuNjY0LTMxLjA0IDAtNDIuOTQ0bDM1MC4yNC0xNjEuNjY0YzI1LjY5Ni0xMS44NzIgNjcuMzI4LTExLjg3MiA5Mi45OTIgMEw5MDguNzM2IDI2Ni41NmMyNS42NjQgMTEuOTA0IDI1LjY2NCAzMS4wNzIgMCA0Mi45NDRsLTM1MC4yNCAxNjEuNjMyeiIgZmlsbD0iI0ZGRURFQiIgcC1pZD0iNzYzMzMiPjwvcGF0aD48cGF0aCBkPSJNNTEyIDUxMmMtMjIuMDggMC00My4zNi00LjE5Mi01OS45MDQtMTEuODA4TDEwMS44NTYgMzM4LjU2QzY3LjcxMiAzMjIuNzUyIDY0IDI5Ny45ODQgNjQgMjg4LjA2NGMwLTkuOTIgMy42OC0zNC42ODggMzcuNzkyLTUwLjUyOEw0NTIuMDk2IDc1Ljg0YzMzLjAyNC0xNS4yNjQgODYuNzUyLTE1LjI5NiAxMTkuODQgMC4wMzJsMzUwLjI0IDE2MS42MzJDOTU2LjMyIDI1My4zNzYgOTYwIDI3OC4xNDQgOTYwIDI4OC4wNjRjMCA5LjkyLTMuNzEyIDM0LjY4OC0zNy44MjQgNTAuNDY0bC0zNTAuMjcyIDE2MS42NjRDNTU1LjM2IDUwNy44MDggNTM0LjA4IDUxMiA1MTIgNTEyek0xNDUuMDg4IDI4OC4wMzJsMzMzLjgyNCAxNTQuMDE2YzE2LjEyOCA3LjQyNCA1MC4wNDggNy40MjQgNjYuMjA4IDBsMzMzLjc5Mi0xNTQuMDE2LTMzMy44MjQtMTU0LjA0OGMtMTYuMTYtNy40ODgtNTAuMDQ4LTcuNDU2LTY2LjE3Ni0wLjAzMkwxNDUuMDg4IDI4OC4wMzJ6TTUxMiA3NDcuMDRjLTIwLjk5MiAwLTQxLjk4NC0zLjg3Mi01OC42ODgtMTEuNjhMMTEyLjY3MiA1NzYuMTkybDI3LjEwNC01OC4wMTYgMzQwLjU0NCAxNTkuMTY4YzE2LjI4OCA3LjU4NCA0Ny4xMDQgNy41NTIgNjMuMzkyIDBsMzQwLjUxMi0xNTkuMTY4IDI3LjEwNCA1OC4wMTYtMzQwLjU0NCAxNTkuMTY4Yy0xNi43NjggNy43NzYtMzcuNzkyIDExLjY4LTU4Ljc4NCAxMS42OHoiIGZpbGw9IiNFRjhENDgiIHAtaWQ9Ijc2MzM0Ij48L3BhdGg+PHBhdGggZD0iTTUxMiA5NTkuOTY4Yy0yMC45OTIgMC00Mi4wMTYtMy45MDQtNTguNzUyLTExLjcxMkwxMTIuNjcyIDc4OS4xMmwyNy4xMDQtNTguMDE2TDQ4MC4zMiA4OTAuMjRjMTYuMjU2IDcuNjE2IDQ3LjA3MiA3LjYxNiA2My4zNiAwbDM0MC41NDQtMTU5LjEzNiAyNy4xMDQgNTguMDE2LTM0MC41NDQgMTU5LjEzNmMtMTYuNzY4IDcuODA4LTM3Ljc5MiAxMS43MTItNTguNzg0IDExLjcxMnoiIGZpbGw9IiNFRjhENDgiIHAtaWQ9Ijc2MzM1Ij48L3BhdGg+PHBhdGggZD0iTTEyNi4yMDggNTQ3LjJtLTY0IDBhNjQgNjQgMCAxIDAgMTI4IDAgNjQgNjQgMCAxIDAtMTI4IDBaIiBmaWxsPSIjRUY4RDQ4IiBwLWlkPSI3NjMzNiI+PC9wYXRoPjxwYXRoIGQ9Ik0xMjYuMjA4IDc2MC4xMjhtLTY0IDBhNjQgNjQgMCAxIDAgMTI4IDAgNjQgNjQgMCAxIDAtMTI4IDBaIiBmaWxsPSIjRUY4RDQ4IiBwLWlkPSI3NjMzNyI+PC9wYXRoPjxwYXRoIGQ9Ik04OTcuNzkyIDU0Ny4ybS02NCAwYTY0IDY0IDAgMSAwIDEyOCAwIDY0IDY0IDAgMSAwLTEyOCAwWiIgZmlsbD0iI0VGOEQ0OCIgcC1pZD0iNzYzMzgiPjwvcGF0aD48cGF0aCBkPSJNODk3Ljc5MiA3NjAuMTI4bS02NCAwYTY0IDY0IDAgMSAwIDEyOCAwIDY0IDY0IDAgMSAwLTEyOCAwWiIgZmlsbD0iI0VGOEQ0OCIgcC1pZD0iNzYzMzkiPjwvcGF0aD48L3N2Zz4=',
  noteDetail: {
    template:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M5.25 3.5h7.4l3.6 3.6v13.65H5.25V3.5Z"/><path d="M12.65 3.5v3.6h3.6M8.5 11h4.75M8.5 14.25h4.75M8.5 17.5h3.35"/><path d="m18.2 2.6l.66 1.74l1.74.66l-1.74.66l-.66 1.74l-.66-1.74l-1.74-.66l1.74-.66l.66-1.74Z"/></g></svg>',
    history:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M5.3 8.2A8 8 0 1 1 4.5 12"/><path d="M5.3 4.4v3.8h3.8M12 8v4l2.7 1.65"/></g></svg>',
    back: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPgoJPHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiBmaWxsPSJub25lIiAvPgoJPGcgZmlsbD0ibm9uZSI+CgkJPHBhdGggZD0iTTI0IDB2MjRIMFYwek0xMi41OTMgMjMuMjU4bC0uMDExLjAwMmwtLjA3MS4wMzVsLS4wMi4wMDRsLS4wMTQtLjAwNGwtLjA3MS0uMDM1cS0uMDE2LS4wMDUtLjAyNC4wMDVsLS4wMDQuMDFsLS4wMTcuNDI4bC4wMDUuMDJsLjAxLjAxM2wuMTA0LjA3NGwuMDE1LjAwNGwuMDEyLS4wMDRsLjEwNC0uMDc0bC4wMTItLjAxNmwuMDA0LS4wMTdsLS4wMTctLjQyN3EtLjAwNC0uMDE2LS4wMTctLjAxOG0uMjY1LS4xMTNsLS4wMTMuMDAybC0uMTg1LjA5M2wtLjAxLjAxbC0uMDAzLjAxMWwuMDE4LjQzbC4wMDUuMDEybC4wMDguMDA3bC4yMDEuMDkzcS4wMTkuMDA1LjAyOS0uMDA4bC4wMDQtLjAxNGwtLjAzNC0uNjE0cS0uMDA1LS4wMTktLjAyLS4wMjJtLS43MTUuMDAyYS4wMi4wMiAwIDAgMC0uMDI3LjAwNmwtLjAwNi4wMTRsLS4wMzQuNjE0cS4wMDEuMDE4LjAxNy4wMjRsLjAxNS0uMDAybC4yMDEtLjA5M2wuMDEtLjAwOGwuMDA0LS4wMTFsLjAxNy0uNDNsLS4wMDMtLjAxMmwtLjAxLS4wMXoiIC8+CgkJPHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBkPSJNMy42MzYgMTEuMjkzYTEgMSAwIDAgMCAwIDEuNDE0bDUuNjU3IDUuNjU3YTEgMSAwIDAgMCAxLjQxNC0xLjQxNEw2Ljc1NyAxM0gyMGExIDEgMCAxIDAgMC0ySDYuNzU3bDMuOTUtMy45NWExIDEgMCAwIDAtMS40MTQtMS40MTR6IiAvPgoJPC9nPgo8L3N2Zz4=',
    delete:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgNDggNDgiPgoJPHJlY3Qgd2lkdGg9IjQ4IiBoZWlnaHQ9IjQ4IiBmaWxsPSJub25lIiAvPgoJPHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBkPSJNMjAgMTAuNXYuNWg4di0uNWE0IDQgMCAwIDAtOCAwbS0yLjUuNXYtLjVhNi41IDYuNSAwIDEgMSAxMyAwdi41aDExLjI1YTEuMjUgMS4yNSAwIDEgMSAwIDIuNWgtMi45MTdsLTIgMjMuODU2QTcuMjUgNy4yNSAwIDAgMSAyOS42MDggNDRIMTguMzkyYTcuMjUgNy4yNSAwIDAgMS03LjIyNC02LjY0NGwtMi0yMy44NTZINi4yNWExLjI1IDEuMjUgMCAxIDEgMC0yLjV6bS0zLjg0MSAyNi4xNDdhNC43NSA0Ljc1IDAgMCAwIDQuNzMzIDQuMzUzaDExLjIxNmE0Ljc1IDQuNzUgMCAwIDAgNC43MzQtNC4zNTNMMzYuMzI0IDEzLjVIMTEuNjc2ek0yMS41IDIwLjI1YTEuMjUgMS4yNSAwIDEgMC0yLjUgMHYxNC41YTEuMjUgMS4yNSAwIDEgMCAyLjUgMHpNMjcuNzUgMTljLjY5IDAgMS4yNS41NiAxLjI1IDEuMjV2MTQuNWExLjI1IDEuMjUgMCAxIDEtMi41IDB2LTE0LjVjMC0uNjkuNTYtMS4yNSAxLjI1LTEuMjUiIC8+Cjwvc3ZnPg==',
    catalogue:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPgoJPHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiBmaWxsPSJub25lIiAvPgoJPGcgZmlsbD0ibm9uZSIgc3Ryb2tlPSJjdXJyZW50Q29sb3IiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLXdpZHRoPSIxLjUiIGNvbG9yPSJjdXJyZW50Q29sb3IiPgoJCTxwYXRoIGQ9Ik0yIDEyLjRjMC0zLjAxNyAwLTQuNTI1Ljk0Ni01LjQ2M0MzLjg5MyA2IDUuNDE2IDYgOC40NjIgNmgxLjA3NmMzLjA0NyAwIDQuNTcgMCA1LjUxNi45MzdTMTYgOS4zODMgMTYgMTIuNHYzLjJjMCAzLjAxNyAwIDQuNTI1LS45NDYgNS40NjNjLS45NDcuOTM3LTIuNDcuOTM3LTUuNTE2LjkzN0g4LjQ2MmMtMy4wNDYgMC00LjU3IDAtNS41MTYtLjkzN1MyIDE4LjYxNyAyIDE1LjZ6IiAvPgoJCTxwYXRoIGQ9Ik0xNS41MzggMTZoLjkyM2MyLjYxMSAwIDMuOTE3IDAgNC43MjgtLjgyUzIyIDEzLjA0IDIyIDEwLjRWNy42YzAtMi42NCAwLTMuOTYtLjgxMS00Ljc4UzE5LjA3MiAyIDE2LjQ2IDJoLS45MjNjLTIuNjEyIDAtMy45MTcgMC00LjcyOC44MmMtLjcxLjcxNy0uNzk5IDEuODE3LS44MSAzLjg0N002IDEyaDNtLTMgNWg1bS0uNS0xNGw0IDMuNSIgLz4KCTwvZz4KPC9zdmc+',
    export:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNHB4IiBoZWlnaHQ9IjI0cHgiIHZpZXdCb3g9IjAgMCAyMCAyMCI+PHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBkPSJNMTUgMTVIMlY2aDIuNTk1cy42ODktLjg5NiAyLjE3LTJIMWExIDEgMCAwIDAtMSAxdjExYTEgMSAwIDAgMCAxIDFoMTVhMSAxIDAgMCAwIDEtMXYtMy43NDZsLTIgMS42NDV6bS0xLjYzOS02Ljk1djMuNTUxTDIwIDYuNGwtNi42MzktNC45OTl2My4xMzFDNS4zIDQuNTMyIDUuMyAxMi41IDUuMyAxMi41YzIuMjgyLTMuNzQ4IDMuNjg2LTQuNDUgOC4wNjEtNC40NSIvPjwvc3ZnPg==',
    saveLine:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M5.5 3.5h11.2l2.8 2.8v12.2a2 2 0 0 1-2 2h-12a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z"/><path d="M8.25 3.5V9h6.5V3.5M8.5 20.5v-6h7v6"/></g></svg>',
    deleteLine:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M4.5 7.5h15M9.25 4.5h5.5l.75 3H8.5l.75-3ZM7.25 7.5l.75 12h8l.75-12M10 11v4.5M14 11v4.5"/></g></svg>',
    exportLine:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M6 3.5h8l4 4V20a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 20V5a1.5 1.5 0 0 1 1-1.5Z"/><path d="M14 3.5V8h4M12 10v7m0 0l-3-3m3 3l3-3"/></g></svg>',
    imageToolbar: {
      copy: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.7"><rect width="11" height="12" x="9" y="8" rx="2"/><path d="M15 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></g></svg>',
      cut: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="m8.2 7.2l11.3 8.3M8.2 16.8L19.5 8.5M10.5 12l9-6.5"/></g></svg>',
      paste:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M8 5H6.5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-1.5M14 5h1.5a2 2 0 0 1 2 2v2"/><rect width="6" height="4" x="8" y="3" rx="1.5"/><path d="M13 12h7v7h-7zM15.5 9.5L18 12l-2.5 2.5"/></g></svg>',
      delete:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M5 7h14M9 4h6l1 3H8l1-3ZM7 7l1 13h8l1-13M10 11v5M14 11v5"/></g></svg>',
      paragraphAfter:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M4 5h10M4 9h7M4 19h16M19 5v5a4 4 0 0 1-4 4H7"/><path d="m10 11l-3 3l3 3"/></g></svg>',
    },
    toolbar: {
      undo: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M9 7H5v-4M5.4 7.1A8 8 0 1 1 4.2 14"/></svg>',
      redo: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M15 7h4v-4m-.4 4.1A8 8 0 1 0 19.8 14"/></svg>',
      repeat:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M6.5 7.5h10a3.5 3.5 0 0 1 3.5 3.5v.5M7.5 16.5h10A3.5 3.5 0 0 0 21 13"/><path d="m6.5 4.5l-3 3l3 3M17.5 13.5l3 3l-3 3"/></g></svg>',
      todo: '<svg xmlns="http://www.w3.org/2000/svg" width="22px" height="22px" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="m9 11l3 3l8-8"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/></g></svg>',
      codeBlock:
        '<svg xmlns="http://www.w3.org/2000/svg" width="24px" height="24px" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.5" d="m17 7.83l1.697 1.526c1.542 1.389 2.313 2.083 2.313 2.974c0 .89-.771 1.585-2.314 2.973L17 16.83M13.987 5L12 12.415l-1.987 7.415M7 7.83L5.304 9.356C3.76 10.745 2.99 11.44 2.99 12.33s.771 1.585 2.314 2.973L7 16.83"/></svg>',
      // Markdown 编辑工具栏:统一 24×24、1.8 描边的线性图标,与上面两个同系列
      bold: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" d="M7 5h6.2a3.4 3.4 0 0 1 0 6.8H7Zm0 6.8h7a3.6 3.6 0 0 1 0 7.2H7Z"/></svg>',
      italic:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.9" d="M15.5 5h-5m3 14h-5M14 5l-4 14"/></svg>',
      paragraph: achievementGlyph('<path d="M14 4H9a4 4 0 0 0 0 8h5M14 4v16M18 4v16M11 4h9"/>'),
      heading1: achievementGlyph('<path d="M3 5v14M12 5v14M3 12h9M18 14l2-1v7"/>'),
      heading2: achievementGlyph('<path d="M3 5v14M12 5v14M3 12h9M17 14c0-2 4-2 4 0 0 2-4 3-4 6h4"/>'),
      heading3: achievementGlyph('<path d="M3 5v14M12 5v14M3 12h9M17 13h4l-2 3c4 0 2 6-2 4"/>'),
      heading4: achievementGlyph('<path d="M3 5v14M12 5v14M3 12h9M20 20v-7l-4 5h6"/>'),
      heading5: achievementGlyph('<path d="M3 5v14M12 5v14M3 12h9M21 13h-4v3c5-2 5 6 0 4"/>'),
      heading6: achievementGlyph('<path d="M3 5v14M12 5v14M3 12h9M21 13c-5-2-5 8-2 7 4 0 3-6-2-3"/>'),
      heading:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" d="M6 5v14M18 5v14M6 12h12"/></svg>',
      fontSize: achievementGlyph('<path d="M2.5 19l4-10 4 10m-6.4-4h4.8M12.5 19l4.5-14 4.5 14m-7.5-5h6"/>'),
      quote:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M4 5.5v13"/><path d="M9 8h11M9 12h11M9 16h7"/></g></svg>',
      bulletList:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.6" cy="6.5" r="1.15" fill="currentColor" stroke="none"/><circle cx="4.6" cy="12" r="1.15" fill="currentColor" stroke="none"/><circle cx="4.6" cy="17.5" r="1.15" fill="currentColor" stroke="none"/></g></svg>',
      orderedList:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M9 6.5h11M9 12h11M9 17.5h11"/><path d="M4 4.5h1v4M3.7 13c.2-1 2.3-1.1 2.3.1c0 .8-2.2 1.8-2.2 2.4H6M3.8 18.2c.7-.6 2.2-.3 2.2.7c0 .9-1.5 1.2-2.2.6c.7-.7 2.4-.3 2.4.8c0 1.1-1.7 1.4-2.5.7"/></g></svg>',
      link: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="m9.5 14.5l5-5"/><path d="m7.3 16.7l-1.1 1.1a3.5 3.5 0 0 1-5-5l3.1-3.1a3.5 3.5 0 0 1 5 0" transform="translate(3)"/><path d="m16.7 7.3l1.1-1.1a3.5 3.5 0 0 1 5 5l-3.1 3.1a3.5 3.5 0 0 1-5 0" transform="translate(-3)"/></g></svg>',
      unlink:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M4 4l16 16"/><path d="m7.3 16.7l-1.1 1.1a3.5 3.5 0 0 1-5-5l3.1-3.1a3.5 3.5 0 0 1 5 0" transform="translate(3)"/><path d="m16.7 7.3l1.1-1.1a3.5 3.5 0 0 1 5 5l-3.1 3.1a3.5 3.5 0 0 1-5 0" transform="translate(-3)"/></g></svg>',
      insert:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.9" d="M12 5v14M5 12h14"/></svg>',
      more: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="currentColor" d="M5 10a2 2 0 1 0 0 4a2 2 0 0 0 0-4m7 0a2 2 0 1 0 0 4a2 2 0 0 0 0-4m7 0a2 2 0 1 0 0 4a2 2 0 0 0 0-4"/></svg>',
      table:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M3.5 14.5h17M12 9.5v10"/></g></svg>',
      image:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><rect x="3.5" y="5" width="17" height="14" rx="2.2"/><circle cx="8.75" cy="9.75" r="1.5"/><path d="m4.5 16.5l4.2-3.9a1.6 1.6 0 0 1 2.2.06L15 16.4m0 0l1.9-1.7a1.6 1.6 0 0 1 2.16.03l1.44 1.32"/></g></svg>',
      mediaText:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><rect x="3.25" y="5" width="7.5" height="14" rx="1.8"/><circle cx="6.35" cy="8.4" r="1.05"/><path d="m4.1 16.7l2.05-2.25a1.2 1.2 0 0 1 1.72-.05l2.05 2.15M14 7h6.5M14 11h6.5M14 15h5M14 19h4"/></g></svg>',
      mention:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><circle cx="12" cy="12" r="3.2"/><path d="M15.2 9.4V13a2.6 2.6 0 0 0 5.2 0v-1a8.4 8.4 0 1 0-3.3 6.68"/></g></svg>',
      underline:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.9" d="M7 4v7a5 5 0 0 0 10 0V4M5 21h14"/></svg>',
      strike:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8" d="M5 12h14M17.5 7.2C16.8 5.6 14.8 5 12.5 5C9.8 5 8 6.2 8 8.1c0 1.4 1 2.2 2.4 2.7m.8 2.4c2.8.5 4.8 1.1 4.8 3.1c0 1.8-1.8 2.7-4.3 2.7c-2.3 0-4.4-.8-5.2-2.5"/></svg>',
      textColor:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="m6 18l6-14l6 14M8.2 13h7.6M5 21h14"/></svg>',
      gradientText:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="m5.5 17.5l5.1-12h2.8l5.1 12M7.8 12.2h8.4"/><path d="M5 21h2.4m1.7 0h2.4m1.7 0h2.4m1.7 0H19"/></g></svg>',
      backgroundColor:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="m8 4l8 8l-5.5 5.5a2 2 0 0 1-2.8 0l-2.2-2.2a2 2 0 0 1 0-2.8L11 7"/><path d="M4 21h16"/></g></svg>',
      align:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8" d="M4 6h16M4 10h11M4 14h16M4 18h9"/></svg>',
      indent:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M11 6h9M11 10h9M11 14h9M11 18h9M4 9l3 3l-3 3"/></svg>',
      outdent:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M11 6h9M11 10h9M11 14h9M11 18h9M7 9l-3 3l3 3"/></svg>',
      clearFormat:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="m5 5l14 14M8 16l-2 5M10 4h8M13 4l-4.2 10.5M14 18h7"/></svg>',
      search:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5l5 5"/></g></svg>',
      source:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="m8 6l-5 6l5 6m8-12l5 6l-5 6m-2-15l-4 18"/></svg>',
      wordCount:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M4 4h16v16H4zM7 8h5M7 12h10M7 16h7"/></g></svg>',
      divider:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8" d="M3 12h18"/></svg>',
      emoji:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c.8 1.2 2 1.8 3.5 1.8s2.7-.6 3.5-1.8M9 9h.01M15 9h.01"/></g></svg>',
      inlineCode:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="m8 7l-5 5l5 5m8-10l5 5l-5 5m-2-13l-4 16"/></svg>',
      help: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M9.8 9a2.3 2.3 0 1 1 3.3 2.1c-.8.4-1.1.9-1.1 1.9M12 17h.01"/></g></svg>',
      viewEdit:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M7.5 8h7M7.5 12h9M7.5 16h5"/></g></svg>',
      viewSplit:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M12 4v16M7 8h2M7 12h2M15 8h2M15 12h2"/></g></svg>',
      viewPreview:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M6.8 12s1.9-3.2 5.2-3.2s5.2 3.2 5.2 3.2s-1.9 3.2-5.2 3.2S6.8 12 6.8 12Z"/><circle cx="12" cy="12" r="1.35"/></g></svg>',
    },
    /*
     * 图表(mermaid)自带工具条的图标。这里必须是可直接 innerHTML 的 raw SVG:
     * 工具条由 utils/mermaidRender.ts 用原生 DOM 生成,拿不到 SvgIcon 组件,data URL 也用不了。
     */
    diagramTools: {
      edit: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1l1-4Z"/></g></svg>',
      zoom: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><circle cx="10.7" cy="10.7" r="6.7"/><path d="m16 16l4 4M10.7 7.8v5.8M7.8 10.7h5.8"/></g></svg>',
      download:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M12 4v10.5m0 0l-3.8-3.8M12 14.5l3.8-3.8"/><path d="M4.5 16.5v1.8A2.2 2.2 0 0 0 6.7 20.5h10.6a2.2 2.2 0 0 0 2.2-2.2v-1.8"/></g></svg>',
      // 连线样式切换:两端各一个节点,中间的走线一个是弧、一个是直角
      edgeCurved:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><circle cx="5" cy="6.5" r="2.1"/><circle cx="19" cy="17.5" r="2.1"/><path d="M6.6 8C9.2 10.6 8.4 15 12 16.4c1.6.6 3.4.9 4.9 1"/></g></svg>',
      edgeOrthogonal:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><circle cx="5" cy="6.5" r="2.1"/><circle cx="19" cy="17.5" r="2.1"/><path d="M5 8.6v6.4a1.5 1.5 0 0 0 1.5 1.5h10.4"/></g></svg>',
    },
  },

  share:
    '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M13.5 4h5.25v5.25M18.75 4l-8.5 8.5M18 13.25v5.25a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5.25"/></g></svg>',

  publicResources: {
    publish:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 3 3.5 10.25l7.2 3.05L13.75 20.5 21 3Z"/><path d="m10.7 13.3 5.45-5.45"/></svg>',
  },
  cloudSpace: {
    sort: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M4 7h9M4 12h7M4 17h5M17 5v14m0 0l-3-3m3 3l3-3"/></g></svg>',
    download:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPjxyZWN0IHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgZmlsbD0ibm9uZSIvPjxwYXRoIGZpbGw9ImN1cnJlbnRDb2xvciIgZmlsbC1ydWxlPSJldmVub2RkIiBkPSJNNSAxOWgxNGExIDEgMCAwIDEgMCAySDVhMSAxIDAgMCAxIDAtMm04LTUuODI1bDMuMjQzLTMuMjQybDEuNDE0IDEuNDE0TDEyIDE3LjAwNGwtNS42NTctNS42NTdsMS40MTQtMS40MTRMMTEgMTMuMTc1VjJoMnoiLz48L3N2Zz4=',
    preview: {
      zoomIn:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><circle cx="10.7" cy="10.7" r="6.7"/><path d="m16 16l4 4M10.7 7.8v5.8M7.8 10.7h5.8"/></g></svg>',
      zoomOut:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><circle cx="10.7" cy="10.7" r="6.7"/><path d="m16 16l4 4M7.8 10.7h5.8"/></g></svg>',
      rotate:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M20 11a8 8 0 1 0-2.34 5.66"/><path d="M20 5v6h-6"/></g></svg>',
      sidebar:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 4v16M11.5 8H18M11.5 12H18M11.5 16H16"/></g></svg>',
      fitWidth:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M4 5v14M20 5v14M8 12h8M8 12l2.5-2.5M8 12l2.5 2.5M16 12l-2.5-2.5M16 12l-2.5 2.5"/></g></svg>',
      fitPage:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><rect x="6" y="3" width="12" height="18" rx="1.5"/><path d="m9 8l3-3l3 3M9 16l3 3l3-3"/></g></svg>',
      singlePage:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><rect x="6" y="3" width="12" height="18" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
      spread:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.8"><path d="M12 6.5c-2-1.5-4.5-2-7-1.5v13c2.5-.5 5 0 7 1.5zM12 6.5c2-1.5 4.5-2 7-1.5v13c-2.5-.5-5 0-7 1.5z"/></g></svg>',
      alignLeft:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><path d="M4 6h16M4 10h11M4 14h16M4 18h11"/></g></svg>',
      copy: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.8"><rect width="12" height="12" x="8" y="8" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></g></svg>',
      unknown:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M6 3.5h7l5 5V20a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 20V5a1.5 1.5 0 0 1 1-1.5"/><path d="M13 3.5V9h5M9.8 13a2.2 2.2 0 1 1 3.5 1.78c-.78.55-1.3.9-1.3 1.72M12 19h.01"/></g></svg>',
      globe:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M3.5 9h17M3.5 15h17M12 3c2.2 2.45 3.25 5.45 3.25 9S14.2 18.55 12 21M12 3C9.8 5.45 8.75 8.45 8.75 12S9.8 18.55 12 21"/></g></svg>',
      retry:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M20 11a8 8 0 1 0-2.34 5.66"/><path d="M20 5v6h-6"/></g></svg>',
    },
    share:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgdmlld0JveD0iMCAwIDE2IDE2Ij48cGF0aCBmaWxsPSJjdXJyZW50Q29sb3IiIGQ9Ik03LjUgMmEuNS41IDAgMCAxIDAgMWgtM0ExLjUgMS41IDAgMCAwIDMgNC41djdBMS41IDEuNSAwIDAgMCA0LjUgMTNoN2ExLjUgMS41IDAgMCAwIDEuNS0xLjV2LTJhLjUuNSAwIDAgMSAxIDB2MmEyLjUgMi41IDAgMCAxLTIuNSAyLjVoLTdBMi41IDIuNSAwIDAgMSAyIDExLjV2LTdBMi41IDIuNSAwIDAgMSA0LjUgMnptMy4yOC0uOTVhLjUuNSAwIDAgMSAuNTI3LjA1NWw0LjUgMy41YS41LjUgMCAwIDEgMCAuNzlsLTQuNSAzLjVBLjUuNSAwIDAgMSAxMC41IDguNVY3LjAyNWMtMi4yMzIuMjMtMy42MjQgMS45NzMtNC4zOTYgMy4zOTlsLS4xNTcuM0EuNS41IDAgMCAxIDUgMTAuNWMwLTIuMDc2LjUxOC0zLjk0MSAxLjUzNy01LjNjLjkzOC0xLjI1IDIuMjg2LTIuMDQ3IDMuOTYzLTIuMTc5VjEuNWEuNS41IDAgMCAxIC4yOC0uNDVtLjcyIDIuNDVhLjUuNSAwIDAgMS0uNS41Yy0xLjU5IDAtMi44MTcuNjczLTMuNjYyIDEuOGMtLjUzNy43MTYtLjkyOCAxLjYyNi0xLjE0NCAyLjY4QzcuMjIyIDcuMTk4IDguNzc1IDYgMTEgNmEuNS41IDAgMCAxIC41LjV2Ljk3OEwxNC42ODUgNUwxMS41IDIuNTIxeiIvPjwvc3ZnPg==',
    filter:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMjQgMjQiPjxyZWN0IHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgZmlsbD0ibm9uZSIvPjxwYXRoIGZpbGw9Im5vbmUiIHN0cm9rZT0iY3VycmVudENvbG9yIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS13aWR0aD0iMiIgZD0iTTE4Ljc5NiA0SDUuMjA0YTEgMSAwIDAgMC0uNzUzIDEuNjU5bDUuMzAyIDYuMDU4YTEgMSAwIDAgMSAuMjQ3LjY1OXY0Ljg3NGEuNS41IDAgMCAwIC4yLjRsMyAyLjI1YS41LjUgMCAwIDAgLjgtLjR2LTcuMTI0YTEgMSAwIDAgMSAuMjQ3LS42NTlsNS4zMDItNi4wNTljLjU2Ni0uNjQ2LjEwNi0xLjY1OC0uNzUzLTEuNjU4WiIvPjwvc3ZnPg==',
    moveFile:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iMWVtIiB2aWV3Qm94PSIwIDAgMTYgMTYiPjxyZWN0IHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgZmlsbD0ibm9uZSIvPjxwYXRoIGZpbGw9ImN1cnJlbnRDb2xvciIgZD0iTTIgNC41VjZoMy41ODZhLjUuNSAwIDAgMCAuMzUzLS4xNDZMNy4yOTMgNC41TDUuOTM5IDMuMTQ2QS41LjUgMCAwIDAgNS41ODYgM0gzLjVBMS41IDEuNSAwIDAgMCAyIDQuNW0tMSAwQTIuNSAyLjUgMCAwIDEgMy41IDJoMi4wODZhMS41IDEuNSAwIDAgMSAxLjA2LjQ0TDguMjA3IDRIMTIuNUEyLjUgMi41IDAgMCAxIDE1IDYuNXYuNzU3YTUuNSA1LjUgMCAwIDAtMS0uNjU3di0uMUExLjUgMS41IDAgMCAwIDEyLjUgNUg4LjIwN2wtMS41NiAxLjU2QTEuNSAxLjUgMCAwIDEgNS41ODUgN0gydjQuNUExLjUgMS41IDAgMCAwIDMuNSAxM2gyLjcwN3EuMTQ5LjUyNC4zOTMgMUgzLjVBMi41IDIuNSAwIDAgMSAxIDExLjV6TTExLjUgN2E0LjUgNC41IDAgMSAxIDAgOWE0LjUgNC41IDAgMCAxIDAtOW0yLjM1MyA0Ljg1NGwuMDAzLS4wMDNhLjUuNSAwIDAgMCAuMTQ0LS4zNDh2LS4wMDZhLjUuNSAwIDAgMC0uMTQ2LS4zNWwtMi0yYS41LjUgMCAwIDAtLjcwOC43MDdMMTIuMjkzIDExSDkuNWEuNS41IDAgMCAwIDAgMWgyLjc5M2wtMS4xNDcgMS4xNDZhLjUuNSAwIDAgMCAuNzA4LjcwOHoiLz48L3N2Zz4=',
    rename:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNHB4IiBoZWlnaHQ9IjI0cHgiIHZpZXdCb3g9IjAgMCAyMCAyMCI+PHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBkPSJNMTQuNSAyYS40OC40OCAwIDAgMSAuMzUyLjE0OEEuNDguNDggMCAwIDEgMTUgMi41YS40OC40OCAwIDAgMS0uMTQ4LjM1MkEuNDguNDggMCAwIDEgMTQuNSAzSDEzdjE0aDEuNWEuNDguNDggMCAwIDEgLjM1Mi4xNDhhLjQ4LjQ4IDAgMCAxIC4xNDguMzUyYS40OC40OCAwIDAgMS0uMTQ4LjM1MmEuNDguNDggMCAwIDEtLjM1Mi4xNDhoLTRhLjQ4LjQ4IDAgMCAxLS4zNTItLjE0OEEuNDguNDggMCAwIDEgMTAgMTcuNWEuNDguNDggMCAwIDEgLjE0OC0uMzUyQS40OC40OCAwIDAgMSAxMC41IDE3SDEyVjNoLTEuNWEuNDguNDggMCAwIDEtLjM1Mi0uMTQ4QS40OC40OCAwIDAgMSAxMCAyLjVhLjQ4LjQ4IDAgMCAxIC4xNDgtLjM1MkEuNDguNDggMCAwIDEgMTAuNSAyek0xMSA1SDVxLS40MTQgMC0uNzczLjE1NmEyLjEgMi4xIDAgMCAwLS42NDEuNDNhMS45IDEuOSAwIDAgMC0uNDMuNjMzUTMuMDA4IDYuNTc5IDMgN3Y2cTAgLjQxNC4xNTYuNzczcS4xNTcuMzYuNDMuNjQxdC42MzMuNDNUNSAxNWg2djFINXEtLjYyNSAwLTEuMTY0LS4yMzRhMy4xIDMuMSAwIDAgMS0uOTUzLS42NDFBMi45NSAyLjk1IDAgMCAxIDIgMTNWN3EwLS42MTcuMjM0LTEuMTY0YTMgMyAwIDAgMSAuNjQxLS45NTNxLjQwNi0uNDA2Ljk1My0uNjQ5UTQuMzc1IDMuOTkyIDUgNGg2em00LTFxLjYxOCAwIDEuMTY0LjIzNGEzIDMgMCAwIDEgMS42MDIgMS42MDJRMTguMDA4IDYuMzkgMTggN3Y2cTAgLjYyNS0uMjM0IDEuMTY0cS0uMjM1LjU0LS42NDEuOTUzcS0uNDA2LjQxNC0uOTYuNjQ5QTMgMyAwIDAgMSAxNSAxNmgtMXYtMWgxcS40MTQgMCAuNzczLS4xNTZhMi4xIDIuMSAwIDAgMCAuNjQxLS40M2ExLjkgMS45IDAgMCAwIC40My0uNjMzcS4xNDgtLjM2LjE1Ni0uNzgxVjdhMS45IDEuOSAwIDAgMC0uMTU2LS43NzNhMi4xIDIuMSAwIDAgMC0uNDMtLjY0MWExLjkgMS45IDAgMCAwLS42MzMtLjQzUTE1LjQyMSA1LjAwOCAxNSA1aC0xVjR6TTcuNSA2YS41LjUgMCAwIDEgLjQ1NC4yOTJsMi43NSA2YS41LjUgMCAxIDEtLjkwOC40MTZsLS43ODQtMS43MUw5IDExSDZsLS4wMTMtLjAwMmwtLjc4MyAxLjcxYS41LjUgMCAxIDEtLjkwOC0uNDE2bDIuNzUtNmwuMDM0LS4wNjNBLjUuNSAwIDAgMSA3LjUgNm0tMS4wNTUgNGgyLjExTDcuNSA3LjY5OHoiLz48L3N2Zz4=',

    fileFormatIcon: createFileFormatIcons(),
    fileIcon: {
      image:
        '<svg t="1772777312558" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="29682" width="200" height="200"><path d="M928 160H96c-17.7 0-32 14.3-32 32v640c0 17.7 14.3 32 32 32h832c17.7 0 32-14.3 32-32V192c0-17.7-14.3-32-32-32z m-40 632H136v-39.9l138.5-164.3 150.1 178L658.1 489 888 761.6V792z m0-129.8L664.2 396.8c-3.2-3.8-9-3.8-12.2 0L424.6 666.4l-144-170.7c-3.2-3.8-9-3.8-12.2 0L136 652.7V232h752v430.2z" fill="#FF7F00" p-id="29683"></path><path d="M304 456c48.6 0 88-39.4 88-88s-39.4-88-88-88-88 39.4-88 88 39.4 88 88 88z m0-116c15.5 0 28 12.5 28 28s-12.5 28-28 28-28-12.5-28-28 12.5-28 28-28z" fill="#FF7F00" p-id="29684"></path></svg>',
      text: '<svg t="1772779804250" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="16329" width="200" height="200"><path d="M170.666667 138.666667C170.666667 96.256 192 85.333333 229.696 85.333333H682.666667l170.666666 192v597.333334c0 42.410667-15.637333 64-53.333333 64h-576C186.304 938.666667 170.666667 927.744 170.666667 885.333333v-746.666666z" fill="#8a8a8a" p-id="16330" data-spm-anchor-id="a313x.manage_type_myprojects.0.i9.3a603a81rFxdTd" class="selected"></path><path d="M701.866667 277.333333H853.333333l-170.666666-192v172.8a19.2 19.2 0 0 0 19.2 19.2z" fill="#FFFFFF" p-id="16331"></path><path d="M308.970667 437.333333v186.517334h44.736V437.333333h63.168v-37.184h-171.093334V437.333333h63.189334z m112.64 186.517334l62.890666-115.178667-59.242666-108.522667h49.557333l22.378667 46.250667c3.541333 6.890667 6.826667 13.930667 10.538666 21.845333 1.984 4.224 4.074667 8.682667 6.4 13.525334h1.194667a673.28 673.28 0 0 1 14.826667-35.370667l21.141333-46.250667h47.146667l-58.922667 110.634667 63.168 113.066667h-49.578667l-25.088-49.578667a1889.578667 1889.578667 0 0 1-14.890666-30.72l-2.944-6.165333h-1.194667c-4.266667 10.901333-8.533333 20.309333-12.650667 29.397333l-3.370666 7.488-23.893334 49.578667h-47.445333z m248.682666 0V437.333333H607.146667v-37.184h171.093333V437.333333h-63.189333v186.517334H670.293333z" fill="#FFFFFF" p-id="16332"></path></svg>',
      pdf: '<svg t="1772779718179" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="15843" width="200" height="200"><path d="M170.666667 138.666667C170.666667 96.256 192 85.333333 229.696 85.333333H682.666667l170.666666 192v597.333334c0 42.410667-15.637333 64-53.333333 64h-576C186.304 938.666667 170.666667 927.744 170.666667 885.333333v-746.666666z" fill="#F45D61" p-id="15844"></path><path d="M661.248 613.973333c-31.018667-2.304-60.864-13.824-84.992-34.56-47.082667 10.368-91.861333 25.344-136.661333 43.776-35.584 63.317333-68.906667 95.573333-97.6 95.573334-5.76 0-12.629333-1.152-17.237334-4.608-12.629333-5.76-19.52-18.432-19.52-31.082667 0-10.368 2.304-39.168 111.402667-86.378667 25.258667-46.058667 44.8-93.269333 60.864-142.784-13.781333-27.626667-43.648-95.573333-22.976-130.133333 6.890667-12.650667 20.693333-19.562667 35.605333-18.410667 11.477333 0 22.954667 5.76 29.866667 14.976 14.933333 20.714667 13.76 64.469333-5.76 128.96a347.157333 347.157333 0 0 0 71.210667 92.117334c24.106667-4.608 48.213333-8.064 72.341333-8.064 53.973333 1.152 62.016 26.496 60.864 41.472 0 39.146667-37.888 39.146667-57.408 39.146666z m-321.557333 71.381334l3.456-1.130667c16.064-5.76 28.693333-17.28 37.888-32.256a90.816 90.816 0 0 0-41.344 33.386667z m152.746666-345.450667h-3.456c-1.152 0-3.434667 0-4.586666 1.152-4.608 19.584-1.152 40.32 6.890666 58.730667 6.890667-19.562667 6.890667-40.298667 1.130667-59.882667z m8.021334 166.976l-1.130667 2.304-1.152-1.152a951.466667 951.466667 0 0 1-34.453333 78.293333l2.282666-1.152v2.304a667.093333 667.093333 0 0 1 78.08-23.04l-1.130666-1.130666h3.456a352.64 352.64 0 0 1-45.952-56.426667z m156.181333 61.013333c-10.325333 0-19.52 0-29.866667 2.325334 11.498667 5.76 22.976 8.064 34.474667 9.216 8.021333 1.130667 16.064 0 22.954667-2.304 0-3.456-4.586667-9.216-27.562667-9.216z" fill="#FFFFFF" p-id="15845"></path><path d="M701.866667 277.333333H853.333333l-170.666666-192v172.8a19.2 19.2 0 0 0 19.2 19.2z" fill="#FFFFFF" p-id="15846"></path></svg>',
      word: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNHB4IiBoZWlnaHQ9IjI0cHgiIHZpZXdCb3g9IjAgMCAzMiAzMiI+PHBhdGggZmlsbD0iIzI4M2M4MiIgZD0iTTE4LjUzNiAyLjMyM3YyLjU0NWMzLjQuMDE5IDcuMTItLjAzNSAxMC41MjEuMDE5YS43ODMuNzgzIDAgMCAxIC45MTIuODYxYy4wNTQgNi4yNjYtLjAxMyAxMi44OS4wMzIgMTkuMTU3Yy0uMDIuNC4wMDkgMS4xMTgtLjA1MyAxLjUxN2MtLjA3OS41MDktLjMwNi42MDctLjgxNy42NzZjLS4yODYuMDM5LS43NjQuMDM0LTEuMDQ1LjA0N2MtMi43OTItLjAxNC01LjU4Mi0uMDExLTguMzc0LS4wMWgtMS4xNzV2Mi41NDdMMiAyNy4xMzNWNC44NzN6Ii8+PHBhdGggZmlsbD0iI2ZmZiIgZD0iTTE4LjUzNiA1LjgyMmgxMC41VjI2LjE4aC0xMC41di0yLjU0NWg4LjI3di0xLjI3MmgtOC4yN3YtMS41OWg4LjI3VjE5LjVoLTguMjd2LTEuNTloOC4yN3YtMS4yNzNoLTguMjd2LTEuNTloOC4yN3YtMS4yNzNoLTguMjd2LTEuNTloOC4yN3YtMS4yNzNoLTguMjd2LTEuNTloOC4yN1Y4LjA0OGgtOC4yN3ptLTkuOTYzIDUuNjIxYy42LS4wMzUgMS4yMDktLjA2IDEuODEzLS4wOTJjLjQyMyAyLjE0Ny44NTYgNC4yOTEgMS4zMTQgNi40MjljLjM1OS0yLjIwOC43NTctNC40MDkgMS4xNDItNi42MTNhNTcgNTcgMCAwIDAgMS45MDUtLjFjLS43MTkgMy4wODItMS4zNDkgNi4xOS0yLjEzNCA5LjI1NGMtLjUzMS4yNzctMS4zMjYtLjAxMy0xLjk1Ni4wMzJjLS40MjMtMi4xMDYtLjkxNi00LjItMS4yOTUtNi4zMTRjLS4zNzIgMi4wNjEtLjg1NiA0LjA5NC0xLjI4MiA2LjEzNnEtLjkxNi0uMDQ4LTEuODM5LS4xMTFjLS41MjgtMi44LTEuMTQ4LTUuNTc5LTEuNjQxLTguMzg1cS44MTgtLjAzOCAxLjYzNS0uMDY3Yy4zMjggMi4wMjYuNyA0LjA0My45ODYgNi4wNzJjLjQ0OC0yLjA4LjkwNy00LjE2MSAxLjM1Mi02LjI0MSIvPjwvc3ZnPg==',
      excel:
        'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNHB4IiBoZWlnaHQ9IjI0cHgiIHZpZXdCb3g9IjAgMCAzMiAzMiI+PHBhdGggZmlsbD0iIzIwNzQ0YSIgZmlsbC1ydWxlPSJldmVub2RkIiBkPSJNMjguNzgxIDQuNDA1aC0xMC4xM1YyLjAxOEwyIDQuNTg4djIyLjUyN2wxNi42NTEgMi44Njh2LTMuNTM4aDEwLjEzQTEuMTYgMS4xNiAwIDAgMCAzMCAyNS4zNDlWNS41YTEuMTYgMS4xNiAwIDAgMC0xLjIxOS0xLjA5NW0uMTYgMjEuMTI2SDE4LjYxN2wtLjAxNy0xLjg4OWgyLjQ4N3YtMi4yaC0yLjUwNmwtLjAxMi0xLjNoMi41MTh2LTIuMkgxOC41NWwtLjAxMi0xLjNoMi41NDl2LTIuMkgxOC41M3YtMS4zaDIuNTU3di0yLjJIMTguNTN2LTEuM2gyLjU1N3YtMi4ySDE4LjUzdi0yaDEwLjQxMVoiLz48cGF0aCBmaWxsPSIjMjA3NDRhIiBkPSJNMjIuNDg3IDcuNDM5aDQuMzIzdjIuMmgtNC4zMjN6bTAgMy41MDFoNC4zMjN2Mi4yaC00LjMyM3ptMCAzLjUwMWg0LjMyM3YyLjJoLTQuMzIzem0wIDMuNTAxaDQuMzIzdjIuMmgtNC4zMjN6bTAgMy41MDFoNC4zMjN2Mi4yaC00LjMyM3oiLz48cGF0aCBmaWxsPSIjZmZmIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiIGQ9Im02LjM0NyAxMC42NzNsMi4xNDYtLjEyM2wxLjM0OSAzLjcwOWwxLjU5NC0zLjg2MmwyLjE0Ni0uMTIzbC0yLjYwNiA1LjI2NmwyLjYwNiA1LjI3OWwtMi4yNjktLjE1M2wtMS41MzItNC4wMjRsLTEuNTMzIDMuODcxbC0yLjA4NS0uMTg0bDIuNDIyLTQuNjYzeiIvPjwvc3ZnPg==',
      ppt: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNHB4IiBoZWlnaHQ9IjI0cHgiIHZpZXdCb3g9IjAgMCAzMiAzMiI+PHBhdGggZmlsbD0iI2QyNDcyNiIgZD0iTTI4Ljc4MSA0LjQwNUgxOC42NVYyLjAxOEwyIDQuNTg4djIyLjUyN2wxNi42NTEgMi44Njh2LTMuNTM4aDEwLjEzQTEuMTYgMS4xNiAwIDAgMCAzMCAyNS4zNDlWNS41YTEuMTYgMS4xNiAwIDAgMC0xLjIxOS0xLjA5NVptLjE2IDIxLjEyNkgxOC42MTh2LTIuMTE4aDIuNjYxYzMuNjA2IDAgNS43NzktMS43OTUgNS43NzktNS4wNThjMC0zLjM1LTIuMzcxLTUuMDg5LTUuOTU3LTUuMDg5aC0yLjQ4M1Y2LjU3OGgxMC40MTF6Ii8+PHBhdGggZmlsbD0iI2ZmZiIgZD0iTTIxLjIxNSAxNC41N2MtLjU2MyAwLS45MTkuMDIxLTEuMDU4LjAzM3YzLjQwN2MuMjE3LjAxLjQ4My4wMzIuODQ5LjAzMmMxLjM1OCAwIDIuMjEzLS42OTMgMi4yMTMtMS43OTRDMjMuMjE5IDE1LjIyMSAyMi41NzYgMTQuNTcgMjEuMjE1IDE0LjU3bS0xMi4xOTcgNi4xOTlWOS44NTljMS4xNTItLjA2OCAyLjc2MS0uMTE5IDQuODE5LS4xMTljMi4zODIgMCA0LjA3MS40NTYgNS4yMDIgMS4zNjhhNC42NjYgNC42NjYgMCAwIDEgMS43MzcgMy43ODRjMCAxLjU5NC0uNDk5IDIuOTQxLTEuNTEzIDMuOTQ4Yy0xLjIwOSAxLjIwNC0zLjAzMiAxLjc0Ny01LjE0OCAxLjc0N2MtLjQzNSAwLS44MjUtLjAxOS0xLjEyNS0uMDYzdjQuMjQ3eiIvPjwvc3ZnPg==',
      audio:
        'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNHB4IiBoZWlnaHQ9IjI0cHgiIHZpZXdCb3g9IjAgMCAzMiAzMiI+PHBhdGggZmlsbD0iI2VmNTM1MCIgZD0iTTE2IDJhMTQgMTQgMCAxIDAgMTQgMTRBMTQgMTQgMCAwIDAgMTYgMm02IDEwaC00djhhNCA0IDAgMSAxLTQtNGEzLjk2IDMuOTYgMCAwIDEgMiAuNTU1VjhoNloiLz48L3N2Zz4=',
      video:
        '<svg t="1772779775364" class="icon" viewBox="0 0 1045 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="16167" width="200" height="200"><path d="M179.2 138.666667c0-42.410667 21.333333-53.333333 59.029333-53.333334H691.2l170.666667 192v597.333334c0 42.410667-15.637333 64-53.333334 64h-576c-37.696 0-53.333333-10.922667-53.333333-53.333334v-746.666666z" fill="#3673FF" p-id="16168"></path><path d="M677.034667 493.525333a21.333333 21.333333 0 0 1 0 36.949334l-218.752 126.293333a21.333333 21.333333 0 0 1-32-18.474667V385.706667a21.333333 21.333333 0 0 1 32-18.474667l218.752 126.293333z" fill="#FFFFFF" p-id="16169"></path><path d="M710.4 277.333333h151.466667l-170.666667-192v172.8a19.2 19.2 0 0 0 19.2 19.2z" fill="#FFFFFF" p-id="16170"></path></svg>',
      compress:
        '<svg t="1772777413130" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="38606" width="200" height="200"><path d="M97.9 376h828.4v269.2H97.9z" fill="#F95F5D" p-id="38607"></path><path d="M926.3 376V161.5c0-26.6-23.8-50.3-52.1-50.3H149.9c-28.3 0-52.1 23.7-52.1 50.3V376h828.5z m0 0" fill="#55C7F7" p-id="38608"></path><path d="M97.9 645.2v214.5c0 26.6 23.6 50.3 51.7 50.3h725c28.1 0 51.7-23.7 51.7-50.3V645.2H97.9z m0 0" fill="#7ECF3B" p-id="38609"></path><path d="M421.8 111.2h184.9V910H421.8z" fill="#FDAF42" p-id="38610"></path><path d="M606.7 457.4v112.4H413V457.4h193.7m31.1-45.9H381.9c-4.4 0-11.8 4.4-11.8 11.8v179c0 4.4 4.4 11.8 11.8 11.8h255.9c4.4 0 11.8-4.4 11.8-11.8v-179c-2.9-8.8-7.4-11.8-11.8-11.8z m0 0" fill="#FFFFFF" p-id="38611"></path></svg>',
      other:
        'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNHB4IiBoZWlnaHQ9IjI0cHgiIHZpZXdCb3g9IjAgMCAyMDQ4IDIwNDgiPjxwYXRoIGZpbGw9ImN1cnJlbnRDb2xvciIgZD0iTTk2MCAwcTEzMiAwIDI1NSAzNHQyMjkgOTd0MTk0IDE1MHQxNTAgMTk0dDk3IDIzMHQzNSAyNTV0LTM0IDI1NXQtOTcgMjI5dC0xNTAgMTk0dC0xOTQgMTUwdC0yMzAgOTd0LTI1NSAzNXQtMjU1LTM0dC0yMjktOTd0LTE5NC0xNTB0LTE1MC0xOTR0LTk3LTIyOVQwIDk2MHEwLTEzMiAzNC0yNTV0OTctMjI5dDE1MC0xOTR0MTk0LTE1MHQyMjktOTdUOTYwIDBtNjQgMTQwOEg4OTZ2MTI4aDEyOHptOC0xNjlxMC0zNyA3LTcwdDM2LTYycTM5LTM5IDc3LTc0dDY4LTc1dDQ5LTg1dDE5LTEwNXEwLTY4LTI2LTEyN3QtNzAtMTA0dC0xMDQtNzF0LTEyOC0yNnQtMTI3IDI2dC0xMDQgNzB0LTcxIDEwNHQtMjYgMTI4aDE0NHEwLTM4IDE0LTcxdDQwLTU5dDU4LTM5dDcyLTE1cTM4IDAgNzEgMTR0NTkgNDB0MzkgNTh0MTUgNzJxMCA0MS0xOSA3M3QtNDcgNjF0LTYyIDYwdC02MSA2NnQtNDggODF0LTE5IDEwN3Y2NGgxNDR6Ii8+PC9zdmc+',
    },
  },


  bookmarkManage: {
    importExport:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M4 14.5v3A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5v-3"/><path d="M8 6.5L12 2.5l4 4M12 3v10"/><path d="m8.5 11.5l3.5 3.5l3.5-3.5" opacity=".55"/></g></svg>',
    healthCheck:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="m9.5 14.5l-1 1a4 4 0 0 1-5.7-5.6l3.1-3.1a4 4 0 0 1 5.7 0"/><path d="m14.5 9.5l1-1a4 4 0 0 1 5.7 5.6l-3.1 3.1a4 4 0 0 1-5.7 0"/><path d="M8.5 12h2l1.2-2.4l1.7 4.8l1.1-2.4h2"/></g></svg>',
    snapshot:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M7 3.75h6.5L18 8.25v12H7zM13.5 3.75v4.5H18M9.75 12h5.5M9.75 15.25h4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },

  ai: {
    ask: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M4 5.75A2.75 2.75 0 0 1 6.75 3h10.5A2.75 2.75 0 0 1 20 5.75v7.5A2.75 2.75 0 0 1 17.25 16H10l-4.8 4v-4.3A2.75 2.75 0 0 1 4 13.25Z"/><path d="M8 8h8M8 11.5h5"/></g></svg>',
    conversations:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-5 4v-4.5A2.5 2.5 0 0 1 4 12.5Z"/><path d="M8 7.5h8M8 10.5h5"/></g></svg>',
    pending:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2M5.6 5.6l-2-2"/></g></svg>',
    play: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="m8 5l11 7l-11 7z" fill="currentColor"/></svg>',
    pause:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="M7 5h3v14H7zm7 0h3v14h-3z" fill="currentColor"/></svg>',
    scrollUp:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M12 20V6M6.5 11.5L12 6l5.5 5.5"/></g></svg>',
    scrollDown:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M12 4v14M6.5 12.5L12 18l5.5-5.5"/></g></svg>',
    maximize:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M8.5 4H4v4.5M4 4l5.25 5.25M15.5 4H20v4.5M20 4l-5.25 5.25M8.5 20H4v-4.5M4 20l5.25-5.25M15.5 20H20v-4.5M20 20l-5.25-5.25"/></g></svg>',
    restoreWindow:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><rect width="13" height="13" x="7" y="7" rx="2"/><path d="M16 7V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h1"/></g></svg>',
    organize:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7"><rect width="11" height="5" x="3" y="4" rx="2" opacity=".4"/><rect width="14" height="5" x="3.5" y="9.5" rx="2" opacity=".7"/><rect width="18" height="6" x="3" y="15" rx="2"/></g><path fill="currentColor" d="M18.5 1.75c.3 1.8 1.65 3.15 3.45 3.45c-1.8.3-3.15 1.65-3.45 3.45c-.3-1.8-1.65-3.15-3.45-3.45c1.8-.3 3.15-1.65 3.45-3.45"/></svg>',
    summary:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none"><path d="M11.5 3.5c.45 4.05 2.7 6.3 6.75 6.75-4.05.45-6.3 2.7-6.75 6.75-.45-4.05-2.7-6.3-6.75-6.75 4.05-.45 6.3-2.7 6.75-6.75Z" fill="currentColor" fill-opacity=".12"/><path d="M11.5 3.5c.45 4.05 2.7 6.3 6.75 6.75-4.05.45-6.3 2.7-6.75 6.75-.45-4.05-2.7-6.3-6.75-6.75 4.05-.45 6.3-2.7 6.75-6.75ZM18.75 3.25v3.5M17 5h3.5M18.5 16.75v3M17 18.25h3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    sourceArrow:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="m9 5l7 7l-7 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    sourceExternal:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M13 5h6v6M19 5l-8 8"/><path d="M17 13v4.25A1.75 1.75 0 0 1 15.25 19h-8.5A1.75 1.75 0 0 1 5 17.25v-8.5A1.75 1.75 0 0 1 6.75 7H11"/></g></svg>',
    materials:
      '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><rect width="7" height="6" x="4" y="4" rx="1.5"/><rect width="7" height="6" x="13" y="4" rx="1.5"/><rect width="7" height="6" x="4" y="14" rx="1.5"/><path d="M16.5 13.5v7M13 17h7"/></g></svg>',
  },
};
