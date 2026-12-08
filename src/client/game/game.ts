// Stud Swap's adapter to the daily shell: the scripts to load after Core, and the handshake with the
// game's own page script (public/game/ui.js). The game draws its own end screen, so the adapter only
// hands it what Reddit gives (login state, stats, comments) and passes each finish's stats back.
import type { Stats } from '../../shared/api';
import type { CommentOutcome, CoreApi, Finish, Shell } from '../shell/types';

/** Loaded in this order after /core/core.js. */
export const GAME_SCRIPTS = ['/game/sounds.js', '/game/logic.js', '/game/art.js', '/game/ui.js'];

/** What ui.js reads from window.StudHost, and what it offers back as window.StudUI. */
export type StudHost = {
  loggedIn: boolean;
  /** True once the player has shared today as a comment. */
  commented: boolean;
  fetchStats(variant: string): Promise<Stats | null>;
  share(text: string): Promise<CommentOutcome>;
  login(): void;
};
export type StudUI = { stats(variant: string, stats: Stats | null): void };

declare global {
  interface Window {
    StudHost?: StudHost;
    StudUI?: StudUI;
  }
}

export function mountGame(shell: Shell, _core: CoreApi): void {
  window.StudHost = {
    loggedIn: shell.username !== null,
    commented: shell.init?.commented ?? false,
    fetchStats: (variant) => shell.fetchStats(variant),
    share: (text) => shell.shareAsComment(text),
    login: () => shell.promptLogin(),
  };
  shell.onFinish((f: Finish) => window.StudUI?.stats(f.variant ?? '', f.stats));
}
