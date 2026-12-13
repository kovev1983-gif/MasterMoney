interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let pending: InstallPrompt | null = null;
let installed = false;

// Событие может прийти во время восстановления сессии, до появления формы расхода.
window.addEventListener('beforeinstallprompt', event => {
  if (location.pathname.split('/')[1] === 'mobile') event.preventDefault();
  pending = event as InstallPrompt;
  installed = false;
});

window.addEventListener('appinstalled', () => {
  pending = null;
  installed = true;
});

export function installedThisVisit() {
  return installed;
}

export async function requestShortcut(): Promise<'manual' | 'accepted' | 'dismissed'> {
  const event = pending;
  if (!event) return 'manual';
  pending = null;
  try {
    await event.prompt();
    return (await event.userChoice).outcome;
  } catch {
    return 'manual';
  }
}
