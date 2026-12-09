// Spectra Suite v12.0.0 — Unified Configuration (2FA + Temp Mail + Safi Auto-Fill + Spectra Passkey Vault)

export const APP_VERSION = '12.0.0';

// Google Cloud Console Web OAuth Client ID (Shared with mobile Authenticator Pro PWA)
// Fixed Extension ID: oecknafmnboocabdbialolfaggbmmffa
// Authorized Redirect URI: https://oecknafmnboocabdbialolfaggbmmffa.chromiumapp.org/
export const GOOGLE_CLIENT_ID = '685192227575-g6vens1ihouer90l2sbtpe24oav14e8a.apps.googleusercontent.com';

export const SCOPES = [
  'https://www.googleapis.com/auth/drive.appdata',
  'openid',
  'email',
  'profile',
].join(' ');

export const BACKUP_FILE_NAME = 'authenticator-pro-backup.json';

// Ariyan Temp Mail / Mail Bot Server Configuration
export const TEMP_MAIL_CONFIG = {
  serverUrl: 'https://omnikey-tempmail.omnikey-mdsafi.workers.dev',
  defaultClientId: 'ext_dadcdae2840b34deb858e9dd12f42036',
  telegramBotUrl: 'https://t.me/checkermail420_bot',
  telegramBotHandle: '@checkermail420_bot',
  customDomains: ['safix.tech', 'mdsafiislam.tech'],
};
