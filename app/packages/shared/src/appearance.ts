export const COLOR_THEME_IDS = ['master', 'atlas42', 'porcelain', 'graphite', 'jade', 'emerald', 'strana', 'blackgold', 'pearl'] as const;
export const COLOR_MODE_IDS = ['light', 'dark', 'system'] as const;
export type ColorTheme = typeof COLOR_THEME_IDS[number];
export type ColorMode = typeof COLOR_MODE_IDS[number];
