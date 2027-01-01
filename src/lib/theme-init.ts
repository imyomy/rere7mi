export const THEME_STORAGE_KEY = 'rere7mi_theme'
export const MONET_CONFIG_STORAGE_KEY = 'rere7mi_monet_config'
export const MONET_VARS_CACHE_KEY = 'rere7mi_monet_vars_cache'

export const DEFAULT_LIGHT_BG = '#f5f5f5'
export const DEFAULT_DARK_BG = '#161616'

// 主题脚本独立维护此标签，避免删除 HeadContent 管理的节点。
const THEME_COLOR_INIT_HELPER = [
  'function setThemeColor(c){',
  'var t=document.head.querySelector(\'meta[name="theme-color"]\');',
  "if(!t){t=document.createElement('meta');t.name='theme-color';document.head.appendChild(t);}",
  't.content=c;',
  '}',
].join('')

/** 首屏内联主题脚本，由构建注入 index.html，并与 ThemeProvider 共用常量。 */
export const THEME_INIT_SCRIPT = [
  '(function(){try{',
  `var v=localStorage.getItem('${THEME_STORAGE_KEY}');`,
  "var m=v==='light'||v==='dark'||v==='system'?v:'system';",
  "var d=m==='dark'||(m==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);",
  "document.documentElement.classList.toggle('dark',d);",
  THEME_COLOR_INIT_HELPER,
  `var fallbackBg=d?'${DEFAULT_DARK_BG}':'${DEFAULT_LIGHT_BG}';`,
  `var raw=localStorage.getItem('${MONET_VARS_CACHE_KEY}');`,
  "if(!raw||raw==='disabled'){setThemeColor(fallbackBg);return;}",
  'var parsed=JSON.parse(raw);',
  'var palette=d?parsed.dark:parsed.light;',
  'if(!palette){setThemeColor(fallbackBg);return;}',
  'for(var key in palette){if(Object.prototype.hasOwnProperty.call(palette,key)){document.documentElement.style.setProperty(key,palette[key]);}}',
  "setThemeColor(palette['--background']||fallbackBg);",
  '}catch(e){}})();',
].join('')
