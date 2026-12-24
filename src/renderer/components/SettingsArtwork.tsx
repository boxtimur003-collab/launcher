import account from '../../../web/assets/settings-icons/account.webp';
import game from '../../../web/assets/settings-icons/game.webp';
import appearance from '../../../web/assets/settings-icons/appearance.webp';
import connection from '../../../web/assets/settings-icons/connection.webp';
import updates from '../../../web/assets/settings-icons/updates.webp';
import admin from '../../../web/assets/settings-icons/admin.webp';
import calls from '../../../web/assets/settings-icons/calls.webp';
import system from '../../../web/assets/settings-icons/system.webp';
import './settingsArtwork.css';

const ARTWORK = { account, game, appearance, connection, updates, admin, calls, system };
export type SettingsArtName = keyof typeof ARTWORK;

/** Decorative, original illustrated group icon. Adjacent text supplies the accessible name. */
export function SettingsArtwork({ name, size = 28 }: { name: SettingsArtName; size?: number }): JSX.Element {
  return <img className="settings-artwork" src={ARTWORK[name]} width={size} height={size}
    alt="" aria-hidden="true" draggable={false} decoding="async" />;
}
